// Audit fixes 16, 19-22, 24, 26 (twin retry, Groq audio, Pexels, email retry, mock in production).
import { existsSync } from "node:fs";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choosePexelsFile, getBrollProvider, pexelsBrollProvider, PEXELS_LIMITS } from "@/lib/broll";
import { runClaudeTask } from "@/lib/claude";
import { assertMockAllowed, MockInProductionError, mocksOnInProduction } from "@/lib/config";
import { createHeygenClient, heygen } from "@/lib/heygen";
import { MUSIC_NOT_SET_UP } from "@/lib/music";
import { pickMusicBed, pickName, storageMusicBed, type MusicStore } from "@/lib/music-store";
import { PlainError } from "@/lib/plain-error";
import { audioExtractArgs, createGroqSttProvider, getSttProvider, GROQ_STT_MAX_BYTES } from "@/lib/stt";
import { createTwin, TWIN_TASK_KEY_TTL } from "@/lib/twin";
import { BRAND_ID, memoryClipStorage, memoryConsentStore } from "@/tests/helpers/consent-memory";
import { memorySpendStore } from "@/tests/helpers/spend-memory";

let tmp: string;
beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "provider-fixes-"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("16. create-twin can be retried after a run failed for good", () => {
  it("the task key only blocks a double click (10 minutes), not every later retry", () => {
    expect(TWIN_TASK_KEY_TTL).toBe("10m");
  });
});

