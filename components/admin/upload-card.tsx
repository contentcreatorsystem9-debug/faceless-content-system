"use client";

import { Download, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { changeUploadLookAction, deleteUploadAction, previewUploadRevisionAction, retryUploadAction, saveWordsAction, startUploadRevisionAction, uploadBackgroundPhotoLinkAction } from "@/app/(app)/admin/upload/actions";
import { BackgroundChoice } from "@/components/background-choice";
import type { StudioBackground } from "@/lib/studio-background";
import { PersonFields, TemplateChoice, type LookChoice } from "@/components/admin/template-choice";
import { ColourChoice } from "@/components/colour-choice";
import { announce } from "@/components/progress/announcer";
import { RevisionPanel, type Track } from "@/components/admin/revision-panel";
import { StableVideo } from "@/components/admin/stable-video";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ActionState } from "@/lib/plain-error";
import type { SceneRow } from "@/lib/qa/revision";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { FaceSettings } from "@/lib/template-edit";
import { isStudioTemplate, VIDEO_TEMPLATES, type TemplateId } from "@/lib/templates";

// One uploaded video, laid out like a QA queue card: player, download, music, scenes and comment,
// the heard words, and delete. No approve / reject: it is the team's own video.

export type UploadCardData = {
  id: string;
  title: string;
  status: string;
  headline: string;
  error: string | null;
  daysLeft: number;
  words: string | null;
  busy: boolean;
  finalPath: string | null;
  playUrl: string | null;
  downloadUrl: string | null;
  voiceUrl: string | null;
  scenes: SceneRow[] | null;
  onTemplate: boolean;
  look: { template: TemplateId | null; personName: string; personRole: string; colour: string | null; background: StudioBackground | null };
  music: { name: string | null; percent: number } | null;
  face: FaceSettings | null;
};

const IDLE: ActionState = { status: "idle", message: "" };

function Said({ state }: { state: ActionState }) {
  return state.message ? (
    <p role="status" className={state.status === "error" ? "text-destructive text-sm" : "text-sm"}>
      {state.message}
    </p>
  ) : null;
}

