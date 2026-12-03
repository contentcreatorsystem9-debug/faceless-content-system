"use client";

import { useActionState, useState } from "react";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/plain-error";
import { CHANGE_REASONS, changesProblem, MAX_CHANGE_ROUNDS, type ChangeReason } from "@/lib/video-changes";
import { reviewVideoAction } from "@/app/(app)/dashboard/actions";

// Approve, Suggest changes or Skip. Suggest changes asks what to change; for "Other" the client's
// own words are needed. The same video is updated and comes back (at most MAX_CHANGE_ROUNDS times).

const idle: ActionState = { status: "idle", message: "" };

const DONE_TITLES: Record<string, string> = { approve: "Video approved", changes: "Your changes have been sent", skip: "Video skipped" };

/** The card leaves the page as soon as it is decided, so the message is shown by the page itself. */
async function decide(previous: ActionState, formData: FormData): Promise<ActionState> {
  const result = await reviewVideoAction(previous, formData);
  const ok = result.status === "ok";
  announce({ tone: ok ? "done" : "failed", title: ok ? (DONE_TITLES[String(formData.get("decision"))] ?? "Done") : "Not sent", text: result.message });
  return result;
}

export function VideoReviewActions({ videoId, readOnly = false, roundsUsed = 0 }: { videoId: string; readOnly?: boolean; roundsUsed?: number }) {
  const [state, formAction, pending] = useActionState(decide, idle);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ChangeReason | "">("");
  const [note, setNote] = useState("");
  const missing = changesProblem(reason || undefined, note);
  const other = reason === "other";
  const left = Math.max(0, MAX_CHANGE_ROUNDS - roundsUsed);

  return (
    <form action={formAction} className="space-y-3" aria-busy={pending}>
      <input type="hidden" name="video_id" value={videoId} />
      {open ? (
        <div className="space-y-3 rounded-xl border p-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">What should change?</span>
            <select name="reason" value={reason} onChange={(e) => setReason(e.target.value as ChangeReason | "")} className="border-input bg-background h-10 w-full rounded-lg border px-3 text-sm">
              <option value="">Choose one</option>
              {Object.entries(CHANGE_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{other ? "Write what should change" : "Details (optional)"}</span>
            <Textarea name="note" value={note} onChange={(e) => setNote(e.target.value)} required={other} maxLength={500} placeholder={other ? "Tell us what to change" : "Anything else the team should know"} />
          </label>
          {reason && missing ? <p className="text-muted-foreground text-xs">{missing}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="decision" value="changes" disabled={pending || readOnly || Boolean(missing)}>
              {pending ? "Sending…" : "Send changes"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="decision" value="approve" disabled={pending || readOnly}>
              Approve
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(true)} disabled={left === 0}>
              Suggest changes
            </Button>
            <Button
              type="submit"
              name="decision"
              value="skip"
              variant="ghost"
              disabled={pending || readOnly}
              onClick={(event) => {
                if (!window.confirm("Skip this video? It will not be used.")) event.preventDefault();
              }}
            >
              Skip
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">{left === 0 ? "You have used your change rounds for this video." : `${left} of ${MAX_CHANGE_ROUNDS} change rounds left.`}</p>
        </>
      )}
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm" : "text-sm"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
