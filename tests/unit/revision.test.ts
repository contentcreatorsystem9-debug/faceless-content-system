// QA re-edit: only the scenes asked for change; the same HeyGen video; one click wins.
import { describe, expect, it, vi } from "vitest";
import { proposeRevision, startEditAnyway, startRevision, EDIT_ANYWAY_HAS_EDIT, FACE_TEMPLATE_ONLY, NOT_IN_QUEUE, NO_PLAN, TEMPLATE_MUSIC_ONLY, WORDS_STUDIO_ONLY, CARDS_STUDIO_ONLY, NEW_BROLL_TEMPLATE_ONLY, NO_BROLL_PARTS } from "@/lib/qa/revision";
import { faceSettingsOf, templatePlanSchema } from "@/lib/template-edit";
import { previewFromForm, startFromForm } from "@/lib/qa/revision-form";
import { applyChanges, describeScene, type ScenePlan } from "@/lib/scene-revision";
import { humanReviewReasons } from "@/lib/qa/visual-checks";

const plan: ScenePlan = {
  scenes: [
    { type: "full_face", start_s: 0, end_s: 3, punch_in: false },
    { type: "split", start_s: 3, end_s: 6, broll: "air mattress", look: "banner", text: "Flat mein", punch_in: false },
    { type: "broll_circle", start_s: 6, end_s: 9, broll: "hotel lobby", punch_in: false },
    { type: "end_card", start_s: 9, end_s: 11, punch_in: false },
  ],
  clips: { "air mattress": "pexels:1", "hotel lobby": "pixabay:2" },
  photos: {},
};

describe("applying changes to the saved plan", () => {
  it("changes only the named scene and never brings the disliked clip back", () => {
    const { plan: next, avoid } = applyChanges(plan, [{ scene: 2, action: "new_clip", search: "inflatable mattress", text: "" }]);
    expect(next.scenes[1]).toMatchObject({ type: "split", broll: "inflatable mattress" });
    expect(next.scenes[2]).toEqual(plan.scenes[2]);
    expect(next.clips).toEqual({ "hotel lobby": "pixabay:2" });
    expect(avoid).toEqual(["pexels:1"]);
    expect(plan.clips["air mattress"]).toBe("pexels:1"); // the saved plan itself is untouched
  });

  it("can show a photo, a card, only the speaker, or just remove the words", () => {
    expect(applyChanges(plan, [{ scene: 3, action: "photo", search: "", text: "" }]).plan.scenes[2]).toMatchObject({ type: "split", still: true, broll: "hotel lobby" });
    expect(applyChanges(plan, [{ scene: 3, action: "card", search: "", text: "Hotels full" }]).plan.scenes[2]).toMatchObject({ type: "side_card", text: "Hotels full" });
    const face = applyChanges(plan, [{ scene: 3, action: "face", search: "", text: "" }]).plan.scenes[2]!;
    expect(face.type).toBe("full_face");
    expect(face.broll).toBeUndefined();
    expect(applyChanges(plan, [{ scene: 2, action: "remove_card", search: "", text: "" }]).plan.scenes[1]!.look).toBeUndefined();
  });

  it("never replaces the opening or the closing card", () => {
    const { plan: next } = applyChanges(plan, [
      { scene: 1, action: "new_clip", search: "x", text: "" },
      { scene: 4, action: "face", search: "", text: "" },
    ]);
    expect(next.scenes.map((s) => s.type)).toEqual(["full_face", "split", "broll_circle", "end_card"]);
  });

  it("describes a scene in plain words", () => {
    expect(describeScene(plan.scenes[1]!)).toBe('Split screen: video of "air mattress" with a banner card');
  });
});

