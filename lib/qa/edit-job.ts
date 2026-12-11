import { readEnv } from "@/lib/config";
import type { EditJob } from "@/lib/edit-flow";
import { editManifestSchema } from "@/lib/qa/edit-manifest";
import type { GateContext } from "@/lib/qa/pipeline-types";
import { NICHE_PRESETS } from "@/lib/brand-input";
import { kitForBrand, kitNameForBrand, STYLE_KITS, tagForNiche } from "@/lib/style-kits";

// The edit-video payload, in its own small file: the admin pages need it for a re-edit and must
// not pull the editor (and its video renderer) into the website build.

/**
 * The edit-video payload from the rows: posts.format, scripts.* and videos.ai_label / watermark.
 * p5-b2: when the video was already edited, its manifest's caption style and avoided b-roll clips are
 * kept, so a Gate 4 rebuild after a Gate 5 re-edit never undoes the Gate 5 fix.
 * The brand's style kit (lib/style-kits.ts: admin choice, else the niche) gives the first edit's
 * caption style and the highlight colour.
 */
export function editJobFor(ctx: GateContext): EditJob {
  const manifest = editManifestSchema.safeParse(ctx.video.edit_manifest);
  const kit = kitForBrand(ctx.brand ?? {});
  return {
    captionStyle: kit.caption_style,
    brandColour: kit.highlight,
    ...(manifest.success ? { captionStyle: manifest.data.caption_style, avoidBrollClips: manifest.data.avoid_clips } : {}),
    // A rebuild or re-edit draws the same scenes again (lib/scene-revision.ts).
    ...(manifest.success && manifest.data.scene_plan
      ? { savedPlan: manifest.data.scene_plan, revision: manifest.data.revision ?? 0, revisions: manifest.data.revisions ?? [] }
      : {}),
    // docs/REMOTION-PLAN.md: animated captions only when CAPTION_RENDERER is exactly "remotion".
    captionRenderer: readEnv("CAPTION_RENDERER") === "remotion" ? "remotion" : "ass",
    // Scenes videos only when VIDEO_SCENES is exactly "remotion" (the script's beats → the kit's scenes).
    sceneRenderer: readEnv("VIDEO_SCENES") === "remotion" || (manifest.success && manifest.data.scene_plan) ? "remotion" : "none",
    styleKit: kitNameForBrand(ctx.brand ?? {}),
    ...(ctx.brand?.name?.trim()
      ? {
          scenesBrand: {
            name: ctx.brand.name.trim().slice(0, 80),
            tag: tagForNiche(ctx.brand.niche),
            role_label: NICHE_PRESETS.find((n) => n.value === ctx.brand.niche)?.label ?? "",
          },
        }
      : {}),
    videoId: ctx.video.id,
    rawPath: ctx.video.raw_path ?? "",
    displayText: ctx.script.display_text,
    editPlan: ctx.script.edit_plan,
    hook: ctx.script.hook,
    cta: ctx.script.cta,
    format: ctx.post.format,
    brollKeywords: ctx.script.broll_keywords.slice(0, 10),
    // The editor also ORs these with the row, so a payload can never remove the label or the watermark.
    aiLabel: ctx.video.ai_label,
    watermark: ctx.video.watermark,
    // A volume the team chose stays.
    ...(manifest.success && manifest.data.music?.chosen ? { musicGainDb: manifest.data.music.gain_db } : {}),
    // A rebuild keeps the same music.
    ...(manifest.success && manifest.data.music?.bed_id.startsWith("storage:") ? { musicName: manifest.data.music.bed_id.slice("storage:".length) } : {}),
    // A template video draws the same parts and chosen clips again (the B-roll pick).
    ...(manifest.success && manifest.data.template_plan ? { templatePlan: manifest.data.template_plan, sceneRenderer: "remotion" as const } : {}),
    // The look the video was drawn with wins over the brand's current one.
    ...(manifest.success && manifest.data.scene_plan?.kit
      ? { styleKit: manifest.data.scene_plan.kit, brandColour: STYLE_KITS[manifest.data.scene_plan.kit].highlight }
      : {}),
  };
}
