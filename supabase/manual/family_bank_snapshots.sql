-- No consent row is inserted by this migration. The second integration remains disabled.
begin;
create table if not exists public.finance_family_bank_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default false,
  scope text not null check (scope in ('credit','all')),
  consent_at timestamptz not null,
  consent_note text not null
);
create table if not exists public.bank_family_monthly_snapshots (
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  accounts jsonb not null default '[]'::jsonb check (jsonb_typeof(accounts)='array'),
  transactions jsonb not null check (jsonb_typeof(transactions)='array'),
  synced_at timestamptz not null,
  consent_at timestamptz not null,
  primary key(user_id, month)
);
alter table public.finance_family_bank_access enable row level security;
alter table public.finance_family_bank_access force row level security;
alter table public.bank_family_monthly_snapshots enable row level security;
alter table public.bank_family_monthly_snapshots force row level security;
revoke all on public.finance_family_bank_access, public.bank_family_monthly_snapshots from public,anon,authenticated;
grant select on public.finance_family_bank_access, public.bank_family_monthly_snapshots to authenticated;
grant update(active) on public.finance_family_bank_access to authenticated;
grant select,insert,update,delete on public.finance_family_bank_access,public.bank_family_monthly_snapshots to service_role;
create policy family_access_owner_select on public.finance_family_bank_access for select to authenticated
  using ((select auth.uid())=user_id and exists (select 1 from public.finance_owner_access a where a.user_id=(select auth.uid())));
-- Owner can withdraw sharing, never grant consent or reactivate by client request.
create policy family_access_owner_disable on public.finance_family_bank_access for update to authenticated
  using ((select auth.uid())=user_id and active and exists (select 1 from public.finance_owner_access a where a.user_id=(select auth.uid())))
  with check ((select auth.uid())=user_id and not active and exists (select 1 from public.finance_owner_access a where a.user_id=(select auth.uid())));
create policy family_snapshot_owner_select on public.bank_family_monthly_snapshots for select to authenticated
  using ((select auth.uid())=user_id and exists (select 1 from public.finance_owner_access a where a.user_id=(select auth.uid()))
    and exists (select 1 from public.finance_family_bank_access f where f.user_id=(select auth.uid()) and f.active and f.consent_at=bank_family_monthly_snapshots.consent_at));
-- Invoker's RLS applies to each underlying table; inactive family data is never visible.
create or replace view public.bank_all_monthly_snapshots with (security_invoker=true) as
select coalesce(p.user_id,f.user_id) as user_id, coalesce(p.month,f.month) as "month",
  coalesce(p.accounts,'[]'::jsonb)||coalesce(f.accounts,'[]'::jsonb) accounts,
  coalesce(p.transactions,'[]'::jsonb)||coalesce(f.transactions,'[]'::jsonb) transactions,
  coalesce(p.synced_at,f.synced_at) synced_at,
  p.synced_at primary_synced_at, f.synced_at family_synced_at,
  coalesce(a.active,false) family_active
from public.bank_monthly_snapshots p full outer join (
  select fs.* from public.bank_family_monthly_snapshots fs join public.finance_family_bank_access fa
    on fs.user_id=fa.user_id and fa.active and fs.consent_at=fa.consent_at
) f on p.user_id=f.user_id and p.month=f.month
left join public.finance_family_bank_access a on a.user_id=coalesce(p.user_id,f.user_id);
revoke all on public.bank_all_monthly_snapshots from public,anon,authenticated;
grant select on public.bank_all_monthly_snapshots to authenticated;
commit;
