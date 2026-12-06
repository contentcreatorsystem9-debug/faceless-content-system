import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { BrollProvider, StockCandidate, StockSource } from "@/lib/broll";
import { PEXELS_LIMITS, stockProvider } from "@/lib/broll";
import type { ClaudeImage } from "@/lib/claude";
import { readEnv } from "@/lib/config";
import { safeDownload, systemResolver } from "@/lib/safe-download";

// Pixabay stock videos and photos (owner, 2 Dec 2026), asked before Pexels when PIXABAY_API_KEY is
// set. API docs read 2 Dec 2026 (pixabay.com/api/docs): GET /api/ (photos) and /api/videos/,
// `key` in the query, at most 100 requests a minute, answers cached for 24 hours, files must be
// downloaded (no hotlinking). Videos have no orientation filter, so portrait ones are taken first
// and sharp landscape ones are cropped by the editor.

const HOSTS = ["cdn.pixabay.com", "pixabay.com"];
const CACHE_MS = 24 * 60 * 60 * 1000;
const MIN_VIDEO_HEIGHT = 720;

type PixabayFile = { url?: string; width?: number; height?: number; size?: number; thumbnail?: string };
type PixabayHit = {
  id: number;
  pageURL?: string;
  user?: string;
  duration?: number;
  videos?: Partial<Record<"large" | "medium" | "small" | "tiny", PixabayFile>>;
  webformatURL?: string;
  largeImageURL?: string;
  imageWidth?: number;
  imageHeight?: number;
  isAiGenerated?: boolean;
  isLowQuality?: boolean;
  isGRated?: boolean;
};

export type PixabayDeps = {
  fetch: typeof globalThis.fetch;
  /** `kind` image for photos and previews, video for clips. */
  download: (url: string, kind: "video" | "image") => Promise<{ bytes: Uint8Array; contentType: string }>;
  apiKey: () => string | undefined;
  tmpRoot?: string;
  /** Where API answers are kept for 24 hours. null = no cache (tests). */
  cacheDir?: string | null;
};

/** medium (about 1920 wide), else small; never an empty or huge file. */
export function choosePixabayFile(videos: PixabayHit["videos"]): Required<Pick<PixabayFile, "url" | "width" | "height">> & PixabayFile | null {
  for (const file of [videos?.medium, videos?.small]) {
    if (file?.url && file.width && file.height && (file.size ?? 0) <= PEXELS_LIMITS.max_bytes) {
      return file as Required<Pick<PixabayFile, "url" | "width" | "height">> & PixabayFile;
    }
  }
  return null;
}

