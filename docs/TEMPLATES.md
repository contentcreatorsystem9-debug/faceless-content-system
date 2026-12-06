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

## Picker, Choose B-roll and the real edit (7 Dec 2026)

- **Migration `20261207010000_video_templates_broll_reviews.sql`** (run on the database 7 Dec 2026):
  `brands.video_template` (one of the 9 ids or null; customers may read it) and the server-only
  table `broll_reviews` (RLS on, no customer access).
- **Picker** (`components/template-picker.tsx`, previews `public/templates/<id>.mp4|.jpg`):
  client → Your brand → "Your video look" (own brand only, `template-actions.ts`, team emailed;
  hidden until the migration is run) and admin → client → "Video template" (with "None" = the
  old style kits). A change applies to new videos only.
- **Choose B-roll** (admin menu, `/admin/broll`): a brand with a template sends each video, after
  the audio check, to `broll-search` (`trigger/broll-search.ts`, `lib/broll-review.ts`): the script
  is split into parts and free stock searches (Pexels + Pixabay, no AI picture check, no download)
  offer up to 6 clips + 4 photos per part. The admin picks one, or None (that part gets a design:
  big word, keyword or icon over the speaker), or searches again, then "Make the edit". Only the
  chosen clips are downloaded. QA queue → "Choose B-roll again" brings a finished template video
  back here (choices kept). Brands without a template are unchanged.
- **Real edit**: `lib/edit-flow.ts` `makeTemplate` draws the `TemplateReel` composition
  (`renderTemplateVideo` in `lib/scenes-render.ts`), then the same FFmpeg step adds sound, music,
  loudness and marks. The plan is saved in `edit_manifest.template_plan`.
- Deploy: the online Trigger worker must be redeployed (`npm run trigger:deploy`) with the site, or
  template videos skip Choose B-roll / ignore the choices.
- Done (7 Dec 2026, go-live pass): the QA queue can change the MUSIC of a template video
  (music-only panel, `TEMPLATE_MUSIC_ONLY` in `lib/qa/revision.ts`); clips still change through
  Choose B-roll again. The serif looks fall back to Liberation Serif on the Linux worker (Chrome's
  fonts-liberation). `lib/templates.ts` is in the Trigger `additionalFiles` (test-checked).
- Open: client logo and colours, the website showcase. `public/templates/` previews show the demo
  speaker's face and are public once deployed.
