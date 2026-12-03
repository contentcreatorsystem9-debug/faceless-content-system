import type { SceneType, StyleKitName } from "@/lib/style-kits";

// Soft sound effects (owner, 3 Dec 2026): a "whoosh" when the picture changes, a "pop" when a
// card appears and a "click" when the pointer presses a follow / share button. We make the sounds ourselves with FFmpeg (nothing to download or license), as one
// quiet track the length of the video, mixed over voice and music (lib/music.ts). Pure.

export type SfxCue = { at_s: number; kind: "pop" | "whoosh" | "click" };

/** Which kits have sounds: the calm one has none, the professional one only pops. */
const KIT_SOUNDS: Record<StyleKitName, SfxCue["kind"][]> = {
  energetic: ["pop", "whoosh", "click"],
  premium: ["pop", "whoosh", "click"],
  professional: ["pop", "click"],
  trust: [],
};

const PICTURE: readonly SceneType[] = ["split", "broll_circle", "before_after", "map_pin", "document_zoom", "end_card"];
const CARD: readonly SceneType[] = ["face_card", "side_card", "stat", "myth_fact", "checklist", "review_card", "question"];
/** Two sounds closer than this would blur into noise. */
const MIN_GAP_S = 1;

/** `clicks`: the times the pointer presses a button (always heard, however close together). */
export function sfxCues(scenes: { type: SceneType; start_s: number }[], kit: StyleKitName, clicks: number[] = []): SfxCue[] {
  const allowed = KIT_SOUNDS[kit];
  const cues: SfxCue[] = [];
  for (const [i, scene] of scenes.entries()) {
    if (i === 0) continue;
    const kind = PICTURE.includes(scene.type) ? "whoosh" : CARD.includes(scene.type) ? "pop" : null;
    if (!kind || !allowed.includes(kind)) continue;
    if (cues.length > 0 && scene.start_s - cues.at(-1)!.at_s < MIN_GAP_S) continue;
    cues.push({ at_s: scene.start_s, kind });
  }
  if (!allowed.includes("click")) return cues;
  return [...cues, ...clicks.map((at_s) => ({ at_s, kind: "click" as const }))].sort((a, b) => a.at_s - b.at_s);
}

const SOURCES: Record<SfxCue["kind"], string> = {
  // A mouse click: a very short bright tick.
  click: "sine=frequency=1600:sample_rate=48000:duration=0.05,afade=t=in:d=0.002,afade=t=out:st=0.005:d=0.045,volume=-1dB",
  // A short rounded blip.
  pop: "sine=frequency=520:sample_rate=48000:duration=0.14,afade=t=in:d=0.008,afade=t=out:st=0.02:d=0.12,volume=-3dB",
  // A breath of filtered noise that swells and goes.
  whoosh: "anoisesrc=color=pink:sample_rate=48000:duration=0.4:seed=7,highpass=f=500,lowpass=f=3500,afade=t=in:d=0.24,afade=t=out:st=0.24:d=0.16,volume=-4dB",
};

/** The ffmpeg arguments that write the sound track to `output` (a .wav). */
export function buildSfxArgs(input: { cues: SfxCue[]; durationS: number; output: string }): string[] {
  const duration = Math.round(input.durationS * 1000) / 1000;
  const delayed = input.cues.map(
    (cue, i) => `[${i + 1}:a]aformat=channel_layouts=stereo,adelay=${Math.max(0, Math.round(cue.at_s * 1000))}:all=1[c${i}]`,
  );
  const mix = `[0:a]${input.cues.map((_, i) => `[c${i}]`).join("")}amix=inputs=${input.cues.length + 1}:duration=first:normalize=0[out]`;
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo:d=${duration}`,
    ...input.cues.flatMap((cue) => ["-f", "lavfi", "-i", SOURCES[cue.kind]]),
    "-filter_complex", [...delayed, mix].join(";"),
    "-map", "[out]", "-c:a", "pcm_s16le", input.output,
  ];
}
