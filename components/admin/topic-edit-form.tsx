"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/plain-error";

const idle: ActionState = { status: "idle", message: "" };

/**
 * Admin → content plan → "Edit topic" on a planned post (before its script is written): the
 * title and the opening line (hook). The client's change note, if any, is shown above it.
 * Saving also marks the client's topic request as done.
 */
export function TopicEditForm({
  action,
  title,
  hook,
  clientNote,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  title: string;
  hook: string | null;
  clientNote?: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="space-y-2 text-left text-sm">
      {clientNote ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-100">Client asked: “{clientNote}”</p>
      ) : null}
      <label className="block space-y-1">
        <span>Topic (title)</span>
        <input name="title" required minLength={3} maxLength={120} defaultValue={title} className="border-input bg-background block w-full rounded-md border px-2 py-1" />
      </label>
      <label className="block space-y-1">
        <span>Opening line (hook)</span>
        <textarea name="hook" maxLength={300} rows={2} defaultValue={hook ?? ""} className="border-input bg-background block w-full rounded-md border px-2 py-1.5" />
      </label>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Saving…" : "Save topic"}
      </Button>
      {state.status !== "idle" ? (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-xs" : "text-xs text-emerald-600 dark:text-emerald-400"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
