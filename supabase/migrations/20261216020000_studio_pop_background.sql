-- Studio Pop backgrounds (owner, 16 Dec 2026). Re-runnable.
--
-- brands.video_background: what stands behind the cut-out speaker on the Studio Pop template
-- (lib/studio-background.ts): {"kind": "studio|solid|gradient|moving|pattern|blur|room|photo",
-- "colour": "#RRGGBB" or null, "pattern": "dots|grid|lines", "photo": "backgrounds/<brand>/<id>.jpg"
-- or null}. null = the soft grey studio. New videos read it when their edit is planned, like
-- video_colour. Customers may READ it (their own brands); every write goes through server code
-- after a permission check (client: own brand only; admin: requireAdmin). The photo itself sits
-- in the PRIVATE videos bucket; only the server reads it.

alter table public.brands add column if not exists video_background jsonb;

alter table public.brands drop constraint if exists brands_video_background_check;
alter table public.brands add constraint brands_video_background_check
  check (video_background is null or (jsonb_typeof(video_background) = 'object' and video_background ? 'kind'));

grant select (video_background) on table public.brands to authenticated;

-- The private videos bucket also takes:
--   video/webm  : the Studio Pop twin without a background (HeyGen output_format "webm", saved as
--                 raw/<brand>/<video>.webm by lib/render.ts). Without it the transparent render is
--                 refused when it is saved (checked on the live bucket 16 Dec 2026).
--   image/jpeg, image/png, image/webp : the background photos (backgrounds/<brand>/<id>.<ext>).
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct t order by t)
  from unnest(coalesce(allowed_mime_types, array[]::text[]) || array['video/webm', 'image/jpeg', 'image/png', 'image/webp']) as t
)
where id = 'videos' and allowed_mime_types is not null;
