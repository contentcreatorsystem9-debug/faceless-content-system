import { readFileSync } from "node:fs";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { normalizeToken } from "@/lib/captions";
import type { ClaudeImage } from "@/lib/claude";
import { assertMockAllowed, isMockPexels, readEnv } from "@/lib/config";
import { PlainError } from "@/lib/plain-error";
import { BROLL } from "@/lib/qa/config";
import { safeDownload, systemResolver } from "@/lib/safe-download";
import { pixabaySource } from "@/lib/stock-pixabay";

// B-roll (Phase 4 part B, docs/EDITOR-NOTES.md "B-roll").
//
// 1. The provider: `BrollProvider.search(keyword, { orientation, minDuration_s })`
//    returns vertical clips as LOCAL files. Mock mode uses fixtures; real mode
//    searches Pexels and downloads safe, short-lived local copies.
// 2. The planner `planBroll` (pure): where the cut-ins go. Rules (numbers in
//    BROLL, lib/qa/config.ts): at each edit_plan moment (its at_words found in
//    the aligned caption words), 1.5 to 3 s each, 2 to 4 when they fit, never
//    during the hook (start → end of its last word) or the CTA (its first word
//    → the end), total coverage within the format limit, no overlaps and a
//    short face gap between cuts. The voice keeps playing: b-roll only
//    replaces the picture (lib/edit.ts overlays it under the captions).

export type TimedWord = { text: string; start_s: number; end_s: number };

export type BrollClip = {
  id: string;
  keyword: string;
  /** Absolute path of a local file ffmpeg can read. */
  file: string;
  width: number;
  height: number;
  duration_s: number;
  source: "mock" | "pexels" | "pixabay";
  /** A photo, not a video: the editor moves over it (slow zoom). */
  still?: boolean;
  /** Audit fix 22: who made the clip (Pexels asks for credit where possible). Saved in the edit manifest. */
  credit?: BrollCredit;
  /** Real provider cleanup; edit-flow calls it after ffmpeg is done (for every downloaded clip, used or not). */
  cleanup?: () => Promise<void>;
};

export type BrollCredit = { provider: "Pexels" | "Pixabay"; video_url: string; author: string | null; author_url: string | null };

export type Orientation = "portrait" | "landscape";

export type BrollSearchOptions = {
  /** portrait fills the 9:16 screen; landscape sits whole in the top half of a split screen. */
  orientation: Orientation;
  minDuration_s: number;
  /**
   * Look before downloading: `choose` gets up to 3 preview pictures and answers which ones fit
   * (1-based, best first; [] = none, so the search finds nothing). `context` names the line, so
   * the same words for another line are looked at again.
   */
  pick?: { context: string; choose: (images: ClaudeImage[]) => Promise<number[]> };
  /** A clip id to use again if the search still offers it (a re-edit keeps what was not disliked). */
  prefer?: string;
};

export interface BrollProvider {
  /** Best first. Only portrait clips at least minDuration_s long. */
  search(keyword: string, options: BrollSearchOptions): Promise<BrollClip[]>;
  /** One photo for the keyword, used when no video fits. Missing = no photo search. */
  searchPhotos?(keyword: string, options: Pick<BrollSearchOptions, "pick" | "prefer"> & { orientation?: Orientation }): Promise<BrollClip[]>;
}

export const BROLL_NOT_SET_UP = "B-roll search is not set up yet.";

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

type Catalogue = {
  clips: Record<string, { file: string; width: number; height: number; duration_s: number }>;
  keywords: Record<string, string[]>;
};

export const MOCK_BROLL_DIR = path.join(process.cwd(), "tests", "fixtures", "broll");

