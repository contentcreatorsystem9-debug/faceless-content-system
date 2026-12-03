"use client";

import { X } from "lucide-react";
import { useActionState, useState } from "react";
import { cancelEditAction } from "@/app/(app)/admin/cancel-actions";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/plain-error";

// The ✕ next to a video that is being made, with one question before it cancels.

const IDLE: ActionState = { status: "idle", message: "" };

export function CancelEditButton({ kind, id, title }: { kind: "upload" | "video"; id: string; title: string }) {
  const [sure, setSure] = useState(false);
  const [, cancel, pending] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await cancelEditAction(previous, formData);
    // The row leaves the bar, so the page shows the message.
    announce({ tone: result.status === "ok" ? "done" : "failed", title, text: result.message });
    setSure(false);
    return result;
  }, IDLE);

  if (!sure) {
    return (
      <button type="button" onClick={() => setSure(true)} aria-label={`Cancel ${title}`} title="Cancel" className="text-muted-foreground hover:bg-muted flex size-8 shrink-0 items-center justify-center rounded-full hover:text-red-600">
        <X className="size-4" aria-hidden />
      </button>
    );
  }
  return (
    <form action={cancel} className="flex shrink-0 items-center gap-1">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" disabled={pending} className="bg-red-600 text-white hover:bg-red-700">
        {pending ? "Cancelling…" : "Cancel it"}
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setSure(false)}>
        Keep
      </Button>
    </form>
  );
}
