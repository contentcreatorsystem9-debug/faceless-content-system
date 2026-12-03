# Task: merge the landing site (`frontend/`) into the main app, for ONE Vercel deploy

Work in the repository root. Read `AGENTS.md` and `CLAUDE.md` first and follow them. The owner is not a coder: at the end, explain what changed in plain words.

## How it is today
- Root = the main app: Next.js 16.4 (**Cache Components on**, `proxy.ts` instead of middleware, `partialPrefetching`), React 19.3, Tailwind 4 + shadcn/ui, Supabase, Trigger.dev, Remotion.
  - Routes: `app/page.tsx` (a temporary home page), `app/login`, `app/auth`, `app/admin`, `app/dashboard`, `app/setup`, `app/api`.
- `frontend/` = the public landing site ("Twinly"): its own Next.js 15.5 project with its own `package.json`, `node_modules`, `next.config.mjs`, `postcss.config.mjs`, `tsconfig.json`, `public/`, `src/{app,components,hooks,lib}`.
  - Its pages: `/`, `about`, `ai-clone`, `ai-post-generator`, `blog`, `compare`, `contact`, `content-autopilot`, `early-access`, `pricing`, `quality-checks`, `safety`, `social-media-analytics`, `social-media-publishing`, `real-estate-agents`, `for/[field]`, `platforms/[platform]`, `privacy`, `terms`; plus `robots.ts`, `sitemap.ts`, `opengraph-image.tsx`, `error.tsx`, `not-found.tsx`.
- The root excludes it: `tsconfig.json` (`exclude`), `eslint.config.mjs` (`globalIgnores`), `app/globals.css` (`@source not "../frontend"`).
- Only `/` collides. No other route names clash.

## Goal
One Next.js app (the root one), one `package.json`, one Vercel project:
- `/` and the marketing pages = the landing site, looking exactly as it does now.
- `/login`, `/dashboard`, `/admin`, `/api`, `/auth`, `/setup` = the app, looking and behaving exactly as it does now.
- `frontend/` is deleted at the end.

## Rules
1. Work on a new branch `merge-landing`. Do not push, deploy or merge into `main` unless the owner says so.
2. Do not upgrade or downgrade the app's packages. The landing code moves to the app's versions (Next 16 / React 19.3). Add only what is really missing (check `lucide-react`, `clsx`, `tailwind-merge`, `tw-animate-css`: most are already there).
3. Read the relevant guides in `node_modules/next/dist/docs/` before writing code (route groups and multiple root layouts, Cache Components, metadata files, not-found, proxy).
4. No database changes. Do not touch `.env.local`, `supabase/`, `trigger/`, `remotion/` or HeyGen code. Never print secrets. No paid API calls (the `MOCK_*` switches stay as they are; tests must stay offline).
5. Do not change the landing site's texts, images, prices or legal pages.

## Steps
1. **Separate the two designs.** Both have their own `globals.css` with the same CSS variable names (`--background`, `--primary`, ...) but different values, different fonts (landing: Plus Jakarta Sans + Archivo Black; app: Geist) and different `<html>` setup (app: early theme script and `data-admin-theme`). Use route groups with two root layouts, e.g. `app/(site)/layout.tsx` and `app/(app)/layout.tsx`, each importing only its own CSS, so neither style leaks into the other. Move the app's pages into `(app)` and fix every import that used the old paths (tests and trigger code import from `@/app/...`). Check each Tailwind entry's `source()` / `@source` so each CSS file scans only its own files.
2. **Move the landing code**: pages into `app/(site)/`, components, hooks and lib into a namespaced place (for example `components/site/`, `lib/site/`) so nothing collides with the app's `lib/utils.ts` or `components/ui`. Move `frontend/public/{favicon.svg,images,videos}` into `public/` without overwriting app files.
3. **Home page.** `/` becomes the landing home. The current `app/page.tsx` also forwards old Supabase login links (`/?code=...` or `/?token_hash=...&type=...`) to `/auth/callback?...&next=/admin`. Keep that behaviour: move it into `proxy.ts` so the home page can stay static, and add a test for it.
4. **Cache Components.** Marketing pages must prerender. Remove Next 15 segment settings that Cache Components refuses (`dynamic`, `revalidate`, `fetchCache`), give `[field]` and `[platform]` `generateStaticParams`, and put anything that reads params, searchParams, cookies or the current time where Cache Components allows it.
5. **Links and forms.** `appLoginUrl` becomes `/login` (drop `NEXT_PUBLIC_APP_URL`). The waitlist and contact forms post to relative `/api/public/waitlist` and `/api/public/contact`. Check `lib/public-forms.ts`: same-origin requests must be accepted (browsers send `Origin` on same-origin POSTs) while other origins stay refused; keep the honeypot and flood guard. Update its tests.
6. **Site URL, SEO.** The landing and the app now share `NEXT_PUBLIC_SITE_URL`; keep it working for email links in the app. Keep per-page titles, the share image, `sitemap.xml`, and `robots.txt` (also disallow `/admin`, `/dashboard`, `/api`, `/auth`, `/setup`). Landing metadata must not replace the app's titles.
7. **Proxy.** Marketing pages are public. Check that `proxy.ts` still protects `/admin` and `/dashboard`, and add `.mp4`/image paths of the landing to the matcher exclusions if needed.
8. **Clean up.** Delete `frontend/`, remove its exclusions from `tsconfig.json`, `eslint.config.mjs`, `app/globals.css`, the `landing` entry in `.claude/launch.json`, and `LANDING_ORIGINS` from docs and `.env.example` if no longer used. Update the Status section of `CLAUDE.md`.
9. `vercel.json` has a daily cron (`/api/cron/cleanup`): keep it.

## Done means
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:bundle` all pass.
- Run the app and check at 375 px and desktop width: `/`, `/pricing`, `/early-access`, `/contact`, `/platforms/...`, `/for/...`, `/safety`, `/privacy`, `/login`, `/admin`, `/dashboard`. Landing pages look as before (compare with `frontend` running before you delete it: `npm --prefix frontend run dev -- -p 3100`); admin light/dark theme and sidebar still work; no console errors; no sideways scroll.
- The waitlist and contact forms submit successfully with the local app.
- Commit on `merge-landing` with a clear message. Report: what changed, anything not verified, and that on Vercel only ONE project is needed (Root Directory = repository root; remove or ignore the old landing project; `NEXT_PUBLIC_SITE_URL` = the real domain).