const manifest = {
  version: 1,
  raw_duration_s: 11,
  format: "story",
  caption_style: "big_words",
  captions: [{ start_s: 3, end_s: 6, scale: 1, lines: [[{ text: "air", start_s: 3.2, end_s: 3.5, source: "matched", stt_indexes: [0] }]] }],
  broll: [],
  protected: null,
  music: null,
  ai_label: false,
  watermark: false,
  not_applied: [],
  scene_plan: plan,
};
const videoId = "20000000-0000-4000-8000-000000000002";
const context = (status = "team_review", edit_manifest: unknown = manifest) => ({
  video: { id: videoId, brand_id: "b", post_id: "p", status, raw_path: `raw/10000000-0000-4000-8000-000000000001/${videoId}.mp4`, ai_label: false, watermark: false, edit_manifest },
  script: { id: "s", display_text: "Hi there friends", edit_plan: { broll_moments: [], emphasis_words: [], beats: [] }, hook: "Hi", cta: "Bye", broll_keywords: [] },
  post: { id: "p", status: "team_review", format: "story" },
  brand: { name: "Cafe", niche: "coach" },
});
const store = (ctx = context()) => ({ getGateContext: vi.fn(async () => ctx), moveVideo: vi.fn(async () => true), setPostStatus: vi.fn(async () => {}) }) as never as Parameters<typeof startRevision>[1]["store"];

describe("the re-edit flow", () => {
  it("asks the AI with each scene's words, and a pick next to a scene beats it", async () => {
    const run = vi.fn(async () => ({ changes: [{ scene: 2, action: "new_clip", search: "mattress", text: "" }, { scene: 3, action: "face", search: "", text: "" }], summary: "Scene 2 aur 3", cannot: "" }));
    const proposal = await proposeRevision({ videoId, comment: "mattress ghalat hai", picked: [{ scene: 3, action: "photo", search: "", text: "" }] }, { store: store(), run: run as never });
    expect(run).toHaveBeenCalledWith("revision_notes", expect.objectContaining({ input: expect.objectContaining({ comment: "mattress ghalat hai" }) }));
    expect((run.mock.calls[0] as unknown as [string, { input: { scenes: { said: string }[] } }])[1].input.scenes[1]!.said).toBe("air");
    expect(proposal.changes.map((c) => [c.scene, c.action])).toEqual([[2, "new_clip"], [3, "photo"]]);
  });

  it("does not promise to replace the opening or the closing card", async () => {
    const run = vi.fn(async () => ({ changes: [{ scene: 2, action: "face", search: "", text: "" }, { scene: 4, action: "face", search: "", text: "" }], summary: "", cannot: "" }));
    const proposal = await proposeRevision({ videoId, comment: "aakhri card hatao", picked: [] }, { store: store(), run: run as never });
    expect(proposal.changes.map((c) => c.scene)).toEqual([2]);
    expect(proposal.cannot).toContain("Scene 4");
  });

  it("refuses a video that left the queue or has no scene list", async () => {
    const run = vi.fn();
    await expect(proposeRevision({ videoId, comment: "x", picked: [] }, { store: store(context("ready")), run })).rejects.toThrow(NOT_IN_QUEUE);
    await expect(proposeRevision({ videoId, comment: "x", picked: [] }, { store: store(context("team_review", null)), run })).rejects.toThrow(NO_PLAN);
    expect(run).not.toHaveBeenCalled();
  });

  it("starts an edit of the same video with the changed plan, and goes back to the queue if it cannot start", async () => {
    const changes = [{ scene: 2, action: "new_clip" as const, search: "inflatable mattress", text: "" }];
    const s = store();
    const start = vi.fn(async () => {});
    const result = await startRevision({ videoId, changes, comment: "ghalat", summary: "Scene 2", admin: "a@b.c" }, { store: s, start });
    expect(result.revision).toBe(1);
    expect(s.moveVideo).toHaveBeenCalledWith(videoId, "rendered", ["team_review"], null);
    const [job, key] = start.mock.calls[0] as unknown as [{ savedPlan: ScenePlan; revision: number; avoidBrollClips: string[]; rawPath: string; sceneRenderer: string }, string];
    expect(key).toBe(`edit-${videoId}-rev1`);
    expect(job).toMatchObject({ revision: 1, sceneRenderer: "remotion", avoidBrollClips: ["pexels:1"] });
    expect(job.savedPlan.scenes[1]!.broll).toBe("inflatable mattress");
    expect(job.rawPath).toContain(videoId);

    const failing = store();
    await expect(
      startRevision({ videoId, changes, comment: "", summary: "", admin: "a@b.c" }, { store: failing, start: async () => { throw new Error("no worker"); } }),
    ).rejects.toThrow(/could not be started/);
    expect(failing.moveVideo).toHaveBeenLastCalledWith(videoId, "team_review", ["rendered"], expect.any(String));
  });

  it("re-edits for music and volume alone, without asking the AI", async () => {
    const form = new FormData();
    form.set("video_id", videoId);
    form.set("music", "calm-one.mp3");
    form.set("music_volume", "60");
    const input = previewFromForm(form)!;
    expect(input).toMatchObject({ music: "calm-one.mp3", volume: 60 });
    const run = vi.fn();
    const proposal = await proposeRevision(input, { store: store(), run });
    expect(run).not.toHaveBeenCalled();
    expect(proposal).toMatchObject({ changes: [], music: "calm-one.mp3", volume: 60 });

    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", music: "calm-one.mp3", volume: 60 }, { store: store(), start });
    expect((start.mock.calls[0] as unknown as [unknown])[0]).toMatchObject({ musicName: "calm-one.mp3", musicGainDb: -12.8 });
    // With a finished video, only its sound is mixed again.
    const done = context();
    Object.assign(done.video, { final_path: "final/b/v/runs/run_1.mp4" });
    Object.assign(done.video, { edit_manifest: { ...manifest, music: { bed_id: "storage:a.mp3", gain_db: -16 } } });
    const quick = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", volume: 100 }, { store: store(done), start: quick });
    expect((quick.mock.calls[0] as unknown as [unknown])[0]).toMatchObject({ musicGainDb: 0, audioOnly: { fromPath: "final/b/v/runs/run_1.mp4" } });
  });

  it("sends a re-edited video back to the team", () => {
    expect(humanReviewReasons({ priorPosts: 99, realism: 10, managed: false, teamReviewsEveryVideo: false, sampled: false, autoFixed: false, revised: true })).toEqual(["revised"]);
  });

  it("reads the forms and refuses a broken change list", () => {
    const form = new FormData();
    form.set("video_id", videoId);
    form.set("comment", "scene 2");
    form.set("action_2", "new_clip");
    form.set("search_2", "mattress");
    form.set("action_3", "nonsense");
    expect(previewFromForm(form)).toEqual({ videoId, comment: "scene 2", picked: [{ scene: 2, action: "new_clip", search: "mattress", text: "" }] });
    form.set("changes", "not json");
    expect(startFromForm(form)).toBeNull();
  });
});

