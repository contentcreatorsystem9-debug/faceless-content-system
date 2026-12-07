import { onlyFaceFailed, type ClipChecksResult } from "@/lib/clip-checks/evaluate";
import { leftInWords, overallPercent, secondsLeft, type EditProgress } from "@/lib/edit-progress";

// Where a piece of background work is, as steps (2 Dec 2026, owner: "show progress to the client
// and the admin, and say when it is done"). Pure: the same rules feed the progress bar, the
// auto refresh and the "done" pop-up. Clients get plain words, never engines or technical states.

export type ProgressState =
  /** A machine is working: the page refreshes every few seconds. */
  | "running"
  /** Waiting for a person (the team or the client): the page looks again now and then. */
  | "waiting"
  | "done"
  | "failed";

export type Audience = "client" | "admin";

export type Progress = {
  steps: readonly string[];
  /** Index of the step we are on (the last one when done). */
  current: number;
  state: ProgressState;
  headline: string;
  /** A real percent when we have one; else the bar follows the steps. */
  percent?: number;
  /** Admin only: where the person who is waited for acts (e.g. the Choose B-roll page). */
  link?: { href: string; label: string };
};

/** Adds the percent (and the time left) of a running video to its progress. */
export function withPercent(progress: Progress | null, status: string, edit: EditProgress | null): Progress | null {
  if (!progress || progress.state !== "running") return progress;
  const percent = overallPercent(status, edit);
  if (percent === null) return progress;
  const left = status === "editing" && edit ? leftInWords(secondsLeft(edit)) : "";
  return { ...progress, percent, headline: `${progress.headline} · ${percent}%${left ? ` · ${left}` : ""}` };
}

const VIDEO_STEPS = {
  client: ["Video being made", "Quality check", "Editing", "Final check", "Ready"],
  admin: ["Render", "Audio check", "Editing", "Technical and visual checks", "Ready"],
} as const;

/** One post's video. Null before a video is started (nothing is running then). */
export function videoProgress(status: string, audience: Audience): Progress | null {
  const steps = VIDEO_STEPS[audience];
  const client = audience === "client";
  const at = (current: number, state: ProgressState, headline: string): Progress => ({ steps, current, state, headline });
  switch (status) {
    case "queued":
    case "rendering":
    case "rendered":
      return at(0, "running", client ? "Your video is being made" : "Rendering the video");
    case "audio_qa":
      return at(1, "running", client ? "Checking the sound and picking pictures" : "Gate 3 audio check (template clients: then Choose B-roll)");
    case "editing":
      return at(2, "running", client ? "Adding captions and music" : "Editing: captions, b-roll, music");
    case "final_qa":
      return at(3, "running", client ? "Last checks" : "Gates 4 and 5: technical and visual checks");
    case "team_review":
      return at(3, "waiting", client ? "Our team is taking a final look" : "Waiting for your review in the QA queue");
    case "ready":
    case "posted":
    case "delivered":
      return at(4, "done", client ? "Your video is ready" : "Passed every check and delivered");
    case "failed":
    case "problem":
      return at(3, "failed", client ? "Taking a little longer. We are fixing it" : "Failed: see the QA reports");
    default:
      return null;
  }
}

/**
 * A template video that waits for a person in Choose B-roll (after its audio check): nothing is
 * being made, so no spinner and no percent (7 Dec 2026, owner: "why does it still show 14%?").
 */
export function brollWaitingProgress(audience: Audience): Progress {
  const steps = VIDEO_STEPS[audience];
  return audience === "client"
    ? { steps, current: 1, state: "waiting", headline: "Our team is picking the pictures for your video" }
    : { steps, current: 1, state: "waiting", headline: "Waiting for you in Choose B-roll: pick the clips, then press Make the edit" };
}

export type ConsentSnapshot = {
  hasClip: boolean;
  checkStatus: string | null | undefined;
  checks: "none" | "passed" | "face_only" | "failed";
  adminStatus: "pending" | "approved" | "rejected";
  avatarStatus: string | null;
};