/** Local fixture clips (tests/fixtures/broll/catalogue.json). Never touches the network. */
export function mockBrollProvider(dir: string = MOCK_BROLL_DIR): BrollProvider {
  return {
    async search(keyword, options) {
      let catalogue: Catalogue;
      try {
        catalogue = JSON.parse(readFileSync(path.join(dir, "catalogue.json"), "utf8")) as Catalogue;
      } catch (error) {
        // No mock catalogue here (a deployed task has no tests/fixtures): same plain message.
        throw new PlainError(BROLL_NOT_SET_UP, { cause: error });
      }
      const usable = (ids: string[]) =>
        ids
          .map((id) => ({ id, clip: catalogue.clips[id] }))
          .filter(({ clip }) => clip && clip.height > clip.width && clip.duration_s >= options.minDuration_s);
      const wanted = keyword.trim().toLowerCase();
      const words = wanted.split(/\s+/);
      let ids = catalogue.keywords[wanted] ?? [];
      if (ids.length === 0) {
        // A catalogue keyword that is one of the search words ("WhatsApp chat" → "whatsapp").
        ids = Object.entries(catalogue.keywords)
          .filter(([key]) => key !== "default" && key.split(/\s+/).every((k) => words.includes(k)))
          .flatMap(([, list]) => list);
      }
      let found = usable([...new Set(ids)]);
      if (found.length === 0) found = usable(catalogue.keywords.default ?? []);
      return found.map(({ id, clip }) => ({
        id,
        keyword,
        file: path.join(dir, clip.file),
        width: clip.width,
        height: clip.height,
        duration_s: clip.duration_s,
        source: "mock" as const,
      }));
    },
  };
}

type PexelsVideo = {
  id: number;
  duration: number;
  width: number;
  height: number;
  url?: string;
  /** The preview picture of the clip (images.pexels.com). */
  image?: string;
  user?: { name?: string; url?: string };
  video_files?: { link?: string; file_type?: string; width?: number; height?: number; quality?: string }[];
};

/** Audit fixes 20-22: how much one Pexels search may download. */
export const PEXELS_LIMITS = {
  /** Clips downloaded per keyword (2 = a different clip for a second cut with the same keyword). */
  downloads_per_keyword: 2,
  /** Per clip. A 3-second portrait cut-in never needs more; a bigger file is skipped. */
  max_bytes: 40 * 1024 * 1024,
  /** Prefer files no wider than this (the output is 1080x1920). */
  target_width: 1080,
  /** Preview pictures looked at per question (the vision model takes at most 3). */
  pictures_per_search: 3,
  /** Questions per search: when none of the first 3 fits, the next 3 are looked at. */
  picture_rounds: 2,
  max_picture_bytes: 2 * 1024 * 1024,
} as const;

export type PexelsDeps = {
  fetch: typeof globalThis.fetch;
  download: (url: string) => Promise<Uint8Array>;
  /** A small preview picture, as the model sees it. */
  downloadImage: (url: string) => Promise<ClaudeImage>;
  apiKey: () => string | undefined;
  tmpRoot?: string;
};

type PexelsFile = NonNullable<PexelsVideo["video_files"]>[number];

/** The smallest portrait MP4 that is 720-1080 wide (sharp enough, not huge); else the one closest to 1080. */
export function choosePexelsFile(files: PexelsFile[], orientation: Orientation = "portrait"): { link: string; width?: number; height?: number } | null {
  const tall = orientation === "portrait";
  const portrait = files.filter((f) => f.file_type === "video/mp4" && f.link && (tall ? (f.height ?? 0) > (f.width ?? 0) : (f.width ?? 0) > (f.height ?? 0)));
  if (portrait.length === 0) return null;
  const fits = portrait
    .filter((f) => (f.width ?? 0) >= 720 && (f.width ?? 0) <= PEXELS_LIMITS.target_width)
    .sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const closest = [...portrait].sort(
    (a, b) => Math.abs((a.width ?? 0) - PEXELS_LIMITS.target_width) - Math.abs((b.width ?? 0) - PEXELS_LIMITS.target_width),
  );
  const best = fits[0] ?? closest[0];
  return { link: best.link!, width: best.width, height: best.height };
}

/**
 * What an offer looks like on the automatic B-roll pick (plain data, saved in broll_reviews): its
 * preview picture, a small file to play, and the file the editor downloads if it is chosen.
 */
export type StockCard = {
  id: string;
  kind: "video" | "photo";
  provider: "Pexels" | "Pixabay";
  /** Preview picture (shown to the admin only while choosing). */
  thumb: string;
  /** A small MP4 to watch while choosing (videos), else null. */
  play: string | null;
  /** The file the editor downloads. */
  file: string;
  width: number;
  height: number;
  duration_s: number;
  credit: BrollCredit;
};

