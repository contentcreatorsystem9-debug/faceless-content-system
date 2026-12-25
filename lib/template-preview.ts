/**
 * The address of a template's preview clip or picture (public/templates/).
 * Browsers keep these files for a day (next.config.ts), so raise the number whenever one of the
 * files is replaced: everyone then sees the new one at once.
 */
const PREVIEW_VERSION = 2;

export function templatePreview(id: string, kind: "mp4" | "jpg"): string {
  return `/templates/${id}.${kind}?v=${PREVIEW_VERSION}`;
}
