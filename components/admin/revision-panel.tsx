"use client";

import { isStudioTemplate, VIDEO_TEMPLATES } from "@/lib/templates";
import { Check, Play } from "lucide-react";
import { useActionState, useState } from "react";
import { FacePosition } from "@/components/admin/face-position";
import { LookFix } from "@/components/admin/look-fix";
import { WordFixes } from "@/components/admin/word-fixes";
import { CardFixes } from "@/components/admin/card-fixes";
import { BrollFixes } from "@/components/admin/broll-fixes";
import { MusicPicker, type Track } from "@/components/admin/music-picker";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import { percentForGain } from "@/lib/music-levels";
import type { QueueItem } from "@/lib/qa/queue-store";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { SceneRow } from "@/lib/qa/revision";
import type { FaceSettings } from "@/lib/template-edit";
import { ACTION_LABELS, CHANGE_ACTIONS, type ChangeAction } from "@/lib/scene-revision";

// QA queue → "Change and re-edit": the scene list (jump to each one in the player), a choice per
// scene, a comment box, a preview of what will change, then the re-edit of the SAME HeyGen video.
// Music has its own "Apply to video" button, and is also part of a scene re-edit.

/** The usual music level (MUSIC.bed_gain_db) when the video's own is unknown. */
const USUAL_PERCENT = percentForGain(-16);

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

export function RevisionPanel({
  videoId,
  scenes,
  preview,
  start,
  tracks = [],
  music: current,
  videoUrl = null,
  voiceUrl = null,
  uploaded = false,
  initialComment = "",
  musicOnly = false,
  face = null,
}: {
  videoId: string;
  scenes: SceneRow[];
  preview: Action;
  start: Action;
  tracks?: Track[];
  music?: QueueItem["music"];
  /** For the live preview: the finished video (shown muted) and the raw render (the voice). */
  videoUrl?: string | null;
  voiceUrl?: string | null;
  /** An uploaded recording: no HeyGen words, no approve / reject. */
  uploaded?: boolean;
  /** What the client asked, ready in the comment box. */
  initialComment?: string;
  /** A template video: only the music box (its clips change through Pick new B-roll). */
  musicOnly?: boolean;
  /** A template video: where its face sits, for the "Face in the picture" section. */
  face?: FaceSettings | null;
}) {
  const [previewState, previewAction, reading] = useActionState(preview, IDLE_REVISION);
  const [startState, startAction, starting] = useActionState(start, IDLE_REVISION);
  const [chosen, setChosen] = useState<Record<number, ChangeAction | "">>({});
  const [comment, setComment] = useState(initialComment);
  const proposal = previewState.proposal;
  const [music, setMusic] = useState("");
  const nowPercent = current?.percent ?? USUAL_PERCENT;
  const [percent, setPercent] = useState(nowPercent);
  // Only what differs from the video is sent.
  const newMusic = music && music !== current?.name ? music : "";
  const newVolume = percent !== nowPercent ? String(percent) : "";
  const nowLabel = tracks.find((t) => t.name === current?.name)?.label;
  const [applyState, applyAction, applying] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await start(previous, formData);
    // The video leaves the queue (and this panel with it), so the page shows the message.
    announce({ tone: result.status === "ok" ? "done" : "failed", title: result.status === "ok" ? "Applied to video" : "Not applied", text: result.message });
    return result;
  }, IDLE_REVISION);

  return (
    <section className="space-y-3 rounded-xl border p-3">
      <div>
        <h3 className="text-sm font-medium">Change and re-edit</h3>
        <p className="text-muted-foreground text-xs">
          {musicOnly
            ? face && isStudioTemplate(face.template)
              ? `This video is on ${VIDEO_TEMPLATES[face.template].name}: change all its clips with “Pick new B-roll”, or one part’s pictures with “New pictures” in Cards on screen. Here you can change the colour, the words, the cards and the music. No HeyGen cost.`
              : "This video is on a template: change all its clips with “Pick new B-roll”, or one part’s clip in B-roll per scene. Here you can also change the colour, the face position and the music. No HeyGen cost."
            : uploaded
              ? "Only the scenes you name change."
              : "Same HeyGen video, only the scenes you name change. No HeyGen cost."}
        </p>
      </div>
      {tracks.length > 0 ? (
        <form action={applyAction} className="space-y-2 rounded-lg border p-3" aria-busy={applying}>
          <div>
            <h4 className="text-sm font-medium">Background music</h4>
            <p className="text-muted-foreground text-xs">In this video now: {current ? `${nowLabel ?? "built-in music"} · volume ${nowPercent}%` : "no music"}</p>
          </div>
          <input type="hidden" name="video_id" value={videoId} />
          <input type="hidden" name="changes" value="[]" />
          <input type="hidden" name="comment" value="" />
          <input type="hidden" name="summary" value="Music change" />
          <input type="hidden" name="music" value={newMusic} />
          <input type="hidden" name="music_volume" value={newVolume} />
          <MusicPicker
            tracks={tracks}
            chosen={music}
            percent={percent}
            onChoose={setMusic}
            onPercent={setPercent}
            current={current?.name ?? null}
            videoUrl={videoUrl}
            voiceUrl={voiceUrl}
          />
          <Button type="submit" className="w-full" disabled={applying || applyState.status === "ok" || (!newMusic && !newVolume)}>
            <Check aria-hidden /> {applying ? "Applying…" : "Apply to video"}
          </Button>
          {applyState.message && (
            <p role="status" className={applyState.status === "error" ? "text-destructive text-sm" : "text-sm font-medium text-emerald-600"}>
              {applyState.message}
            </p>
          )}
        </form>
      ) : null}
      {/* Studio Pop has no face circle or split shapes (owner, 18 Dec 2026: "is video mein circle wala edit kyun aata hai"): its speaker is placed by the measured face, and its words and cards have their own boxes. */}
      {face && !isStudioTemplate(face.template) ? <FacePosition videoId={videoId} face={face} voiceUrl={voiceUrl} start={start} /> : null}
      {face ? <LookFix videoId={videoId} face={face} start={start} /> : null}
      {face?.words ? <WordFixes videoId={videoId} words={face.words} start={start} previews={face.previews} cards={face.cards} /> : null}
      {face?.cards ? <CardFixes videoId={videoId} cards={face.cards} start={start} previews={face.previews} words={face.words} /> : null}
      {face?.broll ? <BrollFixes videoId={videoId} broll={face.broll} start={start} /> : null}
      {musicOnly ? null : (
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
        <input type="hidden" name="music" value={newMusic} />
        <input type="hidden" name="music_volume" value={newVolume} />
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Comment (any language)</span>
          <textarea name="comment" rows={3} maxLength={600} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="For example: the air mattress clip is wrong, and after 2007 show only the speaker" className={field} />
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
      )}

      {proposal && (proposal.changes.length > 0 || proposal.music || proposal.volume) ? (
        <form action={startAction} className="bg-muted/50 space-y-2 rounded-lg p-3" aria-busy={starting}>
          <input type="hidden" name="video_id" value={videoId} />
          <input type="hidden" name="changes" value={JSON.stringify(proposal.changes)} />
          {proposal.music ? <input type="hidden" name="music" value={proposal.music} /> : null}
          {proposal.volume ? <input type="hidden" name="music_volume" value={proposal.volume} /> : null}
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
      {uploaded ? null : <p className="text-muted-foreground text-xs">Face, voice or lip problem? Editing cannot fix it: use Reject below, then Make video (a new HeyGen video costs money).</p>}
    </section>
  );
}

export type { Track };
