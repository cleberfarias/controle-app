-- Bind the consent to the exact verified Passport item. No existing consent is modified by the schema migration.
alter table public.finance_family_bank_access add column if not exists provider_item_id uuid;
comment on column public.finance_family_bank_access.provider_item_id is 'Exact Passport API item selected by the verified account holder and bound to this consent. Null or mismatch blocks backend collection. Client cannot grant or change this binding.';
