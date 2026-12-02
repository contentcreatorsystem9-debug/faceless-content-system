import { z } from "zod";
import { isMusicLevel, type MusicLevel } from "@/lib/music-levels";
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

/** "See what will change": the comment plus action_<n> / search_<n> / text_<n> picked next to scenes. */
const levelOf = (form: FormData) => {
  const value = String(form.get("music_level") ?? "");
  return isMusicLevel(value) ? value : undefined;
};

export function previewFromForm(form: FormData): { videoId: string; comment: string; picked: SceneChange[]; music?: string; level?: MusicLevel } | null {
  const videoId = uuid.safeParse(form.get("video_id"));
  if (!videoId.success) return null;
  const picked: SceneChange[] = [];
  for (let n = 1; n <= 30; n++) {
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
  const level = levelOf(form);
  return {
    videoId: videoId.data,
    comment: String(form.get("comment") ?? "").slice(0, 600),
    picked,
    ...(music ? { music } : {}),
    ...(level ? { level } : {}),
  };
}

/** "Re-edit now": the confirmed change list. */
export function startFromForm(
  form: FormData,
): { videoId: string; comment: string; summary: string; changes: SceneChange[]; music?: string; level?: MusicLevel } | null {
  const videoId = uuid.safeParse(form.get("video_id"));
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("changes") ?? ""));
  } catch {
    return null;
  }
  const changes = z.array(sceneChangeSchema).max(30).safeParse(raw);
  const music = musicOf(form);
  const level = levelOf(form);
  if (!videoId.success || !changes.success || (changes.data.length === 0 && !music && !level)) return null;
  return {
    videoId: videoId.data,
    comment: String(form.get("comment") ?? ""),
    summary: String(form.get("summary") ?? ""),
    changes: changes.data,
    ...(music ? { music } : {}),
    ...(level ? { level } : {}),
  };
}
