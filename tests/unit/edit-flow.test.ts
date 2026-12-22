import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import script from "@/tests/fixtures/stt/sample-script.json";
import fixture from "@/tests/fixtures/stt/sample-transcript.json";
import {
  BROLL_TEAM_REASONS,
  EDIT_ERRORS,
  EXTRAS_TEAM_REASON,
  TEAM_EDIT_REASON,
  captionFontsDir,
  editJobSchema,
  finalPathFor,
  missingExtrasMessage,
  runEditJob,
  type EditFiles,
  type EditStore,
  type EditVideoRow,
  type FfmpegRunner,
} from "@/lib/edit-flow";
import { BROLL_NOT_SET_UP } from "@/lib/broll";
import { escapeFilterValue, notYetApplied } from "@/lib/edit";
import { LOUDNORM_SILENT, MUSIC_NOT_SET_UP, fixtureMusicLibrary } from "@/lib/music";
import { EDIT, MUSIC } from "@/lib/qa/config";
import { editManifestSchema } from "@/lib/qa/edit-manifest";
import { NO_STT_PROVIDER, type SttProvider } from "@/lib/stt";

// lib/edit-flow.ts with fakes: no Supabase, no real ffmpeg (that is in
// tests/integration/edit-ffmpeg.test.ts), mock speech-to-text.

const BRAND = "10000000-0000-4000-8000-000000000001";
const VIDEO = "90000000-0000-4000-8000-000000000001";
const RAW = `raw/${BRAND}/${VIDEO}.mp4`;
const RUN = "run_test";
/** p4-b3: each run uploads to its own object (QA SF1). */
const FINAL = `final/${BRAND}/${VIDEO}/runs/${RUN}.mp4`;
const finalOf = (run: string) => `final/${BRAND}/${VIDEO}/runs/${run}.mp4`;
const RAW_BYTES = new Uint8Array([1, 2, 3, 4]);
const FINAL_BYTES = Buffer.from("finished mp4 bytes");

function memory(overrides: Partial<EditVideoRow> = {}) {
  const row: EditVideoRow & { edit_run_id: string | null; edit_started_at: number | null } = {
    id: VIDEO, brand_id: BRAND, kind: "post", status: "rendered", raw_path: RAW, final_path: null, transcript: null, error: null,
    ai_label: true, watermark: false, // the videos table defaults
    edit_run_id: null, edit_started_at: null,
    ...overrides,
  };
  const postStatuses: { status: string; reason: string | null }[] = [];
  // Mirrors start_edit (migration 20261122160000) and the owner-only finish in lib/edit-store.ts.
  const store: EditStore = {
    async getVideo(id) {
      return id === row.id ? { ...row } : null;
    },
    async startEdit(id, run) {
      if (id !== row.id || row.kind !== "post" || !row.raw_path) return false;
      const stale = row.edit_started_at === null || Date.now() - row.edit_started_at > EDIT.claim_stale_s * 1000;
      const free = ["rendered", "audio_qa"].includes(row.status) || (row.status === "editing" && (row.edit_run_id === run || stale));
      if (!free) return false;
      Object.assign(row, { status: "editing", error: null, edit_run_id: run, edit_started_at: Date.now() });
      return true;
    },
    async saveTranscript(_id, run, transcript) {
      // p5-a: like finishEdit, only while still 'editing' AND claimed by this run.
      if (row.status !== "editing" || row.edit_run_id !== run) return false;
      row.transcript = transcript;
      return true;
    },
    async finishEdit(_id, run, patch) {
      if (row.status !== "editing" || row.edit_run_id !== run) return false;
      Object.assign(row, patch);
      return true;
    },
    async setPostStatusForVideo(_id, status, reason) {
      postStatuses.push({ status, reason });
    },
  };
  const stored = new Map<string, { bytes: Uint8Array; type: string }>([[RAW, { bytes: RAW_BYTES, type: "video/mp4" }]]);
  const removed: string[] = [];
  const files: EditFiles = {
    async download(p) {
      const f = stored.get(p);
      if (!f) throw new Error(`no such object ${p}`);
      return f.bytes;
    },
    async upload(p, bytes, type) {
      stored.set(p, { bytes, type });
    },
    async remove(p) {
      removed.push(p);
      stored.delete(p);
    },
  };
  // p4-b2: the raw bytes here are not a real video, so the length comes from a fake ffprobe.
  const probeDurationS = async () => 6;
  return { row, store, files, stored, removed, postStatuses, probeDurationS, runToken: RUN };
}

/** What ffmpeg prints for loudness pass 1 (loudnorm print_format=json). */
const PASS1 = `[Parsed_loudnorm_5 @ 0x1] \n{\n\t"input_i" : "-19.43",\n\t"input_tp" : "-6.02",\n\t"input_lra" : "3.10",\n\t"input_thresh" : "-29.61",\n\t"target_offset" : "0.05"\n}\n`;
const isMeasurePass = (args: string[]) => args.at(-1) === "-" && args.includes("null");

let tmpRoot: string;
let seenAss: string;
let seenArgs: string[];
let calls: string[][];
const okFfmpeg: FfmpegRunner = async (args) => {
  calls.push(args);
  // The end card's pause search (template videos): the voice is silent for its first 0.4 s.
  if (args.some((a) => a.startsWith("silencedetect="))) return { stderr: "[silencedetect] silence_start: 0\n[silencedetect] silence_end: 0.4 | silence_duration: 0.4\n" };
  if (isMeasurePass(args)) return { stderr: PASS1 };
  seenArgs = args;
  const output = args.at(-1)!;
  seenAss = await readFile(path.join(path.dirname(output), "captions.ass"), "utf8");
  await writeFile(output, FINAL_BYTES);
  return { stderr: "" };
};
const job = {
  videoId: VIDEO,
  rawPath: RAW,
  displayText: script.display_text,
  editPlan: script.edit_plan,
  hook: "Stop scrolling!",
  cta: "Book a free call today.",
  brandColour: "#FF5A1F",
  captionStyle: "big_words" as const,
  aiLabel: false,
  watermark: false,
};

