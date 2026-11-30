"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { applyTheme, THEME_STORAGE_KEY } from "@/lib/theme";

// Light (white) is the default; dark only when the person chose it. The choice
// is saved in this browser. app/layout.tsx applies it before the first paint,
// so the page never flashes the wrong colours.

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    applyTheme(document.documentElement, dark ? "dark" : "light");
  }, [dark]);

  function toggle() {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, dark ? "light" : "dark");
    } catch {
      // Private mode / blocked storage: the switch still works for this page.
      applyTheme(document.documentElement, dark ? "light" : "dark");
    }
    window.dispatchEvent(new Event("creator-tool-theme-change"));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-xl border border-border p-2.5 transition"
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("creator-tool-theme-change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("creator-tool-theme-change", onChange);
  };
}

function getSnapshot() {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark";
  } catch {
    return document.documentElement.dataset.adminTheme === "dark";
  }
}

function getServerSnapshot() {
  return false;
}