describe("19. Groq speech-to-text sends a small audio file, with retries", () => {
  const groqAnswer = { language: "en", duration: 1.2, words: [{ word: " Hello", start: 0, end: 0.5 }, { word: "world", start: 0.6, end: 1.2 }] };
  const extractAudio = vi.fn(async (_input: string, output: string) => {
    await writeFile(output, Buffer.alloc(2048));
  });

  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "gsk_test_not_real");
    vi.stubEnv("STT_API_KEY", "");
    extractAudio.mockClear();
  });

  it("the ffmpeg command keeps only the sound: mono 16 kHz FLAC, no video", () => {
    expect(audioExtractArgs("in.mp4", "out.flac")).toEqual(
      expect.arrayContaining(["-vn", "-ac", "1", "-ar", "16000", "-c:a", "flac", "out.flac"]),
    );
  });

  it("uploads audio.flac (not the video), returns word timings, and leaves no temp files", async () => {
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const file = (init?.body as FormData).get("file") as File;
      expect(file.name).toBe("audio.flac");
      expect(file.type).toBe("audio/flac");
      return json(groqAnswer);
    });
    const stt = createGroqSttProvider({ fetch: fetch as unknown as typeof globalThis.fetch, extractAudio, sleep: async () => {}, tmpRoot: tmp });
    const transcript = await stt.transcribe({ audioPath: "raw.mp4", language: "en" });
    expect(extractAudio).toHaveBeenCalledWith("raw.mp4", expect.stringMatching(/audio\.flac$/));
    expect(transcript.words.map((w) => w.text)).toEqual(["Hello", "world"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await readdir(tmp)).toEqual([]);
  });

  it("a 503 and a network error are retried; the third try succeeds", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ error: "busy" }, 503))
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce(json(groqAnswer));
    const sleep = vi.fn(async () => {});
    const stt = createGroqSttProvider({ fetch, extractAudio, sleep, tmpRoot: tmp });
    await expect(stt.transcribe({ audioPath: "raw.mp4" })).resolves.toMatchObject({ language: "en" });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("429 waits for Retry-After (at most 30 s)", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({}, 429, { "retry-after": "120" })).mockResolvedValueOnce(json(groqAnswer));
    const sleep = vi.fn(async () => {});
    await createGroqSttProvider({ fetch, extractAudio, sleep, tmpRoot: tmp }).transcribe({ audioPath: "raw.mp4" });
    expect(sleep).toHaveBeenCalledWith(30_000);
  });

  it("a 400 (our mistake) is not retried; the error is plain and has no key", async () => {
    const fetch = vi.fn().mockResolvedValue(json({ error: "bad" }, 400));
    const stt = createGroqSttProvider({ fetch, extractAudio, sleep: async () => {}, tmpRoot: tmp });
    const error = await stt.transcribe({ audioPath: "raw.mp4" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PlainError);
    expect((error as Error).message).toMatch(/Groq STT failed \(400\)/);
    expect((error as Error).message).not.toContain("gsk_");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("audio over the Groq limit is refused before any upload", async () => {
    const big = vi.fn(async (_input: string, output: string) => {
      await writeFile(output, Buffer.alloc(GROQ_STT_MAX_BYTES + 1));
    });
    const fetch = vi.fn();
    await expect(createGroqSttProvider({ fetch, extractAudio: big, sleep: async () => {}, tmpRoot: tmp }).transcribe({ audioPath: "raw.mp4" })).rejects.toThrow(/too long/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("20-22. Pexels: few downloads, every file cleaned up, credit kept", () => {
  const video = (id: number, width = 1080) => ({
    id,
    duration: 8,
    width,
    height: 1920,
    url: `https://www.pexels.com/video/clip-${id}/`,
    user: { name: `Author ${id}`, url: `https://www.pexels.com/@a${id}` },
    video_files: [
      { link: `https://videos.pexels.com/${id}-uhd.mp4`, file_type: "video/mp4", width: 2160, height: 3840 },
      { link: `https://videos.pexels.com/${id}-hd.mp4`, file_type: "video/mp4", width: 1080, height: 1920 },
      { link: `https://videos.pexels.com/${id}-sd.mp4`, file_type: "video/mp4", width: 720, height: 1280 },
    ],
  });

  it("picks a 720-1080 wide portrait file, never the 4K one", () => {
    expect(choosePexelsFile(video(1).video_files)?.link).toBe("https://videos.pexels.com/1-sd.mp4");
    expect(choosePexelsFile([{ link: "https://videos.pexels.com/x.mp4", file_type: "video/mp4", width: 2160, height: 3840 }])?.link).toBe(
      "https://videos.pexels.com/x.mp4",
    );
    expect(choosePexelsFile([{ link: "https://videos.pexels.com/l.mp4", file_type: "video/mp4", width: 1920, height: 1080 }])).toBeNull();
  });

  it("looks at the preview pictures first: only the ones that fit are downloaded, best first", async () => {
    const videos = [1, 2, 3, 4].map((id) => ({ ...video(id), image: `https://images.pexels.com/${id}.jpg` }));
    const fetch = vi.fn(async () => json({ videos }));
    const download = vi.fn(async () => new Uint8Array([1]));
    const downloadImage = vi.fn(async () => ({ mediaType: "image/jpeg" as const, data: "AA==" }));
    const provider = pexelsBrollProvider({ fetch: fetch as unknown as typeof globalThis.fetch, download, downloadImage, apiKey: () => "pexels-test", tmpRoot: tmp });
    const search = (context: string, choose: () => Promise<number[]>) =>
      provider.search("conference", { orientation: "portrait", minDuration_s: 2, pick: { context, choose } });

    expect((await search("line one", async () => [3, 1])).map((c) => c.id)).toEqual(["pexels:3", "pexels:1"]);
    expect(downloadImage).toHaveBeenCalledTimes(4); // 3 in the first question, the 4th in the second
    // Nothing fits: no clip at all (the speaker stays on screen).
    expect(await search("line two", async () => [])).toEqual([]);
    // The check itself fails: tried twice, then no unchecked clip is used.
    const choose = vi.fn(async (): Promise<number[]> => {
      throw new Error("model busy");
    });
    expect(await search("line three", choose)).toEqual([]);
    expect(choose).toHaveBeenCalledTimes(2);
  });

  it("downloads at most 2 clips per keyword, skips a failed one, searches each keyword once, and carries credits", async () => {
    const fetch = vi.fn(async () => json({ videos: [video(1), video(2), video(3), video(4)] }));
    const download = vi.fn(async (link: string) => {
      if (link.includes("/1-")) throw new Error("too big");
      return new Uint8Array([1, 2, 3]);
    });
    const provider = pexelsBrollProvider({ fetch: fetch as unknown as typeof globalThis.fetch, download, apiKey: () => "pexels-test", tmpRoot: tmp });
    const clips = await provider.search("coffee", { orientation: "portrait", minDuration_s: 2 });
    expect(clips.map((c) => c.id)).toEqual(["pexels:2", "pexels:3"]);
    expect(download).toHaveBeenCalledTimes(PEXELS_LIMITS.downloads_per_keyword + 1);
    expect(clips[0].credit).toEqual({
      provider: "Pexels",
      video_url: "https://www.pexels.com/video/clip-2/",
      author: "Author 2",
      author_url: "https://www.pexels.com/@a2",
    });
    // The same keyword again (a second cut): no new search, no new download.
    await provider.search("Coffee", { orientation: "portrait", minDuration_s: 2 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledTimes(3);
    // Every file is removed by its cleanup, and then the folder too.
    for (const c of clips) expect(existsSync(c.file)).toBe(true);
    for (const c of clips) await c.cleanup?.();
    for (const c of clips) expect(existsSync(c.file)).toBe(false);
    expect(await readdir(tmp)).toEqual([]);
  });

  it("no key → the plain 'not set up yet' message", async () => {
    const provider = pexelsBrollProvider({ fetch: vi.fn(), download: vi.fn(), apiKey: () => undefined, tmpRoot: tmp });
    await expect(provider.search("coffee", { orientation: "portrait", minDuration_s: 2 })).rejects.toThrow("B-roll search is not set up yet.");
  });
});

describe("17. real music from Supabase Storage (assets/music/)", () => {
  const store = (names: string[]): MusicStore & { downloads: string[] } => {
    const downloads: string[] = [];
    return {
      downloads,
      list: async () => names,
      download: async (name) => {
        downloads.push(name);
        return new Uint8Array([9, 9, 9]);
      },
    };
  };

  it("only audio files count; the same video always gets the same track", () => {
    const names = ["readme.txt", "b-calm.mp3", "a-bright.m4a", ".emptyFolderPlaceholder"];
    const first = pickName(names, "video-1");
    expect(["a-bright.m4a", "b-calm.mp3"]).toContain(first);
    expect(pickName([...names].reverse(), "video-1")).toBe(first);
    expect(pickName(["notes.txt"], "video-1")).toBeNull();
  });

  it("downloads only the chosen track into the job's folder", async () => {
    const s = store(["calm.mp3", "bright.mp3"]);
    const bed = await storageMusicBed("video-1", tmp, s);
    expect(s.downloads).toHaveLength(1);
    expect(bed.id).toBe(`storage:${s.downloads[0]}`);
    expect(existsSync(bed.file)).toBe(true);
    expect(path.dirname(bed.file).replaceAll("\\", "/")).toBe(tmp.replaceAll("\\", "/"));
  });

  it("an empty folder → the plain 'No music beds are set up yet.'", async () => {
    await expect(storageMusicBed("video-1", tmp, store([]))).rejects.toThrow(MUSIC_NOT_SET_UP);
  });

  it("MOCK_MUSIC on (default) → the test tones; MOCK_MUSIC=false → the Storage set", async () => {
    const s = store(["calm.mp3"]);
    const mock = await pickMusicBed("video-1", tmp, () => s);
    expect(mock.id).toMatch(/^bed-/);
    expect(s.downloads).toEqual([]);
    vi.stubEnv("MOCK_MUSIC", "false");
    const real = await pickMusicBed("video-1", tmp, () => s);
    expect(real.id).toBe("storage:calm.mp3");
  });
});

describe("24. a failed consent-link email is sent again on retry (per recipient)", () => {
  it("first run: the client's email fails → the retry sends it (and the admin copy) exactly once", async () => {
    vi.stubEnv("ADMIN_EMAILS", "boss@studio.example");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network is not allowed in tests"));
    const mem = memoryConsentStore();
    const clips = memoryClipStorage();
    const spend = memorySpendStore({ caps: { create_twin: 100 } });
    mem.setContactEmail("client@example.com");
    const consent = await mem.store.insertConsent({
      brand_id: BRAND_ID,
      person_legal_name: "Ayesha Khan",
      checkbox_at: new Date().toISOString(),
      words: ["apple", "river", "tiger"],
      words_expire_at: new Date(Date.now() + 1_800_000).toISOString(),
      ip: null,
      user_agent: null,
    });
    const clipPath = `${BRAND_ID}/${consent.id}/55555555-5555-4555-8555-555555555555.mp4`;
    clips.files[clipPath] = { size: 1024 * 1024, contentType: "video/mp4", fixture: "consent-good.mp4" };
    await mem.store.updateConsent(consent.id, { clip_path: clipPath, admin_status: "approved" });

    let failClient = true;
    const flaky = {
      ...mem.store,
      async insertOutbox(row: Parameters<typeof mem.store.insertOutbox>[0]) {
        if (failClient && row.to_email === "client@example.com") {
          failClient = false;
          throw new PlainError("Email delivery failed (500). Check the Resend domain/from address.");
        }
        return mem.store.insertOutbox(row);
      },
    };
    const deps = { store: flaky, storage: clips.storage, heygen: createHeygenClient({ mock: true, apiKey: "dummy" }), spend: spend.store };

    await expect(createTwin(consent.id, deps)).rejects.toThrow(/Email delivery failed/);
    expect(mem.outbox.filter((o) => o.kind === "consent_link")).toHaveLength(0);

    await createTwin(consent.id, deps);
    await createTwin(consent.id, deps);
    const sent = mem.outbox.filter((o) => o.kind === "consent_link").map((o) => o.to_email).sort();
    expect(sent).toEqual(["boss@studio.example", "client@example.com"]);
  });
});

describe("26. mock mode is refused in a production build", () => {
  it("laptop and tests: nothing is reported or refused", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(mocksOnInProduction()).toEqual([]);
    expect(() => assertMockAllowed("MOCK_CLAUDE")).not.toThrow();
  });

  it("production: every mock switch that is on is listed and refused with a plain message", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOCK_HEYGEN", "true");
    vi.stubEnv("MOCK_STT", "false");
    vi.stubEnv("MOCK_CLAUDE", "");
    vi.stubEnv("MOCK_PEXELS", "false");
    vi.stubEnv("MOCK_EMAIL", "false");
    vi.stubEnv("MOCK_MUSIC", "false");
    expect(mocksOnInProduction()).toEqual(["MOCK_HEYGEN", "MOCK_CLAUDE"]);
    const error = (() => {
      try {
        assertMockAllowed("MOCK_CLAUDE");
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(MockInProductionError);
    expect(error).toBeInstanceOf(PlainError);
    expect((error as Error).message).toMatch(/MOCK_CLAUDE is on .* live site/);
  });

  it("production: HeyGen, STT, Pexels and Claude refuse their mocks; ALLOW_MOCK_IN_PRODUCTION=true lets testing go on", async () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const name of ["MOCK_HEYGEN", "MOCK_STT", "MOCK_PEXELS", "MOCK_CLAUDE"]) vi.stubEnv(name, "");
    expect(() => heygen()).toThrow(/MOCK_HEYGEN/);
    expect(() => getSttProvider()).toThrow(/MOCK_STT/);
    expect(() => getBrollProvider()).toThrow(/MOCK_PEXELS/);
    const brand = {
      id: BRAND_ID, name: "B", niche: null, audience: null, offers: null, tone: null, sound_answers: {}, samples: null,
      banned_words: [], language: "en" as const, profile_md: null, pillars: [], words_per_second: 2.4,
    };
    const logUsage = vi.fn(async () => {});
    await expect(
      runClaudeTask("key_term_check", { brand, input: { language: "en", terms: [{ written: "Hello", heard: "Hello" }] } } as never, { logUsage }),
    ).rejects.toThrow(/MOCK_CLAUDE/);

    vi.stubEnv("ALLOW_MOCK_IN_PRODUCTION", "true");
    expect(() => heygen()).not.toThrow();
    expect(() => getSttProvider()).not.toThrow();
    expect(() => getBrollProvider()).not.toThrow();
  });
});
