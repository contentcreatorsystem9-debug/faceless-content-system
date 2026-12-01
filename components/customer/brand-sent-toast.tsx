"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";

const MESSAGES = {
  first: { title: "Thanks! Your answers are with the team.", body: "We are turning them into your brand profile. You will get an email when it is ready." },
  updated: { title: "Your answers are updated.", body: "The team will use your new answers for your brand profile." },
} as const;

type Kind = keyof typeof MESSAGES;

/**
 * Client → Your brand: after "Send to the team" the page reloads at the bottom, where the form
 * was. This pop-up shows on screen wherever the page is scrolled, scrolls back to the top (so the
 * steps are visible), and goes away by itself. It reads ?sent=first|updated, then removes it from
 * the address so a refresh does not show it again. Each new send mounts a fresh pop-up (key).
 */
export function BrandSentToast() {
  const sent = useSearchParams().get("sent");
  const kind: Kind | null = sent === "first" || sent === "updated" ? sent : null;
  return kind ? <SentPopup key={kind} kind={kind} /> : null;
}

function SentPopup({ kind }: { kind: Kind }) {
  const [open, setOpen] = useState(true);
  const message = MESSAGES[kind];

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const url = new URL(window.location.href);
    url.searchParams.delete("sent");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const timer = window.setTimeout(() => setOpen(false), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!open) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="flex w-full max-w-md items-start gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-50 px-4 py-3 text-emerald-950 shadow-xl dark:bg-emerald-950 dark:text-emerald-50">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{message.title}</p>
          <p className="mt-0.5 text-sm opacity-80">{message.body}</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1 opacity-70 hover:opacity-100">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
