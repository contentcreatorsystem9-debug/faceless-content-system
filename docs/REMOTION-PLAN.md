# Remotion plan (graphics layer)

Decision (owner, 30 Nov 2026): FFmpeg stays the editor. Remotion is added
later only for graphics (animated captions, brand logo, intro/outro, end
cards). First step before Remotion: FFmpeg animated captions (free, no
licence).

## How it fits

```
HeyGen raw video
  → FFmpeg (today's editor): 9:16 crop, b-roll cuts, music + ducking, loudness
  → Remotion: a TRANSPARENT graphics layer only (same length, 1080x1920, 30 fps)
       input: word timings (speech-to-text), brand colours/logo, caption style
  → FFmpeg: overlays the layer on the edited video → final MP4
  → QA gates (4, 5, 6) → client
```

Rules:
- Remotion never touches audio, b-roll, loudness or encoding. FFmpeg does.
- If the Remotion step fails, the video is still made with today's `.ass`
  captions (fallback), and the edit manifest records which path was used.
- One new caption style, e.g. `animated_remotion`, next to `big_words`,
  `small_box`, `minimal`. Brands opt in.

## Progress

- 30 Nov 2026: owner decided to start Remotion now (the business is run by 2
  people; still confirm the licence before real renders, see step 2).
  Done: Remotion 4.0.544 pinned; `lib/graphics-layer.ts` (props from the same
  pages/timings as the .ass captions, animation maths, 8 unit tests);
  `remotion/` (transparent `CaptionsLayer`: page fade, word pop, active word
  in brand colour, Anton font from `assets/fonts`); `lib/graphics-render.ts`
  (server render to VP9 + alpha .webm, licence key from `REMOTION_LICENSE_KEY`);
  `npm run remotion:sample` (laptop render + preview over the fixture video
  into `../logs/remotion-sample/`), `npm run remotion:studio`.
  Measured on the laptop (4 cores, installed Chrome): 6 s layer (180 frames)
  in ~62 s including the one-time bundle.
- 30 Nov 2026 (later): wired into the edit pipeline.
  - Speed: the layer is only the caption band (1080x360 at y=1150, about 5x
    fewer pixels), every core, fast VP9 flags: 6 s now ~25 s render + ~11 s
    one-time bundle (about 4 min for a 60 s layer on the laptop).
  - `lib/edit.ts`: `extras.graphics_layer` adds the .webm as the last input
    (decoded with libvpx-vp9 to keep alpha) and `overlay=0:1150` INSTEAD of
    the .ass `subtitles`; the AI label and trial marks stay on top. The
    publish guard (`notYetApplied`) checks the overlay is in the real argv.
  - `lib/edit-flow.ts`: job field `captionRenderer` ("ass" | "remotion"),
    stage `graphics` with a `EDIT.graphics_timeout_s` (600 s) limit; any
    failure falls back to the .ass captions and the video is still made.
    Manifest: `captions_renderer` (ass | remotion | ass_fallback) and
    `graphics_layer` (frames, render_s, top_y).
  - Gate 4: remotion planned but not applied → hard `graphics_layer_missing`;
    fallback → soft `graphics_layer_fallback` (a note for the team).
    Captions text/timing/safe-zone checks are unchanged (same pages).
  - On/off: `CAPTION_RENDERER=remotion` (lib/qa/pipeline.ts editJobFor);
    default off.
  - Trigger.dev: `puppeteer()` extension (Chrome, PUPPETEER_EXECUTABLE_PATH),
    Remotion sources copied, Remotion/React external. UNTESTED until the
    first deploy (needs the card). Rowan to review the trigger.config change.
  - Real ffmpeg test: tests/integration/remotion-overlay-ffmpeg.test.ts.
  - Still to do: re-measure on Trigger.dev; logo/intro/outro/end cards (need
    design decisions and a logo upload); FFmpeg animated captions (.ass).

## Steps (in order)

1. **FFmpeg animated captions** (1-3 days): pop/zoom on the spoken word,
   active word in brand colour, fade in/out, small bounce — all in the `.ass`
   file (`lib/captions.ts`). Gate 5 checks unchanged.
