# Studio Pop: build plan (16 Dec 2026)

Studio Pop is a new template that copies the reference reels the owner shared on 15 Dec 2026: the pink "viral editing" reel and the "hi, I'm Rupesh" reel. The sample is `remotion/reference-sample/` (laptop only, never shipped). The rendered samples are in `D:\logs\reference-sample\` (v6 is the approved one).

## What makes it different from the 9 templates
- The old templates have face and split scenes. Studio Pop has a speaker who is cut out of the background and stands on a light studio backdrop. Many small animated blocks sit around him, chosen sentence by sentence.
- Blocks:
  - big glossy, ink or deep-italic words, which can sit behind the head;
  - typed and pill labels, stickers, hand-drawn loops and swooshes, marks;
  - glass cards (chart, doc, menu, icon) and round buttons;
  - 4 spinning reel cards;
  - a 3D phone collage with a scrolling feed;
  - 4 wall cards, one of them a typing text card;
  - floating photos;
  - a stacked title, a retro title with a mouse, and kinetic words;
  - pixels, a pixel ring, pixel corners and a helix;
  - an alert bar, a follow bar with a pointer, and the pointer by itself;
  - a pin, a calendar, founders cards and hotel thumbs.
- Speaker scale changes per shot, and whip and wash transitions are allowed. The owner decided on 15 Dec 2026 that the old "never zoom the speaker" rule stays for the old 9 templates only.
- Fonts are free OFL files in `assets/fonts`: Archivo Black, Barlow Black Italic, Bungee, Poppins Light Italic, Poppins.

## Parts

### Part 1: the template itself (no HeyGen spend)
1. Template id `studio_pop`.
   - Add it to `TEMPLATE_IDS`, `VIDEO_TEMPLATES` and `TEMPLATE_ABOUT`.
   - A migration rewrites `brands_video_template_check`. The owner runs it.
   - Update the tests that count 9.
2. Remotion composition `StudioReel` in `remotion/studio/`.
   - The blocks come from the sample, with the brand colour in place of the red.
   - No new `lib/` imports at runtime, so `trigger.config.ts` stays the same.
3. Claude task `studio_director` (MAIN, effort medium), prompt `prompts/studio-director.md`, zod schema in `lib/ai-schemas.ts`, mock in `lib/claude-mocks.ts`.
   - Input: the script with word times.
   - Output: per sentence, the blocks from the menu, the words they are tied to, and a named place (above head, left card, right card, bottom bar...). It never gives pixels.
4. Code rules in `lib/studio-director.ts`:
   - at most 3 or 4 things on screen;
   - the same block never twice in a row;
   - text and names only from the script;
   - a number only when a number is said;
   - text behind the head only where a cut-out exists.
5. Layout in `lib/studio-layout.ts`:
   - named places become pixels, using the measured face (`lib/face-find.ts`) and the shot scale;
   - cards never cover the face.
6. Media:
   - blocks that need pictures (reels, wall, photos, feed) use the same stock search and the AI picture check;
   - if nothing fits, the block becomes a design block.
7. `makeTemplate` (`lib/edit-flow.ts`) takes a `studio_pop` branch. The FFmpeg mix, music, sound effects, Gate 4 and Gate 5 stay as they are.
8. A preview in `public/templates/studio_pop.*`, and the template shows in every picker.

**Status (16 Dec 2026): built on the laptop, not pushed, migration not run.**
- Files: `lib/studio-blocks.ts` (the 10 blocks), `lib/studio-director.ts` (`applyStudioRules`, `directStudio`, `studioInputsOf`), `lib/studio-layout.ts` (`layoutStudio`: blocks → timed elements, anchored to the head), `remotion/studio/StudioReel.tsx`, task `studio_director` + `prompts/studio-director.md`, migration `20261216010000_studio_pop_template.sql`.
- B-roll: for Studio Pop `autoPicks` also keeps up to 3 more fitting pictures per part (`more_media`); the plan saves the blocks (`template_plan.studio`), so a re-edit keeps them. In the edit the blocks are checked again against the pictures that really arrived.
- Without a cut-out (`EditDeps.cutout` is not set yet, so every video for now): nothing behind the head, the speaker full size, phone and wall become reel/photo cards, loose text is white with a shadow (the speaker's room can be dark).
- Claude failure or no key → the code rules choose every block; a video is never stopped by the director.
- Checked: `tests/unit/studio.test.ts` (rules + layout, no Claude), full `npm test`, lint, typecheck; `npm run studio:preview` (Sir's 25 s demo, MODNet cut-out from the 15 Dec sample, a hand-written Claude answer) → `../logs/studio-pop/`. Picker preview `public/templates/studio_pop.mp4|.jpg`.
- Not checked: a real edit-video run (Trigger) and a real Claude answer (needs the owner's OK to spend cents).

### Part 2: speaker cut-out for Upload & Edit videos (MODNet)
- `onnxruntime-node` plus the MODNet model (Apache-2.0, 26 MB, `assets/models/modnet`). The mask is cleaned the way `clean_masks.py` does it: chair and table removal, hole fill, edge pull-in.
- Laptop timing: 0.4 s a frame at 288x512, 1.4 s a frame at 512x896. The worker time must be measured.
- If the cut-out fails, the video keeps its own background with the blocks on top, and is never stopped.

**Status (16 Dec 2026): built on the laptop, not pushed, not deployed.**
- `lib/cutout.ts` `cutOutSpeaker`: ffmpeg gives every other frame at 384x672 (`CUTOUT.mask_fps` 15) → MODNet (`assets/models/modnet/model.onnx`, onnxruntime-node 1.31.1 on the CPU) → `cleanMask` (largest shape only, holes filled, inside solid, soft edge kept) → median of 5 samples → edge pulled in 1 px → frames between two samples mix them → ffmpeg `alphamerge` → `person.webm` (VP9 with alpha, 720x1280, every frame of the video). Settings `CUTOUT` in `lib/qa/config.ts`.
- Generic, not tuned to one room: the 15 Dec sample's chair/table rules (clean_masks.py) were for Sir's clip only and are not used. On Sir's clip the chair and room are gone; the table is cut off below the arms (the studio floor covers it).
- Only Upload & Edit passes it (`trigger/upload-edit.ts` `cutout`), and the editor asks only for Studio Pop. Progress shows "cutting out" (14-30%).
- Laptop (4 cores): Sir's 25 s clip in 265 s (MODNet about 160 s, the VP9 writing shares the CPU). A 3 minute upload ≈ 32 min, under `CUTOUT.timeout_s` 2400; slower on the worker is possible: measure on the first live Studio Pop upload.
- Worker build: `onnxruntime-node` installed by name + external; `ENV ONNXRUNTIME_NODE_INSTALL=skip` (custom build extension in trigger.config.ts) so Linux does not download the CUDA files. First deploy: check the image log has no CUDA download and the run log shows `[cutout]`.
- Re-edits that redraw the picture make the cut-out again (a few minutes); a music-only change does not.

### Part 3: speaker cut-out for HeyGen videos (built 16 Dec 2026; Sir's OK via the owner: "without background, only when Studio Pop is chosen")
- **Render:** a post video of a brand whose `video_template` is a studio template (`STUDIO_TEMPLATES`) is sent with top-level `output_format: "webm"` (HeyGen docs "Transparent background" + "Create video", read again 16 Dec 2026: a VP9 WebM with alpha; background removal is automatic; a `background` value is rejected with it, so we send none). Every other template and every likeness test: the normal MP4, unchanged. `lib/heygen.ts` `NewVideo.transparent`, `lib/render.ts` `wantsTransparent`.
- **HeyGen refuses the WebM** (a 4xx such as "This video avatar does not support webm output", e.g. a twin without matting, or Turbo not supporting it): nothing was rendered or charged, so we ask ONCE more for the normal MP4, same claim and same engine. A second refusal is the normal failure. A timeout or 5xx is the old "unknown" state (never a second POST).
- **Saving:** `completeRender` looks at the downloaded bytes, not at what we asked: a WebM is saved as `raw/<brand>/<video>.webm` (`video/webm`), an MP4 as before (`lib/transparent-video.ts` `isWebmBytes`).
- **Edit:** `runEditJob` flattens a WebM onto the studio colour (`CUTOUT.backdrop` 0xE9E5DF) into the usual `raw.mp4` (sound, speech-to-text, face finding and the base picture all use it, as before), and when the WebM has alpha, Studio Pop's `person.webm` comes straight from it (`alphaPersonArgs`, seconds; libvpx-vp9 decoder, since FFmpeg's own VP9 decoder drops alpha). No alpha → MODNet when the task offers it (Upload & Edit), else the speaker's own picture. Gates 3/4 read only the sound of the raw file, so they are unchanged.
- **Tests:** `tests/unit/render.test.ts` (webm asked only for Studio Pop, one fallback, never a third POST, 5xx = unknown), `tests/unit/render-complete.test.ts` (.webm path), `tests/unit/edit-flow.test.ts` (flatten + alpha cut-out, no MODNet), `tests/integration/transparent-video-ffmpeg.test.ts` (real FFmpeg: opaque MP4 on the studio colour with sound, 720x1280 transparent speaker).
- **Not checked (needs the first real Studio Pop render, with Zee's OK):** whether our twin was trained with matting, whether Turbo accepts webm, the price of a webm render (`POST /v3/pricing/estimate` is free), the WebM's size and sound.

### Backgrounds and text colour (built 16 Dec 2026, owner: "jo options tum ny btay hain bna do", both sides, hex accepted; nothing rendered on HeyGen or Claude)

Studio Pop cuts the speaker out, so the client or the team picks what stands behind them
(`lib/studio-background.ts`): **Template's own** (the soft grey studio; also what every brand gets
when nothing is chosen), Studio light, Plain colour, Gradient, Moving colour, Pattern (dots / grid /
lines), Blurred room, Your room (the sharp room, the words sit between it and the speaker) and Your
photo (JPG/PNG/WebP up to 10 MB). Colour kinds take "Same as the video colour", the 10 swatches, the
colour picker or a hex code (the same `ColourChoice` box).

- **Text by itself:** dark colours and every picture → white words with a soft shadow (the old
  `ON_PHOTO` look, also the small marks and the name tag); light colours → near-black words.
- **Brand colour by itself:** when it would vanish into the background (contrast < 1.7, e.g. a red
  brand on a red gradient) a paler and a deeper version are tried and the one that reads best on
  BOTH the background and the white caption pills wins (`backgroundLook`).
- **Where:** client Your brand → Your video look, admin client page → Video template, Upload &
  Edit (new upload and Change the look). Only shown when Studio Pop is picked; other templates are
  unchanged. Saved on `brands.video_background` (jsonb; uploads keep `background` in their JSON),
  read when each edit starts (like the colour) and kept in `template_plan.background` for re-edits.
- **Photo:** the browser sends it straight to the private videos bucket
  (`backgrounds/<brand>/<random>.<ext>`, `backgrounds/uploads/…` for Upload & Edit) through a
  signed link (`lib/background-photo.ts`); the save checks it is in the brand's own folder and
  really arrived. The worker fetches it for the drawing; if it is gone the soft studio is used and
  the edit goes on. Deleting a client removes `backgrounds/<brand>/`; deleting an upload removes its
  photo.
- **Migration `20261216020000` (owner runs it):** the column, plus the videos bucket now also takes
  `video/webm` (Part 3's transparent twin: the live bucket allowed only mp4/srt/vtt/json, checked
  16 Dec 2026, so a transparent render would have been refused when saved) and jpg/png/webp. Until
  it is run the background box stays hidden.
- **Stills:** `STUDIO_BACKGROUNDS=1 npm run studio:preview` (with `STUDIO_FACE` and
  `STUDIO_PERSON`) → `../logs/studio-pop/backgrounds/` (11 backgrounds × 3 moments).

### Part 4: live
- Push, `npm run trigger:deploy`, and the live check, only when the owner says.

## Black Studio (22 Dec 2026): the red reel's look in black and light lime
Owner: "black or light lime colour mein... same to same" like the red reference reel, no Claude or HeyGen while building.
Its own template (`black_studio`, bg `#0A0A0D`, accent `#CFFF70`), the same pipeline as Studio Pop (cut-out, transparent
HeyGen render, backgrounds, brand colour, QA boxes, end card, sounds). Everywhere the code asks "is this a studio
template" it calls `isStudioTemplate`. Our colours, words and pictures only; nothing of the reel's own footage.
- **Layout:** `lib/black-layout.ts` (`layoutBlack`, same inputs and outputs as `layoutStudio`). `blackScenes` picks one scene per part:
  one picture = `behind` (black and white framed card behind the head, oblique title, tags), photos = `stairs` (cards coming
  down over the head), clips = `stairs` and `column` in turn (a line swings down one side and leaves three cards), no
  picture = `legs` / `stack` / `name` in turn. The first part and the closing ask are always words. Without a cut-out:
  `column` and words clear of the face.
