-- Close the old "Redo" path (audit 5 Dec 2026). The client app replaced Redo with "Suggest changes"
-- (20261204010000: same video back to the team, at most 2 rounds, no new HeyGen render). But
-- customer_review_video still took 'redo', and a signed-in client could call it straight from the
-- Supabase API: every redo failed the video and sent the post back to 'approved', ready for another
-- PAID HeyGen render, with no round limit.
--
-- Now the function takes only 'approve' and 'skip' (what the app sends); 'redo' answers bad_input and
-- changes nothing. Everything else is the same as 20261130020000. Old 'video_redo' requests already
-- in client_feedback stay as they are (the kind is still allowed, the Requests tab still shows them).
--
-- Re-runnable.

create or replace function public.customer_review_video(
  p_video_id uuid,
  p_decision text,
  p_reason text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_video public.videos%rowtype;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 80), '');
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if v_user is null then
    return jsonb_build_object('outcome', 'not_authenticated');
  end if;
  -- 'redo' is gone: changes go through customer_request_video_changes (2 rounds, no new render).
  if p_video_id is null or p_decision is null or p_decision not in ('approve', 'skip') then
    return jsonb_build_object('outcome', 'bad_input');
  end if;
  if v_reason is not null then
    return jsonb_build_object('outcome', 'bad_input');
  end if;

  perform pg_advisory_xact_lock(hashtext('customer_video_review'), hashtext(p_video_id::text));

  select * into v_video
  from public.videos
  where id = p_video_id
  for update;

  if not found or v_video.kind is distinct from 'post' or v_video.status is distinct from 'ready'
     or v_video.final_path is null
     or not exists (
       select 1 from public.brands b
       where b.id = v_video.brand_id and b.owner_id = v_user
     ) then
    return jsonb_build_object('outcome', 'not_allowed');
  end if;

  if exists (select 1 from public.customer_reviews where video_id = v_video.id) then
    return jsonb_build_object('outcome', 'already_reviewed');
  end if;

  insert into public.customer_reviews (video_id, post_id, customer_id, decision, reason, note)
  values (v_video.id, v_video.post_id, v_user, p_decision, null, v_note);

  if p_decision = 'approve' then
    update public.videos set customer_approved_at = now() where id = v_video.id;
    insert into public.qa_reports (video_id, script_id, gate, passed, issues)
    values (v_video.id, v_video.script_id, 'customer', true, '[]'::jsonb);
    return jsonb_build_object('outcome', 'approved');
  end if;

  -- p_decision = 'skip'
  update public.videos
  set status = 'skipped', counts_toward_plan = false
  where id = v_video.id;
  update public.posts
  set status = 'skipped', status_reason = null
  where id = v_video.post_id;
  insert into public.qa_reports (video_id, script_id, gate, passed, issues)
  values (
    v_video.id,
    v_video.script_id,
    'customer',
    true,
    jsonb_build_array(jsonb_build_object('code', 'customer_skipped', 'detail', 'Customer skipped this video.'))
  );
  return jsonb_build_object('outcome', 'skipped');
end;
$$;

revoke execute on function public.customer_review_video(uuid, text, text, text) from public, anon;
grant execute on function public.customer_review_video(uuid, text, text, text) to authenticated, service_role;
