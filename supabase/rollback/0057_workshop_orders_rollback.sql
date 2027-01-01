-- Takes 0057 and 0058 back. Refuses when an order or a payment exists: those are business records.
begin;
do $$ begin
  if exists (select from public.tt_orders) or exists (select from public.tt_payments) then
    raise exception 'orders or payments exist: not removed';
  end if;
end $$;
drop function if exists public.tt_owner_key_set(text);
drop function public.tt_my_account(text), public.tt_my_orders(text, integer), public.tt_order_basis(text, bigint, text),
  public.tt_order_place(text, text), public.tt_owner_accounts(),
  public.tt_owner_account_set(text, integer, numeric, boolean, jsonb), public.tt_owner_orders(integer, text),
  public.tt_owner_order_set(uuid, text, text), public.tt_owner_line_set(bigint, text, text, text, numeric),
  public.tt_owner_payment(text, uuid, numeric, text, date, text);
drop function private.tt_order_json(uuid, boolean), private.tt_signed(text, bigint, text), private.tt_owner(),
  private.tt_member(text), private.tt_stop(text), private.tt_balance(text), private.tt_today();
drop table public.tt_line_sources, public.tt_order_lines, public.tt_orders, public.tt_payments, public.tt_accounts;
drop sequence public.tt_order_no;
drop table private.tt_order_secret;
commit;
