import { TEMPLATE_H, TEMPLATE_W, type FaceFit } from "@/lib/templates";

// Where the speaker is, second by second (owner, 17 Dec 2026: "video kisi bhi type ki ho, system
// sahi edit kare"). An upload can be anything: one person talking, or a video that is already edited
// (number screens, maps, split screens with the speaker in a small box or a corner circle, stock
// clips with other people, an end card). Studio Pop cuts the speaker out and builds around the head,
// so it must know, for every part, whether the speaker is really there and where.
//
// The face finder (lib/face-find.ts) looks at two frames a second. The main speaker is the biggest
// face that comes back most often at the same height. A part shows the speaker only when most of its
// frames have that face at about that size and place; any other part ("plain") plays the uploaded
// picture as it is, with nothing drawn over it. Everything here is pure (the frames are read in
// lib/face-find.ts), so it is tested without a video.

/** Frames looked at per second. */
export const TRACK_FPS = 2;

/** One look: the biggest sure face on that frame (1080x1920 screen terms), or none. */
export type TrackFace = { x: number; y: number; size: number } | null;

export type SpeakerTrack = {
  /** Seconds between looks (1 / TRACK_FPS). */
  step_s: number;
  faces: TrackFace[];
};

/** A face counts as the speaker at this share of the main face's size or more (a corner circle is far smaller). */
const SIZE_SHARE = 0.6;
/** ...and this close to the main face's place (a split screen puts the face much lower). */
const MAX_DX = 0.25 * TEMPLATE_W;
const MAX_DY = 0.16 * TEMPLATE_H;
/** Share of a part's looks that must show the speaker. */
const PART_SHARE = 0.6;
/** Height bands used to find where the main face usually is. */
const BAND = 120;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};
const round = (n: number) => Math.round(n);

/**
 * The main speaker: among the bigger faces (at least SIZE_SHARE of the 75th-percentile size), the
 * height where they sit most often; the middle value of those faces. Null = no face to speak of.
 */
export function mainSpeaker(track: SpeakerTrack): FaceFit | null {
  const seen = track.faces.filter((f): f is NonNullable<TrackFace> => f !== null);
  if (seen.length < 3) return null;
  const sizes = [...seen.map((f) => f.size)].sort((a, b) => a - b);
  const big = sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.75))]!;
  const large = seen.filter((f) => f.size >= SIZE_SHARE * big);
  const bands = new Map<number, number>();
  for (const f of large) bands.set(Math.floor(f.y / BAND), (bands.get(Math.floor(f.y / BAND)) ?? 0) + 1);
  // The busiest band with its neighbours (a face nodding crosses a band line).
  let best = 0;
  let bestCount = -1;
  for (const band of bands.keys()) {
    const count = (bands.get(band - 1) ?? 0) + bands.get(band)! + (bands.get(band + 1) ?? 0);
    if (count > bestCount) {
      best = band;
      bestCount = count;
    }
  }
  const core = large.filter((f) => Math.abs(Math.floor(f.y / BAND) - best) <= 1);
  return { x: round(median(core.map((f) => f.x))), y: round(median(core.map((f) => f.y))), size: round(median(core.map((f) => f.size))) };
}

/** Is this look the main speaker (about the same size and place)? */
export function isSpeaker(face: TrackFace, main: FaceFit): face is NonNullable<TrackFace> {
  return face !== null && face.size >= SIZE_SHARE * main.size && face.size <= main.size / SIZE_SHARE && Math.abs(face.x - main.x) <= MAX_DX && Math.abs(face.y - main.y) <= MAX_DY;
}

export type PartSpeaker = {
  /** The speaker is in this part (the cut-out and the head-anchored words are used). */
  present: boolean;
  /** Where the face is in this part (the middle of its looks), or the main face when present without own looks. */
  face: FaceFit | null;
};

/**
 * For each part [start, end): is the speaker there, and where is the face in that part. No track
 * (the finder failed) = every part shows the speaker at the main face (the old behaviour: nothing
 * is known, so nothing is taken away).
 */
