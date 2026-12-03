-- "Suggest changes" instead of Redo (owner, 4 Dec 2026). The client has already got a video whose
-- HeyGen clip was checked, so what they want changed is almost always the EDIT. The SAME video goes
-- back to the QA queue (team_review), the team re-edits it for free and approves it again, and the
-- client reviews it once more. No new render, no second count: the post keeps its one video.
--
-- - client_feedback takes kind 'video_changes' (open until the team approves the updated video).
-- - customer_request_video_changes: the client's own, finished, not yet decided video only; at most
--   2 rounds per post (lib/video-changes.ts MAX_CHANGE_ROUNDS holds the same number). It writes no
--   customer_reviews row, so the updated video can be reviewed.
--
-- Re-runnable.

alter table public.client_feedback drop constraint if exists client_feedback_kind_check;
alter table public.client_feedback add constraint client_feedback_kind_check
  check (kind in ('plan_approved', 'plan_change', 'script_approved', 'script_change', 'profile_change', 'profile_approved', 'video_redo', 'video_changes'));

create or replace function public.customer_request_video_changes(
  p_video_id uuid,
  p_reason text,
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
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if v_user is null then
    return jsonb_build_object('outcome', 'not_authenticated');
  end if;
  if p_video_id is null or p_reason is null or p_reason not in ('captions', 'music', 'clips', 'other')
     or (p_reason = 'other' and (v_note is null or length(v_note) < 3)) then
    return jsonb_build_object('outcome', 'bad_input');
  end if;

  perform pg_advisory_xact_lock(hashtext('customer_video_review'), hashtext(p_video_id::text));

  select * into v_video from public.videos where id = p_video_id for update;
  if not found or v_video.kind is distinct from 'post' or v_video.status is distinct from 'ready'
     or v_video.final_path is null or v_video.post_id is null or v_video.customer_approved_at is not null
     or not exists (select 1 from public.brands b where b.id = v_video.brand_id and b.owner_id = v_user)
     or exists (select 1 from public.customer_reviews r where r.video_id = v_video.id) then
    return jsonb_build_object('outcome', 'not_allowed');
  end if;

  if (select count(*) from public.client_feedback f where f.post_id = v_video.post_id and f.kind = 'video_changes') >= 2 then
    return jsonb_build_object('outcome', 'limit');
  end if;

  update public.videos set status = 'team_review' where id = v_video.id;
  update public.posts set status = 'team_review', status_reason = 'The client asked for changes.' where id = v_video.post_id;
  insert into public.client_feedback (brand_id, post_id, script_id, customer_id, kind, message)
  values (v_video.brand_id, v_video.post_id, v_video.script_id, v_user, 'video_changes',
          'Changes requested (' || p_reason || ')' || coalesce(': ' || v_note, ''));
  insert into public.qa_reports (video_id, script_id, gate, passed, issues)
  values (v_video.id, v_video.script_id, 'customer', false,
          jsonb_build_array(jsonb_build_object('code', 'customer_changes_' || p_reason, 'detail', coalesce(v_note, p_reason))));
  return jsonb_build_object('outcome', 'changes_requested');
end;
$$;

revoke execute on function public.customer_request_video_changes(uuid, text, text) from public, anon;
grant execute on function public.customer_request_video_changes(uuid, text, text) to authenticated, service_role;
