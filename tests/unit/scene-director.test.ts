import { describe, expect, it, vi } from "vitest";
import { applyDirectorRules, createDirector, rolesForKit } from "@/lib/scene-director";
import { FACE_SCENES, MAX_POINT_CARDS, planScenes, STYLE_KIT_NAMES, type Beat, type BeatRole } from "@/lib/style-kits";

const part = (role: string, at_words: string, text = "", broll = "", backup = "") => ({ role: role as Beat["role"], at_words, text, broll, backup });
const script = "Stop doing this. Teen guests aaye the. Our office is busy today. Follow for more.";

describe("director rules", () => {
  it("keeps the speaker at the start and end; middle parts keep their footage search", () => {
    const { beats } = applyDirectorRules(
      [part("story", "Stop doing this", "x", "city"), part("point", "Our office is", "Busy office", "desk"), part("story", "Follow for more", "y", "city")],
      script,
    );
    expect(beats.map((b) => [b.role, b.text, b.broll])).toEqual([
      ["hook", "", ""],
      ["point", "Busy office", "desk"],
      ["cta", "", ""],
    ]);
  });

  it("shows a big number only when that part says a number", () => {
    const { beats } = applyDirectorRules(
      [part("hook", "Stop doing this"), part("stat", "Teen guests aaye", "3|guests"), part("stat", "Our office is", "90%|busier"), part("cta", "Follow for more")],
      script,
    );
    expect(beats[1]).toMatchObject({ role: "stat", text: "3|guests" });
    expect(beats[2]).toMatchObject({ role: "point", text: "" });
  });

  it("never shows a quote, myth or step the script does not say", () => {
    const { beats } = applyDirectorRules(
      [
        part("hook", "Stop doing this"),
        part("proof", "Teen guests aaye", "Great stay!|Guest"),
        part("myth", "Our office is", "Big capital needed|Start small"),
        part("cta", "Follow for more"),
      ],
      script,
    );
    expect(beats.slice(1, 3).map((b) => [b.role, b.text])).toEqual([["point", ""], ["point", ""]]);
  });

  it("keeps one part per starting words, the one with footage", () => {
    const { beats } = applyDirectorRules(
      [part("hook", "Stop doing this"), part("point", "Our office is", "office busy"), part("story", "Our office is", "", "busy office"), part("cta", "Follow for more")],
      script,
    );
    expect(beats.map((b) => [b.role, b.broll])).toEqual([["hook", ""], ["story", "busy office"], ["cta", ""]]);
  });

  it("labels a number with the unit the script says, and drops footage of people talking to the camera", () => {
    const { beats } = applyDirectorRules(
      [
        part("hook", "Stop doing this"),
        part("stat", "Do hafte mein", "2|weeks"),
        part("story", "Our office is", "", "man speaking to camera"),
        part("cta", "Follow for more"),
      ],
      "Stop doing this. Do hafte mein kaam hua. Our office is busy. Follow for more.",
    );
    expect(beats[1]).toMatchObject({ role: "stat", text: "2|hafte" });
    expect(beats[2]!.broll).toBe("");
  });

  it("shows MYTH / FACT only when the part itself talks about a belief", () => {
    const says = "Stop doing this. Dono ke paas paise nahi. Zyada tar log kiraya dekhte hain. Follow for more.";
    const { beats } = applyDirectorRules(
      [
        part("hook", "Stop doing this"),
        part("myth", "Dono ke paas", "dono ke paas|paise nahi"),
        part("myth", "Zyada tar log", "log kiraya|dekhte hain"),
        part("cta", "Follow for more"),
      ],
      says,
    );
    expect(beats.slice(1, 3).map((b) => b.role)).toEqual(["point", "myth"]);
  });

  it("remembers the second search of each first search", () => {
    const { backups } = applyDirectorRules(
      [part("hook", "Stop doing this"), part("compare", "Teen guests aaye", "before|after", "empty room|full room", "room|guests"), part("cta", "Follow for more")],
      script,
    );
    expect(backups).toEqual({ "empty room": "room", "full room": "guests" });
  });

  it("offers a calm kit only what it can show", () => {
    const roles = (kit: Parameters<typeof rolesForKit>[0]) => rolesForKit(kit).map((r) => r.role);
    expect(roles("premium")).not.toContain("point"); // premium has no point cards
    expect(roles("energetic")).toContain("point");
    expect(roles("premium")[0]).toBe("hook");
  });

  it("loads the brand once, and ignores pictures that were not sent", async () => {
    const brand = vi.fn(async () => ({}) as never);
    const run = vi.fn(async (task: string) =>
      task === "broll_pick" ? { fits: [3, 1, 1], reason: "" } : { beats: [part("hook", "Stop doing this"), part("cta", "Follow for more")] },
    );
    const director = createDirector(brand, run as never);
    await director.direct({ displayText: script, hook: "Stop doing this.", cta: "Follow for more.", format: "story", durationS: 10, styleKit: "energetic" });
    expect(await director.pick({ line: "x", search: "y", images: [{ mediaType: "image/jpeg", data: "AA==" }] })).toEqual([1]);
    expect(brand).toHaveBeenCalledTimes(1);
  });
});

