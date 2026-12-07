"use client";

import { Check, ImageIcon, Play, Search, Sparkles } from "lucide-react";
import { useActionState, useState } from "react";
import { MusicPicker, type Track } from "@/components/admin/music-picker";
import { Button } from "@/components/ui/button";
import type { StockCard } from "@/lib/broll";
import type { ReviewScene } from "@/lib/broll-review";
import { MUSIC_VOLUME } from "@/lib/music-levels";
import type { ActionState } from "@/lib/plain-error";

// Admin → Choose B-roll → one video: every part of the script with the clips and photos offered for
// it. Pick one per part, or "None" (that part gets a design over the speaker instead), or search
// again with your own words. "Make the edit" starts the edit with exactly these choices.

const idle: ActionState = { status: "idle", message: "" };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const FORM_ID = "make-edit";

type SearchAction = (part: number, prev: ActionState, formData: FormData) => Promise<ActionState>;

/** What a part shows when nothing is picked: the design words, in plain words. */
function designLine(scene: ReviewScene): string {
  const bits = [scene.giant ? `big “${scene.giant.text}”` : "", scene.keyword ? `word “${scene.keyword.text}”` : "", scene.icon ? `${scene.icon} icon` : ""].filter(Boolean);
  return bits.length > 0 ? bits.join(", ") : "the speaker only";
}

function Offer({ card, part, checked, onPick }: { card: StockCard; part: number; checked: boolean; onPick: () => void }) {
  const [watching, setWatching] = useState(false);
  return (
    <label className={`relative block cursor-pointer overflow-hidden rounded-xl border-2 ${checked ? "border-primary" : "border-transparent"} bg-muted`}>
      <input type="radio" form={FORM_ID} name={`part-${part}`} value={card.id} checked={checked} onChange={onPick} className="sr-only" />
      <div className="aspect-video w-full">
        {watching && card.play ? (
          <video src={card.play} poster={card.thumb || undefined} autoPlay muted loop playsInline className="h-full w-full object-cover" />
        ) : card.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- stock previews come from Pexels / Pixabay, shown only while choosing
          <img src={card.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="text-muted-foreground flex h-full items-center justify-center p-2 text-center text-xs">{card.id}</div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-2 py-1 text-[11px]">
        <span className="text-muted-foreground truncate">
          {card.kind === "video" ? `Video ${Math.round(card.duration_s)}s` : "Photo"} · {card.provider}
        </span>
        {card.kind === "video" && card.play ? (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setWatching((w) => !w);
            }}
            className="hover:text-foreground text-muted-foreground flex items-center gap-1"
            aria-label={watching ? "Stop" : "Watch"}
          >
            <Play className="size-3" /> {watching ? "Stop" : "Watch"}
          </button>
        ) : card.kind === "photo" ? (
          <ImageIcon className="text-muted-foreground size-3" />
        ) : null}
      </div>
      {checked ? (
        <span className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full">
          <Check className="size-4" />
        </span>
      ) : null}
    </label>
  );
}

