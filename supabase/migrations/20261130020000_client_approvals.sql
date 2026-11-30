-- Audit fixes 27-30: client approvals that really change something, a
-- resolvable client request inbox, and redo requests the team can see.
--
-- 27. posts.plan_approved_at: "Approve plan" stamps every upcoming planned
--     post of the brand; "Suggest a change" on a post clears that post's stamp.
-- 28. client_feedback.resolved_at / resolved_by: the team marks a request done
--     (server code with the secret key; customers still cannot write).
-- 29. videos.customer_approved_at: set when the client presses Approve. The
--     client portal and the Library use it ("Approved" / download).
-- 30. A Redo also creates an open client_feedback row (kind video_redo) so it
--     shows in the admin inbox; the server action emails the admins
--     (email_outbox kind client_request).
--
-- Re-runnable: IF NOT EXISTS / DROP ... IF EXISTS / CREATE OR REPLACE.

-- 27
alter table public.posts add column if not exists plan_approved_at timestamptz;
grant select (plan_approved_at) on public.posts to authenticated;

-- 29
alter table public.videos add column if not exists customer_approved_at timestamptz;
grant select (customer_approved_at) on public.videos to authenticated;

-- 28 + 30
alter table public.client_feedback add column if not exists resolved_at timestamptz;
alter table public.client_feedback add column if not exists resolved_by text;
alter table public.client_feedback drop constraint if exists client_feedback_kind_check;
alter table public.client_feedback add constraint client_feedback_kind_check
  check (kind in ('plan_approved', 'plan_change', 'script_approved', 'script_change', 'profile_change', 'video_redo'));
create index if not exists client_feedback_open_all_idx on public.client_feedback (status, created_at desc);

-- 30: admin alert emails about client requests.
alter table public.email_outbox drop constraint if exists email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('consent_link', 'reshoot_tips', 'spend_cap_alert', 'client_request'));

-- 29 + 30: the customer's video decision.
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
  if p_video_id is null or p_decision is null or p_decision not in ('approve', 'redo', 'skip') then
    return jsonb_build_object('outcome', 'bad_input');
  end if;
  if p_decision = 'redo' and (v_reason is null or v_reason not in
      ('wrong_words', 'does_not_look_like_me', 'wrong_topic', 'captions', 'music', 'other')) then
    return jsonb_build_object('outcome', 'bad_input');
  end if;
  if p_decision <> 'redo' and v_reason is not null then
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
  values (v_video.id, v_video.post_id, v_user, p_decision, v_reason, v_note);

  if p_decision = 'approve' then
    update public.videos set customer_approved_at = now() where id = v_video.id;
    insert into public.qa_reports (video_id, script_id, gate, passed, issues)
    values (v_video.id, v_video.script_id, 'customer', true, '[]'::jsonb);
    return jsonb_build_object('outcome', 'approved');
  end if;

  if p_decision = 'skip' then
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
  end if;

  update public.videos
  set status = 'failed', counts_toward_plan = false,
      error = 'Customer requested a new version (' || v_reason || ').'
  where id = v_video.id;
  update public.posts
  set status = 'approved', status_reason = 'We''re preparing another version.'
  where id = v_video.post_id;
  insert into public.qa_reports (video_id, script_id, gate, passed, issues)
  values (
    v_video.id,
    v_video.script_id,
    'customer',
    false,
    jsonb_build_array(jsonb_build_object('code', 'customer_redo_' || v_reason, 'detail', coalesce(v_note, v_reason)))
  );
  -- 30: the redo lands in the team's request inbox.
  insert into public.client_feedback (brand_id, post_id, script_id, customer_id, kind, message)
  values (
    v_video.brand_id,
    v_video.post_id,
    v_video.script_id,
    v_user,
    'video_redo',
    'Redo requested (' || v_reason || ')' || coalesce(': ' || v_note, '')
  );
  return jsonb_build_object('outcome', 'redo_requested');
end;
$$;

revoke execute on function public.customer_review_video(uuid, text, text, text) from public, anon;
grant execute on function public.customer_review_video(uuid, text, text, text) to authenticated, service_role;

-- 27: plan approval stamps the upcoming planned posts; a change request clears one post.
create or replace function public.customer_submit_feedback(
  p_brand_id uuid,
  p_post_id uuid default null,
  p_script_id uuid default null,
  p_kind text default null,
  p_message text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_message text := nullif(left(btrim(coalesce(p_message, '')), 1000), '');
  v_post public.posts%rowtype;
  v_script public.scripts%rowtype;
begin
  if v_user is null then
    return jsonb_build_object('outcome', 'not_authenticated');
  end if;
  if p_brand_id is null or p_kind is null or p_kind not in
      ('plan_approved', 'plan_change', 'script_approved', 'script_change', 'profile_change') then
    return jsonb_build_object('outcome', 'bad_input');
  end if;
  if not exists (select 1 from public.brands b where b.id = p_brand_id and b.owner_id = v_user) then
    return jsonb_build_object('outcome', 'not_allowed');
  end if;
  if p_kind in ('plan_change', 'script_change') and v_message is null then
    return jsonb_build_object('outcome', 'message_required');
  end if;

  if p_post_id is not null then
    select * into v_post from public.posts where id = p_post_id and brand_id = p_brand_id;
    if not found then
      return jsonb_build_object('outcome', 'not_allowed');
    end if;
  end if;

  if p_script_id is not null then
    select s.* into v_script
    from public.scripts s
    join public.posts p on p.id = s.post_id
    where s.id = p_script_id and p.brand_id = p_brand_id;
    if not found then
      return jsonb_build_object('outcome', 'not_allowed');
    end if;
  end if;

  if p_kind in ('plan_change', 'script_change', 'script_approved') and p_post_id is null then
    return jsonb_build_object('outcome', 'bad_input');
  end if;
  if p_kind in ('script_change', 'script_approved') and (p_script_id is null or v_script.post_id is distinct from p_post_id) then
    return jsonb_build_object('outcome', 'bad_input');
  end if;

  if p_kind = 'script_approved' then
    if p_post_id is null or p_script_id is null or v_post.status is distinct from 'script_review'
       or exists (select 1 from public.scripts newer where newer.post_id = v_script.post_id and newer.version > v_script.version) then
      return jsonb_build_object('outcome', 'not_allowed');
    end if;
    if v_script.qa_status is distinct from 'passed' then
      return jsonb_build_object('outcome', 'not_allowed');
    end if;
    update public.posts set status = 'approved', status_reason = null where id = v_post.id;
    update public.scripts set approved_at = coalesce(approved_at, now()) where id = v_script.id;
  end if;

  if p_kind = 'plan_approved' then
    update public.posts
    set plan_approved_at = now()
    where brand_id = p_brand_id
      and status in ('planned', 'scripting', 'script_review')
      and scheduled_for >= now() - interval '1 day';
  end if;

  if p_kind = 'plan_change' then
    update public.posts set plan_approved_at = null where id = v_post.id;
  end if;

  -- Approvals are a record only (nothing for the team to do); requests stay open until resolved.
  insert into public.client_feedback (brand_id, post_id, script_id, customer_id, kind, message, status)
  values (
    p_brand_id, p_post_id, p_script_id, v_user, p_kind, v_message,
    case when p_kind in ('plan_approved', 'script_approved') then 'resolved' else 'open' end
  );
  return jsonb_build_object('outcome', 'saved');
end;
$$;

revoke execute on function public.customer_submit_feedback(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.customer_submit_feedback(uuid, uuid, uuid, text, text) to authenticated, service_role;
