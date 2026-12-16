// Upload & Edit and the 7-day auto-delete (owner, 3 Dec 2026).
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/(app)/api/cron/cleanup/route";
import { editJobSchema } from "@/lib/edit-flow";
import { runRetention } from "@/lib/retention";
import { planScenes, type Beat } from "@/lib/style-kits";
import { convertArgs, daysLeft, downloadName, extensionOf, isBusy, isExpired, uploadMetaSchema, type UploadMeta } from "@/lib/uploads/meta";
import { correctedPlan, correctedTemplatePlan, ctaOf, displayTextOf, hookOf, NOT_ROMAN, ROMAN_MAX_CALLS, romanTranscript, stretchesOf, stretchingDirector, uploadJob } from "@/lib/uploads/script";

const ID = "30000000-0000-4000-8000-000000000003";
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

const meta = (more: Partial<UploadMeta> = {}): UploadMeta =>
  uploadMetaSchema.parse({ version: 1, id: ID, title: "Sir ki video", created_at: ago(1), status: "ready", source_path: `uploads-src/${ID}.mov`, ...more });

const heard = (words: string[]) => ({ language: "urdu", duration_s: words.length / 2, words: words.map((text, i) => ({ text, start_s: i / 2, end_s: i / 2 + 0.4 })) });

describe("an uploaded file", () => {
  it("takes video files only and keeps the whole video", () => {
    expect([extensionOf("a.MOV"), extensionOf("b.mp4"), extensionOf("c.pdf")]).toEqual(["mov", "mp4", null]);
    const args = convertArgs("/tmp/in.mov", "/tmp/out.mp4");
    expect(args).toContain("/tmp/in.mov");
    expect(args).not.toContain("-t");
    expect(args).not.toContain("-ss");
    expect(args[args.indexOf("-crf") + 1]).toBe("18");
    expect(downloadName("Sir ki video #1")).toBe("Sir-ki-video-1.mp4");
  });

  it("deletes itself after 7 days, and is busy only while a worker can still be on it", () => {
    expect([daysLeft(ago(0), NOW), daysLeft(ago(5), NOW), daysLeft(ago(9), NOW)]).toEqual([7, 2, 0]);
    expect([isExpired(ago(6.9), NOW), isExpired(ago(7), NOW)]).toEqual([false, true]);
    expect(isBusy({ status: "editing", claimed_at: new Date(NOW - 60_000).toISOString() }, NOW)).toBe(true);
    expect(isBusy({ status: "editing", claimed_at: ago(1) }, NOW)).toBe(false);
    expect(isBusy({ status: "ready", claimed_at: null }, NOW)).toBe(false);
  });
});

describe("a caption fix reaches a template video's own words", () => {
  it("fixes the part lines, keyword, giant word and the Studio Pop big word, label and sticker", () => {
    const plan = {
      template: "studio_pop",
      parts: [
        { n: 1, role: "hook", start_s: 0, end_s: 3, line: "beta iktees saal ka tha", search: null, backup: null, media: null, keyword: { text: "iktees", at_s: 1 } },
      ],
      studio: { by: "ai", parts: [{ n: 1, block: "big_word", big: "iktees", label: "beta iktees", sticker: "iktees", card: "none" }] },
    } as never;
    const out = correctedTemplatePlan(plan, "beta iktees saal ka tha", "beta ikkees saal ka tha") as unknown as {
      parts: { line: string; keyword: { text: string } }[];
      studio: { parts: { big: string; label: string; sticker: string }[] };
    };
    expect(out.parts[0]).toMatchObject({ line: "beta ikkees saal ka tha", keyword: { text: "ikkees", at_s: 1 } });
    expect(out.studio.parts[0]).toMatchObject({ big: "ikkees", label: "beta ikkees", sticker: "ikkees" });
  });
});

