"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { COLOUR_PRESETS, normaliseHex } from "@/lib/templates";

// The brand colour of the video templates (owner, 11 Dec 2026): the template's own colours, one of
// the swatches, or any colour typed as a hex code. The form gets `name` = "" (template colours) or
// "#RRGGBB". Used by the template pickers (client, admin) and Upload & Edit.

export function ColourChoice({
  name = "colour",
  value,
  onChange,
  disabled = false,
  legend = "Colour",
  emptyLabel = "Template colours",
  hint = "The colour goes on the lines, icons, highlighted words, boxes and buttons. Text on it turns dark or light so it stays easy to read.",
}: {
  /** null = no form field (the caller saves the value itself). */
  name?: string | null;
  legend?: string;
  /** The button for "" (no colour of its own). */
  emptyLabel?: string;
  hint?: string;
  /** "" = the template's own colours. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const isPreset = COLOUR_PRESETS.some((p) => p.hex === value);
  const [typed, setTyped] = useState(value && !isPreset ? value : "");
  const typedHex = normaliseHex(typed);
  const typedBad = typed.trim() !== "" && !typedHex;

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium">{legend}</legend>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChange("")}
          aria-pressed={value === ""}
          className={`h-9 rounded-full border-2 px-3 text-xs font-medium ${value === "" ? "border-primary" : "border-border"}`}
        >
          {emptyLabel}
        </button>
        {COLOUR_PRESETS.map((p) => (
          <button
            key={p.hex}
            type="button"
            title={`${p.name} ${p.hex}`}
            aria-label={p.name}
            aria-pressed={value === p.hex}
            onClick={() => onChange(p.hex)}
            className={`grid size-9 place-items-center rounded-full border-2 ${value === p.hex ? "border-foreground" : "border-transparent"}`}
            style={{ background: p.hex }}
          >
            {value === p.hex ? <Check className="size-4" style={{ color: "#fff", filter: "drop-shadow(0 0 2px #000)" }} /> : null}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Your own colour
          <input
            type="color"
            aria-label="Pick your own colour"
            value={typedHex ?? (value && !isPreset ? value : "#1F6FEB")}
            onChange={(e) => {
              const hex = normaliseHex(e.target.value) ?? "";
              setTyped(hex);
              onChange(hex);
            }}
            className="h-9 w-12 cursor-pointer rounded border bg-transparent"
          />
        </label>
        <input
          type="text"
          inputMode="text"
          placeholder="#1F6FEB"
          aria-label="Colour code (hex)"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            const hex = normaliseHex(e.target.value);
            if (hex) onChange(hex);
          }}
          className="h-9 w-28 rounded-md border bg-background px-2 font-mono text-sm uppercase"
        />
        {value ? <span className="inline-block size-5 rounded-full border" style={{ background: value }} aria-hidden /> : null}
      </div>
      {typedBad ? <p className="text-destructive text-xs">Use # and 6 letters or numbers, like #1F6FEB.</p> : null}
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </fieldset>
  );
}
