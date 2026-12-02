import type { z } from "zod";
import type { scriptOutput } from "@/lib/ai-schemas";
import { findPhrase, type TimedWord } from "@/lib/broll";
import { SCENES } from "@/lib/qa/config";
import type { Beat, SplitLook } from "@/lib/style-kits";

// The script's beats (scripts.edit_plan.beats: role + the first words of each part) → timed
// beats, using the caption words (lib/captions.ts alignWords: display_text words with the
// speech-to-text timings). Pure. lib/style-kits.ts planScenes then picks each beat's scene.
//
// Rules:
//  - a beat starts when its at_words are said, searching forward from the beat before it;
//  - a beat whose words are not found is dropped (the part before it simply lasts longer);
//  - the first kept beat starts at 0 and the last one ends at the video's end;
//  - a beat shorter than SCENES.min_scene_s joins the beat before it;
//  - fewer than 2 beats left → null (no scenes: the editor makes a plain edit).

/** The director adds `look` (the card over a split screen); saved scripts have none. */
export type ScriptBeat = z.infer<typeof scriptOutput>["edit_plan"]["beats"][number] & {
  look?: SplitLook | "none";
  names?: string[];
  timeline?: string[];
};

const round = (n: number) => Math.round(n * 1000) / 1000;

export function timeBeats(beats: ScriptBeat[], words: TimedWord[], durationS: number): Beat[] | null {
  if (beats.length < 2 || words.length === 0 || !(durationS > 0)) return null;
  const found: { beat: ScriptBeat; start: number }[] = [];
  let after = -1;
  for (const beat of beats) {
    const hit = findPhrase(words, beat.at_words).find((h) => h.first > after);
    if (!hit) continue;
    after = hit.first;
    found.push({ beat, start: words[hit.first].start_s });
  }
  if (found.length === 0) return null;
  found[0].start = 0;

  // Too-short beats join the one before (checked against the next kept start).
  const kept: typeof found = [];
  for (const [i, item] of found.entries()) {
    const nextStart = i + 1 < found.length ? found[i + 1].start : durationS;
    if (kept.length > 0 && nextStart - item.start < SCENES.min_scene_s && i + 1 < found.length) continue;
    kept.push(item);
  }
  // The last beat too short (e.g. a cta said in the final half second) → it joins the one before.
  if (kept.length > 1 && durationS - kept[kept.length - 1].start < SCENES.min_scene_s) kept.pop();
  if (kept.length < 2) return null;

  return kept.map((item, i) => ({
    role: item.beat.role,
    start_s: round(item.start),
    end_s: round(i + 1 < kept.length ? kept[i + 1].start : durationS),
    ...(item.beat.text.trim() ? { text: item.beat.text.trim() } : {}),
    ...(item.beat.broll.trim() ? { broll: item.beat.broll.trim() } : {}),
    ...(item.beat.look ? { look: item.beat.look } : {}),
    ...(item.beat.names?.length ? { names: item.beat.names } : {}),
    ...(item.beat.timeline?.length ? { timeline: item.beat.timeline } : {}),
  }));
}