describe("the heard words become the script", () => {
  it("writes Urdu letters in Roman letters, word for word, keeping the times", async () => {
    const run = vi.fn(async () => ({ words: ["aap", "follow", "karein."] }));
    const out = await romanTranscript(heard(["آپ", "follow", "کریں۔"]), run as never);
    expect(out.words.map((w) => w.text)).toEqual(["aap", "follow", "karein."]);
    expect(out.words[2]).toMatchObject({ start_s: 1, end_s: 1.4 });
    const english = vi.fn();
    await romanTranscript(heard(["hello", "there"]), english);
    expect(english).not.toHaveBeenCalled();
  });

  it("a wrong count is asked again in smaller pieces, so the words still come back one for one", async () => {
    // The AI always drops a word from pieces longer than 2 words (the 17 Dec 2026 failure).
    const ROMAN: Record<string, string> = { "آپ": "aap", "کو": "ko", "یہ": "yeh", "بات": "baat", "سمجھنی": "samajhni", "ہے۔": "hai." };
    const run = vi.fn(async (_task: string, ctx: { input: { words: string[] } }) => {
      const out = ctx.input.words.map((w) => ROMAN[w] ?? w);
      return { words: out.length > 2 ? out.slice(1) : out };
    });
    const out = await romanTranscript(heard(["آپ", "کو", "یہ", "بات", "سمجھنی", "ہے۔"]), run as never);
    expect(out.words.map((w) => w.text)).toEqual(["aap", "ko", "yeh", "baat", "samajhni", "hai."]);
    expect(out.words[5]).toMatchObject({ start_s: 2.5 });
    expect(run.mock.calls.length).toBeLessThanOrEqual(ROMAN_MAX_CALLS);
    // One word said as two ("2000" → "do hazaar") stays one caption word.
    const two = vi.fn(async () => ({ words: ["do", "hazaar"] }));
    expect((await romanTranscript(heard(["۲۰۰۰"]), two as never)).words.map((w) => w.text)).toEqual(["do hazaar"]);
  });

  it("stops with a plain message when even single words cannot be written, and never runs past the call limit", async () => {
    const empty = vi.fn(async () => ({ words: [] as string[] }));
    await expect(romanTranscript(heard(["آپ", "کریں"]), empty as never)).rejects.toThrow(NOT_ROMAN);
    expect(empty.mock.calls.length).toBeLessThanOrEqual(6);
    // Every piece longer than one word comes back short: halving would need far more calls than allowed.
    const many = vi.fn(async (_task: string, ctx: { input: { words: string[] } }) => ({ words: ctx.input.words.length > 1 ? ["x"] : ["aap"] }));
    await expect(romanTranscript(heard(Array.from({ length: 60 }, () => "آپ")), many as never)).rejects.toThrow(NOT_ROMAN);
    expect(many.mock.calls.length).toBe(ROMAN_MAX_CALLS);
    expect(() => displayTextOf(heard([]))).toThrow(/No words/);
  });

  it("takes the first sentence as the hook and the last as the closing line", () => {
    const text = "Ye kahani suno. Do dost thay. Unke paas paisay nahi thay. Follow karein.";
    expect(hookOf(text)).toBe("Ye kahani suno.");
    expect(ctaOf(text)).toBe("Follow karein.");
    expect(hookOf("ek do teen")).toBe("ek do teen");
  });

  it("carries a corrected word onto the cards, whole words only", () => {
    const plan = { scenes: [{ text: "Air matris lagao" }, { text: "Meters", items: ["Nathan Blackjack"] }, {}] };
    const out = correctedPlan(plan, "air matris bichaye Nathan Blackjack aaya", "air mattress bichaye Nathan Blecharczyk aaya.");
    expect(out.scenes[0]!.text).toBe("Air mattress lagao");
    expect(out.scenes[1]).toEqual({ text: "Meters", items: ["Nathan Blecharczyk"] });
  });

  it("makes a job the editor accepts: scenes, no AI tag, no brand words", () => {
    const transcript = heard(["Ye", "kahani", "suno.", "Follow", "karein."]);
    const job = editJobSchema.parse(uploadJob({ id: ID, transcript, display_text: displayTextOf(transcript) }));
    expect(job).toMatchObject({ videoId: ID, sceneRenderer: "remotion", aiLabel: false, watermark: false, plainScreen: true, hook: "Ye kahani suno." });
    expect(job.scenesBrand).toBeUndefined();
  });
});

