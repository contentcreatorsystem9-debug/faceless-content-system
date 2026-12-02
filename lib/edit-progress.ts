import { z } from "zod";

// How far an edit is, in percent (owner, 2 Dec 2026: "show progress while videos are made").
// The editor reports it; it is kept as a tiny JSON file in the PRIVATE videos bucket (no database
// change), and the admin pages read it. Pure helpers here; storage in lib/edit-store.ts (write)
// and lib/video-store.ts (read).

export const editProgressSchema = z.object({
  percent: z.number().min(0).max(100),
  /** The editor's step name, for the team. */
  stage: z.string().max(40),
  started_at: z.string(),
  updated_at: z.string(),
});

export type EditProgress = z.infer<typeof editProgressSchema>;

export const progressPath = (brandId: string, videoId: string) => `progress/${brandId}/${videoId}.json`;

/** Where each editor step begins, in percent of the whole edit. */
export const STAGE_START: Record<string, number> = {
  download: 1,
  transcript: 4,
  fonts: 5,
  probe: 6,
  director: 8,
  scenes: 14,
  broll: 90,
  music: 91,
  loudness: 92,
  graphics: 40,
  ffmpeg: 93,
  upload: 98,
};
/** Inside "scenes": clips are searched until here, then Remotion draws the picture. */
export const SCENES_SEARCH_END = 30;
export const SCENES_RENDER_END = 90;

const MIN_GAP_MS = 3_000;

/**
 * Turns the editor's many reports into a few writes: a new step or 3 seconds later, never
 * backwards. A failed write is ignored (progress must never break an edit).
 */
export function createProgressReporter(
  write: (progress: EditProgress) => Promise<void>,
  now: () => number = Date.now,
): (percent: number, stage: string) => void {
  const startedAt = new Date(now()).toISOString();
  let last = { percent: -1, stage: "", at: 0 };
  return (percent, stage) => {
    const value = Math.max(last.percent, Math.min(100, Math.round(percent)));
    const at = now();
    if (stage === last.stage && value < 100 && (value === last.percent || at - last.at < MIN_GAP_MS)) return;
    last = { percent: value, stage, at };
    void write({ percent: value, stage, started_at: startedAt, updated_at: new Date(at).toISOString() }).catch(() => undefined);
  };
}

/** Seconds left, from how fast it has gone so far. Null while there is too little to judge. */
export function secondsLeft(progress: EditProgress): number | null {
  const spent = (Date.parse(progress.updated_at) - Date.parse(progress.started_at)) / 1000;
  if (!(spent > 20) || progress.percent < 15 || progress.percent >= 100) return null;
  return Math.round((spent * (100 - progress.percent)) / progress.percent);
}

/** "about 3 min left" */
export function leftInWords(seconds: number | null): string {
  if (seconds === null) return "";
  return seconds < 60 ? "less than a minute left" : `about ${Math.round(seconds / 60)} min left`;
}

/** The whole job (render, checks, edit, last checks) in percent, from the status and the edit file. */
export function overallPercent(status: string, edit: EditProgress | null): number | null {
  switch (status) {
    case "queued":
      return 2;
    case "rendering":
      return 5;
    case "rendered":
      return 10;
    case "audio_qa":
      return 14;
    case "editing":
      // The edit is the long part: 15 to 90 of the whole.
      return 15 + Math.round((edit?.percent ?? 0) * 0.75);
    case "final_qa":
      return 93;
    default:
      return null;
  }
}