function SearchAgain({ part, action, initial }: { part: number; action: SearchAction; initial: string }) {
  const [state, formAction, pending] = useActionState(action.bind(null, part), idle);
  return (
    <form action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input
        name="words"
        defaultValue={initial}
        placeholder="Search again (English works best)"
        aria-label={`Search again for part ${part}`}
        className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
      />
      <Button type="submit" variant="outline" disabled={pending} className="shrink-0">
        <Search className="size-4" /> {pending ? "Searching…" : "Search again"}
      </Button>
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function BrollPicker({
  scenes,
  chosen,
  search,
  make,
  tracks = [],
  voiceUrl = null,
  music = null,
}: {
  scenes: ReviewScene[];
  /** Part number → the offer id chosen last time (Choose B-roll again), else nothing. */
  chosen: Record<string, string | null>;
  search: SearchAction;
  make: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** Background music to choose from (Storage assets/music/); none = no music box. */
  tracks?: Track[];
  /** The raw render, for the "Play with this music" preview (picture muted + its own voice). */
  voiceUrl?: string | null;
  /** The music of the last edit (Choose B-roll again), else null: one is picked for you. */
  music?: { name: string | null; percent: number } | null;
}) {
  const [picks, setPicks] = useState<Record<string, string>>(() =>
    Object.fromEntries(scenes.filter((s) => s.role === "point").map((s) => [String(s.n), chosen[String(s.n)] && s.candidates.some((c) => c.id === chosen[String(s.n)]) ? chosen[String(s.n)]! : "none"])),
  );
  const [state, formAction, pending] = useActionState(make, idle);
  const picked = Object.values(picks).filter((v) => v !== "none").length;
  const points = scenes.filter((s) => s.role === "point").length;
  const [track, setTrack] = useState("");
  const startPercent = music?.percent ?? MUSIC_VOLUME.normal;
  const [percent, setPercent] = useState(startPercent);

  return (
    <div className="space-y-4 pb-24">
      {scenes.map((scene) => {
        const key = String(scene.n);
        const span = `${clock(scene.start_s)}–${clock(scene.end_s)}`;
        if (scene.role !== "point") {
          return (
            <section key={key} className="rounded-2xl border p-4">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Part {scene.n} · {span} · {scene.role === "hook" ? "Opening" : "The ask"}
              </p>
              <p className="mt-1 text-sm">“{scene.line || "…"}”</p>
              <p className="text-muted-foreground mt-2 text-xs">Shows the speaker with {designLine(scene)}.</p>
            </section>
          );
        }
        return (
          <section key={key} className="space-y-3 rounded-2xl border p-4">
            <div>
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Part {scene.n} · {span}
              </p>
              <p className="mt-1 text-sm">“{scene.line || "…"}”</p>
              <p className="text-muted-foreground mt-1 text-xs">{scene.search ? `Searched for: ${scene.search}` : "No search words yet: write some below and press Search again."}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              <label className={`relative flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 text-center ${picks[key] === "none" ? "border-primary" : "border-dashed"}`}>
                <input type="radio" form={FORM_ID} name={`part-${key}`} value="none" checked={picks[key] === "none"} onChange={() => setPicks((p) => ({ ...p, [key]: "none" }))} className="sr-only" />
                <Sparkles className="text-muted-foreground size-5" />
                <span className="text-sm font-medium">None</span>
                <span className="text-muted-foreground text-[11px]">A design instead: {designLine(scene)}</span>
                {picks[key] === "none" ? (
                  <span className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full">
                    <Check className="size-4" />
                  </span>
                ) : null}
              </label>
              {scene.candidates.map((card) => (
                <Offer key={card.id} card={card} part={scene.n} checked={picks[key] === card.id} onPick={() => setPicks((p) => ({ ...p, [key]: card.id }))} />
              ))}
            </div>
            {scene.candidates.length === 0 ? <p className="text-muted-foreground text-xs">Nothing was found. Search again with other words, or leave None.</p> : null}
            <SearchAgain part={scene.n} action={search} initial={scene.search ?? ""} />
          </section>
        );
      })}

      {tracks.length > 0 ? (
        <section className="space-y-3 rounded-2xl border p-4">
          <div>
            <p className="text-sm font-medium">Background music</p>
            <p className="text-muted-foreground text-xs">
              {music?.name ? "Leave it to keep the music of the last edit, or choose another." : "Leave it and a track is picked for you, or choose one here."} You can still change it later in the QA queue.
            </p>
          </div>
          <input type="hidden" form={FORM_ID} name="music" value={track && track !== music?.name ? track : ""} />
          <input type="hidden" form={FORM_ID} name="music_volume" value={percent !== startPercent ? String(percent) : ""} />
          <MusicPicker
            tracks={tracks}
            chosen={track}
            percent={percent}
            onChoose={setTrack}
            onPercent={setPercent}
            current={music?.name ?? null}
            videoUrl={voiceUrl}
            voiceUrl={voiceUrl}
            keepLabel={music?.name ? "Keep the same music" : "Pick one for me"}
          />
        </section>
      ) : null}

      <form id={FORM_ID} action={formAction} className="bg-background/95 sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 border-t px-1 py-3 backdrop-blur sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending || state.status === "ok"} className="sm:min-w-48">
          {pending ? "Starting…" : "Make the edit"}
        </Button>
        <p className="text-muted-foreground text-xs">
          {picked} of {points} parts with a clip or photo; the rest get a design.
        </p>
        {state.message ? (
          <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm" : "text-sm font-medium text-emerald-600"}>
            {state.message}
          </p>
        ) : null}
      </form>
    </div>
  );
}
