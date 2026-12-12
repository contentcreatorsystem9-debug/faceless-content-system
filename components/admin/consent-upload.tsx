"use client";

import { createClient } from "@supabase/supabase-js";
import { Camera, CircleStop, RotateCcw, Send, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cameraProblem, CONSENT_UPLOAD, promptAt, RECORDING, recordingPhase, recordingPrompts, validateUpload } from "@/lib/consent-upload-rules";
import type { ActionState } from "@/lib/plain-error";

// Record in the browser (laptop or phone) or pick a file, then:
// 1. ask the server for a one-time signed upload (it checks type and size),
// 2. upload straight into the PRIVATE consent-clips bucket,
// 3. tell the server, which checks the stored file and runs the clip checks.
// The browser never gets a key that can read the bucket.
//
// Recording (1 Dec 2026, owner; 2 minutes and no consent words since 12 Dec 2026): camera on
// first (with a sharpness check), 3-2-1, a timer with a bar (Stop unlocks at RECORDING.min_s,
// green from good_s, stops itself at max_s or near 50 MB), ideas of what to say on screen step
// by step, then watch it back before sending.

type Ticket = { ok: true; path: string; token: string } | { ok: false; message: string };
type Stage = "idle" | "ready" | "countdown" | "recording" | "review";

const BUCKET = "consent-clips";

