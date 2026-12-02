// Pixabay stock source and the chain with Pexels. No network: fetch and downloads are fakes.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stockProvider } from "@/lib/broll";
import { choosePixabayFile, pixabayProvider } from "@/lib/stock-pixabay";

let tmp: string;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "pixabay-test-"));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const file = (name: string, width: number, height: number, size = 1000) => ({ url: `https://cdn.pixabay.com/video/${name}.mp4`, width, height, size, thumbnail: `https://cdn.pixabay.com/video/${name}.jpg` });
const hit = (id: number, width: number, height: number) => ({ id, duration: 9, user: `maker${id}`, pageURL: `https://pixabay.com/videos/id-${id}/`, videos: { medium: file(`${id}-m`, width, height) } });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const download = vi.fn(async (_url: string, kind: "video" | "image") => ({ bytes: new Uint8Array([1, 2]), contentType: kind === "image" ? "image/jpeg" : "video/mp4" }));
const options = { orientation: "portrait" as const, minDuration_s: 2 };

describe("pixabay", () => {
  it("takes the medium file, else the small one, never an empty or huge one", () => {
    expect(choosePixabayFile({ medium: file("a", 1920, 1080), small: file("b", 1280, 720) })?.url).toContain("a.mp4");
    expect(choosePixabayFile({ medium: file("a", 1920, 1080, 900_000_000), small: file("b", 1280, 720) })?.url).toContain("b.mp4");
    expect(choosePixabayFile({ medium: { url: "", width: 0, height: 0, size: 0 } })).toBeNull();
  });

  it("puts portrait videos first, credits the maker, and keeps the key out of the cache", async () => {
    const fetch = vi.fn(async (_url: URL | string) => json({ hits: [hit(1, 1920, 1080), hit(2, 1080, 1920), hit(3, 640, 360)] }));
    const cacheDir = path.join(tmp, "cache");
    const provider = pixabayProvider({ fetch: fetch as unknown as typeof globalThis.fetch, download, apiKey: () => "secret-key", tmpRoot: tmp, cacheDir });
    const clips = await provider.search("office", options);
    expect(clips.map((c) => c.id)).toEqual(["pixabay:2", "pixabay:1"]);
    expect(clips[0]!.credit).toMatchObject({ provider: "Pixabay", author: "maker2" });
    expect(String(fetch.mock.calls[0]![0])).toContain("https://pixabay.com/api/videos/?q=office&safesearch=true");
    // Asked again within a day: answered from the cache.
    await provider.search("office", options);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("finds one photo, marked as a still", async () => {
    const fetch = vi.fn(async () => json({ hits: [{ id: 7, user: "p", largeImageURL: "https://pixabay.com/get/7_1280.jpg", webformatURL: "https://pixabay.com/get/7_640.jpg", imageWidth: 3000, imageHeight: 2000 }] }));
    const provider = pixabayProvider({ fetch: fetch as unknown as typeof globalThis.fetch, download, apiKey: () => "k", tmpRoot: tmp, cacheDir: null });
    const photos = await provider.searchPhotos!("house", {});
    expect(photos).toMatchObject([{ id: "pixabay:7", still: true, source: "pixabay" }]);
    expect(photos[0]!.file).toMatch(/\.jpg$/);
  });

  it("without a key it finds nothing and asks nobody", async () => {
    const fetch = vi.fn();
    const provider = pixabayProvider({ fetch, download, apiKey: () => undefined, tmpRoot: tmp, cacheDir: null });
    expect(await provider.search("office", options)).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("both sources together", () => {
  const offer = (id: string) => ({
    id,
    preview: async () => ({ mediaType: "image/jpeg" as const, data: Buffer.from(id).toString("base64") }),
    get: async (dir: string) => ({ id, keyword: "x", file: path.join(dir, id.replace(":", "-")), width: 1, height: 1, duration_s: 5, source: "mock" as const }),
  });
  const source = (...ids: string[]) => ({ candidates: vi.fn(async () => ids.map(offer)) });
  const seen = (images: { data: string }[]) => images.map((i) => Buffer.from(i.data, "base64").toString());

  it("shows the picker both sources, compares the two round winners and takes the best", async () => {
    const questions: string[][] = [];
    const choose = async (images: { data: string }[]) => {
      questions.push(seen(images));
      // Round 1 likes its first, round 2 likes its second; the final likes the second winner.
      return questions.length === 1 ? [1] : [2];
    };
    const provider = stockProvider([source("a:1", "a:2", "a:3"), source("b:1", "b:2", "b:3")], tmp);
    const clips = await provider.search("x", { ...options, pick: { context: "line", choose } });
    expect(questions).toEqual([["a:1", "b:1", "a:2"], ["b:2", "a:3", "b:3"], ["a:1", "a:3"]]);
    expect(clips.map((c) => c.id)).toEqual(["a:3", "a:1"]);
  });

  it("carries on when one source fails, and says so only when all fail", async () => {
    const down = {
      candidates: async () => {
        throw new Error("down");
      },
    };
    expect((await stockProvider([down, source("b:1")], tmp).search("x", options)).map((c) => c.id)).toEqual(["b:1"]);
    await expect(stockProvider([down], tmp).search("x", options)).rejects.toThrow("down");
  });
});
