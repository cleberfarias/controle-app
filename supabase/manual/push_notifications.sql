-- Server-only push credentials and device subscriptions. No client-side direct database access.
create table if not exists public.finance_push_vapid (
  id text primary key check (id = 'default'),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.finance_push_subscriptions (
  endpoint_hash text primary key check (length(endpoint_hash) = 64),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  show_values boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_sent_day date,
  last_test_at timestamptz,
  last_status text check (last_status in ('sending','accepted','failed','expired'))
);
create index if not exists finance_push_subscriptions_owner_idx on public.finance_push_subscriptions(user_id);
alter table public.finance_push_vapid enable row level security;
alter table public.finance_push_vapid force row level security;
alter table public.finance_push_subscriptions enable row level security;
alter table public.finance_push_subscriptions force row level security;
revoke all on public.finance_push_vapid, public.finance_push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.finance_push_vapid, public.finance_push_subscriptions to service_role;
