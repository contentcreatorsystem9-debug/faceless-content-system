-- Admin → client → Requests tab (1 Dec 2026, owner): after the team resolves a client's request
-- it presses "Email client" once. notified_at records when the client was told, so the button is
-- used once per request. Re-runnable. client_feedback stays server only (no customer grant).

alter table public.client_feedback add column if not exists notified_at timestamptz;

comment on column public.client_feedback.notified_at is 'When the client was emailed that this request is done (server only).';
