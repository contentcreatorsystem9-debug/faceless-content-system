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
  /**
   * SF1: confirmUpload re-checks the 30-minute words window, plus this grace
   * for an upload that was already on its way when the words ran out.
   * Needed because Supabase's signed upload token always lasts 2 hours:
   * createSignedUploadUrl(path, { upsert }) takes no expiry option
   * (@supabase/storage-js index.d.mts: "They are valid for 2 hours.").
   */
  confirm_grace_s: 120,
};

export const UPLOAD_TIPS = {
  type: "Upload an MP4, WebM or MOV video. On iPhone: Settings → Camera → Formats → Most Compatible.",
  /** Decision 5: a .mov that ffmpeg can't convert. */
  bad_mov: "We couldn't read this .mov video. On iPhone: Settings → Camera → Formats → Most Compatible, then record again.",
  too_small: "The clip is too small to be a real recording. Record about 1 to 1½ minutes.",
  too_big:
    "The clip is too big (over 50 MB). To make it smaller: record at 1080p and 30 fps (not 4K or 60 fps), keep it to about 1 to 1½ minutes, or on iPhone choose Settings → Camera → Formats → Most Compatible.",
} as const;

/** Type and size check for a clip (browser and server). Null when fine. */
export function validateUpload(file: { name: string; type: string; size: number }): string | null {
  if (!(file.type in CONSENT_UPLOAD.types)) return UPLOAD_TIPS.type;
  if (!Number.isFinite(file.size) || file.size < CONSENT_UPLOAD.min_bytes) return UPLOAD_TIPS.too_small;
  if (file.size > CONSENT_UPLOAD.max_bytes) return UPLOAD_TIPS.too_big;
  return null;
}

/**
 * Recording in the browser (laptop or phone; components/admin/consent-upload.tsx, 1 Dec 2026).
 * The 50 MB upload cap decides the length: at `video_bits` (plus audio) 90 seconds is about
 * 41 MB, and the recorder also stops by itself near `stop_bytes`. 1 to 1½ minutes is enough for
 * a good twin within that cap; longer needs a bigger storage plan (owner decision, it costs).
 */
export const RECORDING = {
  /** The Stop button unlocks here (the clip checks need 15 s; we ask for more). */
  min_s: 30,
  /** From here the bar turns green: a good length. */
  good_s: 60,
  /** The recorder stops by itself here. */
  max_s: 90,
  countdown_s: 3,
  video_bits: 3_500_000,
  audio_bits: 128_000,
  /** Stop early if the file gets this big (some cameras ignore the bitrate). */
  stop_bytes: 47 * 1024 * 1024,
  /** The least the clip checks accept (lib/qa/config.ts CLIP_CHECKS.min_short_side_px; TEMPORARY 576). */
  min_short_side_px: 576,
  /** What we still ask the camera for: below this the recorder says a sharper one is better. */
  ideal_short_side_px: 1080,
};

export type RecordingPrompt = { from: number; title: string; say: string };

/**
 * What the client sees on screen while recording, step by step. Any language is fine; these are
 * only ideas of what to talk about, so the person never runs out of words.
 */
export function recordingPrompts(words: string[]): RecordingPrompt[] {
  return [
    { from: 0, title: "Say your 3 words", say: words.length ? words.join(" · ") : "Say the 3 words shown above" },
    { from: 6, title: "Introduce yourself", say: "Your name, and what you do." },
    { from: 18, title: "Who you help", say: "Who your clients are, and the problem you solve for them." },
    { from: 32, title: "A tip", say: "One tip your clients often need. Pause for a second, lips closed." },
    { from: 48, title: "A short story", say: "Something that happened with a client, or why you started." },
    { from: 66, title: "Close", say: "How people can reach you. Then smile and stay still for 2 seconds." },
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
    ? `Your phone gives this browser only ${short}p, which is not sharp enough for a realistic twin (it needs ${RECORDING.min_short_side_px}p or more). Try this page in Chrome, or film with your phone's camera app at 1080p, 30 fps, and press "Upload a file instead".`
    : `This camera records at ${short}p, which is not sharp enough for a realistic twin (it needs ${RECORDING.min_short_side_px}p or more). Open this page on your phone and record there, or connect a better webcam.`;
}
