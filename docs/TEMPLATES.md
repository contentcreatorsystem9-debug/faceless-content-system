# Video templates (6 Dec 2026)

Owner: 9 templates (Neon Night dropped 7 Dec 2026), any client may pick any one (niche does not lock it); later the client's
logo and colours go on top, the client picks a template, the admin sees it, and every video is
made on it until the client changes it for later videos.

Code:
- `lib/templates.ts`: the 9 templates (`VIDEO_TEMPLATES`), the 7 split shapes (no side by side: owner, 6 Dec)
  (`SPLIT_GEOMETRY`), `planTemplateScenes` (hook and ask on the face; other parts become splits,
  the shapes taking turns, never the same twice running). Pure, tested in `tests/unit/templates.test.ts`.
- `remotion/templates/TemplateReel.tsx`: the composition `TemplateReel` (scenes, splits, frame,
  icons, keyword boxes, giant word, name tag, Follow button, captions). Silent.
- `remotion/templates/TemplateIcon.tsx`: our own line icons that draw themselves (neon, sticker,
  line, gold, ink).
- Previews (by hand, spend nothing):
  1. `npm run templates:media`: saves stock preview pictures into `../logs/templates/media/look/`.
     A person looks, then `TEMPLATE_MEDIA_PICK="friends=3,..." npm run templates:media` downloads.
  2. `npm run templates:preview`: 9 reels of 15 s into `../logs/templates/` (Sir's demo clip for
     the face and voice, sound effects from `lib/sfx.ts`), plus a contact sheet each.
     `TEMPLATES=bold_pop` renders one; `TEMPLATE_SCALE=0.5` half size.

| # | Template | Split shapes (in order) | Captions | Icons | Frame |
|---|---|---|---|---|---|
| 1 | Neon Documentary | diagonal, corner circle, slant | serif chips | neon | film grain |
| 2 | Bold Pop | slant, three parts, V | stickers | sticker | thick border |
| 3 | Clean Minimal | slant, corner window, corner circle | clean | line | handle only |
| 4 | Corporate Pro | slant, corner window, three parts | navy box | line | logo bar |
| 5 | Luxury Gold | diagonal, corner window, slanted band | gold serif | gold | letterbox |
| 6 | Breaking News | slanted band, corner window, three parts | news bar | line | LIVE + ticker |
| 7 | Notebook | corner window, V, diagonal | marker | ink | paper |
| 8 | Split Story | three parts, V, slanted band | bubble | line | chapter numbers |
| 9 | Podcast Clip | corner circle, slant, diagonal | big words | neon | waveform |

## Picker, B-roll pick and the real edit (7 Dec 2026; B-roll automatic since 11 Dec 2026)

- **Migration `20261207010000_video_templates_broll_reviews.sql`** (run on the database 7 Dec 2026):
  `brands.video_template` (one of the 9 ids or null; customers may read it) and the server-only
  table `broll_reviews` (RLS on, no customer access).
- **Picker** (`components/template-picker.tsx`, previews `public/templates/<id>.mp4|.jpg`):
  client → Your brand → "Your video look" (own brand only, `template-actions.ts`, team emailed;
  hidden until the migration is run) and admin → client → "Video template" (with "None" = the
  old style kits). A change applies to new videos only.
- **B-roll pick** (automatic since 11 Dec 2026; the admin page Choose B-roll is gone): a brand with
  a template sends each video, after the audio check, to `broll-search` (`trigger/broll-search.ts`,
  `lib/broll-review.ts`): the script is split into parts, free stock searches (Pexels + Pixabay)
  offer clips and photos per part (saved in `broll_reviews`), and `autoPicks` lets the AI look at
  the preview pictures (3 at a time, at most 6 per part) and keep the first that fits. Nothing fits
  or the check fails → None (that part gets a design: big word, keyword or icon over the speaker),
  never an unchecked clip. Then the edit starts by itself. Only the chosen clips are downloaded.
  QA queue → "Pick new B-roll" runs it again, avoiding the last edit's clips and keeping its music.
  Brands without a template are unchanged.
- **End card** (owner, 11 Dec 2026; `remotion/templates/EndCard.tsx`): after the last word a template
  video runs on `EDIT.end_card_s` (2 s): the speaker's STILL picture (not talking: the first frame
  when the voice starts silent, else early in the longest pause, from ffmpeg silencedetect; see
  `stillMomentS` in `lib/templates.ts`) blurs into the background, the same still picture pops up
  in a circle with a ring in the template's colours, then the name, the role and a "Follow for more"
  pill. Each of the 9 templates has its own ring, fonts and pill. The voice is silent and the music
  fades out over it; the picture keeps moving (Gate 4's frozen-frames check passes, measured).
  Manifest `end_card_s` + an `end_card` scene; Gate 4 allows those seconds on top of the plan
  length; music-only re-edits keep the card. Previews: `../logs/end-card/`.
- **Real edit**: `lib/edit-flow.ts` `makeTemplate` draws the `TemplateReel` composition
  (`renderTemplateVideo` in `lib/scenes-render.ts`), then the same FFmpeg step adds sound, music,
  loudness and marks. The plan is saved in `edit_manifest.template_plan`.
- Deploy: the online Trigger worker must be redeployed (`npm run trigger:deploy`) with the site, or
  template videos are not picked and edited automatically.
- Done (7 Dec 2026, go-live pass): the QA queue can change the MUSIC of a template video
  (music-only panel, `TEMPLATE_MUSIC_ONLY` in `lib/qa/revision.ts`); clips change through
  Pick new B-roll. The serif looks fall back to Liberation Serif on the Linux worker (Chrome's
  fonts-liberation). `lib/templates.ts` is in the Trigger `additionalFiles` (test-checked).
- Open: client logo and colours, the website showcase. `public/templates/` previews show the demo
  speaker's face and are public once deployed.

- Preview files are kept by browsers for a day: after replacing one in `public/templates/`, raise
  `PREVIEW_VERSION` in `lib/template-preview.ts`. Black Studio shows 17 s of Sir's Airbnb video
  (owner, 25 Dec 2026).

## Brand colour (11 Dec 2026)

- Owner: the admin (client page → Video template), the client (Your brand → Your video look) and Upload & Edit can pick a
  colour for the template: "Template colours" (as designed), one of 10 swatches (`COLOUR_PRESETS` in `lib/templates.ts`),
  or any colour typed as a hex code (`#1F6FEB`, `1f6feb` and `#abc` are accepted and saved as `#RRGGBB`).
- Saved on `brands.video_colour` (migration `20261211010000`, check constraint `^#[0-9A-Fa-f]{6}$`, customers may read it,
  writes only through server code). Uploads keep it in their JSON record (`colour`).
- Drawn by `withColour(template, colour)`: the colour replaces the template's `accent` (seams, icons, the spoken word,
  keyword boxes, Follow button, end-card ring); text on it turns dark or light (`onAccent`) so it stays readable.
  `bg`, `accent2` and the rest of the look are unchanged.
- When it is read: a client video reads the brand's template when the B-roll search starts and the brand's colour when its
  edit starts (`startTemplateEdit`), so a change by the client or the team is used from the next video on. The colour is
  saved in the plan (`template_plan.colour`), so re-edits of a video keep its colour; "Pick new B-roll" reads the brand again.
- Before the migration the colour box is hidden (client and admin) and edits use the template's colours.
