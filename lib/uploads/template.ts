import type { ClaudeImage } from "@/lib/claude";
import type { StockCard } from "@/lib/broll";
import { autoPicks, choicesFrom, offersFor, planFromChoices, type ReviewScene } from "@/lib/broll-review";
import { alignWords } from "@/lib/captions";
import type { EditJob } from "@/lib/edit-flow";
import { PlainError } from "@/lib/plain-error";
import type { Director } from "@/lib/scene-director";
import { timeBeats } from "@/lib/scene-timing";
import type { CardSearch } from "@/lib/stock-cards";
import { kitNameForBrand } from "@/lib/style-kits";
import { draftParts, type TemplatePlan } from "@/lib/template-edit";
import { directStudio, studioInputsOf } from "@/lib/studio-director";
import { isStudioTemplate, normaliseHex, type TemplateId } from "@/lib/templates";
import type { UploadMeta } from "@/lib/uploads/meta";
import { ctaOf, hookOf } from "@/lib/uploads/script";

// Upload & Edit on a template (owner, 11 Dec 2026): the team picks one of the 9 looks with the
// upload, and the video is made like a client's template video: the director splits the words into
// parts, the free stock searches offer clips for the middle parts, the AI looks at the preview
// pictures and keeps one that fits (or none: a design over the speaker), then the template draws it
// and the end card closes it. No database rows: the plan travels in the edit job.

const NO_WORDS = "No words were heard in this video, so it cannot be put on a template.";

export type UploadTemplateDeps = {
  director: Director;
  search: CardSearch;
  loadPreview: (card: StockCard) => Promise<ClaudeImage>;
};

/** The template plan for one upload: parts, the AI's clip picks, the look. */
export async function uploadTemplatePlan(
  meta: Pick<UploadMeta, "id" | "display_text" | "transcript">,
  template: TemplateId,
  deps: UploadTemplateDeps,
): Promise<TemplatePlan> {
  if (!meta.display_text || !meta.transcript) throw new PlainError(NO_WORDS);
  const words = alignWords(meta.display_text, meta.transcript);
  const durationS = Math.max(meta.transcript.duration_s, words.at(-1)?.end_s ?? 0);

  let beats = null;
  let backups: Record<string, string> = {};
  try {
    const plan = await deps.director.direct({
      displayText: meta.display_text,
      hook: hookOf(meta.display_text),
      cta: ctaOf(meta.display_text),
      format: "story",
      durationS,
      styleKit: kitNameForBrand({}),
    });
    beats = timeBeats(plan.beats, words, durationS);
    if (beats) backups = plan.backups;
  } catch (error) {
    console.warn(`[upload-template] scene director failed for ${meta.id}; one part on the speaker: ${error instanceof Error ? error.message.slice(0, 160) : ""}`);
  }
  // No usable parts: the whole video is one part on the speaker (the template and end card still apply).
  beats ??= [{ role: "hook" as const, start_s: 0, end_s: durationS }];

  const scenes: ReviewScene[] = [];
  for (const draft of draftParts({ beats, words, emphasis: [], backups })) {
    scenes.push({ ...draft, candidates: draft.search ? await offersFor(deps.search, draft.search, draft.backup) : [] });
  }
  const studio = isStudioTemplate(template);
  const extras: Record<string, string[]> = {};
  const picks = await autoPicks({ scenes }, { director: deps.director, loadPreview: deps.loadPreview }, undefined, studio ? extras : undefined);
  const plan = planFromChoices({ template, scenes }, choicesFrom({ scenes }, picks), extras);
  if (!studio) return plan;
  // Studio Pop: Claude chooses the block of each part (the rules check it; on any failure the rules choose).
  const direction = await directStudio({ parts: studioInputsOf(plan.parts), durationS, ...(deps.director.studio ? { ask: deps.director.studio } : {}) });
  return { ...plan, studio: direction };
}

/** The edit job of an upload on a template: the old-style job plus the plan. */
export function templateJob(base: EditJob, plan: TemplatePlan): EditJob {
  return { ...base, sceneRenderer: "remotion", templatePlan: plan, savedPlan: null };
}

/**
 * The name and role the team gave, on a template video's name tag and end card, and the colour they
 * chose. Applied to every edit of the upload (first edit, music change, word fixes), since re-edits
 * are built from the saved manifest, which has no name.
 */
export function withPerson(
  job: EditJob,
  meta: Pick<UploadMeta, "person_name" | "person_role"> & { colour?: string | null; background?: UploadMeta["background"] },
): EditJob {
  if (!job.templatePlan) return job;
  const colour = normaliseHex(meta.colour);
  const { colour: _old, background: _oldBackground, ...plan } = job.templatePlan;
  void _old;
  void _oldBackground;
  // The background only means something on Studio Pop (the one template that cuts the speaker out).
  const background = isStudioTemplate(plan.template) ? (meta.background ?? null) : null;
  let out: EditJob = { ...job, templatePlan: { ...plan, ...(colour ? { colour } : {}), ...(background ? { background } : {}) } };
  const name = meta.person_name?.trim();
  if (!name) return out;
  const role = meta.person_role?.trim() ?? "";
  out = { ...out, scenesBrand: { name: name.slice(0, 80), tag: (role || "Video").slice(0, 40), role_label: role.slice(0, 60) } };
  return out;
}
