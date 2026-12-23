import type { Box } from "@/lib/studio-layout";

// The Studio Pop self-check (owner, 18 Dec 2026: "the system catches and fixes its own word and card
// position mistakes"). The layout first places words around an ESTIMATE of the head (from the face
// size). With the speaker cut out, we also know exactly where the person is: the alpha of person.webm,
// read small (108 x 192) twice a second. The layout then measures, on every frame it matters, how much
// of a big word behind the speaker the person really hides (head, hair, shoulders, a raised hand) and
// where the head really is, and moves what is covered. No AI and nothing paid: one FFmpeg pass.

/** Mask size (a tenth of the 1080 x 1920 frame) and how often one is read. */
export const MASK_W = 108;
export const MASK_H = 192;
export const MASK_FPS = 2;
const FRAME_W = 1080;
const FRAME_H = 1920;

/** One small alpha picture of the cut-out speaker: 0 = empty, 255 = person. */
export type PersonMask = { at_s: number; data: Uint8Array };

/** FFmpeg: the alpha of the transparent person video as raw gray frames (libvpx-vp9 keeps the alpha). */
export function personMaskArgs(input: { input: string; output: string }): string[] {
  return [
    "-y",
    "-v",
    "error",
    "-c:v",
    "libvpx-vp9",
    "-i",
    input.input,
    "-an",
    "-vf",
    `fps=${MASK_FPS},scale=${MASK_W}:${MASK_H}:flags=area,format=yuva420p,alphaextract`,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "gray",
    input.output,
  ];
}

/** Splits FFmpeg's raw output into one mask per half second (a half-finished last frame is dropped). */
export function readMasks(raw: Uint8Array): PersonMask[] {
  const size = MASK_W * MASK_H;
  const out: PersonMask[] = [];
  for (let i = 0; (i + 1) * size <= raw.length; i++) out.push({ at_s: i / MASK_FPS, data: raw.subarray(i * size, (i + 1) * size) });
  return out;
}

/** A body that ends this close to the frame's bottom is not moved (px). */
const NEARLY_DOWN = 60;
/** The most a body is moved down (px). */
const MAX_DROP = 520;

/**
 * How far down the cut-out must move so the body ends at the bottom of the frame (23 Dec 2026: a
 * speaker at a table was cut flat where the table was and hung in the air). The body is followed from
 * the top of the head, row by row, until it stops; the middle value of the whole video counts, so a
 * frame where a piece of the table came along changes nothing. A multiple of 10 (one mask row); 0 = stay.
 */
export function bodyDrop(masks: PersonMask[]): number {
  const ends: number[] = [];
  for (const { data } of masks) {
    const wide = Array.from({ length: MASK_H }, (_, y) => {
      let n = 0;
      for (let x = 0; x < MASK_W; x++) if (data[y * MASK_W + x]! > 127) n++;
      return n;
    });
    const top = wide.findIndex((n) => n >= 3);
    if (top < 0) continue;
    const least = Math.max(3, Math.max(...wide) * 0.15);
    let end = top;
    while (end < MASK_H && (wide[end]! >= least || end < top + 12)) end++;
    ends.push(end);
  }
  if (!ends.length) return 0;
  const gap = (MASK_H - ends.sort((a, b) => a - b)[Math.floor(ends.length / 2)]!) * (FRAME_H / MASK_H);
  // Two rows more than the gap: the camera's float never shows the cut edge.
  return gap <= NEARLY_DOWN ? 0 : Math.min(MAX_DROP, gap + 20);
}

/** The same mask with the person `drop` px lower. */
export function lowerMask(mask: PersonMask, drop: number): PersonMask {
  const rows = Math.round((drop / FRAME_H) * MASK_H);
  const data = new Uint8Array(MASK_W * MASK_H);
  data.set(mask.data.subarray(0, (MASK_H - rows) * MASK_W), rows * MASK_W);
  return { at_s: mask.at_s, data };
}

/** The masks seen during [start, end] (at least the nearest one, so a short part is still checked). */
export function masksIn(masks: PersonMask[], start: number, end: number): PersonMask[] {
  const inside = masks.filter((m) => m.at_s >= start - 0.01 && m.at_s <= end + 0.01);
  if (inside.length || !masks.length) return inside;
  const mid = (start + end) / 2;
  return [masks.reduce((a, b) => (Math.abs(b.at_s - mid) < Math.abs(a.at_s - mid) ? b : a))];
}

/**
 * The person is drawn scaled about the bottom middle of the frame (the shot size of the block,
 * lib/studio-layout.ts SHOT). Where a frame point comes from in the person video.
 */
