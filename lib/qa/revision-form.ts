import { z } from "zod";
import { parsePercent } from "@/lib/music-levels";
import { brollFixSchema, cardFixSchema, faceAdjustSchema, wordFixSchema, type BrollFix } from "@/lib/template-edit";
import type { WordFix } from "@/lib/word-fix";
import { isPlainCardFix, type CardFix } from "@/lib/card-fix";
import { normaliseHex, type FaceAdjust } from "@/lib/templates";
import { parseBackground, type StudioBackground } from "@/lib/studio-background";
import type { Proposal } from "@/lib/qa/revision";
import { CHANGE_ACTIONS, sceneChangeSchema, type SceneChange } from "@/lib/scene-revision";

// Forms of the QA re-edit panel (components/admin/revision-panel.tsx). Pure.

export type RevisionState = {
  status: "idle" | "ok" | "error";
  message: string;
  /** After "See what will change": what the team confirms. */
  proposal?: Proposal & { comment: string; lines: string[] };
};

export const IDLE_REVISION: RevisionState = { status: "idle", message: "" };

const uuid = z.string().uuid();

/** A track's file name from the music list ("" = keep the music). */
const musicOf = (form: FormData) => {
  const name = String(form.get("music") ?? "");
  return /^[A-Za-z0-9._ ()-]{1,200}\.(mp3|m4a|aac|wav|ogg)$/i.test(name) ? name : undefined;
};

/** The volume slider's percent (absent = keep the volume). */
const volumeOf = (form: FormData) => parsePercent(String(form.get("music_volume") ?? ""));

/** "See what will change": the comment plus action_<n> / search_<n> / text_<n> picked next to scenes. */

export function previewFromForm(form: FormData): { videoId: string; comment: string; picked: SceneChange[]; music?: string; volume?: number } | null {
  const videoId = uuid.safeParse(form.get("video_id"));
  if (!videoId.success) return null;
  const picked: SceneChange[] = [];
  for (let n = 1; n <= 120; n++) {
    const action = String(form.get(`action_${n}`) ?? "");
    if (!(CHANGE_ACTIONS as readonly string[]).includes(action)) continue;
    const change = sceneChangeSchema.safeParse({
      scene: n,
      action,
      search: String(form.get(`search_${n}`) ?? "").slice(0, 100),
      text: String(form.get(`text_${n}`) ?? "").slice(0, 120),
    });
    if (change.success) picked.push(change.data);
  }
  const music = musicOf(form);
  const volume = volumeOf(form);
  return {
    videoId: videoId.data,
    comment: String(form.get("comment") ?? "").slice(0, 600),
    picked,
    ...(music ? { music } : {}),
    ...(volume ? { volume } : {}),
  };
}

/** The face section of the re-edit box (template videos): the nudge and "no circle". */
export type FaceChange = { adjust: FaceAdjust | null; noCircle: boolean };

function faceOf(form: FormData): FaceChange | undefined {
  if (form.get("face_change") !== "1") return undefined;
  const adjust = faceAdjustSchema.safeParse({
    x: Number(form.get("face_x")),
    y: Number(form.get("face_y")),
    zoom: Number(form.get("face_zoom")),
  });
  if (!adjust.success) return undefined;
  const plain = adjust.data.x === 0 && adjust.data.y === 0 && adjust.data.zoom === 1;
  return {
    adjust: plain ? null : adjust.data,
    noCircle: form.get("no_circle") === "1",
  };
}

/** The "Words on screen" box (Studio Pop): every part's hand fix ([] = back to the automatic places). */
function wordsOf(form: FormData): WordFix[] | undefined {
  if (form.get("word_change") !== "1") return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("word_fixes") ?? "[]"));
  } catch {
    return undefined;
  }
  const fixes = z.array(wordFixSchema).max(40).safeParse(raw);
  if (!fixes.success) return undefined;
  // A row left as the system made it is not saved.
  return fixes.data.filter((f) => f.hide || f.place !== "auto" || f.size !== 1 || f.dx !== 0 || f.dy !== 0);
}

/** The "Cards on screen" box (Studio Pop): every part's hand fix ([] = back to the system's choice). */
function cardsOf(form: FormData): CardFix[] | undefined {
  if (form.get("card_change") !== "1") return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("card_fixes") ?? "[]"));
  } catch {
    return undefined;
  }
  const fixes = z.array(cardFixSchema).max(40).safeParse(raw);
  if (!fixes.success) return undefined;
  return fixes.data.filter((f) => !isPlainCardFix(f));
}

/** The "B-roll per scene" box (every template): only the parts the team changed. */
function brollOf(form: FormData): BrollFix[] | undefined {
  if (form.get("broll_change") !== "1") return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("broll_fixes") ?? "[]"));
  } catch {
    return undefined;
  }
  const fixes = z.array(brollFixSchema).max(40).safeParse(raw);
  if (!fixes.success || fixes.data.length === 0) return undefined;
  // One fix a part (the last one wins).
  return [...new Map(fixes.data.map((f) => [f.part, f])).values()];
}

/** The "Colour and background" box (every template). colour null = the template's own; background only on a studio template. */
export type LookChange = { colour: string | null; background?: StudioBackground | null };

function lookOf(form: FormData): LookChange | undefined {
  if (form.get("look_change") !== "1") return undefined;
  const typed = String(form.get("colour") ?? "").trim();
  const colour = typed ? normaliseHex(typed) : null;
  // A colour that cannot be read is no change at all, never a silent "template colours".
  if (typed && !colour) return undefined;
  if (form.get("background") === null) return { colour };
  const raw = String(form.get("background"));
  const background = parseBackground(raw);
  if (raw && !background) return undefined;
  return { colour, background };
}

/** "Re-edit now" (the confirmed change list), "Apply to video" (music only) and the face section. */
export function startFromForm(form: FormData): {
  videoId: string;
  comment: string;
  summary: string;
  changes: SceneChange[];
  music?: string;
  volume?: number;
  face?: FaceChange;
  words?: WordFix[];
  cards?: CardFix[];
  renew?: "all";
  broll?: BrollFix[];
  look?: LookChange;
} | null {
  const videoId = uuid.safeParse(form.get("video_id"));
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("changes") ?? ""));
  } catch {
    return null;
  }
  const changes = z.array(sceneChangeSchema).max(120).safeParse(raw);
  const music = musicOf(form);
  const volume = volumeOf(form);
  const face = faceOf(form);
  const words = wordsOf(form);
  const cards = cardsOf(form);
  // "Pick new B-roll" (Upload & Edit): new pictures for every B-roll part.
  const renew = form.get("renew_all") === "1" ? ("all" as const) : undefined;
  const broll = brollOf(form);
  const look = lookOf(form);
  if (!videoId.success || !changes.success || (changes.data.length === 0 && !music && !volume && !face && !words && !cards && !renew && !broll && !look)) return null;
  return {
    videoId: videoId.data,
    comment: String(form.get("comment") ?? ""),
    summary: String(form.get("summary") ?? ""),
    changes: changes.data,
    ...(music ? { music } : {}),
    ...(volume ? { volume } : {}),
    ...(face ? { face } : {}),
    ...(words ? { words } : {}),
    ...(cards ? { cards } : {}),
    ...(renew ? { renew } : {}),
    ...(broll ? { broll } : {}),
    ...(look ? { look } : {}),
  };
}