2. **Licence check**: Remotion is free only while the company's *total
   headcount* is 3 or fewer (not the number of people using the software).
   Above that a Company Licence is needed (automation plan: per-render price
   plus a monthly minimum). Confirm on remotion.dev/docs/license before step 3.
3. **Remotion project** in `remotion/` (1 composition: transparent captions
   layer; props = words, timings, style, brand colours).
4. **Render on Trigger.dev**: a new task `graphics-layer` (large-1x, Chrome
   via the build extension), called by `edit-video`; output to the job's temp
   folder; time limit and one retry; failure → fallback captions.
5. **Compose in FFmpeg**: `overlay` of the transparent layer (WebM VP9 alpha
   or ProRes 4444) in `lib/edit.ts`; manifest gets `graphics_layer`.
6. **QA**: Gate 4 checks the overlay was applied (argv + manifest); Gate 5
   caption checks read the layer's caption boxes from the manifest.
7. **Then** logo, intro/outro and end cards as extra layers.

## Cost (estimates, confirm on first runs)

| Item | Per 1-minute video |
|---|---|
| Today's Trigger.dev pipeline (FFmpeg + QA) | ~$0.08-0.15 |
| Remotion layer render (large-1x; first laptop measure suggests ~4-8 min for 60 s before tuning) | ~$0.08-0.16 |
| Overlay compose (FFmpeg) | ~$0.01-0.02 |
| **Total Trigger.dev** | **~$0.17-0.33** (to re-measure on Trigger) |
| HeyGen render (for comparison) | up to ~$4.83 / min |
| Remotion licence | $0 if headcount ≤ 3, else Company Licence |

## Time

- FFmpeg animated captions: 1-3 days.
- Remotion captions layer end to end (steps 3-6): about 1-2 weeks.
- Render time added per video: first measure on the laptop was 6 s of layer in
  ~62 s (incl. the one-time bundle), so a 60 s layer may take ~4-8 min on 4
  cores before tuning. Tuning ideas: render only frames that change (captions
  are static between words), more concurrency, ProRes 4444 instead of VP9
  (faster to encode, bigger file). Re-measure on Trigger.dev.

## Scenes videos (1 Dec 2026, owner request)

How a video looks is decided in two steps, never by hand per video:

- **Client → style kit** (`lib/style-kits.ts`): colours, fonts, caption style, motion, and which
  scenes the kit may use. From the niche; an admin can change it (Admin → client → Video style,
  `brands.style_kit`).
- **Script part → scene**: the script writer tags each part of `display_text` with a beat role
  (`scripts.edit_plan.beats`: hook, point, example, story, stat, myth, steps, compare, proof,
  document, place, question, cta). `planScenes` gives each beat the first scene its kit allows,
  else the face full screen.

13 scenes: full_face, face_card, split, broll_circle, stat, myth_fact, checklist, before_after,
document_zoom, review_card, map_pin, question, end_card. Previews: `npm run style:templates`
(stock clips from `~/Downloads/style-templates/`, else stand-ins) → `../logs/style-templates/`.

Real edits (on with `VIDEO_SCENES=remotion`): `lib/scene-timing.ts` times the beats from the
caption words → stock clips for the b-roll scenes (same provider, same avoid list and credits) →
`lib/scenes-render.ts` renders the whole picture (remotion/StyleTemplate.tsx, H.264, silent) →
FFmpeg adds the voice, music, loudness, AI label and trial marks (`extras.scenes_video`; publish
guard `scenes_video`). Any failure → the plain edit (`scenes_renderer: "fallback"`, soft note in
Gate 4). Gate 4: `scenes_video_missing` (hard). Gate 5: frames in b-roll scenes are sampled like
b-roll, each frame says its scene, and the face box is measured on full-screen face frames only.

First real render checks (not testable without HeyGen):
- cards and headlines start at y 340 (below the AI label row): check they do not cover the eyes
  of the real twin; the split screen shows the head in the bottom half (shift 384 px);
- render time of a 60 s scenes video on the Trigger machine (`SCENES.render_timeout_s` 1200 s
  inside the edit task's 1800 s);
- Gate 5 answers on split / circle frames (the prompt explains the designed layouts).