describe("videos up to 3 minutes", () => {
  const sentence = "Ye aik jumla hai jo aath lafz rakhta hai.";
  const long = Array.from({ length: 40 }, () => sentence).join(" ");

  it("asks the director stretch by stretch, with one opening and one closing", async () => {
    expect(stretchesOf(long, 180).join(" ")).toBe(long);
    const direct = vi.fn(async () => ({
      beats: [
        { role: "hook" as const, at_words: "Ye aik", text: "", broll: "" },
        { role: "point" as const, at_words: "jumla hai", text: "", broll: "office desk" },
        { role: "cta" as const, at_words: "lafz rakhta", text: "", broll: "" },
      ],
      backups: {},
    }));
    const director = stretchingDirector({ direct, pick: vi.fn() });
    const plan = await director.direct({ displayText: long, hook: "Ye", cta: "hai.", format: "story", durationS: 180, styleKit: "energetic" });
    expect(direct.mock.calls.length).toBeGreaterThan(2);
    expect(plan.beats.filter((b) => b.role === "hook")).toHaveLength(1);
    expect(plan.beats.filter((b) => b.role === "cta")).toHaveLength(1);
    expect(plan.beats.at(-1)!.role).toBe("cta");
  });

  it("keeps showing split screens all the way through a long video", () => {
    const beats: Beat[] = Array.from({ length: 36 }, (_, i) => ({
      role: i === 0 ? "hook" : i === 35 ? "cta" : "point",
      start_s: i * 5,
      end_s: i * 5 + 5,
      text: "A tip",
      broll: `search ${i}`,
    }));
    const scenes = planScenes(beats, "energetic");
    expect(scenes[0]!.start_s).toBe(0);
    expect(scenes.at(-1)!.end_s).toBe(180);
    scenes.slice(1).forEach((s, i) => expect(s.start_s).toBeCloseTo(scenes[i]!.end_s, 3));
    expect(scenes.filter((s) => s.type === "split" && s.start_s > 90).length).toBeGreaterThan(1);
  });
});

describe("the daily auto-delete", () => {
  const store = {
    listEditedVideos: async () => [{ id: "v", brand_id: "b", status: "ready", final_path: "final/b/v/runs/now.mp4", edit_run_id: "now" }],
    getVideo: async () => ({ id: "v", brand_id: "b", status: "ready", final_path: "final/b/v/runs/now.mp4", edit_run_id: "now" }),
  };

  it("removes old uploads and week-old unused copies, never the current video", async () => {
    const removeUpload = vi.fn(async () => {});
    const removed: string[] = [];
    const storage = {
      list: async () => [
        { name: "now.mp4", updated_at: ago(30) },
        { name: "old.mp4", updated_at: ago(8) },
        { name: "recent.mp4", updated_at: ago(2) },
      ],
      remove: async (path: string) => void removed.push(path),
    };
    const result = await runRetention({
      listUploads: async () => [
        meta({ id: "40000000-0000-4000-8000-000000000001", created_at: ago(8) }),
        meta({ id: "40000000-0000-4000-8000-000000000002", created_at: ago(2) }),
        meta({ id: "40000000-0000-4000-8000-000000000003", created_at: ago(8), status: "editing", claimed_at: new Date(NOW - 1000).toISOString() }),
      ],
      removeUpload,
      store,
      storage,
      now: () => new Date(NOW),
    });
    expect(removeUpload.mock.calls).toEqual([["40000000-0000-4000-8000-000000000001"]]);
    expect(removed).toEqual(["final/b/v/runs/old.mp4"]);
    expect(result).toEqual({ uploads_removed: 1, old_copies_removed: 1, failed: 0 });
  });

  describe("the online daily call", () => {
    afterEach(() => vi.unstubAllEnvs());
    it("does nothing without the secret, and refuses a wrong one", async () => {
      vi.stubEnv("CRON_SECRET", "");
      expect((await GET(new Request("http://localhost/api/cron/cleanup"))).status).toBe(503);
      vi.stubEnv("CRON_SECRET", "test-cron-secret");
      expect((await GET(new Request("http://localhost/api/cron/cleanup"))).status).toBe(401);
      expect((await GET(new Request("http://localhost/api/cron/cleanup", { headers: { authorization: "Bearer wrong-secret-here" } }))).status).toBe(401);
    });
  });
});