describe("Sound is fine, edit it (owner, 5 Dec 2026)", () => {
  const raw = () => {
    const ctx = context("team_review", null);
    return { ...ctx, video: { ...ctx.video, final_path: null } };
  };
  it("sends the SAME raw render to the editor (no new HeyGen video) and moves it out of the queue first", async () => {
    const s = store(raw() as never);
    const start = vi.fn(async () => {});
    await startEditAnyway({ videoId, admin: "a@b.c" }, { store: s, start });
    expect(s.moveVideo).toHaveBeenCalledWith(videoId, "rendered", ["team_review"], null);
    expect(s.setPostStatus).toHaveBeenCalledWith("p", "editing", null);
    const [job, key] = start.mock.calls[0] as unknown as [{ rawPath: string; videoId: string }, string];
    expect(key).toBe(`edit-${videoId}-anyway`);
    expect(job.rawPath).toContain(videoId);
  });

  it("refuses an edited video, a video no longer in the queue, and goes back to the queue if the task cannot start", async () => {
    const edited = { ...raw(), video: { ...raw().video, final_path: "final/x.mp4" } };
    await expect(startEditAnyway({ videoId, admin: "a" }, { store: store(edited as never), start: vi.fn() })).rejects.toThrow(EDIT_ANYWAY_HAS_EDIT);
    const gone = { ...raw(), video: { ...raw().video, status: "editing" } };
    await expect(startEditAnyway({ videoId, admin: "a" }, { store: store(gone as never), start: vi.fn() })).rejects.toThrow(NOT_IN_QUEUE);
    const failing = store(raw() as never);
    await expect(startEditAnyway({ videoId, admin: "a" }, { store: failing, start: async () => { throw new Error("no worker"); } })).rejects.toThrow(/could not be started/);
    expect(failing.moveVideo).toHaveBeenLastCalledWith(videoId, "team_review", ["rendered"], expect.any(String));
    expect(failing.setPostStatus).toHaveBeenLastCalledWith("p", "team_review", expect.any(String));
  });
});

