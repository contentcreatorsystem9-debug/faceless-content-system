"use client";

import { Check } from "lucide-react";
import { useWarmTemplatePreviews } from "@/hooks/use-warm-template-previews";
import { templatePreview } from "@/lib/template-preview";
import { TEMPLATE_ABOUT, TEMPLATE_IDS, VIDEO_TEMPLATES, type TemplateId } from "@/lib/templates";

// Upload & Edit (11 Dec 2026): the look of one uploaded video. Small cards with the template's
// picture; the chosen one plays its short preview. "Old style" = no template. A radio group named
// "template", so it works inside a plain form too.

export type LookChoice = TemplateId | "none";

export function TemplateChoice({ value, onChange, disabled = false }: { value: LookChoice; onChange: (next: LookChoice) => void; disabled?: boolean }) {
  useWarmTemplatePreviews();
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium">Video look</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        <label className={`relative flex aspect-[9/16] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 p-2 text-center ${value === "none" ? "border-primary" : "border-dashed"}`}>
          <input type="radio" name="template" value="none" checked={value === "none"} onChange={() => onChange("none")} className="sr-only" />
          <span className="text-xs font-medium">Old style</span>
          <span className="text-muted-foreground text-[10px] leading-tight">No template</span>
          {value === "none" ? <Tick /> : null}
        </label>
        {TEMPLATE_IDS.map((id) => {
          const chosen = value === id;
          return (
            <label key={id} className={`bg-muted relative block cursor-pointer overflow-hidden rounded-lg border-2 ${chosen ? "border-primary" : "border-transparent"}`}>
              <input type="radio" name="template" value={id} checked={chosen} onChange={() => onChange(id)} className="sr-only" />
              <div className="relative aspect-[9/16] w-full bg-black">
                {chosen ? (
                  <video key={id} src={templatePreview(id, "mp4")} poster={templatePreview(id, "jpg")} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={templatePreview(id, "jpg")} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                )}
              </div>
              <span className="block truncate px-1.5 py-1 text-[11px] font-medium">{VIDEO_TEMPLATES[id].name}</span>
              {chosen ? <Tick /> : null}
            </label>
          );
        })}
      </div>
      {value !== "none" ? <p className="text-muted-foreground text-xs">{TEMPLATE_ABOUT[value]}</p> : null}
    </fieldset>
  );
}

/** Name and role on the template's name tag and end card. Both optional. */
export function PersonFields({ name, role, onName, onRole, disabled = false }: { name: string; role: string; onName: (v: string) => void; onRole: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Name on the end card (optional)</span>
        <input name="personName" value={name} onChange={(e) => onName(e.target.value)} maxLength={80} disabled={disabled} className="border-input bg-background w-full rounded-md border px-3 py-2" placeholder="e.g. Zain Ahmed" />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Role (optional)</span>
        <input name="personRole" value={role} onChange={(e) => onRole(e.target.value)} maxLength={60} disabled={disabled} className="border-input bg-background w-full rounded-md border px-3 py-2" placeholder="e.g. Business Coach" />
      </label>
    </div>
  );
}

function Tick() {
  return (
    <span className="bg-primary text-primary-foreground absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full">
      <Check className="size-3" aria-hidden />
    </span>
  );
}
