import { z } from "zod";
import { SCENE_TYPES, SPLIT_LOOKS, STYLE_KIT_NAMES, type Scene } from "@/lib/style-kits";

// QA re-edit (owner, 2 Dec 2026): the team says what they did not like, and only those scenes are
// made again. The edit saves its scene plan (edit_manifest.scene_plan: scenes plus which stock
// clip or photo each search used); a change list is applied to that plan, and the editor draws it
// again with the same clips everywhere else. The HeyGen video is not made again, so it costs
// nothing at HeyGen. Pure.

export const sceneSchema = z.object({
  type: z.enum(SCENE_TYPES),
  start_s: z.number(),
  end_s: z.number(),
  text: z.string().max(200).optional(),
  broll: z.string().max(200).optional(),
  card: z.enum(["corner", "lower", "list", "progress", "names", "timeline"]).optional(),
  items: z.array(z.string().max(80)).max(4).optional(),
  photo: z.string().max(200).optional(),
  percent: z.number().optional(),
  look: z.enum(SPLIT_LOOKS).optional(),
  /** A split screen that shows a photo rather than a video. */
  still: z.boolean().optional(),
  punch_in: z.boolean().default(false),
});

export const scenePlanSchema = z.object({
  scenes: z.array(sceneSchema).min(1).max(120),
  /** b-roll search words → the stock video used. */
  clips: z.record(z.string(), z.string()).default({}),
  /** b-roll search words → the stock photo used. */
  photos: z.record(z.string(), z.string()).default({}),
  /** The style kit it was drawn with: a re-edit keeps the same look. */
  kit: z.enum(STYLE_KIT_NAMES).optional(),
});

export type ScenePlan = z.infer<typeof scenePlanSchema>;

export const CHANGE_ACTIONS = ["new_clip", "photo", "card", "face", "remove_card", "new_text"] as const;
export type ChangeAction = (typeof CHANGE_ACTIONS)[number];

export const ACTION_LABELS: Record<ChangeAction, string> = {
  new_clip: "Use a different video clip",
  photo: "Show a photo instead",
  card: "Show a small card instead",
  face: "Show only the speaker",
  remove_card: "Remove the card or words",
  new_text: "Change the words on screen",
};

export const sceneChangeSchema = z.object({
  /** The scene's number as shown to the team (1 is the first). */
  scene: z.number().int().min(1).max(120),
  action: z.enum(CHANGE_ACTIONS),
  /** English stock search words for new_clip / photo ("" = keep the old ones). */
  search: z.string().max(100).default(""),
  /** New on-screen words for new_text / card ("" = keep). */
  text: z.string().max(120).default(""),
});

export type SceneChange = z.infer<typeof sceneChangeSchema>;

const footage = (type: Scene["type"]) => type === "split" || type === "broll_circle" || type === "before_after";
const firstLabel = (broll: string | undefined) => (broll ?? "").split("|")[0]!.trim();

/** The opening and the closing card stay: only their words can change. */
export function canChange(plan: ScenePlan, change: SceneChange): boolean {
  const scene = plan.scenes[change.scene - 1];
  if (!scene) return false;
  const fixed = change.scene === 1 || scene.type === "end_card";
  return !fixed || change.action === "new_text" || change.action === "remove_card";
}

/**
 * The plan with the changes made, and the clips that must not come back. The opening and the end
 * card only accept new words. A later change to the same scene wins.
 */
export function applyChanges(plan: ScenePlan, changes: SceneChange[]): { plan: ScenePlan; avoid: string[] } {
  const scenes: ScenePlan["scenes"] = plan.scenes.map((s) => ({ ...s }));
  const clips = { ...plan.clips };
  const photos = { ...plan.photos };
  const avoid = new Set<string>();

  /** The old media of a search is dropped (and, when it was disliked, never picked again). */
  const drop = (label: string) => {
    for (const map of [clips, photos]) {
      if (map[label]) avoid.add(map[label]!);
      delete map[label];
    }
  };

  for (const change of changes) {
    if (!canChange(plan, change)) continue;
    const scene = scenes[change.scene - 1]!;
    const old = firstLabel(scene.broll) || scene.photo || "";
    const text = change.text.trim() || scene.text || "";

    if (change.action === "new_clip" || change.action === "photo") {
      const label = change.search.trim() || old || "business people";
      // Disliked: the old picture goes, even when the search words stay the same.
      if (old) drop(old);
      if (!footage(scene.type) || change.action === "photo") scene.type = "split";
      scene.broll = label;
      scene.still = change.action === "photo";
      delete scene.card;
      delete scene.photo;
      delete scene.percent;
    } else if (change.action === "card") {
      if (old) drop(old);
      Object.assign(scene, { type: "side_card" as const, card: "lower" as const, text });
      delete scene.items;
      delete scene.photo;
      delete scene.look;
      delete scene.still;
    } else if (change.action === "face" || (change.action === "remove_card" && (scene.type === "face_card" || scene.type === "side_card"))) {
      if (old) drop(old);
      Object.assign(scene, { type: "full_face" as const });
      for (const key of ["text", "broll", "card", "photo", "percent", "look", "still", "items"] as const) delete scene[key];
    } else if (change.action === "remove_card") {
      delete scene.look;
    } else if (change.text.trim()) {
      scene.text = change.text.trim();
    }
  }
  return { plan: { scenes, clips, photos, ...(plan.kit ? { kit: plan.kit } : {}) }, avoid: [...avoid] };
}

/** One scene in plain words for the team's list. */
export function describeScene(scene: ScenePlan["scenes"][number]): string {
  const search = firstLabel(scene.broll);
  const words = scene.text ? ` "${scene.text.split("|").join(" / ")}"` : "";
  switch (scene.type) {
    case "full_face":
      return "Speaker only";
    case "split":
      return `Split screen: ${scene.still ? "photo" : "video"} of "${search}"${scene.look ? ` with a ${scene.look} card` : ""}`;
    case "broll_circle":
      return `Full screen video of "${search}", speaker in a circle`;
    case "side_card":
      return `Speaker with a ${scene.card ?? "small"} card${words}`;
    case "stat":
      return `Big number${words}`;
    case "face_card":
      return `Speaker with a point card${words}`;
    case "end_card":
      return "Closing card";
    default:
      return `${scene.type.replace(/_/g, " ")}${words}`;
  }
}