- **Room above the head:** the speaker is moved and sized per part so the head's top lands at `HEAD_AT`, from the measured head.
- **Long parts** keep writing: `phrasesOf` gives every ~3 s its own big word; captions rest only while the part writes the words itself (`writtenStretches`).
- **Cuts:** ribbon, falling line, two streaks of light that meet (the owner did not want the star), each with a soft blur and a small camera pull-back; loose pixels light up and go out in place round every new word (`remotion/studio/BlackBlocks.tsx`; they never travel: the owner said the old running chains looked like snakes, 25 Dec 2026).
- **QA box "Cards on screen":** its own choices (stairs, down one side, behind the head, none).
- **QA box "Words on screen":** behind the person / in front / above the head / on the chest, arrows, size, remove. "Behind"
  brings the word down behind the head (`behindTheHead`, one rule for the video and the preview); its small lines go with it
  and never land on the face (`fixWords`).
- **"Colour and background" box** (`components/admin/look-fix.tsx`, re-edit box of the QA queue and Upload & Edit, EVERY
  template): this one video in another colour (swatches, picker, hex) and, on the two studio templates, another
  background; saved as `template_plan.colour` / `background`; same clips, words and music, no AI, no HeyGen. The client's
  own colour (Video template) is not touched. No photo upload in this box: only the photo the video already has.