describe("template videos (7 Dec 2026): only the music changes here", () => {
  const templateManifest = {
    ...manifest,
    scene_plan: null,
    music: { bed_id: "storage:a.mp3", gain_db: -16 },
    template_plan: { template: "clean_minimal", parts: [{ n: 1, role: "hook", start_s: 0, end_s: 5, line: "Hi there", search: null, backup: null, media: null }] },
  };
  const templated = () => {
    const ctx = context("team_review", templateManifest);
    Object.assign(ctx.video, { final_path: "final/b/v/runs/run_1.mp4" });
    return ctx;
  };

  it("changes the music without the AI and keeps the template plan", async () => {
    const run = vi.fn();
    const proposal = await proposeRevision({ videoId, comment: "", picked: [], music: "calm-one.mp3" }, { store: store(templated()), run });
    expect(run).not.toHaveBeenCalled();
    expect(proposal).toMatchObject({ changes: [], music: "calm-one.mp3" });
    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "Music change", admin: "a@b.c", music: "calm-one.mp3" }, { store: store(templated()), start });
    const job = (start.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(job).toMatchObject({ musicName: "calm-one.mp3", templatePlan: { template: "clean_minimal" }, audioOnly: { fromPath: "final/b/v/runs/run_1.mp4" } });
    expect(job.savedPlan ?? null).toBeNull();
  });

  it("sends clip changes and comments to Pick new B-roll; a plain edit is still refused", async () => {
    await expect(proposeRevision({ videoId, comment: "change the clip", picked: [] }, { store: store(templated()), run: vi.fn() })).rejects.toThrow(TEMPLATE_MUSIC_ONLY);
    await expect(
      startRevision({ videoId, changes: [{ scene: 1, action: "speaker_only" }] as never, comment: "", summary: "", admin: "a@b.c" }, { store: store(templated()), start: vi.fn() }),
    ).rejects.toThrow(TEMPLATE_MUSIC_ONLY);
    await expect(proposeRevision({ videoId, comment: "", picked: [], music: "x.mp3" }, { store: store(context("team_review", { ...manifest, scene_plan: null })), run: vi.fn() })).rejects.toThrow(NO_PLAN);
  });

  it("re-draws the picture with the team's face nudge and no circle, same clips, no AI (11 Dec 2026)", async () => {
    const start = vi.fn(async () => {});
    const face = { adjust: { x: 40, y: -80, zoom: 1.2 }, noCircle: true };
    await startRevision({ videoId, changes: [], comment: "", summary: "Face position", admin: "a@b.c", face }, { store: store(templated()), start });
    const job = (start.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(job).toMatchObject({ templatePlan: { template: "clean_minimal", face_adjust: face.adjust, no_circle: true }, musicName: "a.mp3" });
    // The picture changes, so never the sound-only remix.
    expect(job.audioOnly).toBeUndefined();
    await expect(
      startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", face }, { store: store(context("team_review", { ...manifest })), start: vi.fn() }),
    ).rejects.toThrow(FACE_TEMPLATE_ONLY);
  });

  it("reads the face section of the form (nothing moved = no nudge saved)", () => {
    const form = (fields: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ video_id: videoId, changes: "[]", ...fields })) f.set(k, v);
      return f;
    };
    expect(startFromForm(form({ face_change: "1", face_x: "40", face_y: "0", face_zoom: "1.3", no_circle: "0" }))?.face).toEqual({ adjust: { x: 40, y: 0, zoom: 1.3 }, noCircle: false });
    expect(startFromForm(form({ face_change: "1", face_x: "0", face_y: "0", face_zoom: "1", no_circle: "1" }))?.face).toEqual({ adjust: null, noCircle: true });
    // Out of range or no face section: nothing to do.
    expect(startFromForm(form({ face_change: "1", face_x: "5000", face_y: "0", face_zoom: "1" }))).toBeNull();
    expect(startFromForm(form({}))).toBeNull();
  });
});

