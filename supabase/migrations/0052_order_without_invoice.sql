-- Why a delivered order has no invoice (warranty, goodwill, collective, later) was known to one device only. It belongs to
-- the account like the rest of the order. earlier: billed in the program that the workshop used before (import).
begin;
alter table public.repairs add column if not exists no_invoice_reason text;
alter table public.repairs add constraint repairs_no_invoice_reason_check
  check (no_invoice_reason in ('warranty', 'goodwill', 'collective', 'later', 'earlier'));
commit;