describe("the rhythm of a scenes video", () => {
  const roles: BeatRole[] = ["hook", "point", "story", "stat", "story", "example", "question", "point", "stat", "point", "myth", "cta"];
  const beats: Beat[] = roles.map((role, i) => ({
    role,
    start_s: i * 3,
    end_s: i * 3 + 3,
    text: role === "stat" ? "3|guests" : "A short tip",
    ...(["hook", "cta", "stat"].includes(role) ? {} : { broll: `search ${i}` }),
  }));
  const face = (type: string) => FACE_SCENES.includes(type as never) || type === "split";

  it.each(STYLE_KIT_NAMES)("%s: the full face comes back at least every other part", (kit) => {
    const types = planScenes(beats, kit).map((s) => s.type);
    expect(types[0]).toBe("full_face");
    expect(types.at(-1)).toBe("end_card");
    types.slice(1, -1).forEach((type, i) => {
      const before = types[i]!;
      // Never two picture scenes in a row, and never two plain face shots in a row.
      if (!face(type) && type !== "stat") expect(face(before)).toBe(true);
      if (type === "full_face" && before === "full_face") expect(beats[i + 2]?.role).toBe("stat");
    });
    expect(types.filter((t) => t === "face_card").length).toBeLessThanOrEqual(MAX_POINT_CARDS);
    expect(types.filter((t) => t === "stat").length).toBe(2);
  });

  it("a number on a point card has no separator mark", () => {
    const two: Beat[] = [{ role: "hook", start_s: 0, end_s: 3 }, { role: "stat", start_s: 3, end_s: 6, text: "30|din" }, { role: "stat", start_s: 6, end_s: 9, text: "4|ghante" }];
    expect(planScenes(two, "energetic")[2]).toMatchObject({ type: "face_card", text: "4 ghante" });
  });

  it("a clip that was not found becomes a card over the face, and nothing else moves", () => {
    const planned = planScenes(beats, "energetic").map((s) => s.type);
    const without = planScenes(beats, "energetic", { videoMissing: () => true }).map((s) => s.type);
    const expected = planned.map((t) => (t === "split" || t === "broll_circle" ? "side_card" : t));
    // With many cards, one gives way to the plain face (the extra clean shot).
    const changed = without.filter((t, i) => t !== expected[i]);
    expect(changed.length).toBeLessThanOrEqual(1);
    expect(changed.every((t) => t === "full_face")).toBe(true);
    expect(planned).toContain("split");
  });
});

describe("split screens, cards and photos", () => {
  const picture = (i: number): Beat => ({ role: i % 2 ? "example" : "story", start_s: i * 3, end_s: i * 3 + 3, text: "A short tip", broll: `search ${i}` });
  const long: Beat[] = [{ role: "hook", start_s: 0, end_s: 3 }, ...Array.from({ length: 12 }, (_, i) => picture(i + 1)), { role: "cta", start_s: 39, end_s: 42 }];
  const count = (types: string[], type: string) => types.filter((t) => t === type).length;

  it("shows the split screen two or three times, and the circle too", () => {
    const types = planScenes(long, "energetic").map((s) => s.type);
    expect(count(types, "split")).toBeGreaterThanOrEqual(2);
    expect(count(types, "split")).toBeLessThanOrEqual(3);
    expect(count(types, "broll_circle")).toBeGreaterThan(0);
  });

  it("with no video: a photo goes into a split or a moving card; without a photo the three cards take turns", () => {
    const noVideo = planScenes(long, "energetic", { videoMissing: () => true });
    expect(noVideo.some((s) => s.type === "split" || s.type === "broll_circle")).toBe(false);
    expect(new Set(noVideo.flatMap((s) => (s.card ? [s.card] : [])))).toEqual(new Set(["list", "corner", "lower"]));
    const photos = planScenes(long, "energetic", { videoMissing: () => true, hasPhoto: () => true });
    expect(photos.some((s) => s.type === "split")).toBe(true);
    for (const scene of photos.filter((s) => s.type === "side_card")) {
      expect(["corner", "lower"]).toContain(scene.card);
      expect(scene.photo).toBeTruthy();
    }
  });

  it("point parts with footage still get the split screens", () => {
    const points: Beat[] = (["hook", "point", "point", "stat", "point", "stat", "cta"] as const).map((role, i) => ({
      role, start_s: i * 3, end_s: i * 3 + 3, text: role === "stat" ? "3|guests" : "A tip", ...(role === "point" ? { broll: `search ${i}` } : {}),
    }));
    expect(planScenes(points, "energetic").filter((s) => s.type === "split")).toHaveLength(2);
  });

  it("a card on a split screen is optional: the director decides, and a look never repeats running", () => {
    const looks = (beats: Beat[], kit: Parameters<typeof planScenes>[1] = "energetic") =>
      planScenes(beats, kit, { seed: 0 }).filter((s) => s.type === "split").map((s) => s.look);
    expect(looks(long.map((b) => ({ ...b, look: "none" as const })))).toEqual(looks(long).map(() => undefined));
    const marked = looks(long.map((b) => ({ ...b, look: "marker" as const })));
    expect(marked[0]).toBe("marker");
    expect(marked[1]).not.toBe("marker");
    // Without a director: some splits have a card, some none.
    expect(looks(long)).toContain(undefined);
    expect(looks(long).some(Boolean)).toBe(true);
    // The calm kit keeps to its two quiet looks.
    for (const look of looks(long.map((b) => ({ ...b, look: "sticker" as const })), "trust")) expect(["glass", "banner"]).toContain(look);
  });

  it("two videos do not start with the same card", () => {
    const first = (seed: number) => planScenes(long, "energetic", { videoMissing: () => true, seed }).find((s) => s.card)!.card;
    expect(first(0)).not.toBe(first(1));
  });
});