- **Dark clips** (`lib/dark-clip.ts`): a stock clip that is almost black (average light ≤ 16 of 255) is left out when the
  part has brighter ones, also from the saved plan. **The ribbon** comes in every video with three cuts or more (`withRibbon`).
- **Sound peak** (every video with effects, all templates): a limiter at -4 dB after loudnorm (`LOUDNESS.effects_limit`); a
  sharp click had reached +0.2 dBFS after the AAC encode, over Gate 4's -1.
- **Captions** never repeat a word just written big (`captionPage` in `lib/studio-blocks.ts`); a dark edge keeps them readable on a white shirt.
- **From Sir's video (23 Dec 2026):** a speaker cut flat at a table hung in the air: `bodyDrop` (`lib/person-mask.ts`) measures
  where the body ends and the whole speaker is drawn that much lower (`drop`; not with "Your room", where the table is there).
  Stairs cards get smaller instead of leaving the frame. **Green-screen clips** (3% or more pure screen green) are left out
  like dark ones when the part has another picture, on both studio templates (`goodPictures` in `lib/dark-clip.ts`).
- **Empty-picture safety net:** black is normal here, so its limit is `EMPTY_FLAT_BLACK` 0.965 (a dark suit far away measured 0.90 = the usual limit).
- **Migration `20261222010000`** (owner runs it) before a brand can pick it; Upload & Edit needs none.

