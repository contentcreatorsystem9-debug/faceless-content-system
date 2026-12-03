import "server-only";
import { trackLabel } from "@/lib/music-store";
import type { Proposal } from "@/lib/qa/revision";
import type { RevisionState } from "@/lib/qa/revision-form";
import { ACTION_LABELS } from "@/lib/scene-revision";

// "See what will change": the proposal as the team reads it (QA queue and Upload & Edit).
export function proposalState(proposal: Proposal, comment: string): RevisionState {
  const lines = proposal.changes.map(
    (c) => `Scene ${c.scene}: ${ACTION_LABELS[c.action]}${c.search ? ` (${c.search})` : ""}${c.text ? ` "${c.text}"` : ""}`,
  );
  if (proposal.music) lines.push(`Background music: ${trackLabel(proposal.music)}`);
  if (proposal.volume) lines.push(`Music volume: ${proposal.volume}%`);
  const something = proposal.changes.length > 0 || Boolean(proposal.music) || Boolean(proposal.volume);
  const message = [proposal.summary, proposal.cannot ? `Editing cannot do: ${proposal.cannot}` : ""].filter(Boolean).join(" ");
  return {
    status: something ? "ok" : "error",
    message: message || (something ? "Check the list, then start." : "Nothing to change was found. Pick a change next to a scene."),
    proposal: { ...proposal, comment, lines },
  };
}