export function UploadCard({ item, tracks }: { item: UploadCardData; tracks: Track[] }) {
  const [retryState, retry, retrying] = useActionState(retryUploadAction, IDLE);
  const [wordsState, saveWords, saving] = useActionState(saveWordsAction, IDLE);
  const [deleteState, remove, deleting] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await deleteUploadAction(previous, formData);
    // The card goes away with the video, so the page shows the message.
    announce({ tone: result.status === "ok" ? "done" : "failed", title: item.title, text: result.message });
    return result;
  }, IDLE);
  const [sure, setSure] = useState(false);
  const [lookState, changeLook, changing] = useActionState(changeUploadLookAction, IDLE);
  // "Pick new B-roll" (owner, 19 Dec 2026): new clips for every B-roll part; words, look and music stay.
  const [brollState, newBroll, picking] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await startUploadRevisionAction(previous, formData);
    announce({ tone: result.status === "ok" ? "done" : "failed", title: item.title, text: result.message });
    return result;
  }, IDLE_REVISION);
  const [look, setLook] = useState<LookChoice>(item.look.template ?? "none");
  const [personName, setPersonName] = useState(item.look.personName);
  const [personRole, setPersonRole] = useState(item.look.personRole);
  const [colour, setColour] = useState(item.look.colour ?? "");
  const [background, setBackground] = useState<StudioBackground | null>(item.look.background);
  const ready = item.status === "ready";

  return (
    <Card>
      <CardContent className="space-y-4">
        <header className="space-y-1">
          <h2 className="font-medium break-words">{item.title}</h2>
          <p className="text-muted-foreground text-sm">
            {item.headline} · {item.look.template ? VIDEO_TEMPLATES[item.look.template].name : "Old style"} · {item.daysLeft === 0 ? "deletes itself today" : `deletes itself in ${item.daysLeft} day${item.daysLeft === 1 ? "" : "s"}`}
          </p>
          {item.error ? <p className="text-destructive text-sm break-words">{item.error}</p> : null}
        </header>

        {item.playUrl ? (
          <StableVideo fileKey={item.finalPath ?? item.id} id={`video-${item.id}`} src={item.playUrl} controls playsInline preload="metadata" className="mx-auto max-h-[70vh] w-full max-w-xs rounded-md bg-black" />
        ) : null}

        {ready && item.downloadUrl ? (
          <a href={item.downloadUrl} className="bg-primary text-primary-foreground mx-auto flex w-full max-w-xs items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium">
            <Download className="size-4" aria-hidden /> Download
          </a>
        ) : null}

        {item.status === "failed" || (item.status === "uploading" && !item.busy) ? (
          <form action={retry} className="space-y-2">
            <input type="hidden" name="id" value={item.id} />
            <Button type="submit" variant="outline" disabled={retrying}>
              <RotateCcw aria-hidden /> {retrying ? "Starting…" : "Try again"}
            </Button>
            <Said state={retryState} />
          </form>
        ) : null}

        {ready && (item.scenes || item.onTemplate) ? (
          <RevisionPanel
            key={item.finalPath ?? item.id}
            videoId={item.id}
            scenes={item.scenes ?? []}
            musicOnly={!item.scenes}
            preview={previewUploadRevisionAction}
            start={startUploadRevisionAction}
            tracks={tracks}
            music={item.music}
            videoUrl={item.playUrl}
            voiceUrl={item.voiceUrl}
            face={item.face}
            uploaded
          />
        ) : null}

        {ready && !item.busy && item.look.template && item.finalPath ? (
          <form action={newBroll} className="space-y-2 rounded-xl border p-3" aria-busy={picking}>
            <h3 className="text-sm font-medium">Change the B-roll</h3>
            <p className="text-muted-foreground text-xs">
              The AI picks new clips for every part that shows B-roll (not the ones in this video) and the video is made again. The words, the look and the music stay. A few cents of AI, no HeyGen. For one part only, use &ldquo;New pictures&rdquo; in Cards on screen.
            </p>
            <input type="hidden" name="video_id" value={item.id} />
            <input type="hidden" name="changes" value="[]" />
            <input type="hidden" name="comment" value="" />
            <input type="hidden" name="summary" value="Pick new B-roll" />
            <input type="hidden" name="renew_all" value="1" />
            <Button type="submit" variant="outline" size="sm" disabled={picking}>
              <RefreshCw aria-hidden /> {picking ? "Starting…" : "Pick new B-roll"}
            </Button>
            {brollState.status === "error" ? <p role="status" className="text-destructive text-sm">{brollState.message}</p> : null}
          </form>
        ) : null}

        {(ready || item.status === "failed") && !item.busy && item.words ? (
          <details className="rounded-xl border p-3">
            <summary className="cursor-pointer text-sm font-medium">Change the look</summary>
            <form action={changeLook} className="mt-3 space-y-3">
              <input type="hidden" name="id" value={item.id} />
              <TemplateChoice value={look} onChange={setLook} disabled={changing} />
              {look !== "none" ? <PersonFields name={personName} role={personRole} onName={setPersonName} onRole={setPersonRole} disabled={changing} /> : null}
              {look !== "none" ? <ColourChoice value={colour} onChange={setColour} disabled={changing} /> : null}
              {look !== "none" && isStudioTemplate(look) ? (
                <BackgroundChoice value={background} onChange={setBackground} photoLink={uploadBackgroundPhotoLinkAction} brandColour={colour} template={look} disabled={changing} />
              ) : null}
              <p className="text-muted-foreground text-xs">The video is made again in this look, with new clips and music. The words heard stay the same.</p>
              <Button type="submit" variant="outline" disabled={changing}>
                {changing ? "Starting…" : "Make it in this look"}
              </Button>
              <Said state={lookState} />
            </form>
          </details>
        ) : null}

        {ready && item.words ? (
          <details className="rounded-xl border p-3">
            <summary className="cursor-pointer text-sm font-medium">Fix the caption words</summary>
            <form action={saveWords} className="mt-2 space-y-2">
              <input type="hidden" name="id" value={item.id} />
              <textarea key={item.words} name="words" defaultValue={item.words} rows={8} maxLength={5000} aria-label="Caption words" className="border-input bg-background w-full rounded-md border px-2 py-1 text-sm" />
              <p className="text-muted-foreground text-xs">Correct wrong words only. The video is then made again.</p>
              <Button type="submit" variant="outline" disabled={saving}>
                {saving ? "Saving…" : "Save words and re-edit"}
              </Button>
              <Said state={wordsState} />
            </form>
          </details>
        ) : null}

        {item.busy ? null : (
          <form action={remove} className="space-y-2 border-t pt-3">
            <input type="hidden" name="id" value={item.id} />
            {sure ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Delete this video for good?</span>
                <Button type="submit" disabled={deleting} className="bg-red-600 text-white hover:bg-red-700">
                  {deleting ? "Deleting…" : "Yes, delete"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setSure(false)}>
                  No
                </Button>
              </div>
            ) : (
              <Button type="button" onClick={() => setSure(true)} className="bg-red-600 text-white hover:bg-red-700">
                <Trash2 aria-hidden /> Delete
              </Button>
            )}
            <Said state={deleteState} />
          </form>
        )}
      </CardContent>
    </Card>
  );
}
