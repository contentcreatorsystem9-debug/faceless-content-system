import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { pexelsSource, type Orientation, type StockCandidate } from "@/lib/broll";
import { pixabaySource } from "@/lib/stock-pixabay";

// `npm run templates:media` (by hand, free API calls only): real stock b-roll for the 10 template
// previews (npm run templates:preview). Two steps, so a person LOOKS before anything is used:
//   1. no TEMPLATE_MEDIA_PICK → saves up to 4 preview pictures per search into <out>/look/
//      (<slot>-<n>.jpg) and the offers into <out>/offers.json.
//   2. TEMPLATE_MEDIA_PICK="friends=2,mattress=1,..." → downloads those clips into <out>/<slot>.mp4.
// Keys come from .env.local (PEXELS_API_KEY, PIXABAY_API_KEY); they are never printed.

const OUT = process.env.TEMPLATE_MEDIA_DIR || path.resolve(process.cwd(), "..", "logs", "templates", "media");

/** Slot → what to search, and the shape of clip it needs. */
export const MEDIA_SLOTS: Record<string, { query: string; orientation: Orientation }> = {
  friends: { query: "two friends apartment talking", orientation: "landscape" },
  bills: { query: "unpaid bills worried", orientation: "landscape" },
  mattress: { query: "air mattress", orientation: "landscape" },
  mattress_b: { query: "inflatable mattress bedroom", orientation: "landscape" },
  mattress_c: { query: "sleeping on mattress floor", orientation: "landscape" },
  apartment: { query: "apartment living room", orientation: "portrait" },
  sf: { query: "san francisco", orientation: "landscape" },
  sf_tall: { query: "san francisco street", orientation: "portrait" },
};

const PER_SLOT = 4;

function loadEnv(): void {
  try {
    process.loadEnvFile(path.join(process.cwd(), ".env.local"));
  } catch {
    // Keys may already be in the environment.
  }
}

async function offersFor(query: string, orientation: Orientation): Promise<StockCandidate[]> {
  const sources = process.env.PIXABAY_API_KEY ? [pexelsSource(), pixabaySource()] : [pexelsSource()];
  const lists = await Promise.all(sources.map((s) => s.candidates(query, 4, "video", orientation).catch(() => [])));
  const out: StockCandidate[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]?.preview) out.push(l[i]!);
  return out;
}

test("template preview media", async () => {
  loadEnv();
  await mkdir(path.join(OUT, "look"), { recursive: true });
  const picks = Object.fromEntries(
    (process.env.TEMPLATE_MEDIA_PICK ?? "")
      .split(",")
      .map((p) => p.trim().split("="))
      .filter((p) => p.length === 2)
      .map(([slot, n]) => [slot!, Number(n)]),
  );

  if (Object.keys(picks).length === 0) {
    // TEMPLATE_MEDIA_ONLY="a,b": look again at these slots only (the other offers are kept).
    const only = (process.env.TEMPLATE_MEDIA_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const offers: Record<string, string[]> = only.length
      ? JSON.parse(await readFile(path.join(OUT, "offers.json"), "utf8").catch(() => "{}"))
      : {};
    for (const [slot, { query, orientation }] of Object.entries(MEDIA_SLOTS)) {
      if (only.length && !only.includes(slot)) continue;
      const found = (await offersFor(query, orientation)).slice(0, PER_SLOT);
      offers[slot] = [];
      for (const [i, candidate] of found.entries()) {
        const image = await candidate.preview!();
        await writeFile(path.join(OUT, "look", `${slot}-${i + 1}.jpg`), Buffer.from(image.data, "base64"));
        offers[slot].push(candidate.id);
      }
      console.log(`[media] ${slot}: ${found.length} offers`);
    }
    await writeFile(path.join(OUT, "offers.json"), JSON.stringify(offers, null, 2));
    return;
  }

  const offers = JSON.parse(await readFile(path.join(OUT, "offers.json"), "utf8")) as Record<string, string[]>;
  const credits: Record<string, unknown> = {};
  for (const [slot, n] of Object.entries(picks)) {
    const spec = MEDIA_SLOTS[slot];
    const wanted = offers[slot]?.[n - 1];
    if (!spec || !wanted) throw new Error(`no offer ${slot}=${n}`);
    const candidate = (await offersFor(spec.query, spec.orientation)).find((c) => c.id === wanted);
    if (!candidate) throw new Error(`offer ${wanted} is gone`);
    const tmp = path.join(OUT, "tmp");
    await mkdir(tmp, { recursive: true });
    const clip = await candidate.get(tmp);
    if (!clip) throw new Error(`could not download ${wanted}`);
    // Short, small copies are enough for a 15 s preview (also quicker to render).
    const target = path.join(OUT, `${slot}.mp4`);
    execFileSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", clip.file, "-t", "8", "-an", "-vf", "scale='if(gt(iw,ih),1920,-2)':'if(gt(iw,ih),-2,1920)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", target]);
    credits[slot] = clip.credit ?? null;
    console.log(`[media] ${slot} ← ${wanted}`);
  }
  const creditFile = path.join(OUT, "credits.json");
  const old = await readFile(creditFile, "utf8").then((t) => JSON.parse(t) as Record<string, unknown>).catch(() => ({}));
  await writeFile(creditFile, JSON.stringify({ ...old, ...credits }, null, 2));
}, 10 * 60_000);