function source(x: number, y: number, scale: number): [number, number] {
  return [FRAME_W / 2 + (x - FRAME_W / 2) / scale, FRAME_H - (FRAME_H - y) / scale];
}
const toFrame = (sx: number, sy: number, scale: number): [number, number] => [FRAME_W / 2 + (sx - FRAME_W / 2) * scale, FRAME_H - (FRAME_H - sy) * scale];

function isPerson(mask: PersonMask, sx: number, sy: number): boolean {
  const mx = Math.floor((sx / FRAME_W) * MASK_W);
  const my = Math.floor((sy / FRAME_H) * MASK_H);
  if (mx < 0 || my < 0 || mx >= MASK_W || my >= MASK_H) return false;
  return mask.data[my * MASK_W + mx]! > 127;
}

/** How much of a frame box the person really covers on this mask (0 to 1), sampled every 12 px. */
export function maskCoverage(box: Box, mask: PersonMask, scale: number): number {
  const x0 = Math.max(0, box.x0);
  const x1 = Math.min(FRAME_W, box.x1);
  const y0 = Math.max(0, box.y0);
  const y1 = Math.min(FRAME_H, box.y1);
  if (x1 <= x0 || y1 <= y0) return 0;
  let hit = 0;
  let all = 0;
  for (let y = y0 + 6; y < y1; y += 12) {
    for (let x = x0 + 6; x < x1; x += 12) {
      all++;
      const [sx, sy] = source(x, y, scale);
      if (isPerson(mask, sx, sy)) hit++;
    }
  }
  return all ? hit / all : 0;
}

/**
 * Where the head really is on this mask, in frame pixels: from the top of the person down one head
 * height (from the face size), as wide as the person is there. Null when the mask holds no person.
 */
export function headFromMask(mask: PersonMask, scale: number, faceSize: number): Box | null {
  let top = -1;
  for (let my = 0; my < MASK_H && top < 0; my++) {
    let n = 0;
    for (let mx = 0; mx < MASK_W; mx++) if (mask.data[my * MASK_W + mx]! > 127) n++;
    if (n >= 3) top = my;
  }
  if (top < 0) return null;
  const rows = Math.max(3, Math.round(((1.4 * faceSize) / FRAME_H) * MASK_H));
  // The head is the middle run of person pixels on each row (a hand held up beside it is left out).
  // The skull's width is read over the top 0.9 face sizes; the head ends where the person gets
  // clearly wider than that (the neck widening into the shoulders, even slowly).
  let x0 = MASK_W;
  let x1 = -1;
  let centre = -1;
  let widest = 0;
  let bottom = Math.min(MASK_H, top + rows);
  const skull = Math.max(3, Math.round(((0.9 * faceSize) / FRAME_H) * MASK_H));
  for (let my = top; my < bottom; my++) {
    const cols: number[] = [];
    for (let mx = 0; mx < MASK_W; mx++) if (mask.data[my * MASK_W + mx]! > 127) cols.push(mx);
    if (!cols.length) continue;
    if (centre < 0) centre = (cols[0]! + cols.at(-1)!) / 2;
    // The run that holds the centre of the top of the head.
    let a = cols.findIndex((c) => c >= centre - 1);
    if (a < 0) a = cols.length - 1;
    let lo = a;
    let hi = a;
    while (lo > 0 && cols[lo - 1] === cols[lo]! - 1) lo--;
    while (hi < cols.length - 1 && cols[hi + 1] === cols[hi]! + 1) hi++;
    const width = cols[hi]! - cols[lo]! + 1;
    if (my - top >= skull && width > widest * 1.35) {
      bottom = my;
      break;
    }
    if (my - top < skull) widest = Math.max(widest, width);
    x0 = Math.min(x0, cols[lo]!);
    x1 = Math.max(x1, cols[hi]!);
  }
  if (x1 < x0) return null;
  const [fx0, fy0] = toFrame((x0 / MASK_W) * FRAME_W, (top / MASK_H) * FRAME_H, scale);
  const [fx1, fy1] = toFrame(((x1 + 1) / MASK_W) * FRAME_W, (bottom / MASK_H) * FRAME_H, scale);
  return { x0: Math.round(fx0), y0: Math.round(fy0), x1: Math.round(fx1), y1: Math.round(fy1) };
}

/** The box holding every head seen in the part (the speaker moves), or null with no person seen. */
export function headInPart(masks: PersonMask[], scale: number, faceSize: number): Box | null {
  let out: Box | null = null;
  for (const m of masks) {
    const b = headFromMask(m, scale, faceSize);
    if (!b) continue;
    out = out ? { x0: Math.min(out.x0, b.x0), y0: Math.min(out.y0, b.y0), x1: Math.max(out.x1, b.x1), y1: Math.max(out.y1, b.y1) } : b;
  }
  return out;
}
