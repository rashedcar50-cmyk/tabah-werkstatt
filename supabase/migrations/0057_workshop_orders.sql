-- Parts orders of workshops in our own database instead of the shop (owner 01.01.2027: "the workshop orders with its
-- own workshop account, the order does not enter Shopify, I see what every workshop ordered and order it from the
-- supplier myself"). Only adds; no existing table, function or policy is changed.
--
--   tt_accounts      one row per workshop: margin, trade limit, block, delivery address
--   tt_orders        one row per order; tt_order_lines its articles and deposits with the workshop price
--   tt_line_sources  supplier, purchase price and supplier order of a line: the platform owner only, hence its own table
--   tt_payments      what a workshop paid
--
-- Nobody reads or writes the tables directly (row security on, no policy, no grant). Everything runs through the
-- functions below: tt_my_* for the signed-in workshop (never margin, supplier or purchase price), tt_owner_* for the
-- platform owner, tt_order_basis and tt_order_place only with a signature of the Teiltool server. The server works out
-- the prices; a request made up in the browser has no signature. Without a secret (private.tt_order_secret, empty after
-- this file) no order is accepted.
-- Cash is no payment way here: cash needs its receipt from the cash register (0015).
-- Requires 0002, 0018, 0019, 0024 (schema private) and pgcrypto in schema extensions.
begin;

create table private.tt_order_secret (
  id integer primary key default 1 check (id = 1),
  secret bytea check (octet_length(secret) >= 32)
);
insert into private.tt_order_secret (id) values (1);

create table public.tt_accounts (
  company_id text primary key check (company_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  margin integer not null check (margin between 0 and 999),
  credit_limit numeric(10,2) not null default 1000 check (credit_limit between 0 and 50000),
  blocked boolean not null default false,
  address jsonb check (address is null or jsonb_typeof(address) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence public.tt_order_no start 1001;
create table public.tt_orders (
  id uuid primary key default gen_random_uuid(),
  no bigint not null unique default nextval('public.tt_order_no'),
  company_id text not null references public.tt_accounts(company_id) on delete restrict,
  request_id uuid not null,
  placed_by uuid not null,
  placed_at timestamptz not null default now(),
  delivery text not null check (delivery in ('abholung', 'versand')),
  address jsonb,
  note text not null default '' check (length(note) <= 300),
  total numeric(10,2) not null check (total > 0),
  due_on date not null,
  status text not null default 'neu' check (status in ('neu', 'bestellt', 'da', 'uebergeben', 'storniert')),
  status_at timestamptz not null default now(),
  invoice_no text check (length(invoice_no) between 1 and 60),
  unique (company_id, request_id),
  check (delivery = 'abholung' or address is not null)
);
create index tt_orders_company on public.tt_orders (company_id, placed_at desc);
create index tt_orders_placed on public.tt_orders (placed_at desc);

create table public.tt_order_lines (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.tt_orders(id) on delete restrict,
  pos integer not null check (pos between 1 and 100),
  kind text not null check (kind in ('artikel', 'pfand', 'versand')),
  variant text not null default '' check (length(variant) <= 20),
  sku text not null default '' check (length(sku) <= 60),
  title text not null check (length(title) between 1 and 200),
  brand text not null default '' check (length(brand) <= 80),
  qty integer not null check (qty between 1 and 99),
  unit_gross numeric(10,2) not null check (unit_gross >= 0),
  tax_rate numeric(4,2) not null check (tax_rate between 0 and 25),
  line_gross numeric(10,2) generated always as (qty * unit_gross) stored,
  unique (order_id, pos)
);

create table public.tt_line_sources (
  line_id bigint primary key references public.tt_order_lines(id) on delete restrict,
  supplier text not null default '' check (length(supplier) <= 80),
  supplier_sku text not null default '' check (length(supplier_sku) <= 80),
  cost_net numeric(10,2) check (cost_net >= 0),
  state text not null default 'offen' check (state in ('offen', 'bestellt', 'da', 'nicht_lieferbar')),
  supplier_order text not null default '' check (length(supplier_order) <= 80),
  updated_at timestamptz not null default now()
);

create table public.tt_payments (
  id bigint generated always as identity primary key,
  company_id text not null references public.tt_accounts(company_id) on delete restrict,
  op_id uuid not null unique,
  amount numeric(10,2) not null check (amount <> 0 and amount between -100000 and 100000),
  way text not null check (way in ('ueberweisung', 'lastschrift', 'karte', 'gutschrift', 'korrektur')),
  paid_on date not null,
  note text not null default '' check (length(note) <= 300),
  booked_by uuid not null,
  booked_at timestamptz not null default now(),
  check (amount > 0 or way in ('lastschrift', 'korrektur'))   -- negative: a returned direct debit, or a correction
);
create index tt_payments_company on public.tt_payments (company_id, paid_on);

alter table public.tt_accounts enable row level security;
alter table public.tt_orders enable row level security;
alter table public.tt_order_lines enable row level security;
alter table public.tt_line_sources enable row level security;
alter table public.tt_payments enable row level security;
revoke all on private.tt_order_secret from public, anon, authenticated, service_role;
revoke all on public.tt_accounts, public.tt_orders, public.tt_order_lines, public.tt_line_sources, public.tt_payments
  from public, anon, authenticated;
revoke all on sequence public.tt_order_no from public, anon, authenticated;

-- ---- helpers (not callable from outside) ----
create function private.tt_today() returns date language sql stable set search_path = pg_catalog as
$$ select (now() at time zone 'Europe/Berlin')::date $$;

-- Payments count against the oldest orders first, so an order is overdue when everything due before today is more than
-- everything paid.
create function private.tt_balance(p_company text, out open numeric, out overdue numeric, out credit numeric)
language sql stable set search_path = pg_catalog as $$
  select greatest(o.total - p.paid, 0), greatest(o.due - p.paid, 0), greatest(p.paid - o.total, 0)
    from (select coalesce(sum(total), 0) as total, coalesce(sum(total) filter (where due_on < private.tt_today()), 0) as due
            from public.tt_orders where company_id = p_company and status <> 'storniert') o,
         (select coalesce(sum(amount), 0) as paid from public.tt_payments where company_id = p_company) p
$$;

-- Empty text: the workshop may order. Otherwise the reason, as the workshop reads it.
create function private.tt_stop(p_company text) returns text
language sql stable set search_path = pg_catalog as $$
  select case when a.company_id is null then 'Für Ihre Werkstatt gibt es noch kein Teiltool-Konto. Bitte wenden Sie sich an Teiltool24.'
    when a.blocked then 'Ihr Rechnungskauf ist gesperrt. Bitte wenden Sie sich an uns.'
    when b.overdue > 0 then 'Bitte begleichen Sie zuerst die überfälligen Rechnungen.'
    when b.open >= a.credit_limit then 'Ihr Handelslimit ist ausgeschöpft.'
    else '' end
  from (select 1) x left join public.tt_accounts a on a.company_id = p_company
    left join lateral private.tt_balance(p_company) b on true
$$;

-- The signed-in user belongs to this workshop, is active, not the bookkeeper, and the workshop is not locked.
create function private.tt_member(p_company text) returns uuid
language plpgsql stable set search_path = pg_catalog as $$
begin
  if auth.uid() is null or coalesce(public.wp_member_role(p_company), 'accountant') = 'accountant' then
    raise exception 'no access to this workshop' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function private.tt_owner() returns uuid
language plpgsql stable set search_path = pg_catalog as $$
begin
  if auth.uid() is null or public.wp_member_role('de') is distinct from 'developer' then
    raise exception 'platform owner only' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function private.tt_signed(p_text text, p_ts bigint, p_sig text) returns void
language plpgsql stable set search_path = pg_catalog as $$
declare key bytea;
begin
  select secret into key from private.tt_order_secret where id = 1;
  if key is null then raise exception 'orders are not set up' using errcode = '55000'; end if;
  if p_ts is null or abs(extract(epoch from now()) - p_ts) > 300 or p_sig is null
     or encode(extensions.hmac(convert_to(p_text, 'UTF8'), key, 'sha256'), 'hex') <> lower(p_sig) then
    raise exception 'signature' using errcode = '42501';
  end if;
end $$;

create function private.tt_order_json(p_order uuid, p_owner boolean) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object('id', o.id, 'nummer', 'W-' || o.no, 'datum', o.placed_at, 'lieferung', o.delivery,
      'notiz', o.note, 'betrag', o.total, 'faellig', o.due_on, 'status', o.status, 'rechnung', o.invoice_no)
    || case when p_owner then jsonb_build_object('werkstatt', o.company_id, 'adresse', o.address) else '{}'::jsonb end
    || jsonb_build_object('positionen', (
      select jsonb_agg(jsonb_build_object('pos', l.pos, 'art', l.kind, 'sku', l.sku, 'titel', l.title, 'marke', l.brand,
            'menge', l.qty, 'preis', l.unit_gross, 'summe', l.line_gross, 'steuer', l.tax_rate)
          || case when p_owner then jsonb_build_object('zeile', l.id, 'variante', l.variant, 'lieferant', s.supplier,
            'lieferant_nr', s.supplier_sku, 'ek_netto', s.cost_net, 'stand', s.state, 'lieferant_bestellung', s.supplier_order)
            else '{}'::jsonb end order by l.pos)
        from public.tt_order_lines l left join public.tt_line_sources s on s.line_id = l.id where l.order_id = o.id))
    from public.tt_orders o where o.id = p_order
$$;

-- ---- the workshop ----
create function public.tt_my_account(p_company text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare a public.tt_accounts; b record; why text;
begin
  perform private.tt_member(p_company);
  select * into a from public.tt_accounts where company_id = p_company;
  if not found then return jsonb_build_object('konto', false); end if;
  select * into b from private.tt_balance(p_company);
  why := private.tt_stop(p_company);
  return jsonb_build_object('konto', true, 'limit', a.credit_limit, 'offen', b.open, 'guthaben', b.credit,
    'ueberfaellig', b.overdue, 'verfuegbar', greatest(a.credit_limit - b.open, 0), 'gesperrt', why <> '', 'grund', why,
    'adresse', a.address, 'zahlungsziel', 7);
end $$;

create function public.tt_my_orders(p_company text, p_days integer default 90) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform private.tt_member(p_company);
  return jsonb_build_object(
    'bestellungen', coalesce((select jsonb_agg(private.tt_order_json(x.id, false) order by x.placed_at desc) from (
      select id, placed_at from public.tt_orders where company_id = p_company
        and placed_at > now() - make_interval(days => least(greatest(coalesce(p_days, 90), 1), 1100))
      order by placed_at desc limit 300) x), '[]'::jsonb),
    'zahlungen', coalesce((select jsonb_agg(jsonb_build_object('datum', y.paid_on, 'betrag', y.amount, 'art', y.way)
      order by y.paid_on desc, y.id desc) from (select * from public.tt_payments where company_id = p_company
        order by paid_on desc, id desc limit 300) y), '[]'::jsonb));
end $$;

-- ---- the Teiltool server, with the session of the workshop's user and its own signature ----
-- What the server needs to work out the prices. Signed text: basis|<workshop>|<user>|<unix seconds>
create function public.tt_order_basis(p_company text, p_ts bigint, p_sig text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare who uuid; a public.tt_accounts;
begin
  who := private.tt_member(p_company);
  perform private.tt_signed('basis|' || p_company || '|' || who || '|' || p_ts, p_ts, p_sig);
  select * into a from public.tt_accounts where company_id = p_company;
  if not found then return jsonb_build_object('konto', false); end if;
  return jsonb_build_object('konto', true, 'marge', a.margin, 'adresse', a.address is not null);
end $$;

-- p_body: {"ts", "user", "company", "request", "lieferung", "notiz", "positionen": [{"art", "variante", "sku", "titel",
-- "marke", "menge", "preis", "steuer", "lieferant", "lieferant_nr", "ek_netto"}]}, signed as it stands.
-- The same request a second time (double tap, lost answer) gives the order that is already there.
create function public.tt_order_place(p_body text, p_sig text) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  j jsonb; who uuid; cid text; a public.tt_accounts; o public.tt_orders; b record; why text; n integer;
  item jsonb; i integer := 0; sum_gross numeric := 0; line bigint;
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
    select sum(round((p->>'preis')::numeric, 2) * (p->>'menge')::integer) into sum_gross from jsonb_array_elements(j->'positionen') p;
    select * into b from private.tt_balance(cid);
    if sum_gross > a.credit_limit - b.open then
      return jsonb_build_object('ok', false, 'fehler', 'limit', 'betrag', sum_gross, 'verfuegbar', greatest(a.credit_limit - b.open, 0),
        'text', 'Die Bestellung übersteigt Ihr verfügbares Handelslimit.');
    end if;
    insert into public.tt_orders (company_id, request_id, placed_by, delivery, address, note, total, due_on)
      values (cid, (j->>'request')::uuid, who, j->>'lieferung', case when j->>'lieferung' = 'versand' then a.address end,
        coalesce(j->>'notiz', ''), sum_gross, private.tt_today() + 7) returning * into o;
    for item in select value from jsonb_array_elements(j->'positionen') loop
      i := i + 1;
      insert into public.tt_order_lines (order_id, pos, kind, variant, sku, title, brand, qty, unit_gross, tax_rate)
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
  return jsonb_build_object('ok', true, 'bestellung', 'W-' || o.no, 'id', o.id, 'betrag', o.total, 'faellig', o.due_on,
    'verfuegbar', greatest(a.credit_limit - b.open, 0));
end $$;

-- ---- the platform owner ----
create function public.tt_owner_accounts() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform private.tt_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('werkstatt', a.company_id, 'marge', a.margin, 'limit', a.credit_limit,
      'sperre', a.blocked, 'adresse', a.address, 'offen', b.open, 'ueberfaellig', b.overdue, 'guthaben', b.credit,
      'grund', private.tt_stop(a.company_id)) order by b.open desc, a.company_id)
    from public.tt_accounts a cross join lateral private.tt_balance(a.company_id) b), '[]'::jsonb);
end $$;

-- Opens or changes an account. null keeps the value (a new account needs the margin; limit 1000, not blocked).
create function public.tt_owner_account_set(p_company text, p_margin integer default null, p_limit numeric default null,
  p_blocked boolean default null, p_address jsonb default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform private.tt_owner();
  if not exists (select from public.company_memberships where company_id = p_company) then
    raise exception 'no such workshop' using errcode = 'P0002';
  end if;
  if p_address is not null and (coalesce(length(p_address->>'strasse'), 0) < 3 or coalesce(length(p_address->>'plz'), 0) < 3
      or coalesce(length(p_address->>'ort'), 0) < 2) then
    raise exception 'address needs strasse, plz and ort' using errcode = '22023';
  end if;
  update public.tt_accounts set margin = coalesce(p_margin, margin), credit_limit = coalesce(p_limit, credit_limit),
    blocked = coalesce(p_blocked, blocked), address = coalesce(p_address, address), updated_at = now() where company_id = p_company;
  if not found then
    if p_margin is null then raise exception 'margin' using errcode = '22023'; end if;
    insert into public.tt_accounts (company_id, margin, credit_limit, blocked, address)
      values (p_company, p_margin, coalesce(p_limit, 1000), coalesce(p_blocked, false), p_address);
  end if;
  return (select to_jsonb(a) from public.tt_accounts a where company_id = p_company);
end $$;

create function public.tt_owner_orders(p_days integer default 30, p_company text default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform private.tt_owner();
  return coalesce((select jsonb_agg(private.tt_order_json(x.id, true) order by x.placed_at desc) from (
    select id, placed_at from public.tt_orders where (p_company is null or company_id = p_company)
      and placed_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 1100))
    order by placed_at desc limit 500) x), '[]'::jsonb);
end $$;

-- A cancelled order stays cancelled; an order with an invoice is not cancelled here, it needs a credit note.
create function public.tt_owner_order_set(p_order uuid, p_status text default null, p_invoice text default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare o public.tt_orders;
begin
  perform private.tt_owner();
  select * into o from public.tt_orders where id = p_order for update;
  if not found then raise exception 'no such order' using errcode = 'P0002'; end if;
  if o.status = 'storniert' then raise exception 'order is cancelled' using errcode = '55000'; end if;
  if p_status = 'storniert' and coalesce(p_invoice, o.invoice_no) is not null then
    raise exception 'order has an invoice: credit note needed' using errcode = '55000';
  end if;
  if p_invoice is not null and o.invoice_no is not null and o.invoice_no <> p_invoice then
    raise exception 'order already has an invoice' using errcode = '55000';
  end if;
  update public.tt_orders set status = coalesce(p_status, status), invoice_no = coalesce(p_invoice, invoice_no),
    status_at = case when p_status <> status then now() else status_at end where id = p_order;
  return private.tt_order_json(p_order, true);
end $$;

-- A line ordered from the supplier, arrived or not available. Supplier and purchase price may be corrected.
create function public.tt_owner_line_set(p_line bigint, p_state text default null, p_supplier_order text default null,
  p_supplier text default null, p_cost_net numeric default null) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform private.tt_owner();
  update public.tt_line_sources set state = coalesce(p_state, state), supplier_order = coalesce(p_supplier_order, supplier_order),
    supplier = coalesce(p_supplier, supplier), cost_net = coalesce(p_cost_net, cost_net), updated_at = now() where line_id = p_line;
  if not found then raise exception 'no such line' using errcode = 'P0002'; end if;
end $$;

-- p_op: made once per payment by the program; the same one twice books once.
create function public.tt_owner_payment(p_company text, p_op uuid, p_amount numeric, p_way text, p_paid_on date,
  p_note text default '') returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare who uuid; was public.tt_payments; b record;
begin
  who := private.tt_owner();
  perform 1 from public.tt_accounts where company_id = p_company for update;
  if not found then raise exception 'no such account' using errcode = 'P0002'; end if;
  if p_paid_on is null or p_paid_on > private.tt_today() then raise exception 'date' using errcode = '22023'; end if;
  select * into was from public.tt_payments where op_id = p_op;
  if not found then
    insert into public.tt_payments (company_id, op_id, amount, way, paid_on, note, booked_by)
      values (p_company, p_op, round(p_amount, 2), p_way, p_paid_on, coalesce(p_note, ''), who);
  elsif was.company_id <> p_company or was.amount <> round(p_amount, 2) then
    raise exception 'this operation is another payment' using errcode = '23505';
  end if;
  select * into b from private.tt_balance(p_company);
  return jsonb_build_object('offen', b.open, 'ueberfaellig', b.overdue, 'guthaben', b.credit);
end $$;

-- ---- who may call what ----
revoke all on function private.tt_today(), private.tt_balance(text), private.tt_stop(text), private.tt_member(text),
  private.tt_owner(), private.tt_signed(text, bigint, text), private.tt_order_json(uuid, boolean)
  from public, anon, authenticated;
revoke all on function public.tt_my_account(text), public.tt_my_orders(text, integer),
  public.tt_order_basis(text, bigint, text), public.tt_order_place(text, text), public.tt_owner_accounts(),
  public.tt_owner_account_set(text, integer, numeric, boolean, jsonb), public.tt_owner_orders(integer, text),
  public.tt_owner_order_set(uuid, text, text), public.tt_owner_line_set(bigint, text, text, text, numeric),
  public.tt_owner_payment(text, uuid, numeric, text, date, text) from public, anon;
grant execute on function public.tt_my_account(text), public.tt_my_orders(text, integer),
  public.tt_order_basis(text, bigint, text), public.tt_order_place(text, text), public.tt_owner_accounts(),
  public.tt_owner_account_set(text, integer, numeric, boolean, jsonb), public.tt_owner_orders(integer, text),
  public.tt_owner_order_set(uuid, text, text), public.tt_owner_line_set(bigint, text, text, text, numeric),
  public.tt_owner_payment(text, uuid, numeric, text, date, text) to authenticated;
commit;
