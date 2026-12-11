"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Minus, Plus, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { FaceSettings } from "@/lib/template-edit";
import { clipBox, FACE_ADJUST, headTransform, SPLIT_GEOMETRY, TEMPLATE_H, TEMPLATE_W, VIDEO_TEMPLATES, type FaceAdjust } from "@/lib/templates";

// Re-edit box → "Face in the picture" (owner, 11 Dec 2026: "sometimes the circle is small and the
// whole face does not come in"). The face was already found by itself (lib/face-find.ts); here the
// team nudges it (arrows, bigger / smaller) or turns the circle off for this video, sees it in a
// small circle at once, then the video is drawn again. Same video, same clips and music: no HeyGen
// cost, no AI call.

type Action = (prev: RevisionState, formData: FormData) => Promise<RevisionState>;

/** The preview is the template's screen at this fraction of its size. */
const PREVIEW = 1 / 6;
const CIRCLE = SPLIT_GEOMETRY.corner_circle;
const circleFace = CIRCLE.regions.find((r) => r.show === "face");
const circleRing = CIRCLE.outline?.kind === "circle" ? CIRCLE.outline : null;

const NONE: FaceAdjust = { x: 0, y: 0, zoom: 1 };
const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function FacePosition({ videoId, face, voiceUrl, start }: { videoId: string; face: FaceSettings; voiceUrl: string | null; start: Action }) {
  const saved = face.adjust ?? NONE;
  const [adjust, setAdjust] = useState<FaceAdjust>(saved);
  const [noCircle, setNoCircle] = useState(face.noCircle);
  const hasCircle = VIDEO_TEMPLATES[face.template].splits.includes("corner_circle");
  const changed = adjust.x !== saved.x || adjust.y !== saved.y || adjust.zoom !== saved.zoom || noCircle !== face.noCircle;
  const [state, action, applying] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await start(previous, formData);
    announce({
      tone: result.status === "ok" ? "done" : "failed",
      title: result.status === "ok" ? "Face position applied" : "Not applied",
      text: result.message,
    });
    return result;
  }, IDLE_REVISION);

  const move = (dx: number, dy: number) =>
    setAdjust((a) => ({
      ...a,
      x: clamp(a.x + dx, -FACE_ADJUST.max, FACE_ADJUST.max),
      y: clamp(a.y + dy, -FACE_ADJUST.max, FACE_ADJUST.max),
    }));
  const zoom = (dz: number) =>
    setAdjust((a) => ({
      ...a,
      zoom: clamp(round1(a.zoom + dz), FACE_ADJUST.zoom_min, FACE_ADJUST.zoom_max),
    }));
  const step = FACE_ADJUST.step;
  const t = circleFace ? headTransform(circleFace.head, { fit: face.fit, adjust }, clipBox(circleFace.clip)) : null;

  return (
    <form action={action} className="space-y-2 rounded-lg border p-3" aria-busy={applying}>
      <div>
        <h4 className="text-sm font-medium">Face in the picture</h4>
        <p className="text-muted-foreground text-xs">
          {face.fit
            ? "The face was found by itself."
            : face.measured
              ? "The face was not found by itself, so it sits where the template expects it."
              : "This video was made before the face finder: it finds the face when the video is drawn again."}{" "}
          If the circle cuts the face, move it or make it bigger or smaller. This changes every small face window in this video and the end card.
        </p>
      </div>
      <input type="hidden" name="video_id" value={videoId} />
      <input type="hidden" name="changes" value="[]" />
      <input type="hidden" name="comment" value="" />
      <input type="hidden" name="summary" value="Face position" />
      <input type="hidden" name="face_change" value="1" />
      <input type="hidden" name="face_x" value={adjust.x} />
      <input type="hidden" name="face_y" value={adjust.y} />
      <input type="hidden" name="face_zoom" value={adjust.zoom} />
      <input type="hidden" name="no_circle" value={noCircle ? "1" : "0"} />

      <div className="flex flex-wrap items-start gap-4">
        {/* The circle as the template draws it, at 1/6 size, the whole picture faint behind it. */}
        <div className="relative shrink-0 overflow-hidden rounded-md bg-black" style={{ width: TEMPLATE_W * PREVIEW, height: TEMPLATE_H * PREVIEW }} aria-label="Preview of the face circle">
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: TEMPLATE_W,
              height: TEMPLATE_H,
              transform: `scale(${PREVIEW})`,
              transformOrigin: "0 0",
            }}
          >
            {voiceUrl ? (
              <video
                src={voiceUrl}
                muted
                autoPlay
                loop
                playsInline
                style={{
                  width: TEMPLATE_W,
                  height: TEMPLATE_H,
                  objectFit: "cover",
                  opacity: 0.25,
                }}
              />
            ) : null}
            {circleFace && t ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  clipPath: circleFace.clip,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: t.left,
                    top: t.top,
                    width: TEMPLATE_W,
                    height: TEMPLATE_H,
                    transform: `scale(${t.scale})`,
                    transformOrigin: "0 0",
                    background: "#333",
                  }}
                >
                  {voiceUrl ? (
                    <video
                      src={voiceUrl}
                      muted
                      autoPlay
                      loop
                      playsInline
                      style={{
                        width: TEMPLATE_W,
                        height: TEMPLATE_H,
                        objectFit: "cover",
                      }}
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
            {circleRing ? (
              <div
                style={{
                  position: "absolute",
                  left: circleRing.cx - circleRing.r,
                  top: circleRing.cy - circleRing.r,
                  width: circleRing.r * 2,
                  height: circleRing.r * 2,
                  borderRadius: "50%",
                  border: "10px solid #facc15",
                }}
              />
            ) : null}
          </div>
        </div>

        <div className="space-y-2">
          <div className="grid w-32 grid-cols-3 gap-1">
            <span />
            <Button type="button" size="sm" variant="outline" onClick={() => move(0, -step)} aria-label="Move the face up">
              <ArrowUp aria-hidden />
            </Button>
            <span />
            <Button type="button" size="sm" variant="outline" onClick={() => move(-step, 0)} aria-label="Move the face left">
              <ArrowLeft aria-hidden />
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAdjust(NONE)} aria-label="Back to where it was found">
              <RotateCcw aria-hidden />
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => move(step, 0)} aria-label="Move the face right">
              <ArrowRight aria-hidden />
            </Button>
            <span />
            <Button type="button" size="sm" variant="outline" onClick={() => move(0, step)} aria-label="Move the face down">
              <ArrowDown aria-hidden />
            </Button>
            <span />
          </div>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="outline" onClick={() => zoom(-FACE_ADJUST.zoom_step)} aria-label="Make the face smaller">
              <Minus aria-hidden />
            </Button>
            <span className="w-14 text-center text-xs">{Math.round(adjust.zoom * 100)}%</span>
            <Button type="button" size="sm" variant="outline" onClick={() => zoom(FACE_ADJUST.zoom_step)} aria-label="Make the face bigger">
              <Plus aria-hidden />
            </Button>
          </div>
          {hasCircle ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={noCircle} onChange={(e) => setNoCircle(e.target.checked)} />
              No circle in this video
            </label>
          ) : null}
        </div>
      </div>

      <Button type="submit" className="w-full" disabled={applying || state.status === "ok" || !changed}>
        <Check aria-hidden /> {applying ? "Applying…" : "Apply face position"}
      </Button>
      {state.message && (
        <p role="status" className={state.status === "error" ? "text-destructive text-sm" : "text-sm font-medium text-emerald-600"}>
          {state.message}
        </p>
      )}
    </form>
  );
}
