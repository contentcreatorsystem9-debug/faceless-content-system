# Go-live checklist (owner steps)

Everything in the code is done and tested (lint, typecheck, `npm test`, `npm run build`, bundle secret scan).
What is left is what only the owner can do: accounts, keys, deploys and the first paid test.
Work top to bottom. Never paste a key into chat, a screenshot or a file that gets committed.

## 1. Accounts and plans (money: owner decides)
- [ ] **Supabase Pro**, then Storage → Settings → raise the upload limit (today files over 50 MB are refused).
- [ ] **Resend**: add and verify the real sending domain; set `EMAIL_FROM` to an address on it.
- [ ] **Remotion company licence** (needed for a company using Remotion); put the key in `REMOTION_LICENSE_KEY`.
- [ ] **HeyGen wallet** topped up only after Zee's OK via Sunny.
- [ ] Real prices in `docs/PRODUCT.md` and `lib/plans.ts` (still TBD) and the Lemon Squeezy variants.

## 2. Environment variables
Vercel (Production) and **Trigger.dev Production** keep separate lists: set both.

Set to the real value:
- `NEXT_PUBLIC_SITE_URL` (the real https domain, in BOTH Vercel and Trigger)
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `ADMIN_EMAILS`, `TRIGGER_SECRET_KEY` (Vercel only)
- `LLM_PROVIDER=groq`, `GROQ_API_KEY` (and the `GROQ_MODEL_*` names), `STT_PROVIDER`, `STT_API_KEY`
- `HEYGEN_API_KEY`, `HEYGEN_WEBHOOK_SECRET`
- `PEXELS_API_KEY`, `PIXABAY_API_KEY`
- `RESEND_API_KEY`, `EMAIL_FROM`
- `REMOTION_LICENSE_KEY`, `CAPTION_RENDERER=remotion`, `VIDEO_SCENES=remotion`
- `CRON_SECRET` (Vercel: the daily clean-up)
- `MOCK_CLAUDE=false`, `MOCK_STT=false`, `MOCK_PEXELS=false`, `MOCK_MUSIC=false`, `MOCK_EMAIL=false`
- `MOCK_HEYGEN=true` **until** the first paid test in step 5 is approved; then `false`.

Must NOT be set in production (delete them if present):
- `EMAIL_TEST_TO` (it sends every email to one test inbox)
- `DEV_AUTH_BYPASS`, `ADMIN_AUTH_BYPASS`, `DEV_DEMO_DATA`
- `ALLOW_MOCK_IN_PRODUCTION`
- `LIKENESS_ONE_ENGINE`, `LIKENESS_TEST_LINE` (only for the one cheap test, then delete)
- `FFMPEG_PATH`, `FFPROBE_PATH` in Trigger (the worker brings its own FFmpeg)

## 3. Deploy (both together, same commit)
1. Vercel: one project, Root Directory = the repository root. Deploy `main`.
2. In PowerShell on this laptop: `npm run trigger:deploy` (the online worker gets templates, Choose B-roll and the B-roll search).
   Deploying only one of the two leaves the site and the worker out of step.
3. Supabase: every migration up to `20261207010000` is already on the database (checked 7 Dec 2026). Nothing to run.

## 4. After the deploy
- [ ] Supabase → Auth → turn off "Allow new users to sign up" (after every admin has logged in once; invites still work).
- [ ] Register the HeyGen webhook (needs the public https site): `docs/HEYGEN-NOTES.md`, "How to run once (owner): register the HeyGen webhook"; put the secret it prints into `HEYGEN_WEBHOOK_SECRET` in Vercel.
- [ ] Music: upload the real royalty-free tracks to Storage `assets/music/`.
- [ ] Admin → Settings → "Check HeyGen" shows the account (free call).
- [ ] Click through once on the live site: log in, open a client, Choose B-roll page, QA queue, client dashboard on a phone.

## 5. First paid HeyGen test (ask first: Zee's OK via Sunny)
- [ ] Likeness test for one real client (3 renders, one per engine), then "Use this engine".
- [ ] One short real video end to end. On it, confirm the things marked UNCONFIRMED in `docs/HEYGEN-NOTES.md`,
      including the real video download host (`HEYGEN_DOWNLOAD_HOSTS`; a wrong host means downloads are refused).
- [ ] Check the first real render's face position and the AI picture check (Gate 5). The free Groq vision model is weak:
      many videos will go to the QA queue for a person to look at. A paid vision model test is still open.

## Known, not blocking
- Template previews in `public/templates/` show the demo speaker's face on the public site: replace them if that person has not agreed.
- Speech-to-text sometimes mishears English words in Urdu speech; fix them in the caption-word box before approving.
- Thresholds in `lib/qa/config.ts` were never calibrated: the Calibration view needs 10 real videos first.
