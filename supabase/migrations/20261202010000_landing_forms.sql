-- Landing site forms (2 Dec 2026): the waitlist and the contact form on the public site (frontend/)
-- post to /api/public/waitlist and /api/public/contact, which save here with the secret key.
-- Server only: RLS on, no policies, no grants to anon or authenticated. Re-runnable.

create table if not exists public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source text check (source is null or length(source) <= 200),
  created_at timestamptz not null default now(),
  constraint waitlist_signups_email_key unique (email)
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  email text not null check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  message text not null check (length(message) between 1 and 5000),
  source text check (source is null or length(source) <= 200),
  status text not null default 'new' check (status in ('new', 'answered')),
  created_at timestamptz not null default now()
);

create index if not exists waitlist_signups_created_idx on public.waitlist_signups (created_at desc);
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);

alter table public.waitlist_signups enable row level security;
alter table public.contact_messages enable row level security;
revoke all on table public.waitlist_signups from public, anon, authenticated;
revoke all on table public.contact_messages from public, anon, authenticated;
grant all on table public.waitlist_signups to service_role;
grant all on table public.contact_messages to service_role;

comment on table public.waitlist_signups is 'Emails from the public waitlist form. Server only.';
comment on table public.contact_messages is 'Messages from the public contact form. Server only.';