export function pixabaySource(overrides: Partial<PixabayDeps> = {}): StockSource {
  const deps: PixabayDeps = {
    fetch: (...args) => globalThis.fetch(...args),
    download: (url, kind) =>
      safeDownload(url, {
        resolve: systemResolver,
        allowedHosts: HOSTS,
        maxBytes: kind === "video" ? PEXELS_LIMITS.max_bytes : 8 * 1024 * 1024,
        maxRedirects: 3,
        timeoutMs: 120_000,
        kind,
      }),
    apiKey: () => readEnv("PIXABAY_API_KEY"),
    cacheDir: path.join(os.tmpdir(), "pixabay-cache"),
    ...overrides,
  };

  async function hits(videos: boolean, keyword: string): Promise<PixabayHit[]> {
    const key = deps.apiKey();
    if (!key) return [];
    const url = new URL(videos ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/");
    url.searchParams.set("q", keyword.slice(0, 100));
    url.searchParams.set("safesearch", "true");
    url.searchParams.set("per_page", "20");
    if (!videos) url.searchParams.set("image_type", "photo");
    // The cache name never holds the key.
    const cached = deps.cacheDir ? path.join(deps.cacheDir, `${createHash("sha256").update(url.href).digest("hex")}.json`) : null;
    if (cached) {
      try {
        if (Date.now() - (await stat(cached)).mtimeMs < CACHE_MS) return JSON.parse(await readFile(cached, "utf8")) as PixabayHit[];
      } catch {
        // No cached answer yet.
      }
    }
    url.searchParams.set("key", key);
    const response = await deps.fetch(url, { signal: AbortSignal.timeout(30_000) });
    // Never log the URL: it carries the key.
    if (!response.ok) throw new Error(`Pixabay search failed (${response.status})`);
    const found = ((await response.json()) as { hits?: PixabayHit[] }).hits ?? [];
    if (cached) {
      await mkdir(path.dirname(cached), { recursive: true });
      await writeFile(cached, JSON.stringify(found), "utf8").catch(() => undefined);
    }
    return found;
  }

  const preview = async (link: string): Promise<ClaudeImage> => {
    const got = await deps.download(link, "image");
    if (got.contentType !== "image/jpeg" && got.contentType !== "image/png") throw new Error(`unsupported picture type ${got.contentType}`);
    return { mediaType: got.contentType, data: Buffer.from(got.bytes).toString("base64") };
  };

  /** One offer as a stock candidate: its preview, and the download into the job's folder. */
  function offer(
    keyword: string,
    still: boolean,
    item: { hit: PixabayHit; link: string; width: number; height: number; duration_s: number; thumbnail: string | undefined; play?: string },
  ): StockCandidate {
    return {
      id: `pixabay:${item.hit.id}`,
      ...(item.thumbnail
        ? {
            card: {
              id: `pixabay:${item.hit.id}`,
              kind: still ? ("photo" as const) : ("video" as const),
              provider: "Pixabay" as const,
              thumb: item.thumbnail,
              play: still ? null : (item.play ?? item.link),
              file: item.link,
              width: item.width,
              height: item.height,
              duration_s: item.duration_s,
              credit: { provider: "Pixabay" as const, video_url: item.hit.pageURL ?? "https://pixabay.com/", author: item.hit.user ?? null, author_url: null },
            },
          }
        : {}),
      preview: item.thumbnail ? () => preview(item.thumbnail!) : null,
      get: async (dir) => {
        const got = await deps.download(item.link, still ? "image" : "video");
        const ext = still ? (got.contentType === "image/png" ? "png" : "jpg") : "mp4";
        const file = path.join(dir, `pixabay-${item.hit.id}-${randomUUID()}.${ext}`);
        await writeFile(file, got.bytes);
        return {
          id: `pixabay:${item.hit.id}`,
          keyword,
          file,
          width: item.width,
          height: item.height,
          duration_s: item.duration_s,
          source: "pixabay",
          ...(still ? { still: true } : {}),
          credit: { provider: "Pixabay", video_url: item.hit.pageURL ?? "https://pixabay.com/", author: item.hit.user ?? null, author_url: null },
        };
      },
    };
  }

  return {
    async candidates(keyword, minDuration_s, kind, orientation = "portrait") {
      if (kind === "video") {
        return (await hits(true, keyword))
          .filter((hit) => (hit.duration ?? 0) >= minDuration_s)
          .flatMap((hit) => {
            const file = choosePixabayFile(hit.videos);
            if (!file || file.height < MIN_VIDEO_HEIGHT) return [];
            // A split screen shows the whole clip, so only wide ones.
            if (orientation === "landscape" && file.width <= file.height) return [];
            return [{ hit, link: file.url, width: file.width, height: file.height, duration_s: hit.duration!, thumbnail: file.thumbnail, play: hit.videos?.tiny?.url ?? hit.videos?.small?.url }];
          })
          // Portrait first (fills the 9:16 screen without cropping).
          .sort((a, b) => Number(b.height > b.width) - Number(a.height > a.width))
          .map((item) => offer(keyword, false, item));
      }
      return (await hits(false, keyword))
        // Real photographs only: no AI pictures, nothing Pixabay marks low quality or not family safe.
        .filter((hit) => hit.largeImageURL && !hit.isAiGenerated && !hit.isLowQuality && hit.isGRated !== false)
        .filter((hit) => orientation === "portrait" || (hit.imageWidth ?? 0) > (hit.imageHeight ?? 0))
        .map((hit) =>
          offer(keyword, true, {
            hit,
            link: hit.largeImageURL!,
            width: hit.imageWidth ?? 0,
            height: hit.imageHeight ?? 0,
            duration_s: 0,
            thumbnail: hit.webformatURL?.replace("_640", "_340"),
          }),
        );
    },
  };
}

/** Pixabay alone (tests). */
export function pixabayProvider(overrides: Partial<PixabayDeps> = {}): BrollProvider {
  return stockProvider([pixabaySource(overrides)], overrides.tmpRoot);
}
