"use client";

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";

// A message at the top of the screen that survives the part of the page that asked for it going
// away (e.g. "Music applied": the video leaves the queue at once). `announce` from any client code;
// <Announcer /> (in every admin page) shows it for a while.

const EVENT = "app:announce";
const SHOW_MS = 9_000;

export type Announcement = { tone: "done" | "failed"; title: string; text: string };

export function announce(message: Announcement): void {
  window.dispatchEvent(new CustomEvent<Announcement>(EVENT, { detail: message }));
}

export function Announcer() {
  const [message, setMessage] = useState<(Announcement & { key: number }) | null>(null);

  useEffect(() => {
    const show = (event: Event) => setMessage({ ...(event as CustomEvent<Announcement>).detail, key: Date.now() });
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  const Icon = message.tone === "done" ? CheckCircle2 : CircleAlert;
  const colour = message.tone === "done" ? "from-emerald-600 to-teal-500" : "from-red-600 to-rose-500";
  return (
    <div className="pointer-events-none fixed inset-x-3 top-20 z-50 flex justify-center" aria-live="polite">
      <div role="status" className={`animate-in fade-in slide-in-from-top-4 pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl bg-gradient-to-r p-4 text-white shadow-2xl duration-300 ${colour}`}>
        <Icon className="mt-0.5 size-7 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">{message.title}</p>
          <p className="text-sm text-white/90">{message.text}</p>
        </div>
        <button type="button" aria-label="Close" onClick={() => setMessage(null)} className="text-white/80 hover:text-white">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
