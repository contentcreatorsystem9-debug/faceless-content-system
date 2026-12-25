"use client";

import { useEffect } from "react";
import { templatePreview } from "@/lib/template-preview";
import { TEMPLATE_IDS } from "@/lib/templates";

// The 9 template previews (/public/templates, about 250 KB each) are fetched quietly once the page
// has loaded, so a tapped card plays at once instead of waiting for its download (owner, 11 Dec
// 2026). One fetch per preview per page; the browser keeps them in its cache. Skipped when the phone
// asks to save data.

let warmed = false;

export function useWarmTemplatePreviews(): void {
  useEffect(() => {
    if (warmed) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) return;
    warmed = true;
    const timer = window.setTimeout(() => {
      for (const id of TEMPLATE_IDS) void fetch(templatePreview(id, "mp4"), { priority: "low" } as RequestInit).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(timer);
  }, []);
}
