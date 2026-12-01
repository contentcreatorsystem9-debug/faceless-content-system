-- Style kits (lib/style-kits.ts): how a client's videos look. Each client starts
-- with the kit of their niche; an admin may pick another one (Admin → client →
-- "Video style"). null = use the niche's kit.
--
-- Server only: authenticated has column-level SELECT on brands (20261130010000)
-- and this new column is not granted, so customers cannot read or write it.
-- Re-runnable.

alter table public.brands add column if not exists style_kit text;

alter table public.brands drop constraint if exists brands_style_kit_check;
alter table public.brands add constraint brands_style_kit_check
  check (style_kit is null or style_kit in ('professional', 'trust', 'energetic', 'premium'));
