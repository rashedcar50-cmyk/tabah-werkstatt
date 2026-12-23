-- Maxi's diagnosis notes belong to the repair order and appear on every device (owner 23.12.2026). One new column,
-- no change to existing rows. The policies of public.repairs apply unchanged.
begin;
alter table public.repairs add column maxi_diagnosen jsonb not null default '[]'::jsonb
  constraint repairs_maxi_diagnosen_check
  check (jsonb_typeof(maxi_diagnosen) = 'array' and pg_column_size(maxi_diagnosen) <= 200000);
commit;
