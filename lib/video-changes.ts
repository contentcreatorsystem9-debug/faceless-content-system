// "Suggest changes" on a finished video (owner, 4 Dec 2026): what the client can ask to change.
// All of it is editing, so the same video is re-edited for free; a face or voice problem is written
// under Other and the team decides. Values and the round limit match the database function
// customer_request_video_changes (migration 20261204010000). Pure.

export const CHANGE_REASONS = {
  captions: "Captions or words on screen",
  music: "Music (or its volume)",
  clips: "Video clips do not match",
  other: "Other (write it)",
} as const;

export type ChangeReason = keyof typeof CHANGE_REASONS;

/** Free change rounds per post. */
export const MAX_CHANGE_ROUNDS = 2;

export const OTHER_NEEDS_TEXT = "Please write what should change.";

export const isChangeReason = (value: string | undefined): value is ChangeReason => value !== undefined && Object.hasOwn(CHANGE_REASONS, value);

/** Why the changes cannot be sent yet, or null when they can. */
export function changesProblem(reason: string | undefined, note: string | undefined): string | null {
  if (!isChangeReason(reason)) return "Choose what should change.";
  if (reason === "other" && (note ?? "").trim().length < 3) return OTHER_NEEDS_TEXT;
  return null;
}

export const changeLabel = (reason: ChangeReason) => CHANGE_REASONS[reason].replace(" (write it)", "");

/** The client's own words from the saved request ("Changes requested (captions): …"), or "". */
export function clientWords(message: string | null | undefined): string {
  const match = /^Changes requested \([a-z]+\): ([\s\S]*)$/.exec(message ?? "");
  return match?.[1]?.trim() ?? "";
}

/** The same request in plain words for the team: "Music (or its volume): too loud". */
export function requestInWords(message: string | null | undefined): string {
  const reason = /^Changes requested \(([a-z]+)\)/.exec(message ?? "")?.[1];
  if (!isChangeReason(reason)) return message ?? "";
  const words = clientWords(message);
  return words ? `${changeLabel(reason)}: ${words}` : changeLabel(reason);
}
