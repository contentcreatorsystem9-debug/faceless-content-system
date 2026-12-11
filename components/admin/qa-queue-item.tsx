import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { QaReviewForm } from "@/components/admin/qa-review-form";
import { ReviewHistory } from "@/components/admin/review-history";
import { RevisionPanel, type Track } from "@/components/admin/revision-panel";
import { StableVideo } from "@/components/admin/stable-video";
import type { RevisionState } from "@/lib/qa/revision-form";
import { Card, CardContent } from "@/components/ui/card";
import type { ActionState } from "@/lib/plain-error";
import { gateLabel } from "@/lib/qa/gates";
import { clientWords, requestInWords } from "@/lib/video-changes";
import type { QueueItem, QueueReport } from "@/lib/qa/queue-store";

// p5-b3: one video in Admin → QA queue (Gate 6). Admin pages only; the data is loaded after
// requireAdmin() and the player link is a short signed URL made on the server.

export function QueueItemView({
  item,
  action,
  preview,
  start,
  tracks,
  editAnyway,
  chooseAgain,
}: {
  /** "Pick new B-roll": offered for a video drawn on a template. */
  chooseAgain?: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  tracks?: Track[];
  /** "Sound is fine, edit it": offered only for a raw render (no edit yet). */
  editAnyway?: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  item: QueueItem;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  preview?: (prev: RevisionState, formData: FormData) => Promise<RevisionState>;
  start?: (prev: RevisionState, formData: FormData) => Promise<RevisionState>;
}) {
  return (
    <Card>
      <CardContent className="space-y-4">
        <header className="space-y-1">
          <h2 className="font-medium">
            {item.post?.title ?? "Post video"} <span className="text-muted-foreground text-sm">· {item.brand?.name ?? "Unknown client"}</span>
          </h2>
          <p className="text-sm">
            <span className="font-medium">Why it is here:</span> {item.post?.status_reason ?? "No reason saved."}
          </p>
          {item.clientChanges ? (
            <p className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm break-words">
              <span className="font-semibold">The client asked for changes.</span> {requestInWords(item.clientChanges)}
              <span className="text-muted-foreground block text-xs">Re-edit below, then approve: they are told the video was updated.</span>
            </p>
          ) : null}
          {item.error && <p className="text-sm break-words">{item.error}</p>}
          {item.post?.human_reviews && item.post.human_reviews.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium">Earlier decisions on this post (team only)</p>
              <ReviewHistory reviews={item.post.human_reviews} />
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            Attempt {item.attempt} · {item.ai_label ? "AI label on" : "AI label off"}
            {item.watermark ? " · trial (watermark)" : ""} ·{" "}
            <Link href={`/admin/videos/${item.id}`} className="underline">
              video page
            </Link>
          </p>
        </header>

        {item.playUrl ? (
          <div className="space-y-1">
            <StableVideo fileKey={item.final_path ?? item.raw_path ?? item.id} id={`video-${item.id}`} src={item.playUrl} controls playsInline preload="metadata" className="mx-auto max-h-[70vh] w-full max-w-xs rounded-md bg-black" />
            {item.playsRaw && <p className="text-muted-foreground text-xs">This is the raw render: the video has no finished edit yet.</p>}
          </div>
        ) : null}
        {item.playsRaw && !item.final_path && editAnyway ? (
          <section className="space-y-2 rounded-lg border p-3">
            <h3 className="text-sm font-medium">The sound is fine? Edit this video</h3>
            <p className="text-muted-foreground text-xs">
              The automatic sound check can be wrong (for example it skips fast Roman Urdu). If every word is said right, send this same
              video to editing: no new HeyGen video, no cost. It comes back here after the other checks. If the voice or face is wrong, use
              Reject below instead.
            </p>
            <ActionForm
              action={editAnyway}
              label="Sound is fine, edit it"
              pendingLabel="Starting…"
              confirmCheck={{ name: "confirm_listened", label: "I listened to the whole video: every word is said right." }}
              variant="outline"
              size="sm"
            />
          </section>
        ) : null}
        {item.playUrl ? null : (
          <p className="text-muted-foreground text-sm">No player link (no file yet, or the link could not be made). Reload the page to try again.</p>
        )}

        <section className="space-y-1">
          <h3 className="text-sm font-medium">Gate reports</h3>
          {item.reports.length === 0 ? (
            <p className="text-muted-foreground text-sm">No gate reports saved.</p>
          ) : (
            <ul className="divide-border divide-y text-sm">
              {item.reports.map((report) => (
                <ReportLine key={report.id} report={report} />
              ))}
            </ul>
          )}
        </section>

        {item.template && item.final_path && chooseAgain ? (
          <section className="space-y-2 rounded-lg border p-3">
            <h3 className="text-sm font-medium">Change the B-roll</h3>
            <p className="text-muted-foreground text-xs">
              This video is on the client&apos;s template. The AI picks new clips (not the ones in this video) and the edit runs again; the new
              video comes back to this queue. Same HeyGen video, no HeyGen cost.
            </p>
            <ActionForm action={chooseAgain} label="Pick new B-roll" pendingLabel="Starting…" variant="outline" size="sm" />
          </section>
        ) : null}
        {(item.scenes || (item.template && item.final_path)) && preview && start ? (
          <RevisionPanel
            videoId={item.id}
            scenes={item.scenes ?? []}
            preview={preview}
            start={start}
            tracks={tracks}
            music={item.music}
            videoUrl={item.playUrl}
            voiceUrl={item.voiceUrl}
            initialComment={clientWords(item.clientChanges)}
            musicOnly={!item.scenes}
            face={item.face ?? null}
          />
        ) : null}

        <QaReviewForm videoId={item.id} canApprove={Boolean(item.final_path)} action={action} />
      </CardContent>
    </Card>
  );
}

function ReportLine({ report }: { report: QueueReport }) {
  return (
    <li className="space-y-0.5 py-1.5">
      <p>
        <span className="font-medium">{gateLabel(report.gate)}</span> · {report.passed ? "Passed" : "Failed"}
        {report.score !== null ? ` · score ${report.score}` : ""}
        <span className="text-muted-foreground"> · {new Date(report.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC</span>
      </p>
      {report.auto_fix && <p className="text-muted-foreground text-xs">After the automatic fix: {report.auto_fix}</p>}
      {report.issues.length > 0 && (
        <ul className="ml-4 list-disc text-xs">
          {report.issues.map((issue, i) => (
            <li key={i}>
              <code>{issue.code ?? "issue"}</code>
              {issue.severity === "soft" ? " (soft)" : ""}: {issue.detail ?? ""}
              {typeof issue.at_seconds === "number" ? ` (at ${issue.at_seconds} s)` : ""}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