function pickMimeType(): string {
  for (const type of ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function ConsentUpload({
  consentId,
  supabaseUrl,
  supabaseKey,
  prepare,
  confirm,
}: {
  consentId: string;
  supabaseUrl: string;
  supabaseKey: string;
  prepare: (consentId: string, file: { name: string; type: string; size: number }) => Promise<Ticket>;
  confirm: (consentId: string, path: string) => Promise<ActionState>;
}) {
  const [message, setMessage] = useState<ActionState>({ status: "idle", message: "" });
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [count, setCount] = useState(RECORDING.countdown_s);
  const [elapsed, setElapsed] = useState(0);
  const [camera, setCamera] = useState<{ width: number; height: number; fps: number; phone: boolean } | null>(null);
  const [recorded, setRecorded] = useState<{ file: File; url: string } | null>(null);
  const [level, setLevel] = useState(0);
  const meter = useRef<{ context: AudioContext; timer: ReturnType<typeof setInterval> } | null>(null);

  const live = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const prompts = recordingPrompts();

  function stopCamera() {
    if (meter.current) {
      clearInterval(meter.current.timer);
      void meter.current.context.close().catch(() => undefined);
      meter.current = null;
    }
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (live.current) live.current.srcObject = null;
  }

  function clearTimer() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }

  // Leaving the page turns the camera off.
  useEffect(
    () => () => {
      clearTimer();
      stopCamera();
    },
    [],
  );

  async function upload(file: File) {
    setBusy(true);
    try {
      const details = { name: file.name, type: file.type.split(";")[0], size: file.size };
      // Decision 4: same type/size check as the server, before any upload starts.
      const problem = validateUpload(details);
      if (problem) return setMessage({ status: "error", message: problem });
      setMessage({ status: "idle", message: "Checking the file…" });
      const ticket = await prepare(consentId, details);
      if (!ticket.ok) return setMessage({ status: "error", message: ticket.message });
      setMessage({ status: "idle", message: "Uploading… (keep this page open)" });
      const storage = createClient(supabaseUrl, supabaseKey).storage.from(BUCKET);
      const { error } = await storage.uploadToSignedUrl(ticket.path, ticket.token, file, {
        contentType: file.type.split(";")[0],
      });
      if (error) return setMessage({ status: "error", message: "The upload failed. Check your connection and try again." });
      setMessage({ status: "idle", message: "Uploaded. Starting the clip checks…" });
      setMessage(await confirm(consentId, ticket.path));
      setStage("idle");
      setRecorded(null);
    } catch {
      setMessage({ status: "error", message: "Something went wrong. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function turnOnCamera() {
    setMessage({ status: "idle", message: "" });
    try {
      // 2 Dec e2e test: a phone asked for an upright 1080x1920 got 576x1024 (sensors only offer
      // wide sizes). So every device asks for wide 1920x1080 (phones turn it upright themselves),
      // the size is read from the REAL frames, and a smaller answer gets one exact-1080p retry.
      let media = await openCamera(false);
      let size = await showStream(media);
      if (Math.min(size.width, size.height) < RECORDING.ideal_short_side_px) {
        const sharper = await openCamera(true).catch(() => null);
        if (sharper) {
          media.getTracks().forEach((track) => track.stop());
          media = sharper;
          size = await showStream(media);
        }
      }
      stream.current = media;
      setCamera({ ...size, phone: window.matchMedia("(pointer: coarse)").matches });
      startMeter(media);
      setStage("ready");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setMessage({
        status: "error",
        message:
          name === "NotFoundError"
            ? "No camera was found. Connect a camera, open this page on your phone, or upload a file."
            : "We couldn't open the camera. Allow camera and microphone for this site (the camera icon in the address bar), or upload a file.",
      });
    }
  }

  /** Camera + microphone. Sound: no noise filter or echo cut (they make the voice thin and quiet), auto volume on. */
  function openCamera(exact: boolean): Promise<MediaStream> {
    const phone = window.matchMedia("(pointer: coarse)").matches;
    const size = exact ? { width: { exact: 1920 }, height: { exact: 1080 } } : { width: { ideal: 1920 }, height: { ideal: 1080 } };
    return navigator.mediaDevices.getUserMedia({
      video: { ...size, frameRate: { ideal: 30 }, ...(phone ? { facingMode: "user" } : {}) },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
  }

  /** Shows the stream and returns the size of the frames it really sends (and its frame rate). */
  async function showStream(media: MediaStream): Promise<{ width: number; height: number; fps: number }> {
    const video = live.current;
    const settings = media.getVideoTracks()[0]?.getSettings() ?? {};
    if (!video) return { width: settings.width ?? 0, height: settings.height ?? 0, fps: settings.frameRate ?? 0 };
    video.srcObject = media;
    await new Promise<void>((resolve) => {
      if (video.readyState >= 1 && video.videoWidth) return resolve();
      video.onloadedmetadata = () => resolve();
      setTimeout(resolve, 3000);
    });
    await video.play().catch(() => undefined);
    // The frames win over what the camera says about itself.
    const width = video.videoWidth || settings.width || 0;
    const height = video.videoHeight || settings.height || 0;
    return { width, height, fps: settings.frameRate ?? 0 };
  }

  /** A small live sound meter, so the person sees when they are too quiet. */
  function startMeter(media: MediaStream) {
    stopMeter();
    try {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx || media.getAudioTracks().length === 0) return;
      const context = new AudioCtx();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(media).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      meter.current = {
        context,
        timer: setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          let sum = 0;
          for (const value of samples) sum += value * value;
          // RMS → 0..1 on a rough loudness scale (-60 dB silent, -10 dB loud).
          const db = 20 * Math.log10(Math.sqrt(sum / samples.length) || 1e-6);
          setLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
        }, 120),
      };
    } catch {
      // No meter on this browser: recording still works.
    }
  }

  function stopMeter() {
    if (meter.current) {
      clearInterval(meter.current.timer);
      void meter.current.context.close().catch(() => undefined);
    }
    meter.current = null;
    setLevel(0);
  }

  function startCountdown() {
    setCount(RECORDING.countdown_s);
    setStage("countdown");
    let left = RECORDING.countdown_s;
    clearTimer();
    timer.current = setInterval(() => {
      left -= 1;
      setCount(left);
      if (left <= 0) {
        clearTimer();
        startRecording();
      }
    }, 1000);
  }

  function startRecording() {
    const media = stream.current;
    if (!media) return setStage("idle");
    const mimeType = pickMimeType();
    const chunks: Blob[] = [];
    let bytes = 0;
    const rec = new MediaRecorder(
      media,
      mimeType ? { mimeType, videoBitsPerSecond: RECORDING.video_bits, audioBitsPerSecond: RECORDING.audio_bits } : undefined,
    );
    rec.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
        bytes += event.data.size;
        if (bytes >= RECORDING.stop_bytes && rec.state === "recording") rec.stop();
      }
    };
    rec.onstop = () => {
      clearTimer();
      stopCamera();
      const type = (rec.mimeType || "video/webm").split(";")[0];
      const file = new File(chunks, `recording.${type === "video/mp4" ? "mp4" : "webm"}`, { type });
      setRecorded({ file, url: URL.createObjectURL(file) });
      setStage("review");
    };
    recorder.current = rec;
    rec.start(1000);
    const started = Date.now();
    setElapsed(0);
    setStage("recording");
    timer.current = setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= RECORDING.max_s && rec.state === "recording") rec.stop();
    }, 250);
  }

  function stopRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  function recordAgain() {
    if (recorded) URL.revokeObjectURL(recorded.url);
    setRecorded(null);
    setMessage({ status: "idle", message: "" });
    void turnOnCamera();
  }

  const wide = camera ? camera.width > camera.height : true;
  const problem = camera ? cameraProblem(camera.width, camera.height, camera.phone) : null;
  const phase = recordingPhase(elapsed);
  const prompt = promptAt(elapsed, prompts);
  const showLive = stage === "ready" || stage === "countdown" || stage === "recording";

  return (
    <div className="space-y-4">
      {stage === "idle" ? (
        <div className="space-y-3">
          <p className="text-muted-foreground text-sm">
            Best on your phone: open this page there and press Turn on camera. Talk for about 2 minutes about anything you like; we show ideas on screen, and you watch it before sending.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={turnOnCamera} disabled={busy}>
              <Camera className="size-4" /> Turn on camera
            </Button>
            <FilePicker disabled={busy} onFile={(file) => void upload(file)} />
          </div>
        </div>
      ) : null}

      {/* The live camera stays in the page so it can start fast; hidden until it is on. */}
      <div className={showLive ? "space-y-3" : "hidden"}>
        <div className={`relative overflow-hidden rounded-2xl bg-black ${wide ? "aspect-video w-full max-w-2xl" : "aspect-[9/16] w-full max-w-[340px]"}`}>
          <video ref={live} muted playsInline className="size-full -scale-x-100 object-cover" />
          {/* Face guide: keep your face inside the oval. */}
          {stage !== "recording" ? (
            <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className={`rounded-[50%] border-2 border-dashed border-white/70 ${wide ? "h-3/4 aspect-[3/4]" : "w-3/5 aspect-[3/4]"}`} />
            </div>
          ) : null}
          {stage === "countdown" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 text-white">
              <p className="text-7xl font-bold">{count}</p>
              <p className="mt-2 text-sm">Look at the lens and smile</p>
            </div>
          ) : null}
          {stage === "recording" ? (
            <>
              {/* What to say now: at the top, close to the camera, so the eyes stay near the lens. */}
              <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-black/0 px-4 pt-3 pb-8 text-center text-white">
                <p className="text-[11px] font-semibold tracking-[0.16em] uppercase opacity-80">{prompt.title}</p>
                <p className="mt-1 text-base font-medium sm:text-lg">{prompt.say}</p>
              </div>
              <div className="absolute right-3 bottom-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-sm text-white">
                <span className="size-2.5 animate-pulse rounded-full bg-red-500" /> {clock(elapsed)}
              </div>
              <p className="absolute bottom-3 left-3 max-w-[60%] rounded-lg bg-black/50 px-2 py-1 text-[11px] text-white">Look at the camera lens · pause with lips closed now and then</p>
            </>
          ) : null}
        </div>

        {stage === "recording" ? (
          <>
            <TimeBar elapsed={elapsed} phase={phase} />
            <SoundMeter level={level} />
          </>
        ) : null}

        {stage === "ready" ? (
          <div className="space-y-2">
            {problem ? (
              <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
                {problem}
              </p>
            ) : (
              <p className="text-muted-foreground text-sm">
                Put your face inside the oval, light in front of you, phone upright at eye level. Say a few words: the sound bar should reach the green part. When you press Start you get 3 seconds.
              </p>
            )}
            {!problem && camera && camera.width > 0 && Math.min(camera.width, camera.height) < RECORDING.ideal_short_side_px ? (
              <p className="rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
                Your camera records at {Math.min(camera.width, camera.height)}p. That works, but 1080p gives a sharper, more real-looking twin: if you can, record on your phone instead.
              </p>
            ) : null}
            {!problem && camera && camera.fps > 0 && camera.fps < 25 ? (
              <p className="rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
                Your camera is giving only {Math.round(camera.fps)} frames a second, which looks jumpy. Add more light in front of you (cameras slow down in dim rooms).
              </p>
            ) : null}
            <SoundMeter level={level} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={startCountdown} disabled={Boolean(problem)}>
                <span className="size-2.5 rounded-full bg-red-500" /> Start recording
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  stopCamera();
                  setStage("idle");
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : null}

        {stage === "recording" ? (
          <Button type="button" onClick={stopRecording} disabled={phase === "too_short"} variant={phase === "too_short" ? "outline" : "default"}>
            <CircleStop className="size-4" />
            {phase === "too_short" ? `Keep going… (${Math.ceil(RECORDING.min_s - elapsed)} s)` : "Stop recording"}
          </Button>
        ) : null}
      </div>

      {stage === "review" && recorded ? (
        <div className="space-y-3">
          <p className="text-sm font-medium">Watch it back. Is your face sharp and bright the whole time, and can you hear yourself clearly?</p>
          <video src={recorded.url} controls playsInline className={`rounded-2xl bg-black ${wide ? "aspect-video w-full max-w-2xl" : "aspect-[9/16] w-full max-w-[340px]"}`} />
          <p className="text-muted-foreground text-xs">
            {clock(elapsed)} · {(recorded.file.size / 1024 / 1024).toFixed(1)} MB{camera ? ` · ${camera.width}x${camera.height}` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void upload(recorded.file)} disabled={busy}>
              <Send className="size-4" /> {busy ? "Sending…" : "Send this clip"}
            </Button>
            <Button type="button" variant="outline" onClick={recordAgain} disabled={busy}>
              <RotateCcw className="size-4" /> Record again
            </Button>
          </div>
        </div>
      ) : null}

      {message.message && (
        <p role={message.status === "error" ? "alert" : "status"} className={message.status === "error" ? "text-destructive text-sm" : "text-sm"}>
          {message.message}
        </p>
      )}
    </div>
  );
}

