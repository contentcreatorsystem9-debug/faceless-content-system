"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_PILLARS, type ProfileActionState } from "@/lib/brand-versions";

type Pillar = { name: string; description: string };
const idle: ProfileActionState = { status: "idle", message: "" };

function Status({ state }: { state: ProfileActionState }) {
  if (state.status === "idle") return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-destructive text-sm" : "text-sm"}>
      {state.message}
    </p>
  );
}

/** The "Write profile" button. Claude writes a new version (free sample text in mock mode). */
export function WriteProfileButton({
  action,
  hasProfile,
}: {
  action: (prev: ProfileActionState) => Promise<ProfileActionState>;
  hasProfile: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction} className="space-y-2">
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Writing… (up to a minute)" : hasProfile ? "Rewrite profile" : "Write profile"}
      </Button>
      <Status state={state} />
    </form>
  );
}

/** At least this many pillars (the profile check in lib/brand-versions.ts asks for 4 to 6). */
const MIN_PILLARS = 4;
type PillarRow = Pillar & { key: number };

/**
 * Edit the profile text and its pillars (add or remove, 4 to 6). Saving creates a new version,
 * and the client sees that same version on Your brand.
 */
export function ProfileEditForm({
  action,
  profileMd,
  pillars,
}: {
  action: (prev: ProfileActionState, formData: FormData) => Promise<ProfileActionState>;
  profileMd: string;
  pillars: Pillar[];
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  // After an error, refill with what was typed (React clears the form on submit).
  const values = state.status === "error" && state.values ? state.values : { profile_md: profileMd, pillars };
  return (
    <form key={state.attempt ?? 0} action={formAction} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="profile_md">Profile text</Label>
        <p className="text-muted-foreground text-xs">Simple Markdown: ## for a heading, - for a point, **bold**. 200 to 8,000 characters.</p>
        <Textarea id="profile_md" name="profile_md" defaultValue={values.profile_md} rows={16} className="font-mono text-[13px] leading-6" />
      </div>
      <PillarRows initial={values.pillars} />
      <Status state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}

/**
 * The pillars as boxes: each saved pillar is a card (Edit / Remove). "+ Add pillar" makes a new
 * box to fill in (no empty fields lying around). Posted as pillar_name_n / pillar_description_n.
 */
function PillarRows({ initial }: { initial: Pillar[] }) {
  const [rows, setRows] = useState<(PillarRow & { editing: boolean })[]>(() =>
    initial.slice(0, MAX_PILLARS).map((p, i) => ({ ...p, key: i, editing: !pillarReady(p) })),
  );
  const [nextKey, setNextKey] = useState(initial.length);
  const change = (key: number, patch: Partial<PillarRow & { editing: boolean }>) =>
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const remove = (key: number) => setRows((all) => all.filter((row) => row.key !== key));
  const tooFew = rows.length < MIN_PILLARS;

  return (
    <fieldset className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <legend className="text-sm font-medium">Content pillars ({rows.length} of {MAX_PILLARS})</legend>
        <p className={tooFew ? "text-xs font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground text-xs"}>
          {tooFew ? `Add ${MIN_PILLARS - rows.length} more: a profile needs ${MIN_PILLARS} to ${MAX_PILLARS}.` : `${MIN_PILLARS} to ${MAX_PILLARS} pillars.`}
        </p>
      </div>
      {rows.length === 0 ? <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-6 text-center text-sm">No pillars yet. Press + Add pillar.</p> : null}
      <ol className="grid gap-3 md:grid-cols-2">
        {rows.map((row, i) => (
          <li key={row.key} className="bg-muted/20 flex flex-col rounded-xl border p-3">
            {/* What is saved, whether the box is open or closed. */}
            <input type="hidden" name={`pillar_name_${i + 1}`} value={row.name} />
            <input type="hidden" name={`pillar_description_${i + 1}`} value={row.description} />
            {row.editing ? (
              <div className="space-y-2">
                <p className="text-muted-foreground text-xs font-medium">Pillar {i + 1}</p>
                <Input aria-label={`Pillar ${i + 1} name`} value={row.name} maxLength={60} autoFocus onChange={(e) => change(row.key, { name: e.target.value })} placeholder="Name, e.g. Fever myths" />
                <Textarea
                  aria-label={`Pillar ${i + 1} description`}
                  value={row.description}
                  rows={2}
                  maxLength={300}
                  onChange={(e) => change(row.key, { description: e.target.value })}
                  placeholder="What posts in this pillar cover"
                />
                {!pillarReady(row) && (row.name || row.description) ? (
                  <p className="text-muted-foreground text-xs">A name (2+ letters) and a description (10+ letters).</p>
                ) : null}
                <div className="flex gap-2">
                  <Button type="button" size="sm" disabled={!pillarReady(row)} onClick={() => change(row.key, { editing: false })}>
                    Done
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => (pillarReady(row) ? change(row.key, { editing: false }) : remove(row.key))}>
                    {pillarReady(row) ? "Close" : "Cancel"}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="font-medium">{row.name}</p>
                <p className="text-muted-foreground mt-1 flex-1 text-sm">{row.description}</p>
                <div className="mt-3 flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => change(row.key, { editing: true })}>
                    Edit
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="text-destructive" onClick={() => remove(row.key)}>
                    Remove
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={rows.length >= MAX_PILLARS}
        title={rows.length >= MAX_PILLARS ? `At most ${MAX_PILLARS} pillars` : undefined}
        onClick={() => {
          setRows((all) => [...all, { name: "", description: "", key: nextKey, editing: true }]);
          setNextKey((k) => k + 1);
        }}
      >
        + Add pillar
      </Button>
    </fieldset>
  );
}

/** Same rule as the save check (lib/brand-versions.ts profileProblem). */
function pillarReady(p: Pillar): boolean {
  return p.name.trim().length >= 2 && p.description.trim().length >= 10;
}
