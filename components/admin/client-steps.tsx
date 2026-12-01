"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/plain-error";

export type StepItem = {
  key: string;
  label: string;
  /** A bound server action (no form fields). */
  action: () => Promise<ActionState>;
  /** The recommended next step: filled in the theme colour; the others are soft. */
  primary?: boolean;
};

/**
 * Admin → client → "Client steps": the buttons sit in one row, equal size, in the theme colours,
 * and their answers share one line underneath (so a message never pushes a button out of line).
 */
export function ClientStepsButtons({ items }: { items: StepItem[] }) {
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<ActionState | null>(null);

  const run = (item: StepItem) => {
    setRunning(item.key);
    setResult(null);
    startTransition(async () => {
      try {
        setResult(await item.action());
      } catch {
        setResult({ status: "error", message: "Something went wrong. Please try again." });
      } finally {
        setRunning(null);
      }
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {items.map((item) => (
          <Button key={item.key} type="button" size="sm" variant={item.primary ? "default" : "secondary"} disabled={pending} onClick={() => run(item)} className={item.primary ? "min-w-44" : "border-primary/25 min-w-44 border"}>
            {running === item.key ? "Sending…" : item.label}
          </Button>
        ))}
      </div>
      {result && result.status !== "idle" ? (
        <p
          role={result.status === "error" ? "alert" : "status"}
          className={
            result.status === "error"
              ? "text-destructive flex items-center gap-2 text-sm"
              : "flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"
          }
        >
          {result.status === "error" ? <CircleAlert className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0" />}
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
