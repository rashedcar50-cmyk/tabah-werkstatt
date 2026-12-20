-- Tabah Werkstatt | Inter Cars direct order (owner 20.12.2026): one-time tickets for the server
-- (teiltool-fahrzeugsuche, fahrzeugsuche/icbestellung.py).
--
--   vorschau    prices and availability for the given lines; nothing is ordered.
--   bestellung  exactly these lines up to max_total_gross (EUR incl. VAT). Issued only after the owner's
--               explicit approval of this order ("اطلب").
--
-- Only the database owner issues tickets (Supabase dashboard or the owner's own Supabase connection).
-- The server holds only the public key: it may take an open ticket once (atomically) and record the result.
-- Ticket ids are random UUIDs; a ticket lives at most 30 minutes, holds 1-20 lines of 1-50 pieces each and
-- an order ticket at most 3000 EUR. Nobody can read the table directly.
begin;

create table if not exists public.ic_order_tickets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('vorschau','bestellung')),
  lines jsonb not null,
  max_total_gross numeric(12,2),
  custom_number text,
  comments text,
  state text not null default 'open' check (state in ('open','taken','done','failed')),
  result jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  taken_at timestamptz,
  finished_at timestamptz,
  constraint ic_ticket_lifetime check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  constraint ic_ticket_lines check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 20),
  constraint ic_ticket_limit check (kind = 'vorschau' or (max_total_gross > 0 and max_total_gross <= 3000)),
  constraint ic_ticket_text check (coalesce(length(custom_number), 0) <= 40 and coalesce(length(comments), 0) <= 200)
);
alter table public.ic_order_tickets enable row level security;
revoke all on public.ic_order_tickets from public, anon, authenticated, service_role;

-- Issue a ticket (database owner only). p_lines: [{"sku": "NRF 725048", "qty": 1}, ...]
create or replace function public.ic_order_ticket(p_kind text, p_lines jsonb, p_max_total_gross numeric default null,
  p_custom_number text default null, p_comments text default null, p_minutes int default 10) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; l jsonb;
begin
  if jsonb_typeof(p_lines) <> 'array' then raise exception 'lines must be an array' using errcode = '22023'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(l->'qty') <> 'number' or (l->>'qty')::numeric not between 1 and 50 or (l->>'qty')::numeric <> trunc((l->>'qty')::numeric)
       or coalesce(l->>'sku', '') !~ '^[A-Za-z0-9][A-Za-z0-9 ._/+\-]{0,39}$' then
      raise exception 'invalid line %', l using errcode = '22023';
    end if;
  end loop;
  insert into public.ic_order_tickets(kind, lines, max_total_gross, custom_number, comments, created_at, expires_at)
  values (p_kind, p_lines, p_max_total_gross, p_custom_number, p_comments, now(),
          now() + make_interval(mins => least(greatest(coalesce(p_minutes, 10), 1), 30)))
  returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.ic_order_ticket(text, jsonb, numeric, text, text, int) from public, anon, authenticated, service_role;

-- Take an open ticket of the given kind once (server). Returns null when it is unknown, used, expired or of another kind.
create or replace function public.ic_order_ticket_take(p_ticket uuid, p_kind text) returns jsonb
language sql volatile security definer set search_path = public as $$
  update public.ic_order_tickets t set state = 'taken', taken_at = now()
   where t.id = p_ticket and t.kind = p_kind and t.state = 'open' and t.expires_at > now()
  returning jsonb_build_object('lines', t.lines, 'max_total_gross', t.max_total_gross,
                               'custom_number', t.custom_number, 'comments', t.comments)
$$;
revoke all on function public.ic_order_ticket_take(uuid, text) from public, authenticated;
grant execute on function public.ic_order_ticket_take(uuid, text) to anon, service_role;

-- Record the outcome of a taken ticket (server), once, within 15 minutes of taking it.
create or replace function public.ic_order_ticket_finish(p_ticket uuid, p_ok boolean, p_result jsonb) returns void
language sql volatile security definer set search_path = public as $$
  update public.ic_order_tickets t set state = case when p_ok then 'done' else 'failed' end,
         result = case when octet_length(coalesce(p_result::text, '')) <= 20000 then p_result else '{"truncated":true}'::jsonb end,
         finished_at = now()
   where t.id = p_ticket and t.state = 'taken' and t.taken_at > now() - interval '15 minutes'
$$;
revoke all on function public.ic_order_ticket_finish(uuid, boolean, jsonb) from public, authenticated;
grant execute on function public.ic_order_ticket_finish(uuid, boolean, jsonb) to anon, service_role;

commit;