/** One stock clip or photo a source offers, before anything is downloaded. */
export type StockCandidate = {
  id: string;
  /** Plain data for the the B-roll pick page (the real sources fill it). */
  card?: StockCard;
  /** Its preview picture, for the picture check. null = the source gave none. */
  preview: (() => Promise<ClaudeImage>) | null;
  /** Downloads it into `dir`. null = it could not be had (too big, gone). */
  get: (dir: string) => Promise<BrollClip | null>;
};

export type StockSource = {
  candidates(keyword: string, minDuration_s: number, kind: "video" | "photo", orientation?: Orientation): Promise<StockCandidate[]>;
};

/**
 * The candidates that fit, best first. Up to picture_rounds questions of 3 pictures each, then the
 * two round winners are compared. If the check cannot be made (no pictures, or the model fails
 * twice), NO clip is used: an unchecked search once put a religious gathering on a "design
 * conference" line.
 */
export async function lookFirst<T extends Pick<StockCandidate, "preview">>(
  candidates: T[],
  pick: NonNullable<BrollSearchOptions["pick"]>,
): Promise<T[]> {
  /** The pictures that fit, best first; null when the model could not answer. */
  const ask = async (shown: T[], images: ClaudeImage[]): Promise<T[] | null> => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return (await pick.choose(images)).flatMap((n) => (shown[n - 1] ? [shown[n - 1]!] : []));
      } catch (error) {
        console.warn(`[broll] picture check failed (try ${attempt}): ${error instanceof Error ? error.message.slice(0, 160) : "failed"}`);
      }
    }
    return null;
  };

  let next = 0;
  const rounds: { fits: T[]; image: ClaudeImage | null }[] = [];
  for (let round = 0; round < PEXELS_LIMITS.picture_rounds && next < candidates.length; round++) {
    const shown: T[] = [];
    const images: ClaudeImage[] = [];
    while (next < candidates.length && shown.length < PEXELS_LIMITS.pictures_per_search) {
      const candidate = candidates[next++]!;
      if (!candidate.preview) continue;
      try {
        images.push(await candidate.preview());
        shown.push(candidate);
      } catch (error) {
        console.warn(`[broll] no preview picture: ${error instanceof Error ? error.message.slice(0, 120) : "failed"}`);
      }
    }
    if (shown.length === 0) break;
    const fits = await ask(shown, images);
    if (fits === null) break;
    if (fits.length > 0) rounds.push({ fits, image: images[shown.indexOf(fits[0]!)]! });
  }
  const all = rounds.flatMap((r) => r.fits);
  if (rounds.length < 2) return all;
  const winners = rounds.map((r) => r.fits[0]!);
  const best = (await ask(winners, rounds.map((r) => r.image!)))?.[0];
  return best ? [best, ...all.filter((c) => c !== best)] : all;
}

/** Every source's offers, taking turns, so the first questions show both. */
export function takingTurns<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]!);
  return out;
}

/**
 * One provider over one or more stock sources: asks them all, lets the picture check choose among
 * their offers together, downloads the best (2 videos or 1 photo), once per keyword per job.
 */
