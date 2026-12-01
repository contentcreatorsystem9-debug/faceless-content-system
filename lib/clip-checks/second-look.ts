import type { FaceFrames } from "@/lib/clip-checks/evaluate";
import { CLIP_CHECKS } from "@/lib/qa/config";

// The AI face check is a judgement, and a judgement flips: the same good clip once said "2 faces"
// (a dark patch on the wall) and "3 of 6 clear" and, a minute later, "6 of 6 clear". A good client
// must not be sent back for a coin toss. So when the first answer would send the clip back, the
// model is asked ONCE more, and a frame only counts as a problem when BOTH answers agree on it.
// A real problem (no face, sunglasses, a second person) fails both times and still stops the clip.
// The team also watches every clip before it is approved. One extra call, only when needed.

/** Would these frames fail the "one face" or the "face clear" check? */
export function needsSecondLook(frames: FaceFrames): boolean {
  const clear = frames.filter((f) => f.faces === 1 && f.face_clear).length;
  return frames.some((f) => f.faces !== 1) || clear < CLIP_CHECKS.min_clear_face_frames;
}

/**
 * Frame by frame: the face count is 1 when either answer says 1 (otherwise the first answer),
 * and the face is clear when either answer says so. Both lists must be the same length.
 */
export function mergeFaceAnswers(first: FaceFrames, second: FaceFrames): FaceFrames {
  return first.map((a, i) => {
    const b = second[i]!;
    const faces = a.faces === 1 || b.faces === 1 ? 1 : a.faces;
    const clear = (a.faces === 1 && a.face_clear) || (b.faces === 1 && b.face_clear);
    return { faces, face_clear: faces === 1 && clear };
  });
}

/**
 * Asks the face check once, and again only when the first answer would fail the clip. A second
 * call that fails or comes back with a different number of frames is ignored: the first answer
 * stands (the clip is then judged exactly as it was before this second look existed).
 */
export async function faceCheckWithSecondLook(ask: () => Promise<{ frames: FaceFrames }>): Promise<{ frames: FaceFrames; askedTwice: boolean }> {
  const first = await ask();
  if (!needsSecondLook(first.frames)) return { frames: first.frames, askedTwice: false };
  const second = await ask().catch(() => null);
  if (!second || second.frames.length !== first.frames.length) return { frames: first.frames, askedTwice: false };
  return { frames: mergeFaceAnswers(first.frames, second.frames), askedTwice: true };
}
