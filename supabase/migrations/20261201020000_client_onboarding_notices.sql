-- Client onboarding, profile approval and notification emails (1 Dec 2026, owner request).
--
-- 1. brands: where the client is in onboarding (all four are read-only for the client):
--    client_form_requested_at  the admin asked the client to fill the brand form themselves;
--    client_form_submitted_at  the client sent the form;
--    profile_sent_at           the admin sent the brand profile to the client for approval;
--    profile_approved_at       the client approved that profile (cleared when a new one is sent).
--    Customers may SELECT these (column grants, like 20261130010000); writes stay server only.
-- 2. customer_submit_feedback also takes 'profile_approved' (only after the profile was sent):
--    stamps brands.profile_approved_at and records a resolved client_feedback row.
-- 3. email_outbox kinds: 'client_notice' (emails to the client: profile/plan/scripts/video
--    ready) and 'admin_notice' (emails to the team: form sent, clip uploaded, approvals).
--
-- Re-runnable.

alter table public.brands add column if not exists client_form_requested_at timestamptz;
alter table public.brands add column if not exists client_form_submitted_at timestamptz;
alter table public.brands add column if not exists profile_sent_at timestamptz;
alter table public.brands add column if not exists profile_approved_at timestamptz;
grant select (client_form_requested_at, client_form_submitted_at, profile_sent_at, profile_approved_at)
  on public.brands to authenticated;

alter table public.client_feedback drop constraint if exists client_feedback_kind_check;
alter table public.client_feedback add constraint client_feedback_kind_check
  check (kind in ('plan_approved', 'plan_change', 'script_approved', 'script_change', 'profile_change', 'profile_approved', 'video_redo'));

alter table public.email_outbox drop constraint if exists email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('consent_link', 'reshoot_tips', 'spend_cap_alert', 'client_request', 'client_notice', 'admin_notice'));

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
      ('plan_approved', 'plan_change', 'script_approved', 'script_change', 'profile_change', 'profile_approved') then
    return jsonb_build_object('outcome', 'bad_input');
  end if;
  if not exists (select 1 from public.brands b where b.id = p_brand_id and b.owner_id = v_user) then
    return jsonb_build_object('outcome', 'not_allowed');
  end if;
  if p_kind in ('plan_change', 'script_change', 'profile_change') and v_message is null then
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

  -- Profile approval: only a profile the team has sent (and not approved yet).
  if p_kind = 'profile_approved' then
    if not exists (
      select 1 from public.brands b
      where b.id = p_brand_id and b.profile_sent_at is not null and b.profile_approved_at is null
    ) then
      return jsonb_build_object('outcome', 'not_allowed');
    end if;
    update public.brands set profile_approved_at = now() where id = p_brand_id;
  end if;

  -- Approvals are a record only (nothing for the team to do); requests stay open until resolved.
  insert into public.client_feedback (brand_id, post_id, script_id, customer_id, kind, message, status)
  values (
    p_brand_id, p_post_id, p_script_id, v_user, p_kind, v_message,
    case when p_kind in ('plan_approved', 'script_approved', 'profile_approved') then 'resolved' else 'open' end
  );
  return jsonb_build_object('outcome', 'saved');
end;
$$;

revoke execute on function public.customer_submit_feedback(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.customer_submit_feedback(uuid, uuid, uuid, text, text) to authenticated, service_role;
