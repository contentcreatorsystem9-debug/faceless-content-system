"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/plain-error";

const idle: ActionState = { status: "idle", message: "" };

/** Admin → New client → "Send the form to the client": a name and an email, nothing else. */
export function QuickClientForm({ action }: { action: (previous: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="grid max-w-xl gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="quick-name">Client or brand name</Label>
        <Input id="quick-name" name="name" required maxLength={80} placeholder="Dr. Ali Raza Clinic" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="quick-email">Client email</Label>
        <Input id="quick-email" name="email" type="email" required maxLength={254} placeholder="client@example.com" />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Save and send the form"}</Button>
      </div>
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm sm:col-span-2" : "text-sm sm:col-span-2"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
