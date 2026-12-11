-- Brand colour for the video templates (owner, 11 Dec 2026). Re-runnable.
--
-- brands.video_colour: the colour the client or the team picked (#RRGGBB), drawn in place of the
-- template's accent colour (lib/templates.ts withColour). null = the template's own colours.
-- New videos read it when their edit is planned, so a change is used from the next video on.
-- Customers may READ it (their own brands, like video_template); every write goes through server
-- code after a permission check (client: own brand only; admin: requireAdmin).

alter table public.brands add column if not exists video_colour text;

alter table public.brands drop constraint if exists brands_video_colour_check;
alter table public.brands add constraint brands_video_colour_check
  check (video_colour is null or video_colour ~ '^#[0-9A-Fa-f]{6}$');

grant select (video_colour) on table public.brands to authenticated;