/** The timer bar: grey until Stop unlocks, then the theme colour, green once it is a good length. */
function TimeBar({ elapsed, phase }: { elapsed: number; phase: ReturnType<typeof recordingPhase> }) {
  const pct = Math.min(100, (elapsed / RECORDING.max_s) * 100);
  const colour = phase === "too_short" ? "bg-muted-foreground/50" : phase === "ok" ? "bg-primary" : phase === "good" ? "bg-emerald-500" : "bg-amber-500";
  const text = {
    too_short: `Keep talking: at least ${RECORDING.min_s} seconds.`,
    ok: "Good. A little longer is even better.",
    good: "Great length. You can stop whenever you finish a sentence.",
    ending: `Stopping by itself at ${clock(RECORDING.max_s)}.`,
  }[phase];
  return (
    <div className="w-full max-w-2xl space-y-1.5">
      <div className="bg-muted relative h-2.5 overflow-hidden rounded-full">
        <div className={`h-full rounded-full transition-[width] ${colour}`} style={{ width: `${pct}%` }} />
        <span className="absolute top-0 h-full w-0.5 bg-foreground/40" style={{ left: `${(RECORDING.min_s / RECORDING.max_s) * 100}%` }} />
        <span className="absolute top-0 h-full w-0.5 bg-emerald-600/70" style={{ left: `${(RECORDING.good_s / RECORDING.max_s) * 100}%` }} />
      </div>
      <p className="text-muted-foreground text-xs">
        {clock(elapsed)} of {clock(RECORDING.max_s)} · {text}
      </p>
    </div>
  );
}

/** Live sound level: grey too quiet, green good, amber very loud. */
function SoundMeter({ level }: { level: number }) {
  const quiet = level < 0.45;
  const loud = level > 0.92;
  return (
    <div className="w-full max-w-2xl space-y-1">
      <div className="bg-muted relative h-2 overflow-hidden rounded-full">
        <div className={`h-full rounded-full transition-[width] duration-100 ${quiet ? "bg-muted-foreground/50" : loud ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.round(level * 100)}%` }} />
        <span className="absolute top-0 h-full w-0.5 bg-emerald-600/70" style={{ left: "45%" }} />
      </div>
      <p className="text-muted-foreground text-xs">Sound: {quiet ? "speak a little louder, or come closer" : loud ? "very loud, move back a little" : "good"}</p>
    </div>
  );
}

function FilePicker({ disabled, onFile }: { disabled: boolean; onFile: (file: File) => void }) {
  return (
    <label className="border-border hover:bg-muted inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
      <Upload className="size-4" /> Upload a file instead (MP4, WebM or MOV, up to {Math.round(CONSENT_UPLOAD.max_bytes / 1024 / 1024)} MB)
      <input
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mov"
        className="sr-only"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
        }}
      />
    </label>
  );
}