describe("Words on screen (owner, 18 Dec 2026): the team fixes a big word by hand, no AI, no HeyGen", () => {
  const studioManifest = {
    ...manifest,
    scene_plan: null,
    music: { bed_id: "storage:a.mp3", gain_db: -16 },
    template_plan: {
      template: "studio_pop",
      parts: [
        { n: 1, role: "hook", start_s: 0, end_s: 3, line: "Sehat ka raaz", search: null, backup: null, media: null },
        { n: 2, role: "point", start_s: 3, end_s: 6, line: "Raat ko mobile band", search: null, backup: null, media: null },
      ],
      studio: { by: "rules", parts: [{ n: 1, block: "big_word", big: "Sehat", card: "none" }, { n: 2, block: "phone", big: "mobile", card: "none" }] },
    },
  };
  const studio = () => {
    const ctx = context("team_review", studioManifest);
    Object.assign(ctx.video, { final_path: "final/b/v/runs/run_1.mp4" });
    return ctx;
  };
  const fix = { part: 2, place: "above" as const, size: 1.2, dx: -40, dy: 80, hide: false };

  it("the box lists each part's big word, only on Studio Pop", () => {
    const plan = templatePlanSchema.parse(studioManifest.template_plan);
    expect(faceSettingsOf(plan).words).toEqual({ parts: [{ part: 1, text: "SEHAT" }, { part: 2, text: "MOBILE" }], fixes: [] });
    expect(faceSettingsOf(templatePlanSchema.parse({ ...studioManifest.template_plan, template: "clean_minimal" })).words).toBeNull();
  });

  it("reads the form: only rows that were changed are kept; [] puts every word back", () => {
    const form = (fields: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ video_id: videoId, changes: "[]", ...fields })) f.set(k, v);
      return f;
    };
    const blank = { part: 1, place: "auto", size: 1, dx: 0, dy: 0, hide: false };
    expect(startFromForm(form({ word_change: "1", word_fixes: JSON.stringify([blank, fix]) }))?.words).toEqual([fix]);
    expect(startFromForm(form({ word_change: "1", word_fixes: "[]" }))?.words).toEqual([]);
    // Out of range, broken, or no words section: nothing to do.
    expect(startFromForm(form({ word_change: "1", word_fixes: JSON.stringify([{ ...fix, size: 9 }]) }))).toBeNull();
    expect(startFromForm(form({ word_change: "1", word_fixes: "{oops" }))).toBeNull();
  });

  it("re-draws the same video with the fixes saved in the plan; never the sound-only remix; only Studio Pop", async () => {
    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "Words on screen", admin: "a@b.c", words: [fix] }, { store: store(studio()), start });
    const job = (start.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(job).toMatchObject({ templatePlan: { template: "studio_pop", word_fixes: [fix] }, musicName: "a.mp3" });
    expect(job.audioOnly).toBeUndefined();
    const other = () => {
      const ctx = context("team_review", { ...studioManifest, template_plan: { ...studioManifest.template_plan, template: "clean_minimal" } });
      Object.assign(ctx.video, { final_path: "final/b/v/runs/run_1.mp4" });
      return ctx;
    };
    await expect(startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", words: [fix] }, { store: store(other()), start: vi.fn() })).rejects.toThrow(WORDS_STUDIO_ONLY);
  });

  it("Cards on screen (owner, 18 Dec 2026): a left-out picture or a new way to show them is saved in the plan; only Studio Pop", async () => {
    const card = { part: 2, show: "two" as const, hide: ["pexels-123"] };
    const form = (fields: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ video_id: videoId, changes: "[]", ...fields })) f.set(k, v);
      return f;
    };
    // The box sends every part; a part left as the system made it is not saved.
    expect(startFromForm(form({ card_change: "1", card_fixes: JSON.stringify([{ part: 1, show: "auto", hide: [] }, card]) }))?.cards).toEqual([card]);
    expect(startFromForm(form({ card_change: "1", card_fixes: JSON.stringify([{ ...card, show: "huge" }]) }))).toBeNull();
    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "Cards on screen", admin: "a@b.c", cards: [card] }, { store: store(studio()), start });
    const job = (start.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(job).toMatchObject({ templatePlan: { template: "studio_pop", card_fixes: [card] } });
    expect(job.audioOnly).toBeUndefined();
    const other = () => {
      const ctx = context("team_review", { ...studioManifest, template_plan: { ...studioManifest.template_plan, template: "clean_minimal" } });
      Object.assign(ctx.video, { final_path: "final/b/v/runs/run_1.mp4" });
      return ctx;
    };
    await expect(startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", cards: [card] }, { store: store(other()), start: vi.fn() })).rejects.toThrow(CARDS_STUDIO_ONLY);
  });

  it("Colour and background (owner, 22 Dec 2026): one video in another colour, same clips; background only on a studio template", async () => {
    const form = (fields: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ video_id: videoId, changes: "[]", look_change: "1", ...fields })) f.set(k, v);
      return f;
    };
    const white = { kind: "solid" as const, colour: "#FFFFFF", pattern: "dots" as const, photo: null };
    expect(startFromForm(form({ colour: "#ff8a00", background: "" }))?.look).toEqual({ colour: "#FF8A00", background: null });
    expect(startFromForm(form({ colour: "" }))?.look).toEqual({ colour: null });
    expect(startFromForm(form({ colour: "#FF8A00", background: JSON.stringify(white) }))?.look).toEqual({ colour: "#FF8A00", background: white });
    // Something unreadable is refused, never saved as "template colours".
    expect(startFromForm(form({ colour: "blue-ish" }))).toBeNull();
    expect(startFromForm(form({ colour: "", background: "{oops" }))).toBeNull();

    const run = async (template: string, look: { colour: string | null; background?: typeof white | { kind: "photo"; colour: null; pattern: "dots"; photo: string } | null }) => {
      const ctx = context("team_review", { ...studioManifest, template_plan: { ...studioManifest.template_plan, template } });
      Object.assign(ctx.video, { final_path: "final/b/v/runs/run_1.mp4" });
      const start = vi.fn(async () => {});
      await startRevision({ videoId, changes: [], comment: "", summary: "New colours", admin: "a@b.c", look }, { store: store(ctx), start });
      return (start.mock.calls[0] as unknown as [{ templatePlan: Record<string, unknown>; audioOnly?: unknown }])[0];
    };
    const black = await run("black_studio", { colour: "#FF8A00", background: white });
    expect(black.templatePlan).toMatchObject({ template: "black_studio", colour: "#FF8A00", background: white });
    // A new colour is a new picture, never the sound-only remix.
    expect(black.audioOnly).toBeUndefined();
    const other = await run("clean_minimal", { colour: "#1F6FEB", background: white });
    expect(other.templatePlan.colour).toBe("#1F6FEB");
    expect(other.templatePlan.background).toBeUndefined();
    // Never another client's photo.
    await expect(run("black_studio", { colour: null, background: { kind: "photo", colour: null, pattern: "dots", photo: "backgrounds/other/x.jpg" } })).rejects.toThrow(/photo/);
  });
});