export function stockProvider(sources: StockSource[], tmpRoot?: string): BrollProvider {
  const cache = new Map<string, Promise<BrollClip[]>>();

  async function find(
    keyword: string,
    minDuration_s: number,
    kind: "video" | "photo",
    orientation: Orientation,
    pick: BrollSearchOptions["pick"],
    prefer?: string,
  ): Promise<BrollClip[]> {
    const answers = await Promise.allSettled(sources.map((source) => source.candidates(keyword, minDuration_s, kind, orientation)));
    const lists = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
    const failed = answers.find((a) => a.status === "rejected");
    if (failed) {
      // One source down is fine; all down is an error with its plain message.
      if (lists.length === 0) throw failed.reason;
      console.warn(`[broll] a stock source failed: ${failed.reason instanceof Error ? failed.reason.message.slice(0, 120) : "failed"}`);
    }
    const offered = takingTurns(lists);
    // The same clip as last time needs no second look.
    const same = prefer ? offered.find((c) => c.id === prefer) : undefined;
    const ordered = same ? [same] : pick ? await lookFirst(offered, pick) : offered;
    if (ordered.length === 0) return [];
    const dir = await mkdtemp(path.join(tmpRoot ?? os.tmpdir(), "stock-"));
    const clips: BrollClip[] = [];
    const limit = kind === "photo" ? 1 : PEXELS_LIMITS.downloads_per_keyword;
    for (const candidate of ordered) {
      if (clips.length >= limit) break;
      try {
        const clip = await candidate.get(dir);
        if (!clip) continue;
        clips.push({
          ...clip,
          cleanup: async () => {
            await rm(clip.file, { force: true });
            // The folder goes once its last file is gone (rmdir fails while it still has files).
            await rmdir(dir).catch(() => null);
          },
        });
      } catch (error) {
        console.warn(`[broll] skipped ${candidate.id}: ${error instanceof Error ? error.message.slice(0, 120) : "download failed"}`);
      }
    }
    if (clips.length === 0) await rm(dir, { recursive: true, force: true });
    return clips;
  }

  const once = (key: string, work: () => Promise<BrollClip[]>) => {
    let found = cache.get(key);
    if (!found) {
      found = work();
      // A failed search may be tried again by a later cut.
      found.catch(() => cache.delete(key));
      cache.set(key, found);
    }
    return found;
  };

  return {
    search: (keyword, options) =>
      once(`v|${keyword.trim().toLowerCase()}|${options.orientation}|${options.minDuration_s}|${options.pick?.context ?? ""}|${options.prefer ?? ""}`, () =>
        find(keyword, options.minDuration_s, "video", options.orientation, options.pick, options.prefer),
      ),
    searchPhotos: (keyword, options) =>
      once(`p|${keyword.trim().toLowerCase()}|${options.orientation ?? "portrait"}|${options.pick?.context ?? ""}|${options.prefer ?? ""}`, () =>
        find(keyword, 0, "photo", options.orientation ?? "portrait", options.pick, options.prefer),
      ),
  };
}

/**
 * Pexels: portrait MP4s (and portrait photos). Audit fixes: at most 2 downloads per keyword,
 * 40 MB per clip (a bigger or failed one is skipped), every downloaded file has a cleanup
 * (edit-flow runs them all, used or not), and every clip carries its Pexels credit.
 */