beforeEach(async () => {
  tmpRoot = await mkdtemp(path.join(os.tmpdir(), "edit-flow-test-"));
  seenAss = "";
  seenArgs = [];
  calls = [];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("captionFontsDir (the ffmpeg fontsdir)", () => {
  it("p4-b1: holds only .ttf files (licences and README live in assets/fonts/licenses/, a sub-folder libass skips)", async () => {
    const entries = await readdir(captionFontsDir(), { withFileTypes: true });
    const files = entries.filter((e) => e.isFile()).map((e) => e.name);
    expect(files.filter((name) => !name.endsWith(".ttf"))).toEqual([]);
    const licences = await readdir(path.join(captionFontsDir(), "licenses"), { recursive: true });
    expect(licences.map(String).map((name) => name.replaceAll("\\", "/")).sort()).toEqual([
      "README.md", "anton", "anton/OFL.txt", "archivoblack", "archivoblack/OFL.txt", "barlow", "barlow/OFL.txt", "bungee", "bungee/OFL.txt", "poppins", "poppins/OFL.txt",
    ]);
  });
});

describe("editJobSchema (the task payload)", () => {
  it("accepts a raw path in the videos bucket only, and fills defaults", () => {
    const parsed = editJobSchema.parse({ videoId: VIDEO, rawPath: RAW, displayText: "Hi", editPlan: script.edit_plan, hook: "Hi", cta: "Bye" });
    expect(parsed).toMatchObject({ captionStyle: "big_words", aiLabel: true, watermark: false, format: "talking", brollKeywords: [] });
    expect(editJobSchema.safeParse({ ...job, format: "dance" }).success).toBe(false);
    expect(editJobSchema.safeParse({ ...job, hook: "" }).success).toBe(false);
    for (const rawPath of ["../secret.mp4", `final/${BRAND}/${VIDEO}.mp4`, `raw/${BRAND}/${VIDEO}.mov`, "/etc/passwd"]) {
      expect(editJobSchema.safeParse({ ...job, rawPath }).success).toBe(false);
    }
    expect(editJobSchema.safeParse({ ...job, captionStyle: "huge" }).success).toBe(false);
    expect(editJobSchema.safeParse({ ...job, brandColour: "red" }).success).toBe(false);
  });
});

describe("runEditJob", () => {
  it("happy path: uploads the final video and saves final_path with status final_qa", async () => {
    const m = memory();
    const outcome = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(outcome).toEqual({ status: "edited", finalPath: FINAL, notApplied: [] });
    expect(finalPathFor(BRAND, VIDEO, RUN)).toBe(FINAL);
    expect(() => finalPathFor(BRAND, VIDEO, "../x")).toThrow(/run id/);
    expect(m.row).toMatchObject({ status: "final_qa", final_path: FINAL, error: null });
    expect(Buffer.from(m.stored.get(FINAL)!.bytes).toString()).toBe("finished mp4 bytes");
    expect(m.stored.get(FINAL)!.type).toBe("video/mp4");
    expect(m.postStatuses).toEqual([
      { status: "editing", reason: null },
      { status: "final_qa", reason: null },
    ]);
    expect(seenArgs).toContain("-filter_complex");
    expect(seenArgs.join(" ")).toContain(`fontsdir=${escapeFilterValue(captionFontsDir().replaceAll("\\", "/"))}`);
    expect(await readdir(tmpRoot)).toEqual([]); // temp files cleaned up
  });

  it("audit fixes 21 + 22: every downloaded clip is cleaned up (used or not); the used clip's credit is in the manifest", async () => {
    const m = memory();
    const cleaned: string[] = [];
    const credit = { provider: "Pexels" as const, video_url: "https://www.pexels.com/video/7/", author: "Sara", author_url: null };
    const clip = (id: string) => ({
      id,
      keyword: "k",
      file: path.join(process.cwd(), "tests", "fixtures", "broll", "cafe-green.mp4"),
      width: 540,
      height: 960,
      duration_s: 8,
      source: "pexels" as const,
      credit: { ...credit, video_url: `https://www.pexels.com/video/${id}/` },
      cleanup: async () => {
        cleaned.push(id);
      },
    });
    const both = [clip("pexels:7"), clip("pexels:8")];
    const broll = { search: vi.fn(async () => both) };
    await runEditJob(job, { ...m, broll, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    expect(broll.search).toHaveBeenCalled();
    // Both files go, even the one the edit never used; each only once.
    expect([...cleaned].sort()).toEqual(["pexels:7", "pexels:8"]);
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    const used = manifest.broll.map((c) => c.clip);
    expect(manifest.broll_credits.map((c) => c.clip).sort()).toEqual([...new Set(used)].sort());
    expect(manifest.broll_credits[0]).toMatchObject({ provider: "Pexels", author: "Sara" });
  });

  it("Remotion layer: rendered, laid over the video INSTEAD of the .ass captions, recorded in the manifest", async () => {
    const m = memory();
    const graphics = vi.fn(async (props: { band_top_y: number }, out: string) => {
      await writeFile(out, Buffer.from("webm-with-alpha"));
      return { render_s: 3.2, frames: 180 };
    });
    const outcome = await runEditJob({ ...job, captionRenderer: "remotion" }, { ...m, graphics, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    expect(outcome.status).toBe("edited");
    expect(graphics).toHaveBeenCalledTimes(1);
    const layerPath = seenArgs[seenArgs.indexOf("libvpx-vp9") + 2];
    expect(layerPath).toMatch(/captions-layer\.webm$/);
    const graph = seenArgs[seenArgs.indexOf("-filter_complex") + 1];
    expect(graph).toMatch(/\[\d+:v\]overlay=0:1150:format=auto:eof_action=pass/);
    expect(graph).not.toContain("subtitles=");
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest).toMatchObject({ captions_renderer: "remotion", graphics_layer: { frames: 180, render_s: 3.2, top_y: 1150 }, not_applied: [] });
    expect(m.row).toMatchObject({ status: "final_qa" });
  });

  it("Remotion layer fails → falls back to the .ass captions; the video is still made (final_qa), manifest says so", async () => {
    const m = memory();
    const graphics = vi.fn(async () => {
      throw new Error("Chrome could not start");
    });
    const outcome = await runEditJob({ ...job, captionRenderer: "remotion" }, { ...m, graphics, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    expect(outcome.status).toBe("edited");
    const graph = seenArgs[seenArgs.indexOf("-filter_complex") + 1];
    expect(graph).toContain("subtitles=");
    expect(seenArgs).not.toContain("libvpx-vp9");
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest).toMatchObject({ captions_renderer: "ass_fallback", graphics_layer: null });
    expect(await readdir(tmpRoot)).toEqual([]);
  });

  it("style kits: Remotion asked but the kit's captions are not big_words → no layer, that style's .ass captions", async () => {
    const m = memory();
    const graphics = vi.fn();
    await runEditJob({ ...job, captionRenderer: "remotion", captionStyle: "small_box" }, { ...m, graphics, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    expect(graphics).not.toHaveBeenCalled();
    expect(seenArgs[seenArgs.indexOf("-filter_complex") + 1]).toContain("subtitles=");
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest).toMatchObject({ captions_renderer: "ass", caption_style: "small_box", graphics_layer: null });
  });

  describe("scenes video (VIDEO_SCENES=remotion)", () => {
    // The sample script split into parts, as the script writer tags them.
    const beats = [
      { role: "hook" as const, at_words: "Stop scrolling!", text: "", broll: "" },
      { role: "point" as const, at_words: "Here are 3", text: "3 quick tips", broll: "" },
      { role: "example" as const, at_words: "grow your café", text: "", broll: "coffee shop" },
      { role: "cta" as const, at_words: "Book a free", text: "", broll: "" },
    ];
    const scenesJob = { ...job, sceneRenderer: "remotion" as const, styleKit: "energetic" as const, editPlan: { ...script.edit_plan, beats }, scenesBrand: { name: "Cafe Co", tag: "QUICK TIP", role_label: "Founder" } };
    const stockClip = (id: string) => ({
      id, keyword: "coffee shop", file: path.join(process.cwd(), "tests", "fixtures", "broll", "cafe-green.mp4"), width: 540, height: 960, duration_s: 3.5, source: "mock" as const,
    });
    const okScenes = () =>
      vi.fn(async (input: { outFile: string }) => {
        await writeFile(input.outFile, Buffer.from("scenes picture"));
        return { render_s: 40, frames: 180 };
      });

    it("the beats become the kit's scenes; Remotion draws the picture; ffmpeg adds sound and labels only", async () => {
      const m = memory();
      const scenes = okScenes();
      const broll = { search: vi.fn(async () => [stockClip("mock:cafe")]) };
      const outcome = await runEditJob({ ...scenesJob, aiLabel: true }, { ...m, broll, scenes, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
      expect(outcome.status).toBe("edited");
      expect(scenes).toHaveBeenCalledTimes(1);
      const input = scenes.mock.calls[0][0] as unknown as { props: Record<string, unknown> & { scenes: { type: string }[] }; media: { face: { file: string }; broll: Record<string, unknown> } };
      expect(input.props.scenes.map((s) => s.type)).toEqual(["full_face", "face_card", "split", "end_card"]);
      expect(input.props).toMatchObject({ kit: "energetic", caption_style: "big_words", name: "Cafe Co", tag: "QUICK TIP", trial: false, headline: "Stop scrolling!" });
      expect(input.props).not.toHaveProperty("preview");
      expect(input.media.face.file).toMatch(/raw\.mp4$/);
      expect(Object.keys(input.media.broll)).toEqual(["coffee shop"]);
      // ffmpeg: the scenes picture is the video; no b-roll cut-ins, no .ass captions; the voice is input 0.
      const graph = seenArgs[seenArgs.indexOf("-filter_complex") + 1];
      const scenesFile = seenArgs.find((a) => a.endsWith("scenes.mp4"))!;
      expect(graph).toMatch(new RegExp(`^\\[${seenArgs.filter((a, i) => seenArgs[i - 1] === "-i").indexOf(scenesFile)}:v\\]scale=1080:1920`));
      expect(graph).not.toContain("subtitles=");
      expect(graph).not.toContain("overlay=enable");
      expect(graph).toContain("[0:a]");
      expect(graph).toContain(`:text=${escapeFilterValue("AI-generated")}:`);
      const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
      expect(manifest).toMatchObject({ captions_renderer: "scenes", scenes_renderer: "remotion", broll: [], not_applied: [] });
      expect(manifest.scenes!.map((s) => [s.type, s.clips])).toEqual([["full_face", []], ["face_card", []], ["split", ["mock:cafe"]], ["end_card", []]]);
      expect(manifest.scenes![0].start_s).toBe(0);
      expect(manifest.scenes!.at(-1)!.end_s).toBe(6);
      expect(m.row).toMatchObject({ status: "final_qa" });
    });

    // Choose B-roll (7 Dec 2026): a video on the client's template with the admin's choices.
    const card = (id: string) => ({
      id, kind: "video" as const, provider: "Pexels" as const, thumb: "", play: null, file: `mock:${id}`, width: 1920, height: 1080, duration_s: 6,
      credit: { provider: "Pexels" as const, video_url: "https://www.pexels.com/", author: "A", author_url: null },
    });
    const part = (n: number, role: "hook" | "point" | "cta", start_s: number, end_s: number, media: ReturnType<typeof card> | null) => ({
      n, role, start_s, end_s, line: "words", search: role === "point" ? "coffee shop" : null, backup: null, media,
      ...(role === "point" ? { keyword: { text: "CAFE", at_s: start_s + 0.2 } } : {}),
    });
    const templatePlan = {
      template: "bold_pop" as const,
      parts: [part(1, "hook", 0, 1.5, null), part(2, "point", 1.5, 3, card("pexels:1")), part(3, "point", 3, 4.5, null), part(4, "cta", 4.5, 6, null)],
    };
    const okTemplate = () =>
      vi.fn(async (input: { outFile: string }) => {
        await writeFile(input.outFile, Buffer.from("template picture"));
        return { render_s: 30, frames: 180 };
      });

    it("a template video: only the chosen clips are downloaded, the template draws the picture, a part with none gets a design", async () => {
      const m = memory();
      const template = okTemplate();
      const cardDownload = vi.fn(async (c: { id: string }) => stockClip(c.id));
      const broll = { search: vi.fn(async () => [stockClip("mock:other")]) };
      const outcome = await runEditJob(
        { ...scenesJob, templatePlan },
        { ...m, broll, template, cardDownload, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() },
      );
      expect(outcome.status).toBe("edited");
      expect(broll.search).not.toHaveBeenCalled();
      expect(cardDownload).toHaveBeenCalledTimes(1);
      const input = template.mock.calls[0][0] as unknown as {
        props: { template: string; scenes: { kind: string }[]; duration_s: number; end_card?: { start_s: number; still_s: number } };
        media: Record<string, unknown>;
        face: { file: string };
      };
      expect(input.props.template).toBe("bold_pop");
      // The closing brand card (11 Dec 2026): EDIT.end_card_s after the 6 s voice, the still picture
      // from the first frame (the voice starts silent).
      expect(input.props.duration_s).toBe(6 + EDIT.end_card_s);
      expect(input.props.end_card).toEqual({ start_s: 6, still_s: 0 });
      expect(input.props.scenes.map((s) => s.kind)).toEqual(["face", "split", "face", "face"]);
      expect(Object.keys(input.media)).toEqual(["part-2"]);
      expect(input.face.file).toMatch(/raw\.mp4$/);
      const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
      expect(manifest).toMatchObject({ captions_renderer: "scenes", scenes_renderer: "remotion", scene_plan: null });
      expect(manifest.scenes!.map((s) => [s.type, s.clips])).toEqual([["full_face", []], ["split", ["pexels:1"]], ["full_face", []], ["full_face", []], ["end_card", []]]);
      expect(manifest.scenes!.at(-1)).toMatchObject({ start_s: 6, end_s: 6 + EDIT.end_card_s });
      expect(manifest.end_card_s).toBe(EDIT.end_card_s);
      // The picture already has the card: no frozen hold is added, the sound runs on over the card.
      const graph = seenArgs[seenArgs.indexOf("-filter_complex") + 1]!;
      expect(graph).not.toContain("tpad=");
      expect(graph).toContain(`apad=pad_dur=${EDIT.end_card_s}`);
      expect(graph).toContain(`atrim=duration=${6 + EDIT.end_card_s}`);
      expect(manifest.template_plan?.parts[1]!.media?.id).toBe("pexels:1");
      expect(manifest.broll_credits.map((c) => c.clip)).toEqual(["pexels:1"]);
    });

    // New B-roll (owner, 19 Dec 2026): "Pick new B-roll" on an upload / "New pictures" in the Cards box.
    it("new pictures for the asked parts: fresh offers checked by the AI, never a clip the video has, used once", async () => {
      const m = memory();
      const template = okTemplate();
      const cardDownload = vi.fn(async (c: { id: string }) => stockClip(c.id));
      const offered = [card("pexels:1"), card("pexels:7"), card("pexels:8")];
      const search = vi.fn(async (_keyword: string, kind: "video" | "photo") => (kind === "video" ? offered : []));
      const loadPreview = vi.fn(async () => ({ mediaType: "image/jpeg" as const, data: "x" }));
      // The AI says the 2nd picture it is shown fits (pexels:1 is never shown: the video already has it).
      const pick = vi.fn(async () => [2]);
      const outcome = await runEditJob(
        { ...scenesJob, templatePlan: { ...templatePlan, renew_parts: [2] } },
        { ...m, template, cardDownload, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary(), director: { pick } as never, stock: { search, loadPreview } },
      );
      expect(outcome.status).toBe("edited");
      expect(search).toHaveBeenCalledWith("coffee shop", "video");
      expect(loadPreview.mock.calls.map((c) => (c as unknown as [{ id: string }])[0].id)).toEqual(["pexels:7", "pexels:8"]);
      expect(cardDownload.mock.calls.map((c) => c[0].id)).toEqual(["pexels:8"]);
      const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
      expect(manifest.template_plan?.parts[1]!.media?.id).toBe("pexels:8");
      // Used once: the saved plan has no mark left, so the next re-edit keeps these pictures.
      expect(manifest.template_plan?.renew_parts).toBeUndefined();
    });

    it("new pictures asked but nothing fits (or no stock search): the part keeps its pictures", async () => {
      for (const deps of [{ director: { pick: vi.fn(async () => []) } as never, stock: { search: vi.fn(async () => [card("pexels:9")]), loadPreview: vi.fn(async () => ({ mediaType: "image/jpeg" as const, data: "x" })) } }, {}]) {
        const m = memory();
        const cardDownload = vi.fn(async (c: { id: string }) => stockClip(c.id));
        const outcome = await runEditJob(
          { ...scenesJob, templatePlan: { ...templatePlan, card_fixes: [{ part: 2, show: "auto" as const, hide: [], renew: true }] } },
          { ...m, template: okTemplate(), cardDownload, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary(), ...deps },
        );
        expect(outcome.status).toBe("edited");
        expect(cardDownload.mock.calls.map((c) => c[0].id)).toEqual(["pexels:1"]);
        const plan = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest).template_plan!;
        expect(plan.parts[1]!.media?.id).toBe("pexels:1");
        expect(plan.card_fixes?.some((f) => f.renew)).toBeFalsy();
      }
    });

    // Studio Pop part 3 (owner + Sir, 16 Dec 2026): HeyGen's transparent render (WebM with alpha).
    const studioRun = async (
      rawBytes: Uint8Array | null,
      alpha: boolean,
      background?: { plan: unknown; photo?: { path: string; bytes: Uint8Array } },
      studioPlan?: unknown,
      { templateId, parts, ...extra }: Partial<Parameters<typeof runEditJob>[1]> & { templateId?: string; parts?: typeof templatePlan.parts } = {},
    ) => {
      const m = memory();
      if (rawBytes) m.stored.set(RAW, { bytes: rawBytes, type: "video/webm" });
      if (background?.photo) m.stored.set(background.photo.path, { bytes: background.photo.bytes, type: "image/jpeg" });
      const studio = vi.fn(async (input: { outFile: string; stills?: { out: string }[] }) => {
        await writeFile(input.outFile, Buffer.from("studio picture"));
        // The QA preview pictures (lib/studio-preview.ts) are drawn after the video.
        for (const still of input.stills ?? []) await writeFile(still.out, Buffer.from("preview picture"));
        return { render_s: 20, frames: 240 };
      });
      const cutout = vi.fn(async (_file: string, _d: number, workDir: string) => path.join(workDir, "modnet.webm"));
      const transparentCalls: string[][] = [];
      const maskCalls: string[][] = [];
      const calls: string[][] = [];
      const ffmpeg: FfmpegRunner = async (args) => {
        calls.push(args);
        // The self-check reads the cut-out's shape (lib/person-mask.ts): an empty person = keep the estimate.
        if (args.some((a) => a.includes("alphaextract"))) {
          maskCalls.push(args);
          await writeFile(args.at(-1)!, Buffer.alloc(108 * 192 * 2));
          return { stderr: "" };
        }
        if (args[args.indexOf("-i") - 1] === "libvpx-vp9") {
          transparentCalls.push(args);
          await writeFile(args.at(-1)!, Buffer.from("made"));
          return { stderr: "" };
        }
        return okFfmpeg(args);
      };
      const cardDownload = vi.fn(async (c: { id: string }) => stockClip(c.id));
      const outcome = await runEditJob(
        { ...scenesJob, templatePlan: { ...templatePlan, ...(parts ? { parts } : {}), template: (templateId ?? "studio_pop") as "studio_pop", ...(background ? { background: background.plan as never } : {}), ...(studioPlan ? { studio: studioPlan as never } : {}) } },
        { ...m, studio, cutout, probeAlpha: async () => alpha, cardDownload, ffmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary(), ...extra },
      );
      const input = studio.mock.calls[0]?.[0] as unknown as
        | { person: { file: string } | null; face: { file: string }; media: Record<string, { file: string; still?: boolean }>; props: { background?: { kind: string } } }
        | undefined;
      return { outcome, transparentCalls, maskCalls, cutout, input, calls, row: m.row as Record<string, unknown>, stored: m.stored };
    };
    const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]);

    // Any kind of upload (owner, 17 Dec 2026): an already-edited video has parts with no speaker.
    const speakerFace = { x: 320, y: 700, size: 340 };
    const editedTrack = {
      step_s: 0.5,
      // 0-1.5 s speaker, 1.5-3 s a number screen (no face), 3-6 s speaker.
      faces: Array.from({ length: 12 }, (_, i) => (i >= 3 && i < 6 ? null : { ...speakerFace, y: speakerFace.y + (i % 2) * 6 })),
    };

    it("Studio Pop on an already-edited upload: a part without the speaker plays the upload as it is; the measured speaker replaces the old guess", async () => {
      const { outcome, input, row } = await studioRun(WEBM, true, undefined, undefined, { trackSpeaker: async () => editedTrack });
      expect(outcome.status).toBe("edited");
      const props = input!.props as unknown as { as_is: [number, number][]; beats: { start: number; els: unknown[] }[]; face_place?: { fit: unknown }; end_card?: { still_s: number } };
      expect(props.as_is).toEqual([[1.5, 3]]);
      expect(props.beats.find((b) => b.start === 1.5)!.els).toEqual([]);
      expect(props.beats.find((b) => b.start === 0)!.els.length).toBeGreaterThan(0);
      expect(props.face_place?.fit).toMatchObject({ x: 320, size: 340 });
      // The end card's still is never a number screen.
      expect(props.end_card!.still_s < 1.5 || props.end_card!.still_s >= 3).toBe(true);
      const manifest = editManifestSchema.parse(row.edit_manifest);
      expect(manifest.template_plan?.face_fit).toMatchObject({ x: 320, size: 340 });
    });

    it("Studio Pop's safety net: a drawn picture that is empty where the upload is not → the plain edit is made instead", async () => {
      const flat = () => new Uint8Array(54 * 96 * 3);
      const busy = (k: number) => Uint8Array.from({ length: 54 * 96 * 3 }, (_, i) => (i * 37 + k * 101) % 251);
      const smallFrames = vi.fn(async (file: string) => Array.from({ length: 12 }, (_, i) => (file.endsWith("studio.mp4") && i >= 2 && i < 8 ? flat() : busy(i))));
      const { outcome, row } = await studioRun(WEBM, true, undefined, undefined, { trackSpeaker: async () => editedTrack, smallFrames });
      expect(outcome.status).toBe("edited");
      expect(smallFrames).toHaveBeenCalledTimes(2);
      const manifest = editManifestSchema.parse(row.edit_manifest);
      expect(manifest).toMatchObject({ scenes_renderer: "fallback", captions_renderer: "ass" });
    });

    it("Black Studio goes the same way with its own layout: black look, speaker cut out, pictures by its own scenes", async () => {
      const { outcome, cutout, input, row } = await studioRun(WEBM, true, undefined, undefined, { templateId: "black_studio" });
      expect(outcome.status).toBe("edited");
      expect(cutout).not.toHaveBeenCalled();
      expect(input!.person).not.toBeNull();
      const props = input!.props as unknown as { variant?: string; background?: unknown; beats: { els: { kind: string; skin?: string }[] }[]; cuts?: { kind: string }[] };
      expect(props.variant).toBe("black");
      const big = props.beats.flatMap((b) => b.els).filter((el) => el.kind === "big");
      expect(big.length).toBeGreaterThan(0);
      expect(big.every((el) => el.skin === "black")).toBe(true);
      expect(props.cuts!.every((c) => ["ribbon", "beam", "streaks"].includes(c.kind))).toBe(true);
      expect(editManifestSchema.parse(row.edit_manifest)).toMatchObject({ scenes_renderer: "remotion", template_plan: { template: "black_studio" } });
    });

    it("Black Studio leaves out an almost black stock clip when the part has brighter ones, in the video and in the saved plan", async () => {
      const parts = templatePlan.parts.map((p) => (p.n === 2 ? { ...p, more_media: [card("pexels:2"), card("pexels:3")] } : p));
      // The part's first clip is black, the other two are bright.
      const ffmpeg: FfmpegRunner = async (args) => {
        const out = args.at(-1)!;
        if (out.endsWith("-light.raw")) {
          await writeFile(out, Buffer.alloc(32 * 32 * 2, out.endsWith("part-2-light.raw") ? 3 : 140));
          return { stderr: "" };
        }
        return okFfmpeg(args);
      };
      const run = async (templateId: string) => (await studioRun(null, false, undefined, undefined, { templateId, parts, ffmpeg })).row;
      const ids = (row: Record<string, unknown>) => {
        const part = editManifestSchema.parse(row.edit_manifest).template_plan!.parts.find((p) => p.n === 2)!;
        return [part.media?.id, ...(part.more_media ?? []).map((c) => c.id)];
      };
      expect(ids(await run("black_studio"))).toEqual(["pexels:2", "pexels:3"]);
      // Studio Pop is light: a dark clip is a picture like any other there.
      expect(ids(await run("studio_pop"))).toEqual(["pexels:1", "pexels:2", "pexels:3"]);
    });

    it("Studio Pop's safety net passes a full picture (the Studio Pop video is kept)", async () => {
      const busy = (k: number) => Uint8Array.from({ length: 54 * 96 * 3 }, (_, i) => (i * 37 + k * 101) % 251);
      const { outcome, row } = await studioRun(WEBM, true, undefined, undefined, { smallFrames: async () => Array.from({ length: 12 }, (_, i) => busy(i)) });
      expect(outcome.status).toBe("edited");
      expect(editManifestSchema.parse(row.edit_manifest)).toMatchObject({ scenes_renderer: "remotion" });
    });

    it("Studio Pop saves the QA boxes' live preview (owner, 18 Dec 2026): per part the scene, the word and the speaker, from the system's own layout", async () => {
      const { outcome, row, stored } = await studioRun(WEBM, true);
      expect(outcome.status).toBe("edited");
      const manifest = editManifestSchema.parse(row.edit_manifest);
      const previews = manifest.template_plan?.previews ?? [];
      expect(previews.length).toBeGreaterThan(0);
      for (const p of previews) {
        // Stored beside the video, never on the laptop's disk.
        expect(p.plate).toMatch(new RegExp(`^final/[^/]+/[^/]+/previews/[^/]+-p${p.part}-plate\\.jpg$`));
        expect(p.person).toMatch(/-person\.png$/);
        expect(p.t).toBeGreaterThanOrEqual(0);
      }
      expect(previews.some((p) => p.word && p.word.src.endsWith("-word.png") && p.word.spot.size > 0)).toBe(true);
      // The pictures are in the videos bucket, as pictures.
      for (const p of previews) {
        expect(stored.get(p.plate)?.type).toBe("image/jpeg");
        expect(stored.get(p.person!)?.type).toBe("image/png");
      }
    });

    it("Studio Pop: a transparent HeyGen render is flattened for the edit and the speaker comes from its alpha (no MODNet)", async () => {
      const { outcome, transparentCalls, maskCalls, cutout, input } = await studioRun(WEBM, true);
      // The self-check read the cut-out's shape once.
      expect(maskCalls).toHaveLength(1);
      expect(outcome.status).toBe("edited");
      expect(transparentCalls).toHaveLength(2);
      expect(transparentCalls[0]).toContain("libx264");
      expect(transparentCalls[0]!.at(-1)).toMatch(/raw\.mp4$/);
      expect(transparentCalls[1]!.at(-1)).toMatch(/person\.webm$/);
      expect(cutout).not.toHaveBeenCalled();
      expect(input!.person?.file).toMatch(/person\.webm$/);
      expect(input!.face.file).toMatch(/raw\.mp4$/);
    });

    it("Studio Pop through the real edit (17 Dec 2026): no app card, search bar or chart unless the line is about one", async () => {
      // What Claude might answer: a cards block with no card, a search bar and a chart where the line asks for neither.
      const { outcome, input } = await studioRun(WEBM, true, undefined, {
        by: "ai",
        parts: [
          { n: 1, block: "cards", big: "words", card: "none" },
          { n: 2, block: "big_word", big: "words", card: "chart" },
          { n: 3, block: "search_bar", big: "words", card: "none" },
          { n: 4, block: "big_word", big: "words", card: "none" },
        ],
      });
      expect(outcome.status).toBe("edited");
      const beats = (input!.props as unknown as { beats: { start: number; els: { kind: string; card?: string }[] }[] }).beats;
      const els = beats.flatMap((b) => b.els);
      const cards = els.filter((e) => e.kind === "card").map((e) => e.card);
      // Every line here is just "words": nothing about an app, a document or growth, so no card at all
      // (owner, 17 Dec 2026: the edit follows the script; a card on every part was noise).
      expect(cards.filter((c) => c !== "menu")).toEqual([]);
      expect(cards.length).toBeLessThanOrEqual(1);
      expect(els.some((e) => e.kind === "alert")).toBe(false);
    });

    it("Studio Pop has the brown-chair reel's sounds (17 Dec 2026): taps, hits and whooshes read from the picture, kept in the manifest for a music-only remix", async () => {
      const { outcome, calls, row, input } = await studioRun(WEBM, true);
      expect(outcome.status).toBe("edited");
      const manifest = editManifestSchema.parse(row.edit_manifest);
      const cues = manifest.sfx_cues ?? [];
      expect(cues.length).toBeGreaterThan(3);
      // No "whoop" as the video starts (owner, 18 Dec 2026): no riser, no boom or whoosh in the first second.
      expect(cues.some((q) => q.kind === "riser")).toBe(false);
      expect(cues.filter((q) => (q.kind === "boom" || q.kind === "whoosh") && q.at_s < 1)).toEqual([]);
      // Every whoosh sits on a fast camera move of the drawn picture.
      // (A light-leak cut, one of this video's looks, starts its whoosh 0.15 s before the cut.)
      const drawn = input!.props as unknown as { whips: number[]; washes: number[]; cuts?: { at: number; kind: string }[] };
      const starts = [...drawn.whips, ...drawn.washes].map((w) => Math.max(0, w - 0.2));
      for (const c of drawn.cuts ?? []) if (c.kind === "leak") starts.push(Math.max(0, c.at - 0.15));
      // The helix rising up the body (every video has one, 18 Dec 2026) whooshes as it starts.
      const els = (input!.props as unknown as { beats: { els: { kind: string; at: number }[] }[] }).beats.flatMap((b) => b.els);
      for (const el of els) if (el.kind === "helix") starts.push(el.at);
      for (const c of cues.filter((q) => q.kind === "whoosh")) expect(starts.some((w) => Math.abs(w - c.at_s) < 0.01)).toBe(true);
      // The sound track is really made from those cues (one source per kind, copied to its times).
      const sfx = calls.find((a) => a.at(-1)?.endsWith("sfx.wav"));
      expect(sfx).toBeDefined();
      expect(sfx!.join(" ")).toContain("aevalsrc=");
      expect(sfx!.join(" ")).toContain(`adelay=${Math.round(cues[1]!.at_s * 1000)}:all=1`);
    });

    it("Studio Pop: a WebM without alpha is still flattened, then MODNet cuts the speaker out as for an upload", async () => {
      const { outcome, transparentCalls, cutout, input } = await studioRun(WEBM, false);
      expect(outcome.status).toBe("edited");
      expect(transparentCalls).toHaveLength(1);
      expect(cutout).toHaveBeenCalledTimes(1);
      expect(input!.person?.file).toMatch(/modnet\.webm$/);
    });

    it("Studio Pop: a normal MP4 render (HeyGen refused the webm) is used as before: no flattening", async () => {
      const { outcome, transparentCalls, cutout } = await studioRun(null, false);
      expect(outcome.status).toBe("edited");
      expect(transparentCalls).toHaveLength(0);
      expect(cutout).toHaveBeenCalledTimes(1);
    });

    it("Studio Pop background (16 Dec 2026): the chosen one reaches the drawing; a photo is fetched from storage", async () => {
      const PHOTO = `backgrounds/${BRAND}/a1b2.jpg`;
      const plan = { kind: "photo", colour: null, pattern: "dots", photo: PHOTO };
      const shown = await studioRun(null, false, { plan, photo: { path: PHOTO, bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]) } });
      expect(shown.outcome.status).toBe("edited");
      expect(shown.input!.props.background).toEqual(plan);
      expect(shown.input!.media.background).toMatchObject({ still: true });
      expect(shown.input!.media.background!.file).toMatch(/background\.jpg$/);
      // The photo is gone from storage: the edit goes on with the soft studio.
      const gone = await studioRun(null, false, { plan });
      expect(gone.outcome.status).toBe("edited");
      expect(gone.input!.props.background?.kind).toBe("studio");
      expect(gone.input!.media.background).toBeUndefined();
      // A colour background needs no file.
      const solid = await studioRun(null, false, { plan: { kind: "solid", colour: "#1E2A5A", pattern: "dots", photo: null } });
      expect(solid.input!.props.background?.kind).toBe("solid");
      // None chosen: the drawing gets no background (= the soft grey studio).
      expect((await studioRun(null, false)).input!.props).not.toHaveProperty("background");
    });

    it("a template clip Gate 5 rejected, or one that fails to download, becomes a design over the speaker", async () => {
      for (const setup of [{ avoid: ["pexels:1"], fails: false }, { avoid: [], fails: true }]) {
        const m = memory();
        const template = okTemplate();
        const cardDownload = vi.fn(async (c: { id: string }) => {
          if (setup.fails) throw new Error("gone");
          return stockClip(c.id);
        });
        await runEditJob(
          { ...scenesJob, templatePlan, avoidBrollClips: setup.avoid },
          { ...m, template, cardDownload, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() },
        );
        const input = template.mock.calls[0][0] as unknown as { props: { scenes: { kind: string }[] } };
        expect(input.props.scenes.map((s) => s.kind)).toEqual(["face", "face", "face", "face"]);
        expect(editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest).template_plan?.parts[1]!.media).toBeNull();
      }
    });

    it("a b-roll scene without a clip becomes a card over the face; a Gate 5 caption fix and avoided clips carry over", async () => {
      const m = memory();
      const scenes = okScenes();
      const broll = { search: vi.fn(async () => [stockClip("mock:bad")]) };
      await runEditJob(
        { ...scenesJob, captionStyle: "small_box", avoidBrollClips: ["mock:bad"] },
        { ...m, broll, scenes, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() },
      );
      const input = scenes.mock.calls[0][0] as unknown as { props: { scenes: { type: string }[]; caption_style: string } };
      expect(input.props.scenes.map((s) => s.type)).toEqual(["full_face", "face_card", "side_card", "end_card"]);
      expect(input.props.caption_style).toBe("small_box");
    });

    it("the director chooses the scenes and a second search; its picture check gets the spoken line", async () => {
      const m = memory();
      const scenes = okScenes();
      const search = vi.fn(async (keyword: string, options: { pick?: { context: string } }) => {
        void options;
        return keyword === "busy cafe counter" ? [] : [stockClip("mock:backup")];
      });
      const director = {
        direct: vi.fn(async () => ({
          beats: beats.map((b) => (b.role === "example" ? { ...b, broll: "busy cafe counter" } : b)),
          backups: { "busy cafe counter": "coffee shop" },
        })),
        pick: vi.fn(async () => [1]),
      };
      await runEditJob(scenesJob, { ...m, broll: { search }, director, scenes, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
      expect(director.direct).toHaveBeenCalledWith(expect.objectContaining({ styleKit: "energetic", durationS: 6 }));
      expect(search.mock.calls.map((c) => c[0])).toEqual(["busy cafe counter", "coffee shop"]);
      expect(search.mock.calls[0]![1].pick?.context).toContain("grow your café");
      const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
      expect(manifest).toMatchObject({ scenes_renderer: "remotion", scene_plan_by: "ai" });
      expect(manifest.scenes![2]).toMatchObject({ type: "split", clips: ["mock:backup"] });
    });

    it("a director that fails changes nothing: the scenes saved with the script are used", async () => {
      const m = memory();
      const director = {
        direct: vi.fn(async () => {
          throw new Error("model busy");
        }),
        pick: vi.fn(async () => [1]),
      };
      const broll = { search: vi.fn(async () => [stockClip("mock:cafe")]) };
      await runEditJob(scenesJob, { ...m, broll, director, scenes: okScenes(), ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
      const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
      expect(manifest).toMatchObject({ scenes_renderer: "remotion", scene_plan_by: "script" });
    });

    it("calm kits never get the circle: a story part becomes a split screen", async () => {
      const m = memory();
      const scenes = okScenes();
      const broll = { search: vi.fn(async () => [stockClip("mock:cafe")]) };
      const story = beats.map((b) => (b.role === "example" ? { ...b, role: "story" as const } : b));
      await runEditJob(
        { ...scenesJob, styleKit: "professional", editPlan: { ...scenesJob.editPlan, beats: story } },
        { ...m, broll, scenes, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() },
      );
      const input = scenes.mock.calls[0][0] as unknown as { props: { scenes: { type: string }[] } };
      expect(input.props.scenes[2].type).toBe("split");
    });

    it("the scenes render fails → the plain edit is made (b-roll cut-ins, .ass captions); manifest says fallback", async () => {
      const m = memory();
      const scenes = vi.fn(async () => {
        throw new Error("Chrome could not start");
      });
      const outcome = await runEditJob(scenesJob, { ...m, scenes, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
      expect(outcome.status).toBe("edited");
      const graph = seenArgs[seenArgs.indexOf("-filter_complex") + 1];
      expect(graph).toContain("subtitles=");
      expect(seenArgs.some((a) => a.endsWith("scenes.mp4"))).toBe(false);
      const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
      expect(manifest).toMatchObject({ scenes_renderer: "fallback", scenes: null, captions_renderer: "ass" });
      expect(await readdir(tmpRoot)).toEqual([]);
    });

    it("no beats (an older script) or VIDEO_SCENES off → no scenes step, the plain edit", async () => {
      for (const variant of [{ ...scenesJob, editPlan: script.edit_plan }, { ...scenesJob, sceneRenderer: "none" as const }]) {
        const m = memory();
        const scenes = okScenes();
        await runEditJob(variant, { ...m, scenes, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
        expect(scenes).not.toHaveBeenCalled();
        const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
        expect(manifest).toMatchObject({ scenes_renderer: "none", scenes: null });
      }
    });

    it("trial videos tell the template, so the kit tag leaves room for the trial tag", async () => {
      const m = memory({ watermark: true });
      const scenes = okScenes();
      await runEditJob(scenesJob, { ...m, scenes, broll: { search: vi.fn(async () => [stockClip("mock:cafe")]) }, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
      const input = scenes.mock.calls[0][0] as unknown as { props: { trial: boolean } };
      expect(input.props.trial).toBe(true);
    });
  });

  it("default (no Remotion asked): no layer step, .ass captions, manifest 'ass'", async () => {
    const m = memory();
    const graphics = vi.fn();
    await runEditJob(job, { ...m, graphics, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    expect(graphics).not.toHaveBeenCalled();
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest.captions_renderer).toBe("ass");
  });

  it("p5-a2: the finished edit saves what it built (videos.edit_manifest) for Gate 4", async () => {
    const m = memory();
    await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest).toMatchObject({
      version: 1, raw_duration_s: 6, format: "talking", caption_style: "big_words",
      music: { bed_id: expect.stringMatching(/^bed-/), gain_db: MUSIC.bed_gain_db },
      ai_label: true, // the row's ai_label (on by default) wins over the payload's false
      watermark: false, not_applied: [],
    });
    expect(manifest.captions.length).toBeGreaterThan(1);
    expect(manifest.captions.every((page) => page.lines.length <= 2)).toBe(true);
    const words = manifest.captions.flatMap((page) => page.lines.flat());
    expect(words.map((w) => w.text).join(" ")).toBe(script.display_text);
    expect(words[0]).toMatchObject({ text: "Stop", source: "matched", stt_indexes: [0], start_s: fixture.words[0].start_s });
    expect(manifest.broll).toEqual([expect.objectContaining({ duration_s: expect.any(Number), clip: expect.any(String) })]);
    expect(manifest.protected).toEqual({ hook_end_s: expect.any(Number), cta_start_s: expect.any(Number) });
  });

  it("a music-only change copies the picture and mixes only the sound; a failure keeps the old video", async () => {
    const first = memory();
    await runEditJob(job, { ...first, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), music: fixtureMusicLibrary() });
    const before = editManifestSchema.parse((first.row as Record<string, unknown>).edit_manifest);

    const m = memory({ final_path: FINAL });
    m.stored.set(FINAL, { bytes: FINAL_BYTES, type: "video/mp4" });
    const next = finalPathFor(BRAND, VIDEO, "run_2");
    const audioOnly = { fromPath: FINAL, manifest: before };
    calls = [];
    const stt = { transcribe: vi.fn() };
    const ffmpeg: FfmpegRunner = async (args) => {
      calls.push(args);
      if (isMeasurePass(args)) return { stderr: PASS1 };
      await writeFile(args.at(-1)!, FINAL_BYTES);
      return { stderr: "" };
    };
    const outcome = await runEditJob({ ...job, aiLabel: true, musicGainDb: 0, audioOnly }, { ...m, runToken: "run_2", stt, ffmpeg, tmpRoot, music: fixtureMusicLibrary() });
    expect(outcome).toEqual({ status: "edited", finalPath: next, notApplied: [] });
    expect(stt.transcribe).not.toHaveBeenCalled();
    const remix = calls.at(-1)!;
    expect(remix[remix.indexOf("-c:v") + 1]).toBe("copy");
    expect(remix[remix.indexOf("-filter_complex") + 1]).toContain("volume=0dB[bed]");
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest.music).toMatchObject({ gain_db: 0, chosen: true });
    expect(manifest.captions).toEqual(before.captions);

    const broken = memory({ final_path: FINAL });
    await runEditJob({ ...job, aiLabel: true, musicGainDb: 0, audioOnly }, { ...broken, ffmpeg, tmpRoot, music: fixtureMusicLibrary() });
    expect(broken.row).toMatchObject({ status: "team_review", final_path: FINAL });
  });

  it("uses the mock speech-to-text when no transcript is given, and saves it on the row", async () => {
    const m = memory();
    await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(m.row.transcript).toEqual(fixture);
    // big_words is animated (fade + pop tags); without them it is the same caption text as before.
    const plainAss = seenAss.replace(/\{\\fad\([^}]*\}/g, "").replace(/\{\\t\([^}]*\}/g, "").replace(/\{\\fscx100\\fscy100\}/g, "");
    expect(plainAss).toContain("{\\c&H1F5AFF&}STOP{\\c&HFFFFFF&}\\NSCROLLING!"); // p4-b1: 104 px, so one word per line here
    expect(plainAss).toContain("{\\c&H1F5AFF&}3{\\c&HFFFFFF&}"); // the edit plan's emphasis word
    expect(seenAss).toContain("\\fad(120,0)");
  });

  it("uses the transcript from the payload, or the one already on the row, without calling speech-to-text", async () => {
    const stt: SttProvider = { transcribe: vi.fn(async () => { throw new Error("must not be called"); }) };
    const short = { language: "en", duration_s: 1, words: [{ text: "stop", start_s: 0, end_s: 0.5 }] };
    const m1 = memory();
    await runEditJob({ ...job, displayText: "Stop", transcript: short }, { ...m1, stt, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenAss).toContain("STOP");
    const m2 = memory({ transcript: short });
    // One word: no room for b-roll, so none is asked for (p4-b3: asked-for b-roll that can't be placed → team).
    const faceOnly = { ...job.editPlan, broll_moments: [] };
    const out = await runEditJob({ ...job, displayText: "Stop", editPlan: faceOnly }, { ...m2, stt, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out.status).toBe("edited");
    expect(stt.transcribe).not.toHaveBeenCalled();
  });

  // p4-b1 (QA SF3), a PERMANENT guard: a video that asked for the AI label never reaches
  // final_qa without it. p4-b2 draws it, and the guard checks the REAL ffmpeg argv
  // (lib/edit.ts notYetApplied), so final_qa is allowed only because the label is in it.
  it("AI label on → drawn in the real argv → final_qa (and the guard would have caught it missing)", async () => {
    const m = memory();
    const out = await runEditJob({ ...job, aiLabel: true }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toEqual({ status: "edited", finalPath: FINAL, notApplied: [] });
    expect(m.row).toMatchObject({ status: "final_qa", error: null });
    expect(seenArgs.join(" ")).toContain(":text=AI-generated:");
    expect(m.postStatuses.at(-1)).toEqual({ status: "final_qa", reason: null });
    // The guard input: the same extras with the label taken OUT of the argv → named, so team_review.
    const withoutLabel = seenArgs.map((a) => a.replace(/,drawtext=[^,;]*text=AI-generated[^,;]*/, ""));
    expect(notYetApplied({ ai_label: true }, withoutLabel)).toEqual(["ai_label"]);
    expect(missingExtrasMessage(["ai_label"])).toBe("AI label not added yet.");
    expect(EXTRAS_TEAM_REASON).toMatch(/AI label/);
  });

  it("trial watermark: drawn when the payload or the video row says trial (videos.watermark); never otherwise", async () => {
    const fromPayload = memory();
    await runEditJob({ ...job, watermark: true }, { ...fromPayload, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenArgs.join(" ")).toContain(":text=TRIAL PREVIEW:");
    expect(fromPayload.row.status).toBe("final_qa");
    const fromRow = memory({ watermark: true });
    await runEditJob({ ...job, watermark: false }, { ...fromRow, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenArgs.join(" ")).toContain(":text=TRIAL PREVIEW:");
    const paid = memory();
    await runEditJob(job, { ...paid, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenArgs.join(" ")).not.toContain("TRIAL PREVIEW");
  });

  it("AI label off on BOTH the payload and the row → no label (the customer turned it off)", async () => {
    const m = memory({ ai_label: false });
    const out = await runEditJob({ ...job, aiLabel: false }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out.status).toBe("edited");
    expect(seenArgs.join(" ")).not.toContain("AI-generated");
    // The row default (ai_label true) wins over a payload that forgot it.
    const n = memory();
    await runEditJob({ ...job, aiLabel: false }, { ...n, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenArgs.join(" ")).toContain(":text=AI-generated:");
  });

  it("p4-b2: two ffmpeg runs: loudness pass 1 (measure, -f null), then the final edit with pass 2 numbers", async () => {
    const m = memory();
    await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(calls).toHaveLength(2);
    expect(calls[0].join(" ")).toContain("loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json[aout]");
    expect(calls[1].join(" ")).toContain(
      "measured_I=-19.43:measured_TP=-6.02:measured_LRA=3.1:measured_thresh=-29.61:offset=0.05:linear=true",
    );
    expect(calls[1].slice(-3)).toEqual(["-movflags", "+faststart", calls[1].at(-1)]);
  });

  it("p4-b2: B-roll from the mock provider at the planned moment, after the hook and before the CTA", async () => {
    const m = memory();
    await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    const inputs = seenArgs.flatMap((a, i) => (a === "-i" ? [seenArgs[i + 1]] : []));
    // raw, one b-roll clip for "grow your café" (keyword "coffee shop"), the music bed.
    expect(inputs).toHaveLength(3);
    expect(inputs[1]).toBe(path.join(process.cwd(), "tests", "fixtures", "broll", "cafe-green.mp4"));
    const graph = seenArgs[seenArgs.indexOf("-filter_complex") + 1];
    expect(graph).toContain("[base][b1]overlay=enable='between(t,2.72,4.22)':eof_action=pass[v1]");
    expect(graph).toContain("[v1]subtitles="); // captions on top of the b-roll
  });

  it("p5-b2 (Gate 5 re-edit): avoidBrollClips swaps the clip Gate 5 rejected; the manifest records the avoid list and the caption style", async () => {
    const m = memory();
    await runEditJob({ ...job, avoidBrollClips: ["cafe-green"], captionStyle: "small_box" }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    const inputs = seenArgs.flatMap((a, i) => (a === "-i" ? [seenArgs[i + 1]] : []));
    expect(inputs.some((f) => f.endsWith("cafe-green.mp4"))).toBe(false);
    const manifest = editManifestSchema.parse((m.row as Record<string, unknown>).edit_manifest);
    expect(manifest).toMatchObject({ caption_style: "small_box", avoid_clips: ["cafe-green"] });
    expect(manifest.broll.every((c) => c.clip !== "cafe-green")).toBe(true);
  });

  it("p5-b2: a cut whose only clips are all avoided is dropped (never the rejected clip again)", async () => {
    const m = memory();
    const broll = { search: vi.fn(async (keyword: string) => [{ id: "only", keyword, file: "/tmp/only.mp4", width: 540, height: 960, duration_s: 4, source: "mock" as const }]) };
    await runEditJob({ ...job, avoidBrollClips: ["only"] }, { ...m, broll, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenArgs).not.toContain("/tmp/only.mp4");
  });

  it("p4-b2: the music bed (mock set) is looped under the voice and ducked by it", async () => {
    const m = memory();
    await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    const at = seenArgs.indexOf("-stream_loop");
    expect(seenArgs.slice(at, at + 3)).toEqual(["-stream_loop", "-1", "-i"]);
    expect(seenArgs[at + 3]).toMatch(/tests\/fixtures\/music\/bed-(calm|bright|soft)\.m4a$/);
    expect(seenArgs.join(" ")).toContain("[bed][sc]sidechaincompress=");
    expect(seenArgs.join(" ")).toContain("afade=t=out:st=5.5:d=1.5"); // the 6 s video + the 1 s end hold
  });

  it("p4-b2: MOCK_PEXELS=false → the plain 'B-roll search is not set up yet' error is saved (no network)", async () => {
    vi.stubEnv("MOCK_PEXELS", "false");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memory();
    const out = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toEqual({ status: "failed", error: BROLL_NOT_SET_UP });
    expect(m.row).toMatchObject({ status: "team_review", error: BROLL_NOT_SET_UP });
    expect(calls).toEqual([]);
  });

  it("p4-b2: no music beds → plain error; a silent voice (loudness -inf) → plain error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const noMusic = memory();
    const empty = await mkdtemp(path.join(os.tmpdir(), "no-music-"));
    const out1 = await runEditJob(job, { ...noMusic, music: fixtureMusicLibrary(empty), ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out1).toEqual({ status: "failed", error: MUSIC_NOT_SET_UP });
    const silent = memory();
    const silentFfmpeg: FfmpegRunner = async (args) =>
      isMeasurePass(args) ? { stderr: PASS1.replace('"-19.43"', '"-inf"') } : okFfmpeg(args);
    const out2 = await runEditJob(job, { ...silent, ffmpeg: silentFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out2).toEqual({ status: "failed", error: LOUDNORM_SILENT });
    expect(silent.row.error).toBe(LOUDNORM_SILENT);
  });

  it("p4-b3 (QA SF2): the hook/CTA not found in the words → no b-roll (face stays), file kept, video + post → team_review with a plain reason", async () => {
    const m = memory();
    const out = await runEditJob({ ...job, hook: "Something else entirely." }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(seenArgs.join(" ")).not.toContain("overlay=");
    expect(out).toEqual({ status: "needs_team", finalPath: FINAL, notApplied: [], reason: BROLL_TEAM_REASONS.hook_cta_not_found });
    expect(BROLL_TEAM_REASONS.hook_cta_not_found).toBe("B-roll couldn't be placed: hook/CTA not found in the transcript.");
    expect(m.row).toMatchObject({ status: "team_review", final_path: FINAL, error: BROLL_TEAM_REASONS.hook_cta_not_found });
    expect(m.stored.has(FINAL)).toBe(true); // the team can watch it
    expect(m.postStatuses.at(-1)).toEqual({ status: "team_review", reason: BROLL_TEAM_REASONS.hook_cta_not_found });
  });

  it("p4-b3 (QA SF2): cuts planned but the provider found no clips → team_review 'No B-roll clips found.'", async () => {
    const m = memory();
    const broll = { search: vi.fn(async () => []) };
    const out = await runEditJob(job, { ...m, broll, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(broll.search).toHaveBeenCalled();
    expect(out).toMatchObject({ status: "needs_team", reason: "No B-roll clips found." });
    expect(m.row).toMatchObject({ status: "team_review", error: "No B-roll clips found." });
    expect(m.postStatuses.at(-1)).toEqual({ status: "team_review", reason: "No B-roll clips found." });
  });

  it("p4-b3 (QA SF2): moments asked for but none fit between the hook and the CTA → team_review", async () => {
    const m = memory();
    const editPlan = { ...job.editPlan, broll_moments: [{ at_words: "words nobody said", keyword: "coffee" }] };
    const out = await runEditJob({ ...job, editPlan }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toMatchObject({ status: "needs_team", reason: BROLL_TEAM_REASONS.none_fit });
    expect(m.row.status).toBe("team_review");
  });

  it("p4-b3: no b-roll moments and no keywords asked for at all → a face-only edit still goes to final_qa", async () => {
    const m = memory();
    const editPlan = { ...job.editPlan, broll_moments: [] };
    const out = await runEditJob({ ...job, editPlan, brollKeywords: [] }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toEqual({ status: "edited", finalPath: FINAL, notApplied: [] });
    expect(seenArgs.join(" ")).not.toContain("overlay=");
  });

  it("ffmpeg failure: plain error on the row, no final file anywhere, post to the team", async () => {
    const m = memory();
    const failing: FfmpegRunner = async (args) => {
      if (isMeasurePass(args)) return { stderr: PASS1 };
      await writeFile(args.at(-1)!, "half a video"); // a partial output, as a killed ffmpeg leaves
      throw new Error("ffmpeg failed: [Parsed_subtitles_0] /tmp/secret/path Invalid data");
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await runEditJob(job, { ...m, ffmpeg: failing, tmpRoot, fontsDir: captionFontsDir() });
    expect(outcome).toEqual({ status: "failed", error: EDIT_ERRORS.ffmpeg });
    expect(m.row).toMatchObject({ status: "team_review", final_path: null, error: EDIT_ERRORS.ffmpeg });
    expect(m.stored.has(FINAL)).toBe(false);
    expect(await readdir(tmpRoot)).toEqual([]); // the half-written file is gone too
    expect(m.postStatuses.at(-1)).toEqual({ status: "team_review", reason: TEAM_EDIT_REASON });
    expect(logged).toHaveBeenCalled();
  });

  it("upload failure: removes any partly stored final and saves a plain error", async () => {
    const m = memory();
    m.files.upload = async (p) => {
      m.stored.set(p, { bytes: new Uint8Array([9]), type: "video/mp4" }); // pretend half of it landed
      throw new Error("storage 500");
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(outcome).toEqual({ status: "failed", error: EDIT_ERRORS.upload });
    expect(m.removed).toEqual([FINAL]);
    expect(m.stored.has(FINAL)).toBe(false);
    expect(m.row).toMatchObject({ status: "team_review", final_path: null, error: EDIT_ERRORS.upload });
  });

  it("raw video missing from storage: plain download error", async () => {
    const m = memory();
    m.stored.delete(RAW);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const outcome = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(outcome).toEqual({ status: "failed", error: EDIT_ERRORS.download });
  });

  it("missing caption fonts: plain error before ffmpeg runs", async () => {
    const m = memory();
    const ffmpeg = vi.fn(okFfmpeg);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const emptyFonts = await mkdtemp(path.join(os.tmpdir(), "no-fonts-"));
    const outcome = await runEditJob(job, { ...m, ffmpeg, tmpRoot, fontsDir: emptyFonts });
    expect(outcome).toEqual({ status: "failed", error: EDIT_ERRORS.fonts });
    expect(ffmpeg).not.toHaveBeenCalled();
  });

  it("speech-to-text switched off with no provider: its plain error is saved", async () => {
    vi.stubEnv("MOCK_STT", "false");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const m = memory();
    const outcome = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(outcome).toEqual({ status: "failed", error: NO_STT_PROVIDER });
    expect(m.row.error).toBe(NO_STT_PROVIDER);
  });

  it("refuses (and changes nothing) for a wrong raw path, a likeness test, or a video not ready to edit", async () => {
    for (const [overrides, jobPatch] of [
      [{}, { rawPath: `raw/${BRAND}/${"9".repeat(8)}-0000-4000-8000-000000000002.mp4` }],
      [{ kind: "likeness_test" as const }, {}],
      [{ status: "queued" }, {}],
      [{ raw_path: null }, {}],
    ] as const) {
      const m = memory(overrides);
      const before = { ...m.row };
      const ffmpeg = vi.fn(okFfmpeg);
      await expect(runEditJob({ ...job, ...jobPatch }, { ...m, ffmpeg, tmpRoot, fontsDir: captionFontsDir() })).rejects.toThrow(
        /can't be edited/,
      );
      expect(m.row).toEqual(before);
      expect(ffmpeg).not.toHaveBeenCalled();
    }
  });

  it("p4-b1 SF2: a second run is refused while the first is editing; the first still finishes", async () => {
    const m = memory();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let ffmpegStarted!: () => void;
    const started = new Promise<void>((resolve) => (ffmpegStarted = resolve));
    const slowFfmpeg: FfmpegRunner = async (args) => {
      ffmpegStarted();
      await gate;
      return okFfmpeg(args);
    };
    const runA = runEditJob(job, { ...m, ffmpeg: slowFfmpeg, tmpRoot, fontsDir: captionFontsDir(), runToken: "run_a" });
    await started;
    const ffmpegB = vi.fn(okFfmpeg);
    await expect(
      runEditJob(job, { ...m, ffmpeg: ffmpegB, tmpRoot, fontsDir: captionFontsDir(), runToken: "run_b" }),
    ).rejects.toThrow(/can't be edited/);
    expect(ffmpegB).not.toHaveBeenCalled();
    release();
    expect((await runA).status).toBe("edited");
    expect(m.row).toMatchObject({ status: "final_qa", final_path: finalOf("run_a"), edit_run_id: "run_a" });
  });

  it("p4-b1 SF2: run B took over a stale claim and finished; run A then fails after its upload → B's final file stays", async () => {
    const m = memory();
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Run A: gets stuck in its upload (a hung storage call), then fails.
    let failUpload!: () => void;
    const uploadFails = new Promise<void>((resolve) => (failUpload = resolve));
    let uploadStarted!: () => void;
    const inUpload = new Promise<void>((resolve) => (uploadStarted = resolve));
    const filesA: EditFiles = {
      ...m.files,
      async upload() {
        uploadStarted();
        await uploadFails;
        throw new Error("storage timeout");
      },
    };
    const runA = runEditJob(job, { ...m, files: filesA, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), runToken: "run_a" });
    await inUpload;
    // A's claim goes stale (older than the task's maxDuration), so run B may take over and finishes first.
    m.row.edit_started_at = Date.now() - (EDIT.claim_stale_s + 60) * 1000;
    const finishedB = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), runToken: "run_b" });
    expect(finishedB.status).toBe("edited");
    // Now A fails after its upload started.
    failUpload();
    const outcomeA = await runA;
    expect(outcomeA.status).toBe("superseded");
    // A never deletes a file it does not own (p4-b3: it removes only its own run-scoped object).
    expect(m.removed).toEqual([finalOf("run_a")]);
    expect(Buffer.from(m.stored.get(finalOf("run_b"))!.bytes).toString()).toBe("finished mp4 bytes");
    expect(m.row).toMatchObject({ status: "final_qa", final_path: finalOf("run_b"), error: null, edit_run_id: "run_b" });
    expect(m.postStatuses.at(-1)).toEqual({ status: "final_qa", reason: null }); // A did not touch the post either
  });

  it("p4-b3 (QA SF1): run A goes stale, run B finishes, THEN A's slow upload succeeds → the row still points at B's bytes", async () => {
    const m = memory();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Run A's ffmpeg writes different bytes, and its upload hangs until we let it land.
    const ffmpegA: FfmpegRunner = async (args) => {
      if (isMeasurePass(args)) return { stderr: PASS1 };
      await writeFile(args.at(-1)!, "run A bytes");
      return { stderr: "" };
    };
    let landA!: () => void;
    const aMayLand = new Promise<void>((resolve) => (landA = resolve));
    let aUploading!: () => void;
    const inUploadA = new Promise<void>((resolve) => (aUploading = resolve));
    let pathA = "";
    const filesA: EditFiles = {
      ...m.files,
      async upload(p, bytes, type) {
        pathA = p;
        aUploading();
        await aMayLand;
        await m.files.upload(p, bytes, type); // the slow upload SUCCEEDS
      },
    };
    const runA = runEditJob(job, { ...m, files: filesA, ffmpeg: ffmpegA, tmpRoot, fontsDir: captionFontsDir(), runToken: "run_a" });
    await inUploadA;
    m.row.edit_started_at = Date.now() - (EDIT.claim_stale_s + 60) * 1000; // A's claim is stale
    const outB = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir(), runToken: "run_b" });
    expect(outB.status).toBe("edited");
    const pathB = m.row.final_path!;
    landA();
    expect(await runA).toEqual({ status: "superseded" });
    // The row points at B's file, and that file still holds B's bytes.
    expect(m.row).toMatchObject({ status: "final_qa", edit_run_id: "run_b", final_path: pathB, error: null });
    expect(Buffer.from(m.stored.get(pathB)!.bytes).toString()).toBe("finished mp4 bytes");
    // A never wrote to B's path, and cleaned up only its own object.
    expect(pathA).not.toBe(pathB);
    expect(m.removed).toEqual([pathA]);
    expect(m.stored.has(pathA)).toBe(false);
  });

  it("p5-a (QA SF1): the post update throws AFTER finishEdit promoted the run → the file stays and final_path still points at it", async () => {
    const m = memory();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const setPost = m.store.setPostStatusForVideo.bind(m.store);
    m.store.setPostStatusForVideo = async (id, status, reason) => {
      if (status !== "editing") throw new Error("posts update failed: network");
      return setPost(id, status, reason);
    };
    const out = await runEditJob(job, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toEqual({ status: "edited", finalPath: FINAL, notApplied: [] });
    expect(m.removed).toEqual([]);
    expect(m.stored.has(FINAL)).toBe(true);
    expect(m.row).toMatchObject({ status: "final_qa", final_path: FINAL, error: null });
    expect(logged).toHaveBeenCalled();
  });

  it("p5-a (QA SF1): same for the team_review promotion (b-roll problem) → the file the row points at is never removed", async () => {
    const m = memory();
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.store.setPostStatusForVideo = async (_id, status) => {
      if (status !== "editing") throw new Error("posts update failed");
    };
    const out = await runEditJob({ ...job, hook: "Something else entirely." }, { ...m, ffmpeg: okFfmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toMatchObject({ status: "needs_team", finalPath: FINAL });
    expect(m.removed).toEqual([]);
    expect(m.stored.has(FINAL)).toBe(true);
    expect(m.row).toMatchObject({ status: "team_review", final_path: FINAL });
  });

  it("p5-a: a run that lost the claim during speech-to-text does not save the transcript (and stops)", async () => {
    const m = memory();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ffmpeg = vi.fn(okFfmpeg);
    const stt: SttProvider = {
      async transcribe() {
        // While A transcribes, its claim goes stale and run B takes the video over.
        m.row.edit_run_id = "run_b";
        return fixture as never;
      },
    };
    const out = await runEditJob(job, { ...m, stt, ffmpeg, tmpRoot, fontsDir: captionFontsDir() });
    expect(out).toEqual({ status: "superseded" });
    expect(m.row.transcript).toBeNull();
    expect(ffmpeg).not.toHaveBeenCalled();
    expect(m.removed).toEqual([]);
  });

  it("an unknown video id is refused", async () => {
    const m = memory();
    await expect(
      runEditJob({ ...job, videoId: "90000000-0000-4000-8000-00000000ffff" }, { ...m, ffmpeg: okFfmpeg, tmpRoot }),
    ).rejects.toThrow(/can't be edited/);
  });
});