## Cost
- About $0.15 to $0.30 of Claude for each 45 s video: the director on Sonnet, the picture checks on Haiku.
- Cut-out and chroma key cost nothing beyond worker time.

## Phone, full screen, Polaroid (23 Dec 2026): three more ways to show a part's pictures

Owner: "ye teeno add karo". On both studio templates, in "Cards on screen" (QA queue and Upload & Edit), with the live
preview; no AI, no HeyGen. Places and times in `lib/picture-shows.ts`, drawn by `remotion/studio/PictureShows.tsx`.

- **Clip inside a phone** (`mobile`): a phone swings in beside the speaker and the clip plays on it.
- **Full screen for 1 to 2 seconds** (`full`): the clip opens over everything, then the speaker is back. The part always opens
  and closes on the speaker, the clip comes after (or before) the big word, and every word said under it is in the captions.
  The sharpest picture is taken; a clip blown up more than 1.8 times (`fillsScreen`, for example 1280 x 720) looks soft.
- **Polaroid photos** (`polaroid`): one or two white-edged photos fall in tilted; the name said or the big word is written under
  the first. Close speaker: one over the other on one side, else one on each side.
- The phone and the photos never touch the face and never leave the frame (tested for six kinds of speaker, both templates).
  On Black Studio the speaker steps 100 px aside for them.
- **By itself** only Black Studio uses them, sparingly: the phone where the line talks about a phone or an app; in a video with
  four or more picture parts also one Polaroid part and one full screen clip (a sharp clip in a part of 2.6 s or more).