export function pexelsSource(overrides: Partial<PexelsDeps> = {}): StockSource {
  const deps: PexelsDeps = {
    fetch: (...args) => globalThis.fetch(...args),
    download: async (link) =>
      (
        await safeDownload(link, {
          resolve: systemResolver,
          allowedHosts: [".pexels.com"],
          maxBytes: PEXELS_LIMITS.max_bytes,
          maxRedirects: 3,
          timeoutMs: 120_000,
        })
      ).bytes,
    downloadImage: async (link) => {
      const got = await safeDownload(link, {
        resolve: systemResolver,
        allowedHosts: [".pexels.com"],
        maxBytes: PEXELS_LIMITS.max_picture_bytes * 4,
        maxRedirects: 3,
        timeoutMs: 30_000,
        kind: "image",
      });
      if (got.contentType !== "image/jpeg" && got.contentType !== "image/png") throw new Error(`unsupported picture type ${got.contentType}`);
      return { mediaType: got.contentType, data: Buffer.from(got.bytes).toString("base64") };
    },
    apiKey: () => readEnv("PEXELS_API_KEY"),
    ...overrides,
  };

  /** A small copy of a preview picture: enough to judge, quick to send. */
  const small = (link: string, orientation: Orientation) => {
    const url = new URL(link);
    url.searchParams.set("auto", "compress");
    url.searchParams.set("fit", "crop");
    url.searchParams.set("w", orientation === "portrait" ? "270" : "480");
    url.searchParams.set("h", orientation === "portrait" ? "480" : "270");
    return deps.downloadImage(url.href);
  };

  async function ask<T>(url: URL, apiKey: string): Promise<T> {
    let response: Response;
    try {
      response = await deps.fetch(url, { headers: { Authorization: apiKey }, signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      throw new PlainError("Pexels could not be reached. Try the edit again.", { cause: error });
    }
    if (!response.ok) {
      console.error(`[broll] Pexels returned HTTP ${response.status}`);
      throw new PlainError(`Pexels search failed (${response.status}). Check the API key or rate limit.`);
    }
    return (await response.json()) as T;
  }

  async function videos(keyword: string, minDuration_s: number, apiKey: string, orientation: Orientation): Promise<StockCandidate[]> {
    const url = new URL("https://api.pexels.com/videos/search");
    url.searchParams.set("query", keyword);
    url.searchParams.set("orientation", orientation);
    url.searchParams.set("per_page", "12");
    const payload = await ask<{ videos?: PexelsVideo[] }>(url, apiKey);
    return (payload.videos ?? [])
      .filter((video) => (orientation === "portrait" ? video.height > video.width : video.width > video.height) && video.duration >= minDuration_s)
      .flatMap((video) => {
        const file = choosePexelsFile(video.video_files ?? [], orientation);
        if (!file) return [];
        // The smallest MP4 to watch while choosing.
        const watch = [...(video.video_files ?? [])]
          .filter((f) => f.file_type === "video/mp4" && f.link)
          .sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0];
        const credit: BrollCredit = {
          provider: "Pexels",
          video_url: video.url ?? `https://www.pexels.com/video/${video.id}/`,
          author: video.user?.name ?? null,
          author_url: video.user?.url ?? null,
        };
        return [
          {
            id: `pexels:${video.id}`,
            ...(video.image
              ? {
                  card: {
                    id: `pexels:${video.id}`,
                    kind: "video" as const,
                    provider: "Pexels" as const,
                    thumb: video.image,
                    play: watch?.link ?? null,
                    file: file.link,
                    width: file.width ?? video.width,
                    height: file.height ?? video.height,
                    duration_s: video.duration,
                    credit,
                  },
                }
              : {}),
            preview: video.image ? () => small(video.image!, orientation) : null,
            get: async (dir: string): Promise<BrollClip> => {
              const bytes = await deps.download(file.link);
              const filePath = path.join(dir, `pexels-${video.id}-${randomUUID()}.mp4`);
              await writeFile(filePath, bytes);
              return {
                id: `pexels:${video.id}`,
                keyword,
                file: filePath,
                width: file.width ?? video.width,
                height: file.height ?? video.height,
                duration_s: video.duration,
                source: "pexels",
                credit: {
                  provider: "Pexels",
                  video_url: video.url ?? `https://www.pexels.com/video/${video.id}/`,
                  author: video.user?.name ?? null,
                  author_url: video.user?.url ?? null,
                },
              };
            },
          },
        ];
      });
  }

  /** Photos (api.pexels.com/v1/search; src.portrait is an 800x1200 crop, large2x keeps the shape). */
  async function photos(keyword: string, apiKey: string, orientation: Orientation): Promise<StockCandidate[]> {
    const url = new URL("https://api.pexels.com/v1/search");
    url.searchParams.set("query", keyword);
    url.searchParams.set("orientation", orientation);
    url.searchParams.set("per_page", "6");
    type Photo = { id: number; width: number; height: number; url?: string; photographer?: string; photographer_url?: string; src?: { portrait?: string; medium?: string; large2x?: string; landscape?: string } };
    const full = (src: Photo["src"]) => (orientation === "portrait" ? src?.portrait : (src?.large2x ?? src?.landscape));
    const payload = await ask<{ photos?: Photo[] }>(url, apiKey);
    return (payload.photos ?? [])
      .filter((photo) => full(photo.src))
      .map((photo) => ({
        id: `pexels:photo-${photo.id}`,
        card: {
          id: `pexels:photo-${photo.id}`,
          kind: "photo" as const,
          provider: "Pexels" as const,
          thumb: photo.src?.medium ?? full(photo.src)!,
          play: null,
          file: full(photo.src)!,
          width: photo.width,
          height: photo.height,
          duration_s: 0,
          credit: { provider: "Pexels" as const, video_url: photo.url ?? "https://www.pexels.com/", author: photo.photographer ?? null, author_url: photo.photographer_url ?? null },
        },
        preview: () => deps.downloadImage(photo.src!.medium ?? full(photo.src)!),
        get: async (dir: string): Promise<BrollClip> => {
          const image = await deps.downloadImage(full(photo.src)!);
          const filePath = path.join(dir, `pexels-photo-${photo.id}-${randomUUID()}.${image.mediaType === "image/png" ? "png" : "jpg"}`);
          await writeFile(filePath, Buffer.from(image.data, "base64"));
          return {
            id: `pexels:photo-${photo.id}`,
            keyword,
            file: filePath,
            width: photo.width,
            height: photo.height,
            duration_s: 0,
            source: "pexels",
            still: true,
            credit: { provider: "Pexels", video_url: photo.url ?? "https://www.pexels.com/", author: photo.photographer ?? null, author_url: photo.photographer_url ?? null },
          };
        },
      }));
  }

  return {
    async candidates(keyword, minDuration_s, kind, orientation = "portrait") {
      const apiKey = deps.apiKey();
      if (!apiKey) {
        if (kind === "photo") return [];
        throw new PlainError(BROLL_NOT_SET_UP);
      }
      return kind === "video" ? videos(keyword, minDuration_s, apiKey, orientation) : photos(keyword, apiKey, orientation);
    },
  };
}

/** Pexels alone (tests, and when there is no Pixabay key). */
export function pexelsBrollProvider(overrides: Partial<PexelsDeps> = {}): BrollProvider {
  return stockProvider([pexelsSource(overrides)], overrides.tmpRoot);
}

/** The mock unless MOCK_PEXELS is exactly "false"; real mode asks Pixabay (when it has a key) and Pexels together. */
export function getBrollProvider(): BrollProvider {
  if (isMockPexels()) {
    assertMockAllowed("MOCK_PEXELS");
    return mockBrollProvider();
  }
  return stockProvider(readEnv("PIXABAY_API_KEY") ? [pixabaySource(), pexelsSource()] : [pexelsSource()]);
}

// ---------------------------------------------------------------------------
// Planner (pure)
// ---------------------------------------------------------------------------

export type BrollMoment = { at_words: string; keyword: string };
export type PlannedCut = { start_s: number; duration_s: number; keyword: string; at_words: string | null };
export type SkipReason = "not_found" | "protected" | "no_room" | "coverage" | "max_cuts" | "overlap";
export type BrollPlan = {
  /** In time order. */
  cuts: PlannedCut[];
  skipped: { at_words: string; why: SkipReason }[];
  /** null when the hook or CTA could not be found: then nothing is cut in. */
  protected: { hook_end_s: number; cta_start_s: number } | null;
  coverage_s: number;
  max_coverage_s: number;
};
export type PlanBrollInput = {
  /** The aligned caption words (lib/captions.ts alignWords): display text with speech-to-text timings. */
  words: TimedWord[];
  /** script.edit_plan.broll_moments. */
  moments: BrollMoment[];
  /** script.broll_keywords: used only to add cuts when fewer than BROLL.min_cuts moments fit. */
  keywords?: string[];
  format: "talking" | "story";
  durationS: number;
  /** script.hook and script.cta (display_text = hook + body + cta). */
  hook: string;
  cta: string;
};

const ms = (s: number) => Math.round(s * 1000) / 1000;
const EPS = 1e-9;

const phrase = (text: string) => text.split(/\s+/).map(normalizeToken).filter(Boolean);

/** Start indexes (into `words`) of every place the phrase's tokens appear in a row. */
export function findPhrase(words: TimedWord[], text: string): { first: number; last: number }[] {
  const want = phrase(text);
  if (want.length === 0) return [];
  // Words whose normal form is empty (punctuation only) are skipped.
  const tokens = words.map((w, i) => ({ t: normalizeToken(w.text), i })).filter((x) => x.t !== "");
  const hits: { first: number; last: number }[] = [];
  for (let k = 0; k + want.length <= tokens.length; k += 1) {
    if (want.every((w, j) => tokens[k + j].t === w)) hits.push({ first: tokens[k].i, last: tokens[k + want.length - 1].i });
  }
  return hits;
}

export function planBroll(input: PlanBrollInput): BrollPlan {
  const maxCoverage = ms(BROLL.max_coverage[input.format] * input.durationS);
  const plan: BrollPlan = { cuts: [], skipped: [], protected: null, coverage_s: 0, max_coverage_s: maxCoverage };
  const { words } = input;

  const hook = findPhrase(words, input.hook)[0];
  const cta = findPhrase(words, input.cta).at(-1);
  const hookEnd = hook ? words[hook.last].end_s : NaN;
  const ctaStart = cta ? words[cta.first].start_s : NaN;
  if (!hook || !cta || !(hookEnd < ctaStart)) {
    // Can't tell where the face must stay: keep it on screen the whole time.
    plan.skipped = input.moments.map((m) => ({ at_words: m.at_words, why: "protected" }));
    return plan;
  }
  plan.protected = { hook_end_s: hookEnd, cta_start_s: ctaStart };
  const windowEnd = Math.min(ctaStart, input.durationS);
  const used = () => plan.cuts.reduce((sum, c) => sum + c.duration_s, 0);

  // 1. Each moment → its first occurrence between the hook and the CTA.
  const candidates: { start: number; moment: BrollMoment }[] = [];
  for (const moment of input.moments) {
    const hits = findPhrase(words, moment.at_words);
    const inside = hits.find((h) => words[h.first].start_s >= hookEnd - EPS && words[h.first].start_s < ctaStart);
    if (inside) candidates.push({ start: words[inside.first].start_s, moment });
    else plan.skipped.push({ at_words: moment.at_words, why: hits.length > 0 ? "protected" : "not_found" });
  }
  candidates.sort((a, b) => a.start - b.start);

  // 2. Place them in time order.
  for (const { start, moment } of candidates) {
    const skip = (why: SkipReason) => plan.skipped.push({ at_words: moment.at_words, why });
    if (plan.cuts.length >= BROLL.max_cuts) {
      skip("max_cuts");
      continue;
    }
    const prev = plan.cuts.at(-1);
    // Shorten the previous cut so the face shows again before this one, if it stays long enough.
    let prevDuration = prev?.duration_s ?? 0;
    if (prev && start < prev.start_s + prev.duration_s + BROLL.min_gap_s - EPS) {
      prevDuration = ms(start - BROLL.min_gap_s - prev.start_s);
      if (prevDuration < BROLL.min_cut_s - EPS) {
        skip("overlap");
        continue;
      }
    }
    const room = windowEnd - start;
    const left = maxCoverage - (used() - (prev?.duration_s ?? 0) + prevDuration);
    const duration = ms(Math.min(BROLL.target_cut_s, BROLL.max_cut_s, room, left));
    if (duration < BROLL.min_cut_s - EPS) {
      skip(room < BROLL.min_cut_s - EPS ? "no_room" : "coverage");
      continue; // the previous cut keeps its full length
    }
    if (prev) prev.duration_s = prevDuration;
    plan.cuts.push({ start_s: ms(start), duration_s: duration, keyword: moment.keyword, at_words: moment.at_words });
  }

  // 3. Fewer than BROLL.min_cuts: add cuts in the biggest free gaps, searched with unused broll_keywords.
  const spare = (input.keywords ?? []).filter((k) => !plan.cuts.some((c) => c.keyword === k));
  while (plan.cuts.length < BROLL.min_cuts && spare.length > 0) {
    let best: { start: number; end: number } | null = null;
    let from = hookEnd;
    for (const c of [...plan.cuts, null]) {
      const end = c ? c.start_s - BROLL.min_gap_s : windowEnd;
      if (!best || end - from > best.end - best.start) best = { start: from, end };
      if (c) from = c.start_s + c.duration_s + BROLL.min_gap_s;
    }
    const duration = ms(Math.min(BROLL.target_cut_s, BROLL.max_cut_s, best!.end - best!.start, maxCoverage - used()));
    if (duration < BROLL.min_cut_s - EPS) break;
    plan.cuts.push({ start_s: ms(best!.start), duration_s: duration, keyword: spare.shift()!, at_words: null });
    plan.cuts.sort((a, b) => a.start_s - b.start_s);
  }

  plan.coverage_s = ms(used());
  return plan;
}
