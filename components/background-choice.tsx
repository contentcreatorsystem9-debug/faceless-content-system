"use client";

import { Check, ImageUp } from "lucide-react";
import { useState } from "react";
import { ColourChoice } from "@/components/colour-choice";
import {
  BACKGROUND_ABOUT,
  BACKGROUND_KINDS,
  BACKGROUND_PATTERNS,
  BACKGROUND_PHOTO_MAX_BYTES,
  BACKGROUND_PHOTO_TYPES,
  backgroundLook,
  COLOUR_BACKGROUNDS,
  PATTERN_NAMES,
  type BackgroundKind,
  type PhotoLinkAction,
  type StudioBackground,
} from "@/lib/studio-background";
import { VIDEO_TEMPLATES, type TemplateId } from "@/lib/templates";

// The Studio Pop background (owner, 16 Dec 2026): "Template's own" (the soft grey studio) or one
// of the kinds in lib/studio-background.ts, with a colour (swatches, picker or a hex code), a
// pattern, or an uploaded photo. The form gets `name` = "" (template's own) or the background as
// JSON. Shown only when Studio Pop is picked (client Your brand, admin client page, Upload & Edit).

const STAND_IN = "#DA1B3F";

/** PUT the photo to a signed storage link, the same body supabase-js sends. */
function sendPhoto(url: string, file: File, onPercent: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.upload.onprogress = (e) => e.lengthComputable && onPercent(Math.round((e.loaded / e.total) * 100));
    request.onerror = () => reject(new Error("The connection broke while sending the photo."));
    request.onload = () => (request.status < 300 ? resolve() : reject(new Error("Storage did not accept the photo. Please try again.")));
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", file);
    request.send(body);
  });
}

/** A small moving-free picture of what the background looks like. */
function Swatch({ kind, colour, own }: { kind: BackgroundKind | null; colour: string; /** The template's own background when it is one plain colour. */ own?: string }) {
  const look = backgroundLook(kind ? { kind, colour: colour || null, pattern: "dots", photo: null } : null, colour || STAND_IN);
  const [a, b, c] = look.stops;
  const style: React.CSSProperties =
    kind === null && own
      ? { background: own }
      : kind === null || kind === "studio"
      ? { background: `radial-gradient(ellipse 75% 55% at 50% 35%, ${a}, ${b} 50%, ${c})` }
      : kind === "solid"
        ? { background: b }
        : kind === "gradient"
          ? { background: `linear-gradient(180deg, ${a}, ${b} 55%, ${c})` }
          : kind === "moving"
            ? { background: `radial-gradient(circle at 70% 30%, #ffffffaa, transparent 45%), linear-gradient(160deg, ${a}, ${b} 50%, ${c})` }
            : kind === "pattern"
              ? { background: `radial-gradient(rgba(0,0,0,0.18) 1.5px, transparent 2px) 0 0 / 10px 10px, ${b}` }
              : kind === "blur"
                ? { background: "linear-gradient(135deg, #8a7a6a, #4a5560, #b8a48c)", filter: "blur(2px)" }
                : kind === "room"
                  ? { background: "linear-gradient(180deg, #d9d2c7 0 55%, #8b6d4f 55% 100%)" }
                  : { background: "linear-gradient(135deg, #cfd9e2, #8aa1b5)" };
  return (
    <span className="relative block h-12 w-full overflow-hidden rounded-md border" style={style} aria-hidden>
      {kind === "photo" ? <ImageUp className="absolute inset-0 m-auto size-5 text-white" /> : null}
      <span className="absolute bottom-0 left-1/2 h-7 w-6 -translate-x-1/2 rounded-t-full bg-neutral-900/70" />
    </span>
  );
}

