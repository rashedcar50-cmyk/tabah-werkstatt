-- Workshop orders, before the first order exists (owner 01.01.2027):
--  1. Prices of the lines are net, the VAT is worked out on the sum per tax rate, exactly like the invoices of the
--     program (computeInvoiceTotals): order and invoice then agree to the cent. With an order already stored the new column without a default stops the file.
--  2. tt_owner_key_set: the Teiltool server stores its signing key with the session of the platform owner (page
--     "Werkstatt-Bestellungen"). The key goes from server to database; no person and no browser sees it.
-- Requires 0057.
begin;
alter table public.tt_order_lines drop column line_gross;
alter table public.tt_order_lines rename column unit_gross to unit_net;
alter table public.tt_order_lines add column line_net numeric(10,2) generated always as (qty * unit_net) stored;
alter table public.tt_orders add column total_net numeric(10,2) not null check (total_net > 0 and total_net <= total);

create or replace function private.tt_order_json(p_order uuid, p_owner boolean) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object('id', o.id, 'nummer', 'W-' || o.no, 'datum', o.placed_at, 'lieferung', o.delivery,
      'notiz', o.note, 'betrag', o.total, 'netto', o.total_net, 'faellig', o.due_on, 'status', o.status, 'rechnung', o.invoice_no)
    || case when p_owner then jsonb_build_object('werkstatt', o.company_id, 'adresse', o.address) else '{}'::jsonb end
    || jsonb_build_object('positionen', (
      select jsonb_agg(jsonb_build_object('pos', l.pos, 'art', l.kind, 'sku', l.sku, 'titel', l.title, 'marke', l.brand,
            'menge', l.qty, 'preis', l.unit_net, 'summe', l.line_net, 'steuer', l.tax_rate)
          || case when p_owner then jsonb_build_object('zeile', l.id, 'variante', l.variant, 'lieferant', s.supplier,
            'lieferant_nr', s.supplier_sku, 'ek_netto', s.cost_net, 'stand', s.state, 'lieferant_bestellung', s.supplier_order)
            else '{}'::jsonb end order by l.pos)
        from public.tt_order_lines l left join public.tt_line_sources s on s.line_id = l.id where l.order_id = o.id))
    from public.tt_orders o where o.id = p_order
$$;

-- As in 0057; "preis" is now the net price of one piece.
create or replace function public.tt_order_place(p_body text, p_sig text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  j jsonb; who uuid; cid text; a public.tt_accounts; o public.tt_orders; b record; why text; n integer;
  item jsonb; i integer := 0; sum_net numeric := 0; sum_gross numeric := 0; line bigint;
begin
  if p_body is null or length(p_body) > 200000 then raise exception 'input' using errcode = '22023'; end if;
  begin j := p_body::jsonb; exception when others then raise exception 'input' using errcode = '22023'; end;
  cid := j->>'company';
  who := private.tt_member(cid);
  perform private.tt_signed(p_body, (j->>'ts')::bigint, p_sig);
  if j->>'user' is distinct from who::text then raise exception 'signature' using errcode = '42501'; end if;

  select * into a from public.tt_accounts where company_id = cid for update;     -- one order of a workshop at a time
  if not found then return jsonb_build_object('ok', false, 'fehler', 'no_account', 'text', private.tt_stop(cid)); end if;
  select * into o from public.tt_orders where company_id = cid and request_id = (j->>'request')::uuid;
  if not found then
    why := private.tt_stop(cid);
    if why <> '' then return jsonb_build_object('ok', false, 'fehler', 'blocked', 'text', why); end if;
    if j->>'lieferung' = 'versand' and a.address is null then
      return jsonb_build_object('ok', false, 'fehler', 'address', 'text', 'Für den Versand fehlt in Ihrem Konto eine Lieferadresse.');
    end if;
    if jsonb_typeof(j->'positionen') is distinct from 'array' then raise exception 'input' using errcode = '22023'; end if;
    n := jsonb_array_length(j->'positionen');
    if n not between 1 and 100 or not exists (select from jsonb_array_elements(j->'positionen') p where p->>'art' = 'artikel') then
      raise exception 'input' using errcode = '22023';
    end if;
    select sum(x.net), sum(x.net + round(x.net * x.rate / 100, 2)) into sum_net, sum_gross from (
      select (p->>'steuer')::numeric as rate, sum(round((p->>'preis')::numeric, 2) * (p->>'menge')::integer) as net
        from jsonb_array_elements(j->'positionen') p group by 1) x;
    select * into b from private.tt_balance(cid);
    if sum_gross > a.credit_limit - b.open then
      return jsonb_build_object('ok', false, 'fehler', 'limit', 'betrag', sum_gross, 'verfuegbar', greatest(a.credit_limit - b.open, 0),
        'text', 'Die Bestellung übersteigt Ihr verfügbares Handelslimit.');
    end if;
    insert into public.tt_orders (company_id, request_id, placed_by, delivery, address, note, total_net, total, due_on)
      values (cid, (j->>'request')::uuid, who, j->>'lieferung', case when j->>'lieferung' = 'versand' then a.address end,
        coalesce(j->>'notiz', ''), sum_net, sum_gross, private.tt_today() + 7) returning * into o;
    for item in select value from jsonb_array_elements(j->'positionen') loop
      i := i + 1;
      insert into public.tt_order_lines (order_id, pos, kind, variant, sku, title, brand, qty, unit_net, tax_rate)
        values (o.id, i, item->>'art', coalesce(item->>'variante', ''), coalesce(item->>'sku', ''), item->>'titel',
          coalesce(item->>'marke', ''), (item->>'menge')::integer, round((item->>'preis')::numeric, 2), (item->>'steuer')::numeric)
        returning id into line;
      if item->>'art' = 'artikel' then
        insert into public.tt_line_sources (line_id, supplier, supplier_sku, cost_net)
          values (line, coalesce(item->>'lieferant', ''), coalesce(item->>'lieferant_nr', ''), (item->>'ek_netto')::numeric);
      end if;
    end loop;
  end if;
  select * into b from private.tt_balance(cid);
  return jsonb_build_object('ok', true, 'bestellung', 'W-' || o.no, 'id', o.id, 'betrag', o.total, 'netto', o.total_net, 'faellig', o.due_on,
    'verfuegbar', greatest(a.credit_limit - b.open, 0));
end $$;

create function public.tt_owner_key_set(p_key text) returns boolean
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform private.tt_owner();
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then raise exception 'key' using errcode = '22023'; end if;
  update private.tt_order_secret set secret = decode(p_key, 'hex') where id = 1;
  return true;
end $$;
revoke all on function public.tt_owner_key_set(text) from public, anon;
grant execute on function public.tt_owner_key_set(text) to authenticated;
commit;
