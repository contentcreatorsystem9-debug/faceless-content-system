import type { ClientFeedbackKind } from "@/lib/client-feedback-store";

// Admin → client → Requests → "Email client": what the client is told once their request is
// done. One plain email per kind; the client's own note is quoted so they know which one.

export type RequestEmail = { subject: string; lines: string[]; path: string; quote: string | null; buttonLabel: string };

/** Requests the team acts on (approvals are only a record and get no "done" email). */
export const EMAILABLE_KINDS = ["plan_change", "script_change", "profile_change", "video_redo", "video_changes"] as const;

export function requestDoneEmail(kind: ClientFeedbackKind, postTitle: string | null, note: string | null): RequestEmail | null {
  const about = postTitle ? ` for "${postTitle}"` : "";
  const quote = note?.trim() ? (note.length > 300 ? `${note.slice(0, 297)}…` : note.trim()) : null;
  switch (kind) {
    case "plan_change":
      return {
        subject: "We changed the topic you asked about",
        lines: [`We made the change you asked for${about}.`, "Have a look in your content plan, then approve it or tell us what else to change."],
        path: "/dashboard/calendar",
        quote,
        buttonLabel: "See my content plan",
      };
    case "script_change":
      return {
        subject: "Your script has been updated",
        lines: [`We rewrote the script${about} with your note.`, "Please read the new version, then approve it or tell us what else to change."],
        path: "/dashboard/scripts",
        quote,
        buttonLabel: "Read the new script",
      };
    case "profile_change":
      return {
        subject: "Your brand profile has been updated",
        lines: ["We updated your brand profile with your note.", "Please read it again, then approve it or tell us what else to change."],
        path: "/dashboard/brand",
        quote,
        buttonLabel: "See my brand profile",
      };
    case "video_redo":
      return {
        // Neutral (7 Dec 2026): resolving an old redo request does not always mean a new video was made.
        subject: "An update on your video",
        lines: [`Our team has handled your request${about}.`, "Have a look in your videos, and tell us if anything else should change."],
        path: "/dashboard/videos",
        quote,
        buttonLabel: "Watch my video",
      };
    case "video_changes":
      return {
        subject: "Your video has been updated",
        lines: [`We made your changes${about}.`, "Watch the updated video, then approve it or suggest another change."],
        path: "/dashboard/review",
        quote,
        buttonLabel: "Watch the updated video",
      };
    default:
      return null;
  }
}
