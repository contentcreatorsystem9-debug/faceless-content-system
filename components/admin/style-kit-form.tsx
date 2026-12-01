"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/plain-error";
import { STYLE_KIT_NAMES, STYLE_KITS, type StyleKitName } from "@/lib/style-kits";

const idle: ActionState = { status: "idle", message: "" };

export function StyleKitForm({
  action,
  saved,
  nicheKit,
}: {
  action: (previous: ActionState, formData: FormData) => Promise<ActionState>;
  /** brands.style_kit (null = follow the niche). */
  saved: StyleKitName | null;
  /** The kit the niche gives. */
  nicheKit: StyleKitName;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <select
        name="kit"
        defaultValue={saved ?? "auto"}
        aria-label="Video style"
        className="border-input bg-background h-9 rounded-md border px-3 text-sm"
      >
        <option value="auto">From the niche ({STYLE_KITS[nicheKit].label})</option>
        {STYLE_KIT_NAMES.map((name) => (
          <option key={name} value={name}>
            {STYLE_KITS[name].label}: {STYLE_KITS[name].suits}
          </option>
        ))}
      </select>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save style"}</Button>
      {state.message ? <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm sm:pt-2" : "text-sm sm:pt-2"}>{state.message}</p> : null}
    </form>
  );
}