export function BackgroundChoice({
  name = "background",
  value,
  onChange,
  photoLink,
  photoPreview = null,
  brandColour = "",
  disabled = false,
  template = "studio_pop",
}: {
  name?: string;
  /** The chosen look: "Template's own" shows its background (grey for Studio Pop, black for Black Studio). */
  template?: TemplateId;
  /** null = the template's own (the soft grey studio). */
  value: StudioBackground | null;
  onChange: (value: StudioBackground | null) => void;
  /** Server action that gives an upload link for the photo (checked on the server). Absent = no photo upload here. */
  photoLink?: PhotoLinkAction;
  /** A short link to the saved photo, to show it. */
  photoPreview?: string | null;
  /** The colour chosen above ("" = the template's), shown on the colour backgrounds that follow it. */
  brandColour?: string;
  disabled?: boolean;
}) {
  const [percent, setPercent] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const [preview, setPreview] = useState<string | null>(value?.kind === "photo" ? photoPreview : null);
  const kind = value?.kind ?? null;
  const pick = (next: BackgroundKind | null) => {
    setProblem("");
    if (next === null) return onChange(null);
    onChange({ kind: next, colour: value?.colour ?? null, pattern: value?.pattern ?? "dots", photo: next === "photo" ? (value?.photo ?? null) : null });
  };
  const upload = async (file: File | undefined) => {
    if (!file || !photoLink) return;
    setProblem("");
    if (!BACKGROUND_PHOTO_TYPES[file.type]) return setProblem("Use a JPG, PNG or WebP photo.");
    if (file.size > BACKGROUND_PHOTO_MAX_BYTES) return setProblem("This photo is over 10 MB. Use a smaller one.");
    setPercent(0);
    try {
      const ticket = await photoLink({ type: file.type, size: file.size });
      if (!ticket.ok) throw new Error(ticket.message);
      await sendPhoto(ticket.url, file, setPercent);
      setPreview(URL.createObjectURL(file));
      onChange({ kind: "photo", colour: null, pattern: value?.pattern ?? "dots", photo: ticket.path });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The photo could not be sent. Please try again.");
    } finally {
      setPercent(null);
    }
  };
  const own = template === "black_studio" ? VIDEO_TEMPLATES.black_studio.colours.bg : undefined;
  const needsPhoto = kind === "photo" && !value?.photo;

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="text-sm font-medium">Background behind you</legend>
      <input type="hidden" name={name} value={value && !needsPhoto ? JSON.stringify(value) : ""} />
      <p className="text-muted-foreground text-xs">This look cuts you out of your video, so anything can stand behind you. Words on top turn light or dark by themselves.</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {([null, ...BACKGROUND_KINDS] as (BackgroundKind | null)[]).filter((k) => k !== "photo" || photoLink || value?.photo).map((k) => {
          const chosen = kind === k;
          const label = k ? BACKGROUND_ABOUT[k].name : "Template's own";
          return (
            <button
              key={k ?? "none"}
              type="button"
              onClick={() => pick(k)}
              aria-pressed={chosen}
              title={k ? BACKGROUND_ABOUT[k].about : own ? "The black studio of this look." : "The soft light-grey studio of Studio Pop."}
              className={`relative space-y-1 rounded-lg border-2 p-1.5 text-left ${chosen ? "border-primary" : "border-border"}`}
            >
              <Swatch kind={k} colour={value?.colour ?? brandColour} own={own} />
              <span className="block text-[11px] leading-tight font-medium">{label}</span>
              {chosen ? (
                <span className="bg-primary text-primary-foreground absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full">
                  <Check className="size-3" />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {kind ? <p className="text-muted-foreground text-xs">{BACKGROUND_ABOUT[kind].about}</p> : null}
      {kind && COLOUR_BACKGROUNDS.includes(kind) ? (
        <ColourChoice
          name={null}
          legend="Background colour"
          emptyLabel={kind === "studio" ? "Soft grey" : "Same as the video colour"}
          hint=""
          value={value?.colour ?? ""}
          onChange={(hex) => value && onChange({ ...value, colour: hex || null })}
          disabled={disabled}
        />
      ) : null}
      {kind === "pattern" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Pattern">
          {BACKGROUND_PATTERNS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={value?.pattern === p}
              onClick={() => value && onChange({ ...value, pattern: p })}
              className={`h-9 rounded-full border-2 px-3 text-xs font-medium ${value?.pattern === p ? "border-primary" : "border-border"}`}
            >
              {PATTERN_NAMES[p]}
            </button>
          ))}
        </div>
      ) : null}
      {kind === "photo" ? (
        <div className="flex flex-wrap items-center gap-3">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private signed link or a local preview
            <img src={preview} alt="Your background photo" className="h-24 w-14 rounded-md border object-cover" />
          ) : null}
          {photoLink ? <label className="border-border hover:bg-muted inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
            <ImageUp className="size-4" />
            {percent !== null ? `Sending… ${percent}%` : value?.photo ? "Change the photo" : "Upload a photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={disabled || percent !== null} onChange={(e) => upload(e.target.files?.[0])} />
          </label> : null}
          <span className="text-muted-foreground text-xs">{photoLink ? "JPG, PNG or WebP, up to 10 MB. A tall photo fits best." : "The photo this video already has."}</span>
        </div>
      ) : null}
      {needsPhoto && !problem ? <p className="text-xs text-amber-700 dark:text-amber-400">Upload a photo to use this background.</p> : null}
      {problem ? <p className="text-destructive text-xs">{problem}</p> : null}
    </fieldset>
  );
}
