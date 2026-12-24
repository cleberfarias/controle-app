-- Applied to the production Supabase project. Service-role-only cooldown claim.
create table public.finance_bank_refresh_claims (
 user_id uuid primary key references public.finance_owner_access(user_id) on delete cascade,
 last_request_at timestamptz not null,
 request_day date not null,
 requests_today integer not null check (requests_today between 1 and 4)
);
alter table public.finance_bank_refresh_claims enable row level security;
revoke all on table public.finance_bank_refresh_claims from public, anon, authenticated;
grant select, insert, update on table public.finance_bank_refresh_claims to service_role;
create function public.claim_finance_bank_refresh(p_user_id uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare requested boolean; current_day date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not exists(select 1 from public.finance_owner_access where user_id=p_user_id) then return false; end if;
  insert into public.finance_bank_refresh_claims as c(user_id,last_request_at,request_day,requests_today)
  values (p_user_id,now(),current_day,1)
  on conflict (user_id) do update set last_request_at=now(),request_day=current_day,
  requests_today=case when c.request_day=current_day then c.requests_today+1 else 1 end
  where c.last_request_at<=now()-interval '30 minutes' and (c.request_day<>current_day or c.requests_today<4)
  returning true into requested;
  return coalesce(requested,false);
end; $$;
revoke all on function public.claim_finance_bank_refresh(uuid) from public, anon, authenticated;
grant execute on function public.claim_finance_bank_refresh(uuid) to service_role;