/** The snapshot from a consent row and its twin (if any). */
export function consentSnapshot(
  consent: {
    clip_path: string | null;
    clip_check_status?: string | null;
    clip_checks: ClipChecksResult | null;
    admin_status: "pending" | "approved" | "rejected";
  },
  avatar: { status: string } | null,
): ConsentSnapshot {
  const checks = consent.clip_checks?.clip_path === consent.clip_path ? consent.clip_checks : null;
  return {
    hasClip: Boolean(consent.clip_path),
    checkStatus: consent.clip_check_status,
    checks: !checks ? "none" : checks.passed ? "passed" : onlyFaceFailed(checks) ? "face_only" : "failed",
    adminStatus: consent.admin_status,
    avatarStatus: avatar?.status ?? null,
  };
}

const CONSENT_STEPS = {
  client: ["Recording received", "Automatic checks", "Team review", "Your digital twin", "Ready"],
  admin: ["Clip uploaded", "Automatic checks", "Your decision", "Twin", "Ready"],
} as const;

/** The consent recording and the twin made from it. Null until there is a clip or a decision. */
export function consentProgress(s: ConsentSnapshot, audience: Audience): Progress | null {
  const steps = CONSENT_STEPS[audience];
  const client = audience === "client";
  const at = (current: number, state: ProgressState, headline: string): Progress => ({ steps, current, state, headline });

  if (s.adminStatus === "rejected") return at(2, "failed", client ? "We need a new recording" : "Rejected");
  if (s.adminStatus === "pending") {
    if (!s.hasClip) return null;
    if (s.checkStatus === "pending" || s.checkStatus === "running") return at(1, "running", client ? "Checking your recording (about a minute)" : "Automatic checks are running");
    if (s.checkStatus === "failed") return at(1, "failed", client ? "The checks could not finish. Press “Run checks again”" : "The checks could not finish");
    if (s.checks === "passed") return at(2, "waiting", client ? "All checks passed. Our team is reviewing it" : "Checks passed: watch the clip, then Approve or Reject");
    if (s.checks === "face_only") return at(2, "waiting", client ? "Our team is looking at your recording" : "AI unsure about the face: watch it, then Approve anyway or Reject");
    if (s.checks === "failed") return at(1, "failed", client ? "Please record again: see the tips below" : "Checks failed: a reshoot is needed");
    return at(1, "waiting", client ? "Recording received" : "Not checked yet");
  }
  // Approved: the twin.
  switch (s.avatarStatus) {
    case "ready":
      return at(4, "done", client ? "Your digital twin is ready" : "Twin ready");
    case "likeness_test":
      return at(3, "waiting", client ? "Our team is testing your twin" : "Run the likeness test and pick an engine");
    case "consent_pending":
      return at(3, "waiting", client ? "Check your email: confirm your consent with HeyGen" : "Waiting for the client's HeyGen consent");
    case "reshoot_needed":
      return at(3, "failed", client ? "We need a new recording" : "Marked: needs a reshoot");
    case "failed":
      return at(3, "failed", client ? "Taking a little longer. We are fixing it" : "Creating the twin failed");
    case "training":
      return at(3, "running", client ? "Creating your digital twin" : "HeyGen is creating the twin");
    default:
      return at(3, "waiting", client ? "Approved. Your twin is next" : "Approved: press Create twin if it does not start");
  }
}

/** What one watched thing says when it changes (the pop-up). Null when there is nothing to say. */
export function changeMessage(before: ProgressState, after: ProgressState, headline: string): { tone: "done" | "failed" | "info"; text: string } | null {
  if (before === after) return null;
  if (after === "done") return { tone: "done", text: headline };
  if (after === "failed") return { tone: "failed", text: headline };
  if (after === "waiting" && before === "running") return { tone: "info", text: headline };
  return null;
}
