-- Nullable because existing snapshots cannot prove the origin's refresh time.
begin;
alter table public.bank_monthly_snapshots add column if not exists provider_synced_at timestamptz;
alter table public.bank_family_monthly_snapshots add column if not exists provider_synced_at timestamptz;
create or replace view public.bank_all_monthly_snapshots with (security_invoker=true) as
select coalesce(p.user_id,f.user_id) as user_id, coalesce(p.month,f.month) as "month",
  coalesce(p.accounts,'[]'::jsonb)||coalesce(f.accounts,'[]'::jsonb) accounts,
  coalesce(p.transactions,'[]'::jsonb)||coalesce(f.transactions,'[]'::jsonb) transactions,
  coalesce(p.synced_at,f.synced_at) synced_at,
  p.synced_at primary_synced_at, f.synced_at family_synced_at,
  coalesce(a.active,false) family_active,
  p.provider_synced_at primary_provider_synced_at,
  f.provider_synced_at family_provider_synced_at
from public.bank_monthly_snapshots p full outer join (
  select fs.* from public.bank_family_monthly_snapshots fs join public.finance_family_bank_access fa
    on fs.user_id=fa.user_id and fa.active and fs.consent_at=fa.consent_at
) f on p.user_id=f.user_id and p.month=f.month
left join public.finance_family_bank_access a on a.user_id=coalesce(p.user_id,f.user_id);
revoke all on public.bank_all_monthly_snapshots from public,anon,authenticated;
grant select on public.bank_all_monthly_snapshots to authenticated;
commit;
