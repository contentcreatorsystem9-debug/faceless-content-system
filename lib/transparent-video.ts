import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ffprobeBin } from "@/lib/clip-checks/media";
import { CUTOUT } from "@/lib/qa/config";

// Studio Pop part 3 (owner + Sir, 16 Dec 2026): HeyGen renders the twin WITHOUT a background
// (`output_format: "webm"`, a VP9 video with an alpha channel; docs "Transparent background").
// The edit then needs two files from it, both made by FFmpeg in seconds:
// - a plain MP4 of the speaker on a soft studio colour, used everywhere a normal raw render is
//   (sound, speech-to-text, face finding, the base picture of the edit);
// - the speaker alone as a transparent VP9 (the same file MODNet makes for Upload & Edit), so
//   Studio Pop can put words BEHIND the speaker.
// FFmpeg's own VP9 decoder drops the alpha channel, so both read the file with libvpx-vp9.

/** A WebM (Matroska/EBML) file starts with 1A 45 DF A3; an MP4 has "ftyp" at byte 4. */
export function isWebmBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}

/** The transparent render flattened onto the studio colour: H.264 + AAC, same size, frames and sound. */
export function flattenTransparentArgs(input: { input: string; output: string; backdrop?: string }): string[] {
  const colour = input.backdrop ?? CUTOUT.backdrop;
  return [
    "-nostdin", "-y", "-v", "error",
    "-c:v", "libvpx-vp9", "-i", input.input,
    "-filter_complex",
    // A copy of each frame painted fully in the studio colour, with the speaker laid on top.
    `[0:v]format=yuva420p,split[a][b];[a]drawbox=x=0:y=0:w=iw:h=ih:color=${colour}@1:t=fill:replace=1[bg];[bg][b]overlay=format=auto,format=yuv420p[v]`,
    "-map", "[v]", "-map", "0:a?",
    "-c:v", "libx264", "-preset", "faster", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart",
    input.output,
  ];
}

/** The speaker alone, transparent, at the cut-out size (lib/cutout.ts makes the same kind of file). */
export function alphaPersonArgs(input: { input: string; output: string }): string[] {
  return [
    "-nostdin", "-y", "-v", "error",
    "-c:v", "libvpx-vp9", "-i", input.input,
    "-an",
    "-vf", `scale=${CUTOUT.out_w}:${CUTOUT.out_h}:flags=lanczos,format=yuva420p`,
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1", "-crf", "28", "-b:v", "0",
    input.output,
  ];
}

/** True when the first video stream carries an alpha channel (WebM tag alpha_mode=1). */
export async function probeAlpha(file: string): Promise<boolean> {
  const { stdout } = await promisify(execFile)(
    ffprobeBin(),
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream_tags=alpha_mode", "-of", "default=nw=1:nk=1", file],
    { windowsHide: true, timeout: 60_000 },
  );
  return stdout.trim() === "1";
}
