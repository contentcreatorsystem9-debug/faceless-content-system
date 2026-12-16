-- Studio Pop template (owner, 16 Dec 2026). Re-runnable.
--
-- brands.video_template may now also be 'studio_pop' (lib/templates.ts TEMPLATE_IDS). Same rule as
-- 20261207010000: null = the old style-kit look; customers may READ it; every write goes through
-- server code after a permission check. Only the check constraint changes.

alter table public.brands drop constraint if exists brands_video_template_check;
alter table public.brands add constraint brands_video_template_check
  check (
    video_template is null or video_template in (
      'neon_documentary', 'bold_pop', 'clean_minimal', 'corporate_pro', 'luxury_gold',
      'breaking_news', 'notebook', 'split_story', 'podcast_clip', 'studio_pop'
    )
  );
