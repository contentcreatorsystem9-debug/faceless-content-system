"use client";

import { useState, type VideoHTMLAttributes } from "react";

// A player that survives the page refreshing itself (components/progress/live-progress.tsx).
// Every refresh makes a NEW signed link for the same file; handing it to the player would restart
// the video every few seconds. The first link is kept until the file itself changes (a re-edit)
// or the old link stops working (they last 10 minutes).

export function StableVideo({ fileKey, src, ...props }: { fileKey: string; src: string } & Omit<VideoHTMLAttributes<HTMLVideoElement>, "src" | "onError">) {
  const [kept, setKept] = useState({ fileKey, src });
  if (kept.fileKey !== fileKey) setKept({ fileKey, src });
  return <video {...props} src={kept.src} onError={() => kept.src !== src && setKept({ fileKey, src })} />;
}
