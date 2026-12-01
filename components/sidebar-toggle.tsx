"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { SIDEBAR_STORAGE_KEY } from "@/lib/theme";

// One button in the top bar that closes or opens the sidebar (admin and client portal). Closed on
// a wide screen = a slim rail with icons only, so the page gets the room; closed on a phone =
// the menu strip is hidden. Saved in this browser; app/layout.tsx applies it before first paint.

const EVENT = "creator-tool-sidebar-change";

export function SidebarToggle() {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, () => false);

  useEffect(() => {
    if (collapsed) document.documentElement.setAttribute("data-sidebar", "collapsed");
    else document.documentElement.removeAttribute("data-sidebar");
  }, [collapsed]);

  function toggle() {
    const next = !collapsed;
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "collapsed" : "open");
    } catch {
      // Blocked storage: it still works on this page.
      if (next) document.documentElement.setAttribute("data-sidebar", "collapsed");
      else document.documentElement.removeAttribute("data-sidebar");
    }
    window.dispatchEvent(new Event(EVENT));
  }

  const label = collapsed ? "Open the menu" : "Close the menu";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className="text-muted-foreground hover:bg-muted hover:text-foreground shrink-0 rounded-xl border border-border p-2.5 transition"
    >
      {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
    </button>
  );
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function getSnapshot() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "collapsed";
  } catch {
    return document.documentElement.getAttribute("data-sidebar") === "collapsed";
  }
}
