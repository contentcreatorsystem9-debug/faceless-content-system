"use client";

import { Check, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MUSIC_LEVELS, MUSIC_LEVEL_LABELS, type MusicLevel } from "@/lib/music-levels";

// Background music, chosen like in TikTok or YouTube (owner, 3 Dec 2026): click a track to hear it
// and pick it, and set how loud it sits under the voice. Sends `music` and `music_level`.

export type Track = { name: string; label: string; url: string };

export function MusicPicker({ tracks, onChange }: { tracks: Track[]; onChange?: (music: string, level: string) => void }) {
  const [chosen, setChosen] = useState("");
  const [level, setLevel] = useState<MusicLevel | "">("");
  const [playing, setPlaying] = useState("");
  const player = useRef<HTMLAudioElement>(null);

  // The sample plays at about the loudness the choice stands for.
  useEffect(() => {
    if (player.current) player.current.volume = MUSIC_LEVELS[level || "normal"].preview;
  }, [level, playing]);

  const play = (track: Track) => {
    const audio = player.current;
    if (!audio) return;
    if (playing === track.name) {
      audio.pause();
      setPlaying("");
      return;
    }
    audio.src = track.url;
    audio.currentTime = 0;
    void audio.play().then(() => setPlaying(track.name)).catch(() => setPlaying(""));
  };

  const choose = (name: string) => {
    setChosen(name);
    onChange?.(name, level);
  };

  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Background music</p>
      <input type="hidden" name="music" value={chosen} />
      <input type="hidden" name="music_level" value={level} />
      <audio ref={player} preload="none" onEnded={() => setPlaying("")} />
      <ul className="border-input max-h-64 divide-y overflow-y-auto rounded-lg border">
        <li>
          <button type="button" onClick={() => choose("")} aria-pressed={chosen === ""} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${chosen === "" ? "bg-primary/10 font-medium" : "hover:bg-muted"}`}>
            <span className="size-8 shrink-0" aria-hidden />
            <span className="flex-1">Keep the same music</span>
            {chosen === "" ? <Check className="text-primary size-4" aria-hidden /> : null}
          </button>
        </li>
        {tracks.map((track) => {
          const selected = chosen === track.name;
          const sounding = playing === track.name;
          return (
            <li key={track.name} className={`flex items-center gap-3 px-3 py-2 ${selected ? "bg-primary/10" : "hover:bg-muted"}`}>
              <button type="button" onClick={() => play(track)} aria-label={sounding ? `Stop ${track.label}` : `Play ${track.label}`} className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
                {sounding ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
              </button>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  choose(track.name);
                  if (!sounding) play(track);
                }}
                className={`min-w-0 flex-1 truncate text-left ${selected ? "font-medium" : ""}`}
              >
                {track.label}
              </button>
              {selected ? <Check className="text-primary size-4 shrink-0" aria-hidden /> : null}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Music volume">
        <span className="text-muted-foreground">Volume:</span>
        {(["", ...Object.keys(MUSIC_LEVELS)] as (MusicLevel | "")[]).map((value) => (
          <button
            key={value || "keep"}
            type="button"
            aria-pressed={level === value}
            onClick={() => {
              setLevel(value);
              onChange?.(chosen, value);
            }}
            className={`rounded-full border px-3 py-1 ${level === value ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
          >
            {value ? MUSIC_LEVEL_LABELS[value] : "Keep"}
          </button>
        ))}
      </div>
    </div>
  );
}
