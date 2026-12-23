-- Already applied in this production project by the owner-only migration.
-- For a fresh environment, create finance_owner_access and first verify owner identity.
-- This table is separate from finance_data. No changes to legacy records/policies.
begin;
create table if not exists public.bank_monthly_snapshots (
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  accounts jsonb not null default '[]'::jsonb check(jsonb_typeof(accounts)='array'),
  transactions jsonb not null check (jsonb_typeof(transactions)='array'),
  synced_at timestamptz not null,
  primary key (user_id, month)
);
alter table public.bank_monthly_snapshots enable row level security;
alter table public.bank_monthly_snapshots force row level security;
revoke all on public.bank_monthly_snapshots from public, anon, authenticated;
grant select on public.bank_monthly_snapshots to authenticated;
grant select, insert, update on public.bank_monthly_snapshots to service_role;
create policy bank_snapshot_owner_select on public.bank_monthly_snapshots for select to authenticated using ((select auth.uid()) = user_id and exists (select 1 from public.finance_owner_access a where a.user_id=(select auth.uid())));
commit;
