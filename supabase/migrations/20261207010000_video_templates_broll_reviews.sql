-- Video templates + "Choose B-roll" (owner, 7 Dec 2026). Re-runnable.
--
-- 1. brands.video_template: the look the client picked (lib/templates.ts, 9 templates).
--    null = the old style-kit look (lib/style-kits.ts), so brands that never picked stay exactly
--    as they are. Customers may READ it (their own brands, like the other customer columns of
--    20261130010000); every write goes through server code after a permission check
--    (client: own brand only; admin: requireAdmin).
--
-- 2. broll_reviews: one row per video made on a template. After the audio check passes, the
--    stock search saves the parts of the video and the clips and photos offered for each part;
--    an admin chooses one per part (or none) on Admin → Choose B-roll, then the edit starts with
--    those choices. Server only (RLS on, no policies, no anon/authenticated grants).

-- 1. brands.video_template --------------------------------------------------------------------
alter table public.brands add column if not exists video_template text;

alter table public.brands drop constraint if exists brands_video_template_check;
alter table public.brands add constraint brands_video_template_check
  check (
    video_template is null or video_template in (
      'neon_documentary', 'bold_pop', 'clean_minimal', 'corporate_pro', 'luxury_gold',
      'breaking_news', 'notebook', 'split_story', 'podcast_clip'
    )
  );

grant select (video_template) on table public.brands to authenticated;

-- 2. broll_reviews ----------------------------------------------------------------------------
create table if not exists public.broll_reviews (
  video_id uuid primary key references public.videos (id) on delete cascade,
  brand_id uuid not null references public.brands (id) on delete cascade,
  template text not null,
  -- waiting = an admin must choose; chosen = the edit was started with `choices`.
  status text not null default 'waiting' check (status in ('waiting', 'chosen')),
  -- The parts of the video, each with its line, search words and the offered clips/photos.
  scenes jsonb not null default '[]'::jsonb,
  -- Part number → the chosen offer (or null = none, a design instead).
  choices jsonb not null default '{}'::jsonb,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.broll_reviews is 'Choose B-roll: stock offers per part and the admin''s choice. Server only (RLS on, no policies).';
create index if not exists broll_reviews_status_idx on public.broll_reviews (status, created_at);

alter table public.broll_reviews enable row level security;
revoke all on table public.broll_reviews from public, anon, authenticated;
grant select, insert, update, delete on table public.broll_reviews to service_role;