export function speakerParts(track: SpeakerTrack | null, parts: { start_s: number; end_s: number }[], fallback: FaceFit | null): PartSpeaker[] {
  const main = track ? mainSpeaker(track) : null;
  if (!track || !main) {
    // Looked and found no face at all: nothing to cut out anywhere.
    if (track && track.faces.length > 0) return parts.map(() => ({ present: false, face: null }));
    return parts.map(() => ({ present: true, face: fallback }));
  }
  return parts.map((p) => {
    const from = Math.max(0, Math.floor(p.start_s / track.step_s + 1e-6));
    const to = Math.min(track.faces.length, Math.ceil(p.end_s / track.step_s - 1e-6));
    const looks = track.faces.slice(from, Math.max(from, to));
    if (looks.length === 0) return { present: true, face: main };
    const hits = looks.filter((f) => isSpeaker(f, main));
    if (hits.length < PART_SHARE * looks.length) return { present: false, face: null };
    return {
      present: true,
      face: { x: round(median(hits.map((f) => f.x))), y: round(median(hits.map((f) => f.y))), size: round(median(hits.map((f) => f.size))) },
    };
  });
}

// ---------------------------------------------------------------------------
// The drawn picture checked against the upload (the safety net for videos nobody thought of)
// ---------------------------------------------------------------------------

/** A small frame of RGB pixels. */
export type SmallFrame = Uint8Array;

/** Share of a frame's pixels that are (almost) one colour: 1 = a flat, empty picture. Pure. */
export function flatShare(rgb: SmallFrame): number {
  const n = Math.floor(rgb.length / 3);
  if (n === 0) return 1;
  const counts = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    // Colours in steps of 24 (soft gradients and video noise still count as one colour).
    const key = ((rgb[i * 3]! / 24) | 0) * 1024 + ((rgb[i * 3 + 1]! / 24) | 0) * 32 + ((rgb[i * 3 + 2]! / 24) | 0);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let top = 0;
  for (const [key, count] of counts) {
    // A colour and its next steps together (a dark vignette spans two or three steps).
    let near = count;
    for (const d of [-1025, -1024, -1023, -33, -32, -31, -1, 1, 31, 32, 33, 1023, 1024, 1025]) near += counts.get(key + d) ?? 0;
    top = Math.max(top, near);
  }
  return top / n;
}

/** A frame this flat or flatter is empty. */
export const EMPTY_FLAT = 0.9;
/**
 * Black Studio's background is black on purpose: a far speaker in a dark suit measured 0.90 there
 * (22 Dec 2026), so only a picture with next to nothing on it counts as empty.
 */
export const EMPTY_FLAT_BLACK = 0.965;
/** Empty this long (where the upload was not) = the drawn video failed. */
export const EMPTY_MAX_S = 1.5;

/**
 * Where the drawn video is empty while the upload at the same moment is not (the speaker was cut
 * out of a frame that had no speaker, a block drew nothing...). Returns the longest such stretch in
 * seconds and when it starts. `until_s` = where the end card begins (not checked). Pure.
 */
export function emptyStretch(drawn: SmallFrame[], upload: SmallFrame[], stepS: number, untilS: number, flat = EMPTY_FLAT): { start_s: number; length_s: number } {
  let best = { start_s: 0, length_s: 0 };
  let runStart = -1;
  const frames = Math.min(drawn.length, upload.length, Math.floor(untilS / stepS + 1e-6));
  for (let i = 0; i <= frames; i++) {
    const empty = i < frames && flatShare(drawn[i]!) >= flat && flatShare(upload[i]!) < EMPTY_FLAT;
    if (empty && runStart < 0) runStart = i;
    if (!empty && runStart >= 0) {
      const length = (i - runStart) * stepS;
      if (length > best.length_s) best = { start_s: runStart * stepS, length_s: length };
      runStart = -1;
    }
  }
  return best;
}

/**
 * The end card's still picture must show the speaker: the planned moment when the look there is
 * the speaker, else the nearest look that is. No speaker anywhere = the planned moment. Pure.
 */
export function speakerStill(track: SpeakerTrack | null, plannedS: number): number {
  const main = track ? mainSpeaker(track) : null;
  if (!track || !main) return plannedS;
  const at = Math.round(plannedS / track.step_s);
  for (let d = 0; d < track.faces.length; d++) {
    for (const i of [at - d, at + d]) {
      if (i >= 0 && i < track.faces.length && isSpeaker(track.faces[i]!, main)) return Math.round(i * track.step_s * 1000) / 1000;
    }
  }
  return plannedS;
}
