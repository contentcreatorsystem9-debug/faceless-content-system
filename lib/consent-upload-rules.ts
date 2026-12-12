// Upload rules for consent clips. No "server-only" here on purpose: the
// browser (components/admin/consent-upload.tsx) runs the very same check
// before uploading, and the server runs it again in prepareUpload and on the
// stored file in confirmUpload (lib/consent-flow.ts). No secrets in this file.

export const CONSENT_UPLOAD = {
  /**
   * Decision 4 (Rowan): 50 MB. The Supabase Free plan caps each file at 50 MB
   * (the consent-clips bucket file_size_limit matches). HeyGen itself accepts
   * up to 200 MB with direct upload (docs "Video to Avatar").
   */
  max_bytes: 50 * 1024 * 1024,
  min_bytes: 100 * 1024,
  /**
   * HeyGen accepts mp4 or webm (docs "Video to Avatar"). Decision 5: .mov is
   * allowed too; the clip check converts it to mp4 before anything else.
   */
  types: { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as Record<string, string>,
  playback_seconds: 300,
};

export const UPLOAD_TIPS = {
  type: "Upload an MP4, WebM or MOV video. On iPhone: Settings → Camera → Formats → Most Compatible.",
  /** Decision 5: a .mov that ffmpeg can't convert. */
  bad_mov: "We couldn't read this .mov video. On iPhone: Settings → Camera → Formats → Most Compatible, then record again.",
  too_small: "The clip is too small to be a real recording. Record about 2 minutes.",
  too_big:
    "This video is over 50 MB, which is more than we can take as a file for now. The easiest fix: open this page on your phone and press “Turn on camera” to record here (it always fits). Or film at 1080p and 30 fps (not 4K or 60 fps).",
} as const;

/** Type and size check for a clip (browser and server). Null when fine. */
export function validateUpload(file: { name: string; type: string; size: number }): string | null {
  if (!(file.type in CONSENT_UPLOAD.types)) return UPLOAD_TIPS.type;
  if (!Number.isFinite(file.size) || file.size < CONSENT_UPLOAD.min_bytes) return UPLOAD_TIPS.too_small;
  if (file.size > CONSENT_UPLOAD.max_bytes) return UPLOAD_TIPS.too_big;
  return null;
}

/**
 * Recording in the browser (laptop or phone; components/admin/consent-upload.tsx).
 * 12 Dec 2026 (owner): about 2 minutes, which HeyGen calls the best length ("About 2 minutes at
 * 1080p gives the best twin quality", docs "Video to Avatar"). The 50 MB upload cap (Supabase
 * Free) decides the bitrate: 2 minutes at `video_bits` plus audio is about 44 MB (2.8 Mbps is
 * plenty for one person talking at 1080p), and the
 * recorder also stops by itself near `stop_bytes`. With a bigger storage plan, raise both.
 */
export const RECORDING = {
  /** The Stop button unlocks here (the clip checks need 15 s; a good twin needs much more). */
  min_s: 60,
  /** From here the bar turns green: a good length. */
  good_s: 100,
  /** The recorder stops by itself here: 2 minutes. */
  max_s: 120,
  countdown_s: 3,
  video_bits: 2_800_000,
  audio_bits: 128_000,
  /** Stop early if the file gets this big (some cameras ignore the bitrate). */
  stop_bytes: 48 * 1024 * 1024,
  /**
   * The least the clip checks accept (lib/qa/config.ts CLIP_CHECKS.min_short_side_px). 720p is
   * allowed (owner, 12 Dec 2026; HeyGen takes a long edge of 640 px or more) ...
   */
  min_short_side_px: 720,
  /** ... but 1080p is what HeyGen recommends: below this the recorder says a sharper camera is better. */
  ideal_short_side_px: 1080,
};

export type RecordingPrompt = { from: number; title: string; say: string };

/**
 * What the client sees on screen while recording, step by step (2 minutes). Any topic and any
 * language are fine; these are only ideas, so the person never runs out of words.
 */
export function recordingPrompts(): RecordingPrompt[] {
  return [
    { from: 0, title: "Introduce yourself", say: "Smile, then say your name and what you do." },
    { from: 15, title: "Who you help", say: "Who your clients are, and the problem you solve for them." },
    { from: 32, title: "A tip", say: "One tip your clients often need. Pause for a second, lips closed." },
    { from: 52, title: "A short story", say: "Something that happened with a client, or why you started." },
    { from: 75, title: "Anything you like", say: "A question people often ask you, or a topic you enjoy talking about." },
    { from: 100, title: "Close", say: "How people can reach you. Then smile and stay still for 2 seconds." },
  ];
}

/** The prompt for this second of the recording. */
export function promptAt(seconds: number, prompts: RecordingPrompt[]): RecordingPrompt {
  let current = prompts[0];
  for (const prompt of prompts) if (seconds >= prompt.from) current = prompt;
  return current;
}

/** Where the timer is: too short (keep going), good, or nearly at the end. */
export function recordingPhase(seconds: number): "too_short" | "ok" | "good" | "ending" {
  if (seconds < RECORDING.min_s) return "too_short";
  if (seconds < RECORDING.good_s) return "ok";
  if (seconds < RECORDING.max_s - 10) return "good";
  return "ending";
}

/** Plain words for a camera that can't record sharp enough, or null when it can. */
export function cameraProblem(width: number, height: number, onPhone = false): string | null {
  if (!width || !height) return null;
  const short = Math.min(width, height);
  if (short >= RECORDING.min_short_side_px) return null;
  return onPhone
    ? `Your phone gives this browser only ${short}p, which is not sharp enough for a realistic twin (it needs ${RECORDING.min_short_side_px}p or more; 1080p is best). Try this page in Chrome, or film with your phone's camera app at 1080p, 30 fps, and press "Upload a file instead".`
    : `This camera records at ${short}p, which is not sharp enough for a realistic twin (it needs ${RECORDING.min_short_side_px}p or more; 1080p is best). Open this page on your phone and record there.`;
}
