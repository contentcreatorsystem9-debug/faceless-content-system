"use client";

import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { changeMessage, type ProgressState } from "@/lib/progress";

// Keeps a page up to date while background work runs, and says when something finishes: it asks
// the server for the page again (router.refresh: no reload, nothing typed is lost) every few
// seconds while a machine is working, now and then while a person has it, and shows a pop-up
// when a watched item changes. It pauses while the tab is hidden.

const FAST_MS = 5_000;
const SLOW_MS = 30_000;
/** After this long without any change the fast refresh slows down (a stuck job must not spin forever). */
const FAST_FOR_MS = 15 * 60_000;

export type Watched = { id: string; label: string; state: ProgressState; headline: string };

type Toast = { key: string; tone: "done" | "failed" | "info"; title: string; text: string };

export function LiveProgress({ items, top = false }: { items: Watched[]; /** Show the finished messages at the top of the screen (admin pages). */ top?: boolean }) {
  const router = useRouter();
  const snapshot = items.map((i) => `${i.id}:${i.state}:${i.headline}`).join("|");
  const [seen, setSeen] = useState(() => ({ snapshot, states: new Map(items.map((i) => [i.id, i.state])) }));
  const [toasts, setToasts] = useState<Toast[]>([]);

  // A new answer from the server: compare with what was on screen (adjusted during render).
  if (seen.snapshot !== snapshot) {
    const fresh: Toast[] = [];
    for (const item of items) {
      const before = seen.states.get(item.id);
      const message = before ? changeMessage(before, item.state, item.headline) : null;
      if (message) fresh.push({ key: `${item.id}:${snapshot}`, tone: message.tone, title: item.label, text: message.text });
    }
    setSeen({ snapshot, states: new Map(items.map((i) => [i.id, i.state])) });
    if (fresh.length > 0) setToasts((all) => [...all, ...fresh].slice(-3));
  }

  const running = items.some((i) => i.state === "running");
  const waiting = items.some((i) => i.state === "waiting");

  useEffect(() => {
    if (!running && !waiting) return;
    const started = Date.now();
    let last = Date.now();
    const timer = setInterval(() => {
      if (document.hidden) return;
      const fast = running && Date.now() - started < FAST_FOR_MS;
      if (Date.now() - last < (fast ? FAST_MS : SLOW_MS) - 200) return;
      last = Date.now();
      router.refresh();
    }, FAST_MS);
    return () => clearInterval(timer);
  }, [running, waiting, router, snapshot]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => setToasts((all) => all.slice(1)), 9_000);
    return () => clearTimeout(timer);
  }, [toasts]);

  if (toasts.length === 0) return null;
  return (
    <div className={`pointer-events-none fixed inset-x-3 z-50 flex flex-col items-center gap-2 ${top ? "top-20" : "bottom-3 sm:items-end"}`} aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.tone === "done" ? CheckCircle2 : t.tone === "failed" ? CircleAlert : top ? CheckCircle2 : Info;
        // Solid colours so a message cannot be missed: green for good news, red for a failure.
        const colour =
          t.tone === "failed"
            ? "from-red-600 to-rose-500"
            : t.tone === "done" || top
              ? "from-emerald-600 to-teal-500"
              : "from-sky-600 to-indigo-500";
        return (
          <div key={t.key} role="status" className={`animate-in fade-in slide-in-from-top-4 pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl bg-gradient-to-r p-4 text-white shadow-2xl duration-300 ${colour}`}>
            <Icon className="mt-0.5 size-7 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold">{t.title}</p>
              <p className="text-sm text-white/90">{t.text}</p>
            </div>
            <button type="button" aria-label="Close" onClick={() => setToasts((all) => all.filter((x) => x.key !== t.key))} className="text-white/80 hover:text-white">
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