describe("New B-roll (owner, 19 Dec 2026): Pick new B-roll on an upload, New pictures in the Cards box", () => {
  const point = (n: number, search: string | null) => ({ n, role: "point", start_s: n * 2, end_s: n * 2 + 2, line: `part ${n}`, search, backup: null, media: null });
  const brollManifest = {
    ...manifest,
    scene_plan: null,
    music: { bed_id: "storage:a.mp3", gain_db: -16 },
    template_plan: {
      template: "clean_minimal",
      parts: [{ n: 1, role: "hook", start_s: 0, end_s: 2, line: "Hi", search: null, backup: null, media: null }, point(2, "coffee"), point(3, null), point(4, "beach")],
    },
  };
  const ctxWith = (m: Record<string, unknown>) => {
    const ctx = context("team_review", m as never);
    Object.assign(ctx.video, { final_path: "final/b/v/runs/run_1.mp4" });
    return ctx;
  };
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ video_id: videoId, changes: "[]", ...fields })) f.set(k, v);
    return f;
  };

  it("the form's Pick new B-roll asks for all parts", () => {
    expect(startFromForm(form({ renew_all: "1" }))).toMatchObject({ renew: "all", changes: [] });
    expect(startFromForm(form({}))).toBeNull();
  });

  it("marks every part that shows B-roll; the rest of the plan and the music stay; never the sound-only remix", async () => {
    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "Pick new B-roll", admin: "a@b.c", renew: "all" }, { store: store(ctxWith(brollManifest)), start });
    const job = (start.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(job).toMatchObject({ templatePlan: { template: "clean_minimal", renew_parts: [2, 4] }, musicName: "a.mp3" });
    expect(job.audioOnly).toBeUndefined();
  });

  it("refused on a video with no template, or with no B-roll parts", async () => {
    await expect(startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", renew: "all" }, { store: store(ctxWith(manifest)), start: vi.fn() })).rejects.toThrow(NEW_BROLL_TEMPLATE_ONLY);
    const none = { ...brollManifest, template_plan: { ...brollManifest.template_plan, parts: brollManifest.template_plan.parts.slice(0, 1) } };
    await expect(startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", renew: "all" }, { store: store(ctxWith(none)), start: vi.fn() })).rejects.toThrow(NO_BROLL_PARTS);
  });

  it("the Cards box's New pictures is a change on its own and reaches the plan", async () => {
    const renew = { part: 2, show: "auto" as const, hide: [], renew: true };
    expect(startFromForm(form({ card_change: "1", card_fixes: JSON.stringify([renew]) }))?.cards).toEqual([renew]);
    const studio = { ...brollManifest, template_plan: { ...brollManifest.template_plan, template: "studio_pop" } };
    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "Cards on screen", admin: "a@b.c", cards: [renew] }, { store: store(ctxWith(studio)), start });
    const job = (start.mock.calls[0] as unknown as [{ templatePlan: { card_fixes: unknown[] } }])[0];
    expect(job.templatePlan.card_fixes).toEqual([renew]);
  });

  it("B-roll per scene: the form keeps one fix a part; the edit gets the marks; never the sound-only remix", async () => {
    expect(startFromForm(form({ broll_change: "1", broll_fixes: JSON.stringify([{ part: 2, action: "none" }, { part: 2, action: "new", search: "cafe" }]) }))?.broll).toEqual([{ part: 2, action: "new", search: "cafe" }]);
    expect(startFromForm(form({ broll_change: "1", broll_fixes: "[]" }))).toBeNull();
    expect(startFromForm(form({ broll_change: "1", broll_fixes: JSON.stringify([{ part: 2, action: "swap" }]) }))).toBeNull();
    const start = vi.fn(async () => {});
    await startRevision({ videoId, changes: [], comment: "", summary: "B-roll per scene", admin: "a@b.c", broll: [{ part: 4, action: "new" }, { part: 2, action: "none" }] }, { store: store(ctxWith(brollManifest)), start });
    const job = (start.mock.calls[0] as unknown as [{ templatePlan: { renew_parts: number[]; parts: { media: unknown }[] }; audioOnly?: unknown }])[0];
    expect(job.templatePlan.renew_parts).toEqual([4]);
    expect(job.audioOnly).toBeUndefined();
    await expect(startRevision({ videoId, changes: [], comment: "", summary: "", admin: "a@b.c", broll: [{ part: 2, action: "none" }] }, { store: store(ctxWith(manifest)), start: vi.fn() })).rejects.toThrow(NEW_BROLL_TEMPLATE_ONLY);
  });

  it("Cards on screen: one or two pictures can sit up high, left or right; the layout and the preview put them there", async () => {
    const { placedSpots } = await import("@/lib/card-fix");
    const { previewCards } = await import("@/lib/qa-preview");
    const fix = { part: 2, show: "two" as const, hide: [], place: "left" as const };
    expect(startFromForm(form({ card_change: "1", card_fixes: JSON.stringify([fix]) }))?.cards).toEqual([fix]);
    expect(startFromForm(form({ card_change: "1", card_fixes: JSON.stringify([{ ...fix, place: "middle" }]) }))).toBeNull();
    expect(placedSpots("auto", 2)).toBeNull();
    expect(placedSpots("top", 2)!.map((p) => p.y)).toEqual([330, 330]);
    expect(placedSpots("right", 1)).toEqual([{ x: 905, y: 900 }]);
    const spot = (x: number, id: string) => ({ x, y: 1300, w: 280, h: 390, tilt: 0, id });
    const cards = { auto: [spot(170, "a"), spot(905, "b")], two: [spot(170, "a"), spot(905, "b")] };
    expect(previewCards(cards as never, "two", [], ["a", "b"], "left").map((s) => [s.x, s.y])).toEqual([[175, 720], [175, 1150]]);
  });
});

