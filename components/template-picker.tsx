"use client";

import { Check, Play } from "lucide-react";
import { useActionState, useState } from "react";
import { BackgroundChoice } from "@/components/background-choice";
import { ColourChoice } from "@/components/colour-choice";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/plain-error";
import { useWarmTemplatePreviews } from "@/hooks/use-warm-template-previews";
import type { PhotoLinkAction, StudioBackground } from "@/lib/studio-background";
import { templatePreview } from "@/lib/template-preview";
import { isStudioTemplate, TEMPLATE_ABOUT, TEMPLATE_IDS, VIDEO_TEMPLATES, type TemplateId } from "@/lib/templates";

// The 9 video looks as cards (client → Your brand, admin → client page). Tap a card to see it
// move; one button saves. Previews are short silent clips in /public/templates.

const idle: ActionState = { status: "idle", message: "" };

export function TemplatePicker({
  action,
  saved,
  allowNone = false,
  disabled = false,
  buttonLabel = "Use this look",
  savedColour = null,
  colourAvailable = true,
  savedBackground = null,
  photoLink,
  photoPreview = null,
}: {
  action: (previous: ActionState, formData: FormData) => Promise<ActionState>;
  /** The saved look (null = none yet / the old style). */
  saved: TemplateId | null;
  /** Admin only: a "None (old style)" card. */
  allowNone?: boolean;
  disabled?: boolean;
  buttonLabel?: string;
  /** The saved brand colour (#RRGGBB); null = the template's own colours. */
  savedColour?: string | null;
  /** False before the colour's database update: the colour choice is hidden. */
  colourAvailable?: boolean;
  /** Studio Pop's saved background (null = the template's own). */
  savedBackground?: StudioBackground | null;
  /** Upload link for a background photo; absent = no background choice (before its database update). */
  photoLink?: PhotoLinkAction;
  /** A short link to the saved background photo. */
  photoPreview?: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  useWarmTemplatePreviews();
  const [pick, setPick] = useState<TemplateId | "none" | null>(saved ?? (allowNone ? "none" : null));
  const [colour, setColour] = useState(savedColour ?? "");
  const [background, setBackground] = useState<StudioBackground | null>(savedBackground);
  const showBackground = Boolean(photoLink) && pick !== null && pick !== "none" && isStudioTemplate(pick);
  const changed =
    pick !== (saved ?? (allowNone ? "none" : null)) ||
    (colourAvailable && colour !== (savedColour ?? "")) ||
    (showBackground && JSON.stringify(background) !== JSON.stringify(savedBackground));

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {allowNone ? (
          <label
            className={`relative flex aspect-[9/16] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 text-center ${pick === "none" ? "border-primary" : "border-dashed"}`}
          >
            <input type="radio" name="template" value="none" checked={pick === "none"} onChange={() => setPick("none")} className="sr-only" disabled={disabled} />
            <span className="text-sm font-medium">None</span>
            <span className="text-muted-foreground text-xs">The old style (Video style above).</span>
            {pick === "none" ? <Tick /> : null}
          </label>
        ) : null}
        {TEMPLATE_IDS.map((id) => {
          const template = VIDEO_TEMPLATES[id];
          const chosen = pick === id;
          return (
            <label key={id} className={`relative block cursor-pointer overflow-hidden rounded-xl border-2 ${chosen ? "border-primary" : "border-transparent"} bg-muted`}>
              <input type="radio" name="template" value={id} checked={chosen} onChange={() => setPick(id)} className="sr-only" disabled={disabled} />
              <div className="relative aspect-[9/16] w-full bg-black">
                {chosen ? (
                  <video
                    key={id}
                    src={templatePreview(id, "mp4")}
                    poster={templatePreview(id, "jpg")}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element -- small static poster from /public */}
                    <img src={templatePreview(id, "jpg")} alt="" loading="lazy" className="h-full w-full object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="flex size-10 items-center justify-center rounded-full bg-black/55 text-white">
                        <Play className="size-5" />
                      </span>
                    </span>
                  </>
                )}
              </div>
              <div className="space-y-0.5 px-2 py-2">
                <p className="text-sm font-medium">{template.name}</p>
                <p className="text-muted-foreground text-[11px] leading-snug">{TEMPLATE_ABOUT[id]}</p>
              </div>
              {chosen ? <Tick /> : null}
            </label>
          );
        })}
      </div>
      {colourAvailable && pick !== "none" ? <ColourChoice value={colour} onChange={setColour} disabled={disabled} /> : null}
      {showBackground && photoLink ? (
        <BackgroundChoice value={background} onChange={setBackground} photoLink={photoLink} photoPreview={photoPreview} brandColour={colour} template={pick as TemplateId} disabled={disabled} />
      ) : null}
      <div className="bg-background/95 sticky bottom-0 z-10 flex flex-col gap-2 border-t py-3 backdrop-blur sm:flex-row sm:items-center">
        <Button type="submit" disabled={disabled || pending || !pick || !changed} className="sm:min-w-44">
          {pending ? "Saving…" : buttonLabel}
        </Button>
        {state.message ? (
          <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm" : "text-sm font-medium text-emerald-600"}>
            {state.message}
          </p>
        ) : (
          <p className="text-muted-foreground text-xs">Tap a look to see it move. Change the look or the colour any time: your next videos use it.</p>
        )}
      </div>
    </form>
  );
}

function Tick() {
  return (
    <span className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full">
      <Check className="size-4" />
    </span>
  );
}
