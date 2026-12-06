# Video templates (6 Dec 2026)

Owner: 10 templates, any client may pick any one (niche does not lock it); later the client's
logo and colours go on top, the client picks a template, the admin sees it, and every video is
made on it until the client changes it for later videos.

Code:
- `lib/templates.ts`: the 10 templates (`VIDEO_TEMPLATES`), the 7 split shapes (no side by side: owner, 6 Dec)
  (`SPLIT_GEOMETRY`), `planTemplateScenes` (hook and ask on the face; other parts become splits,
  the shapes taking turns, never the same twice running). Pure, tested in `tests/unit/templates.test.ts`.
- `remotion/templates/TemplateReel.tsx`: the composition `TemplateReel` (scenes, splits, frame,
  icons, keyword boxes, giant word, name tag, Follow button, captions). Silent.
- `remotion/templates/TemplateIcon.tsx`: our own line icons that draw themselves (neon, sticker,
  line, gold, ink).
- Previews (by hand, spend nothing):
  1. `npm run templates:media`: saves stock preview pictures into `../logs/templates/media/look/`.
     A person looks, then `TEMPLATE_MEDIA_PICK="friends=3,..." npm run templates:media` downloads.
  2. `npm run templates:preview`: 10 reels of 15 s into `../logs/templates/` (Sir's demo clip for
     the face and voice, sound effects from `lib/sfx.ts`), plus a contact sheet each.
     `TEMPLATES=bold_pop` renders one; `TEMPLATE_SCALE=0.5` half size.

| # | Template | Split shapes (in order) | Captions | Icons | Frame |
|---|---|---|---|---|---|
| 1 | Neon Documentary | diagonal, corner circle, slant | serif chips | neon | film grain |
| 2 | Neon Night | V, corner window, slanted band | neon words | neon | scanlines (no glowing border) |
| 3 | Bold Pop | slant, three parts, V | stickers | sticker | thick border |
| 4 | Clean Minimal | slant, corner window, corner circle | clean | line | handle only |
| 5 | Corporate Pro | slant, corner window, three parts | navy box | line | logo bar |
| 6 | Luxury Gold | diagonal, corner window, slanted band | gold serif | gold | letterbox |
| 7 | Breaking News | slanted band, corner window, three parts | news bar | line | LIVE + ticker |
| 8 | Notebook | corner window, V, diagonal | marker | ink | paper |
| 9 | Split Story | three parts, V, slanted band | bubble | line | chapter numbers |
| 10 | Podcast Clip | corner circle, slant, diagonal | big words | neon | waveform |

Not built yet: the template picker (client + admin, needs a migration), the real edit using a
template (today `lib/style-kits.ts` still drives real edits), client logo and colours, the
website showcase. The serif look uses the system Georgia font: add an OFL serif font file to
`assets/fonts/` before templates run on the Linux worker.
