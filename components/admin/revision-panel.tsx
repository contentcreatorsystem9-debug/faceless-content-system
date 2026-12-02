"use client";

import { Play } from "lucide-react";
import { useActionState, useState } from "react";
import { MusicPicker, type Track } from "@/components/admin/music-picker";
import { Button } from "@/components/ui/button";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { SceneRow } from "@/lib/qa/revision";
import { ACTION_LABELS, CHANGE_ACTIONS, type ChangeAction } from "@/lib/scene-revision";

// QA queue → "Change and re-edit": the scene list (jump to each one in the player), a choice per
// scene, a comment box, a preview of what will change, then the re-edit of the SAME HeyGen video.

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const field = "border-input bg-background w-full rounded-md border px-2 py-1 text-sm";

type Action = (prev: RevisionState, formData: FormData) => Promise<RevisionState>;

function seek(videoId: string, seconds: number) {
  const player = document.getElementById(`video-${videoId}`) as HTMLVideoElement | null;
  if (!player) return;
  player.currentTime = seconds + 0.05;
  void player.play();
  player.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

export function RevisionPanel({ videoId, scenes, preview, start, tracks = [] }: { videoId: string; scenes: SceneRow[]; preview: Action; start: Action; tracks?: Track[] }) {

  const [previewState, previewAction, reading] = useActionState(preview, IDLE_REVISION);
  const [startState, startAction, starting] = useActionState(start, IDLE_REVISION);
  const [chosen, setChosen] = useState<Record<number, ChangeAction | "">>({});
  const [comment, setComment] = useState("");
  const proposal = previewState.proposal;


  return (
    <section className="space-y-3 rounded-xl border p-3">
      <div>
        <h3 className="text-sm font-medium">Change and re-edit</h3>
        <p className="text-muted-foreground text-xs">Same HeyGen video, only the scenes you name change. No HeyGen cost.</p>
      </div>
      <form action={previewAction} className="space-y-3" aria-busy={reading}>
        <input type="hidden" name="video_id" value={videoId} />
        <ol className="divide-border divide-y text-sm">
          {scenes.map((scene) => {
            const action = chosen[scene.n] ?? "";
            return (
              <li key={scene.n} className="space-y-1 py-2">
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => seek(videoId, scene.start_s)} className="text-primary flex shrink-0 items-center gap-1 text-xs font-medium" aria-label={`Play scene ${scene.n}`}>
                    <Play className="size-3.5" aria-hidden /> {clock(scene.start_s)}
                  </button>
                  <p className="min-w-0 flex-1 break-words">
                    <span className="font-medium">{scene.n}.</span> {scene.shows}
                  </p>
                </div>
                <select name={`action_${scene.n}`} aria-label={`Change scene ${scene.n}`} value={action} onChange={(e) => setChosen({ ...chosen, [scene.n]: e.target.value as ChangeAction | "" })} className={field}>
                  <option value="">Keep as it is</option>
                  {CHANGE_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {ACTION_LABELS[a]}
                    </option>
                  ))}
                </select>
                {action === "new_clip" || action === "photo" ? (
                  <input name={`search_${scene.n}`} maxLength={100} placeholder="Search words in English (optional), e.g. air mattress in flat" className={field} />
                ) : null}
                {action === "new_text" || action === "card" ? <input name={`text_${scene.n}`} maxLength={120} placeholder="Words to show" className={field} /> : null}
              </li>
            );
          })}
        </ol>
        {tracks.length > 0 ? <MusicPicker tracks={tracks} /> : null}
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Comment (Roman Urdu or English)</span>
          <textarea name="comment" rows={3} maxLength={600} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Maslan: air mattress wali clip ghalat hai, aur 2007 ke baad sirf chehra dikhao" className={field} />
        </label>
        <Button type="submit" variant="outline" disabled={reading}>
          {reading ? "Reading your comment…" : "See what will change"}
        </Button>
        {previewState.message && (
          <p role="status" className={previewState.status === "error" ? "text-destructive text-sm" : "text-sm"}>
            {previewState.message}
          </p>
        )}
      </form>

      {proposal && (proposal.changes.length > 0 || proposal.music || proposal.level) ? (
        <form action={startAction} className="bg-muted/50 space-y-2 rounded-lg p-3" aria-busy={starting}>
          <input type="hidden" name="video_id" value={videoId} />
          <input type="hidden" name="changes" value={JSON.stringify(proposal.changes)} />
          {proposal.music ? <input type="hidden" name="music" value={proposal.music} /> : null}
          {proposal.level ? <input type="hidden" name="music_level" value={proposal.level} /> : null}
          <input type="hidden" name="comment" value={proposal.comment} />
          <input type="hidden" name="summary" value={proposal.summary} />
          <ul className="list-disc pl-4 text-sm">
            {proposal.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <Button type="submit" disabled={starting || startState.status === "ok"}>
            {starting ? "Starting…" : "Re-edit now"}
          </Button>
          {startState.message && (
            <p role="status" className={startState.status === "error" ? "text-destructive text-sm" : "text-sm"}>
              {startState.message}
            </p>
          )}
        </form>
      ) : null}
      <p className="text-muted-foreground text-xs">Face, voice or lip problem? Editing cannot fix it: use Reject below, then Make video (a new HeyGen video costs money).</p>
    </section>
  );
}

export type { Track };
