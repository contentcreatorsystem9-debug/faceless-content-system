import { copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { MOCK_BROLL_DIR, pexelsSource, takingTurns, type BrollClip, type Orientation, type StockCard, type StockSource } from "@/lib/broll";
import { assertMockAllowed, isMockPexels, readEnv } from "@/lib/config";
import { PEXELS_LIMITS } from "@/lib/broll";
import { safeDownload, systemResolver } from "@/lib/safe-download";
import { pixabaySource } from "@/lib/stock-pixabay";
import type { ClaudeImage } from "@/lib/claude";

// Template B-roll: stock OFFERS as plain cards (preview picture, small file to watch, the file to
// download). Searching downloads nothing: only the free Pexels / Pixabay search APIs. The AI picks
// one per part from the preview pictures (lib/broll-review.ts autoPicks; owner, 11 Dec 2026: no
// person picks any more). The chosen card is downloaded by the editor (downloadCard), through the
// same safe downloader as every stock file.

/** How many offers per part are searched. */
export const CARD_LIMITS = { videos: 6, photos: 4 } as const;

export type CardSearch = (keyword: string, kind: "video" | "photo") => Promise<StockCard[]>;

/** Mock cards (MOCK_PEXELS): the fixture clips, never the network. */
async function mockCards(keyword: string, kind: "video" | "photo"): Promise<StockCard[]> {
  if (kind === "photo") return [];
  const catalogue = JSON.parse(await readFile(path.join(MOCK_BROLL_DIR, "catalogue.json"), "utf8")) as {
    clips: Record<string, { width: number; height: number; duration_s: number }>;
    keywords: Record<string, string[]>;
  };
  const wanted = keyword.trim().toLowerCase();
  const ids = [...new Set([...(catalogue.keywords[wanted] ?? []), ...(catalogue.keywords.default ?? [])])].filter((id) => catalogue.clips[id]);
  return ids.slice(0, CARD_LIMITS.videos).map((id) => {
    const clip = catalogue.clips[id]!;
    return {
      id: `mock:${id}`,
      kind: "video" as const,
      provider: "Pexels" as const,
      thumb: "",
      play: null,
      file: `mock:${id}`,
      width: clip.width,
      height: clip.height,
      duration_s: clip.duration_s,
      credit: { provider: "Pexels" as const, video_url: "https://www.pexels.com/", author: "Sample clip", author_url: null },
    };
  });
}

/** Asks every source; offers take turns; only offers with a card (a preview) are kept. */
export function cardSearch(sources: StockSource[]): CardSearch {
  return async (keyword, kind) => {
    const orientation: Orientation = "landscape";
    const answers = await Promise.allSettled(sources.map((s) => s.candidates(keyword, 2, kind, orientation)));
    const lists = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
    if (lists.length === 0 && answers[0]?.status === "rejected") throw answers[0].reason;
    const cards = takingTurns(lists).flatMap((c) => (c.card ? [c.card] : []));
    return cards.slice(0, kind === "video" ? CARD_LIMITS.videos : CARD_LIMITS.photos);
  };
}

/** The mock unless MOCK_PEXELS is exactly "false"; real mode asks Pixabay (when it has a key) and Pexels. */
export function getCardSearch(): CardSearch {
  if (isMockPexels()) {
    assertMockAllowed("MOCK_PEXELS");
    return mockCards;
  }
  return cardSearch(readEnv("PIXABAY_API_KEY") ? [pixabaySource(), pexelsSource()] : [pexelsSource()]);
}

const HOSTS: Record<StockCard["provider"], string[]> = {
  Pexels: [".pexels.com"],
  Pixabay: ["cdn.pixabay.com", "pixabay.com"],
};

export type CardDownload = (card: StockCard, dir: string) => Promise<BrollClip>;

/** Downloads the chosen card into `dir` (the edit's work folder, removed after the edit). */
export const downloadCard: CardDownload = async (card, dir) => {
  const still = card.kind === "photo";
  if (card.file.startsWith("mock:")) {
    const id = card.file.slice("mock:".length);
    const catalogue = JSON.parse(await readFile(path.join(MOCK_BROLL_DIR, "catalogue.json"), "utf8")) as { clips: Record<string, { file: string }> };
    const clip = catalogue.clips[id];
    if (!clip) throw new Error(`no sample clip ${id}`);
    const file = path.join(dir, `card-${randomUUID()}.mp4`);
    await copyFile(path.join(MOCK_BROLL_DIR, clip.file), file);
    return { id: card.id, keyword: id, file, width: card.width, height: card.height, duration_s: card.duration_s, source: "mock" };
  }
  const got = await safeDownload(card.file, {
    resolve: systemResolver,
    allowedHosts: HOSTS[card.provider],
    maxBytes: still ? 8 * 1024 * 1024 : PEXELS_LIMITS.max_bytes,
    maxRedirects: 3,
    timeoutMs: 120_000,
    kind: still ? "image" : "video",
  });
  const ext = still ? (got.contentType === "image/png" ? "png" : "jpg") : "mp4";
  const file = path.join(dir, `card-${randomUUID()}.${ext}`);
  await writeFile(file, got.bytes);
  return {
    id: card.id,
    keyword: card.id,
    file,
    width: card.width,
    height: card.height,
    duration_s: card.duration_s,
    source: card.provider === "Pexels" ? "pexels" : "pixabay",
    ...(still ? { still: true } : {}),
    credit: card.credit,
  };
};

/** A small copy of an offer's preview picture, for the AI picture check (lib/broll-review.ts autoPicks). */
export async function loadCardPreview(card: StockCard): Promise<ClaudeImage> {
  const url = new URL(card.thumb);
  if (card.provider === "Pexels") {
    url.searchParams.set("auto", "compress");
    url.searchParams.set("w", "480");
  }
  const got = await safeDownload(url.href, {
    resolve: systemResolver,
    allowedHosts: HOSTS[card.provider],
    maxBytes: 4 * 1024 * 1024,
    maxRedirects: 3,
    timeoutMs: 30_000,
    kind: "image",
  });
  if (got.contentType !== "image/jpeg" && got.contentType !== "image/png") throw new Error(`unsupported picture type ${got.contentType}`);
  return { mediaType: got.contentType, data: Buffer.from(got.bytes).toString("base64") };
}
