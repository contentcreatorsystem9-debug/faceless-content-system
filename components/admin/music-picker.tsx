"use client";

import { Check, ChevronDown, Music2, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MUSIC_VOLUME, previewVolume } from "@/lib/music-levels";

// Background music with a LIVE preview (owner, 3 Dec 2026): the video plays with the chosen track
// at the chosen volume, at once, before anything is applied. The picture is the finished video
// (muted: its old music is not heard), the voice is the raw render and the music plays on top.
// It is a close preview, not the exact mix (no pop / click sounds). The parent holds the choice.

export type Track = { name: string; label: string; url: string };

/** A signed link changes on every page refresh; the file is the same while this part is. */
const fileOf = (url: string) => url.split("?")[0];
/** Signed links run out after 10 minutes: take fresh ones before that. */
const LINK_FRESH_MS = 8 * 60_000;

/** Sets the element's file only when it is another one (setting src again would restart it). */
function load(element: HTMLMediaElement | null, url: string, renew = false) {
  const now = element?.getAttribute("src");
  if (element && url && (renew || !now || element.error || fileOf(now) !== fileOf(url))) element.src = url;
}

/** How far the sound may drift from the picture before it is put back (seconds). */
const MAX_DRIFT_S = 0.25;

export function MusicPicker({
  tracks,
  chosen,
  percent,
  onChoose,
  onPercent,
  current,
  videoUrl,
  voiceUrl,
  keepLabel = "Keep the same music",
}: {
  tracks: Track[];
  /** "" = keep the video's music. */
  chosen: string;
  percent: number;
  onChoose: (name: string) => void;
  onPercent: (percent: number) => void;
  /** The track in the video now, heard in the preview while no other is chosen. */
  current: string | null;
  videoUrl: string | null;
  voiceUrl: string | null;
  /** The words of the "no change" choice (Choose B-roll: "Pick one for me"). */
  keepLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sample, setSample] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const voice = useRef<HTMLAudioElement>(null);
  const bed = useRef<HTMLAudioElement>(null);
  const alone = useRef<HTMLAudioElement>(null);
  const picked = tracks.find((t) => t.name === chosen);
  const heard = tracks.find((t) => t.name === (chosen || current));
  const live = Boolean(videoUrl && voiceUrl);

  const loadedAt = useRef(0);

  useEffect(() => {
    if (bed.current) bed.current.volume = previewVolume(percent);
  }, [percent]);

  // The preview's files, set here and not in the markup, so a page refresh never restarts them.
  useEffect(() => {
    loadedAt.current ||= Date.now();
    load(video.current, videoUrl ?? "");
    load(voice.current, voiceUrl ?? "");
    load(bed.current, heard?.url ?? "");
  }, [videoUrl, voiceUrl, heard?.url]);

  const stopSample = () => {
    alone.current?.pause();
    setSample("");
  };

  const stopPreview = () => {
    video.current?.pause();
    voice.current?.pause();
    bed.current?.pause();
    setPreviewing(false);
  };

  /** Puts the voice and the music where the picture is. */
  const align = (always = false) => {
    const at = video.current?.currentTime ?? 0;
    const speaking = voice.current;
    if (speaking && (always || Math.abs(speaking.currentTime - at) > MAX_DRIFT_S)) speaking.currentTime = at;
    const music = bed.current;
    // The music loops under the video, as in the real mix.
    if (music && always && Number.isFinite(music.duration) && music.duration > 0) music.currentTime = at % music.duration;
  };

  /** `url`: a track just chosen (the element has not been re-drawn with it yet). */
  const startPreview = (url?: string) => {
    const picture = video.current;
    const speaking = voice.current;
    const music = bed.current;
    if (!live || !picture || !speaking || !music) return;
    stopSample();
    const next = url ?? heard?.url ?? "";
    const renew = Date.now() - loadedAt.current > LINK_FRESH_MS;
    if (renew) loadedAt.current = Date.now();
    load(picture, videoUrl!, renew);
    load(speaking, voiceUrl!, renew);
    load(music, next, renew);
    music.volume = previewVolume(percent);
    if (picture.ended) picture.currentTime = 0;
    align(true);
    void Promise.all([picture.play(), speaking.play(), next ? music.play() : Promise.resolve()])
      .then(() => setPreviewing(true))
      .catch(() => stopPreview());
  };

  const listenAlone = (track: Track) => {
    const audio = alone.current;
    if (!audio) return;
    if (sample === track.name) return stopSample();
    stopPreview();
    audio.src = track.url;
    audio.volume = 0.8;
    void audio.play().then(() => setSample(track.name)).catch(() => setSample(""));
  };

  /** Choosing a track plays the video with it. */
  const choose = (name: string) => {
    onChoose(name);
    setOpen(false);
    const track = tracks.find((t) => t.name === (name || current));
    if (live) startPreview(track?.url);
    else if (track && name) listenAlone(track);
    else stopSample();
  };

  return (
    <div className="space-y-2 text-sm">
      <audio ref={alone} preload="none" onEnded={() => setSample("")} />
      {live ? (
        <div className="space-y-2">
          <div className="relative mx-auto w-44">
            <video
              ref={video}
              muted
              playsInline
              preload="metadata"
              onClick={() => (previewing ? stopPreview() : startPreview())}
              onTimeUpdate={() => align()}
              onEnded={stopPreview}
              className="aspect-[9/16] w-full cursor-pointer rounded-lg bg-black"
              aria-label="Preview with the chosen music"
            />
            <audio ref={voice} preload="metadata" />
            <audio ref={bed} loop preload="metadata" />
          </div>
          <button type="button" onClick={() => (previewing ? stopPreview() : startPreview())} className="border-input bg-background hover:bg-muted mx-auto flex items-center gap-2 rounded-full border px-4 py-1.5 font-medium">
            {previewing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
            {previewing ? "Stop preview" : "Play with this music"}
          </button>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="border-input bg-background hover:bg-muted flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left"
      >
        <Music2 className="text-primary size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{picked ? picked.label : "Choose music"}</span>
        <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open ? (
        <ul className="border-input max-h-64 divide-y overflow-y-auto rounded-lg border">
          <li>
            <button type="button" onClick={() => choose("")} aria-pressed={chosen === ""} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${chosen === "" ? "bg-primary/10 font-medium" : "hover:bg-muted"}`}>
              <span className="size-8 shrink-0" aria-hidden />
              <span className="flex-1">{keepLabel}</span>
              {chosen === "" ? <Check className="text-primary size-4" aria-hidden /> : null}
            </button>
          </li>
          {tracks.map((track) => {
            const selected = chosen === track.name;
            const sounding = sample === track.name;
            return (
              <li key={track.name} className={`flex items-center gap-3 px-3 py-2 ${selected ? "bg-primary/10" : "hover:bg-muted"}`}>
                <button type="button" onClick={() => listenAlone(track)} aria-label={sounding ? `Stop ${track.label}` : `Play ${track.label}`} className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
                  {sounding ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                </button>
                <button type="button" aria-pressed={selected} onClick={() => choose(track.name)} className={`min-w-0 flex-1 truncate text-left ${selected ? "font-medium" : ""}`}>
                  {track.label}
                </button>
                {selected ? <Check className="text-primary size-4 shrink-0" aria-hidden /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <label className="flex items-center gap-3">
        <span className="text-muted-foreground shrink-0">Volume</span>
        <input
          type="range"
          min={MUSIC_VOLUME.min}
          max={MUSIC_VOLUME.max}
          step={MUSIC_VOLUME.step}
          value={percent}
          onChange={(e) => onPercent(Number(e.target.value))}
          // Letting go of the bar plays the video, so the new level is heard against the voice.
          onPointerUp={() => (previewing ? undefined : startPreview())}
          aria-label="Music volume"
          className="accent-primary min-w-0 flex-1"
        />
        <output className="w-12 shrink-0 text-right font-semibold tabular-nums">{percent}%</output>
      </label>
      <p className="text-muted-foreground text-xs">50% is the usual level. 100% is very loud, about as loud as the voice.</p>
    </div>
  );
}
