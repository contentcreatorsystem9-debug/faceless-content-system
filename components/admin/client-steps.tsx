"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/plain-error";

const idle: ActionState = { status: "idle", message: "" };

/** One button that runs a bound server action and shows its answer underneath. */
export function StepButton({ action, label, pendingLabel = "Sending…", variant = "outline" }: { action: () => Promise<ActionState>; label: string; pendingLabel?: string; variant?: "default" | "outline" }) {
  const [state, formAction, pending] = useActionState(async () => action(), idle);
  return (
    <form action={formAction} className="space-y-1.5">
      <Button type="submit" size="sm" variant={variant} disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-xs" : "text-xs text-emerald-600 dark:text-emerald-400"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
