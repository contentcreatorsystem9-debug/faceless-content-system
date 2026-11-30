-- Audit fix (problem 9): customers could SELECT every column of their own
-- brands, posts, scripts, consents and avatars rows straight from the
-- Supabase API, including internal team data (admin notes, clip check
-- errors, IP address, user agent, HeyGen ids, QA status, edit plans,
-- internal status reasons).
--
-- Now, the same way videos was fixed in 20261122100000 (Postgres column
-- privileges): authenticated loses the table-wide SELECT and gets SELECT on
-- the customer-safe columns listed below only. Row Level Security (own rows
-- only) is unchanged. Any NEW column on these tables is server only until a
-- migration grants it. anon still gets nothing. service_role keeps everything.
-- Customer screens must select these columns by name; `select *` is refused.
--
-- Re-runnable: revoke/grant are safe to repeat.

-- brands. Server only: engine, words_per_second, is_managed, paused.
revoke select on public.brands from authenticated;
grant select (
  id, owner_id, name, niche, audience, offers, tone, sound_answers, samples, banned_words,
  language, pillars, posting_days, posts_per_week, audience_countries, posting_times_override,
  autopilot_level, profile_md, current_version, contact_email, created_at
) on public.brands to authenticated;

-- posts. Server only: status_reason (internal wording for the team).
revoke select on public.posts from authenticated;
grant select (
  id, brand_id, scheduled_for, pillar, title, hook, format, status, created_at
) on public.posts to authenticated;

-- scripts. Server only: spoken_text (pronunciation respellings), est_seconds,
-- broll_keywords, edit_plan, qa_status.
revoke select on public.scripts from authenticated;
grant select (
  id, post_id, version, display_text, hook, body, cta, captions, hashtags, approved_at, created_at
) on public.scripts to authenticated;

-- consents. Server only: clip_path, clip_checks, clip_check_error, admin_note,
-- ip, user_agent.
revoke select on public.consents from authenticated;
grant select (
  id, brand_id, person_legal_name, checkbox_at, words, words_expire_at, admin_status,
  heygen_consent_status, heygen_consent_url, clip_check_status, created_at
) on public.consents to authenticated;

-- avatars (the twin). Server only: every HeyGen id, voice, engines,
-- likeness test, error and claim column.
revoke select on public.avatars from authenticated;
grant select (id, brand_id, status, created_at) on public.avatars to authenticated;
