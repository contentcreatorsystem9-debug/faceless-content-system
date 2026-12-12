"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/plain-error";

const idle: ActionState = { status: "idle", message: "" };

function Message({ state }: { state: ActionState }) {
  if (state.status === "idle" && !state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm" : "text-sm"}>
      {state.message}
    </p>
  );
}

/**
 * Who sees the consent clip. Shown above the consent box on the admin and
 * client forms (audit problem 11), so the person knows every outside company
 * that receives their face or voice before they agree.
 */
export const CONSENT_DATA_SHARING = [
  // Owner (12 Dec 2026): "our video partner" here; the privacy policy names the company.
  "Our secure video partner receives the clip to build the digital twin (face and voice).",
  "An AI quality-check service (Groq or Anthropic Claude) receives a few still frames from the clip, and later from each video, to check the face and image quality.",
  "A speech-to-text service (Groq) receives the audio of each finished video to check the words.",
  "We keep the clip in private storage and use it only for this person’s own videos.",
] as const;

/** Legal name + consent checkbox. Then the person records about 2 minutes (no words to say). */
export function StartConsentForm({
  action,
  showClientEmail = true,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** The admin form asks for the client's email; the client's own form does not (we already know it). */
  showClientEmail?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor="legal_name">Full legal name of the person in the clip</Label>
        <Input id="legal_name" name="legal_name" required minLength={3} maxLength={120} autoComplete="off" />
      </div>
      {showClientEmail ? (
        <div className="space-y-1">
          <Label htmlFor="client_email">Client&apos;s own email (HeyGen&apos;s consent link goes here; optional)</Label>
          <Input id="client_email" name="client_email" type="email" maxLength={254} autoComplete="off" />
        </div>
      ) : null}
      <div className="space-y-1 rounded-lg border p-3 text-sm">
        <p className="font-medium">Who receives the recording</p>
        <ul className="text-muted-foreground list-disc space-y-1 pl-5">
          {CONSENT_DATA_SHARING.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="agree" required className="mt-1" />
        <span>
          This person agrees that we create a digital twin (a realistic AI copy of their face and voice) with our video partner, that the
          services listed above process the recording as described, and that the twin is used only for their own videos.
        </span>
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Starting…" : "Continue to recording"}
      </Button>
      <Message state={state} />
    </form>
  );
}

/** Approve or Reject with a note. */
export function NoteForm({
  action,
  label,
  pendingLabel,
  noteRequired,
  variant = "default",
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  noteRequired: boolean;
  variant?: "default" | "outline";
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="space-y-2" aria-busy={pending}>
      <Textarea
        name="note"
        maxLength={500}
        required={noteRequired}
        placeholder={noteRequired ? "Why? (required)" : "Note (optional)"}
        aria-label={`${label} note`}
      />
      <Button type="submit" variant={variant} disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
      <Message state={state} />
    </form>
  );
}
