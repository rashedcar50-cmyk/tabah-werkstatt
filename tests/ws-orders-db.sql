-- Checks for 0057 and 0058, run by tests/ws-orders-db.sh. All workshops, users and parts are invented.
\set ON_ERROR_STOP 1
create schema test; grant usage on schema test to app, authenticated;
create table test.ticket(n int primary key, b text, s text); grant select on test.ticket to app, authenticated;
insert into auth.users select ('00000000-0000-0000-0000-0000000000'||x)::uuid, x||'@example.test' from unnest(array['a0','b1','b2','b3','c1','d1']) x;
insert into public.company_memberships(company_id,user_id,role,active) values
 ('de','00000000-0000-0000-0000-0000000000a0','developer',true), ('w1','00000000-0000-0000-0000-0000000000b1','manager',true),
 ('w1','00000000-0000-0000-0000-0000000000b2','accountant',true), ('w1','00000000-0000-0000-0000-0000000000b3','manager',false),
 ('w2','00000000-0000-0000-0000-0000000000c1','manager',true), ('w3','00000000-0000-0000-0000-0000000000d1','manager',true);

create function test.ok(c boolean, what text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL %', what; end if; raise notice 'ok %', what; end $$;
create function test.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000'||u, false) $$;
-- Runs a statement as the signed-in app user; returns the SQLSTATE, or 'ok'.
create function test.try(u text, stmt text) returns text language plpgsql as $$
begin perform test.as_user(u); set local role authenticated; execute stmt; reset role; return 'ok';
exception when others then reset role; return sqlstate; end $$;
create function test.get(u text, stmt text) returns jsonb language plpgsql as $$
declare r jsonb; begin perform test.as_user(u); set local role authenticated; execute stmt into r; reset role; return r; end $$;
create function test.sign(t text) returns text language sql security definer as $$ select encode(extensions.hmac(convert_to(t,'UTF8'), (select secret from private.tt_order_secret), 'sha256'),'hex') $$;
create function test.body(c text, u text, price numeric, qty int default 1, way text default 'abholung', req uuid default gen_random_uuid(), age int default 0) returns text language sql as $$
 select jsonb_build_object('ts', floor(extract(epoch from now()))::bigint - age, 'user','00000000-0000-0000-0000-0000000000'||u,'company',c,'request',req,'lieferung',way,'notiz','Test',
  'positionen', jsonb_build_array(
   jsonb_build_object('art','artikel','variante','123456','sku','T-1','titel','Testscheibe','marke','TESTMARKE','menge',qty,'preis',price,'steuer',19,'lieferant','TESTLIEFERANT','lieferant_nr','L-1','ek_netto',10),
   jsonb_build_object('art','pfand','titel','Altteilpfand','menge',1,'preis',5,'steuer',19)))::text $$;
create function test.place(u text, b text, s text default null) returns jsonb language sql as $$ select test.get(u, format('select public.tt_order_place(%L,%L)', b, coalesce(s, test.sign(b)))) $$;
create function test.place_err(u text, b text, s text default null) returns text language sql as $$ select test.try(u, format('select public.tt_order_place(%L,%L)', b, coalesce(s, test.sign(b), 'x'))) $$;

do $$
declare r jsonb; b text; req uuid := gen_random_uuid(); oid uuid; line bigint; op uuid := gen_random_uuid(); t text; f text;
begin
 -- nobody reaches the tables directly, not even the owner's session; anon reaches no function
 foreach t in array array['tt_accounts','tt_orders','tt_order_lines','tt_line_sources','tt_payments'] loop
  perform test.ok(test.try('b1', 'select * from public.'||t)='42501' and test.try('a0','select * from public.'||t)='42501', 'no direct read of '||t);
  perform test.ok(not has_table_privilege('authenticated','public.'||t,'insert,update,delete,truncate') and not has_table_privilege('anon','public.'||t,'select'), 'no direct write to '||t);
 end loop;
 perform test.ok((select bool_and(not has_function_privilege('anon',p.oid,'execute')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname like 'tt\_%'), 'anonymous visitors call nothing');
 perform test.ok((select bool_and(not has_function_privilege('authenticated',p.oid,'execute')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname like 'tt\_%'), 'helpers stay inside');
 perform test.ok(test.try('b1','select secret from private.tt_order_secret')='42501', 'secret not readable');

 -- accounts: only the owner
 perform test.ok(test.try('b1',$q$select public.tt_owner_account_set('w1',10)$q$)='42501', 'a workshop cannot set its margin');
 foreach f in array array['tt_owner_accounts()','tt_owner_orders()',$q$tt_owner_payment('w1',gen_random_uuid(),1,'ueberweisung',current_date)$q$,'tt_owner_order_set(gen_random_uuid(),''da'')','tt_owner_line_set(1,''da'')'] loop
  perform test.ok(test.try('b1','select public.'||f)='42501', 'owner only: '||f);
 end loop;
 perform test.ok(test.try('a0',$q$select public.tt_owner_account_set('nobody',10)$q$)='P0002', 'no account for an unknown workshop');
 perform test.ok(test.try('a0',$q$select public.tt_owner_account_set('w1')$q$)='22023', 'a new account needs a margin');
 perform test.get('a0',$q$select public.tt_owner_account_set('w1',12)$q$); perform test.get('a0',$q$select public.tt_owner_account_set('w2',20,300)$q$);
 r := test.get('b1',$q$select public.tt_my_account('w1')$q$);
 perform test.ok((r->>'limit')::numeric=1000 and (r->>'verfuegbar')::numeric=1000 and not (r->>'gesperrt')::boolean and not r ? 'marge', 'workshop sees limit, never the margin');
 perform test.ok(not (test.get('d1',$q$select public.tt_my_account('w3')$q$)->>'konto')::boolean, 'no account yet');
 perform test.ok(test.try('c1',$q$select public.tt_my_account('w1')$q$)='42501' and test.try('b2',$q$select public.tt_my_account('w1')$q$)='42501' and test.try('b3',$q$select public.tt_my_account('w1')$q$)='42501', 'other workshop, bookkeeper and disabled user are refused');

 -- without the secret nothing is accepted; then signatures
 perform test.ok(test.place_err('b1', test.body('w1','b1',100), 'aa')='55000', 'no secret: no order');
 perform test.ok(test.try('b1',$q$select public.tt_owner_key_set(repeat('ab',32))$q$)='42501' and test.try('a0',$q$select public.tt_owner_key_set('short')$q$)='22023', 'only the owner stores a key, and only a real one');
 perform test.get('a0',$q$select to_jsonb(public.tt_owner_key_set(repeat('ab',32)))$q$);
 b := test.body('w1','b1',100);
 perform test.ok(test.place_err('b1', b, 'aa')='42501', 'wrong signature');
 perform test.ok(test.place_err('b1', replace(b,'100','1'), test.sign(b))='42501', 'a changed price breaks the signature');
 perform test.ok(test.place_err('b1', test.body('w1','b1',100,1,'abholung',gen_random_uuid(),400))='42501', 'an old signature is refused');
 perform test.ok(test.place_err('c1', b)='42501', 'another workshop cannot use it');
 perform test.ok(test.place_err('b1', test.body('w1','c1',100))='42501', 'signed for another user');
 t := floor(extract(epoch from now()))::bigint::text;
 r := test.get('b1', format('select public.tt_order_basis(%L,%s,%L)','w1',t,test.sign('basis|w1|00000000-0000-0000-0000-0000000000b1|'||t)));
 perform test.ok((r->>'marge')::int=12, 'the server gets the margin');
 perform test.ok(test.try('b1', format('select public.tt_order_basis(%L,%s,%L)','w1',t,'aa'))='42501', 'the browser does not');

 -- an order: 2 x 100.10 + 5 deposit = 205.20 net, 38.99 VAT (the program's invoice gives the same)
 b := test.body('w1','b1',100.10,2,'abholung',req); r := test.place('b1', b);
 perform test.ok((r->>'ok')::boolean and r->>'bestellung'='W-1001' and (r->>'netto')::numeric=205.20 and (r->>'betrag')::numeric=244.19 and (r->>'verfuegbar')::numeric=755.81, 'order, total and rest of the limit');
 perform test.ok((r->>'faellig')::date = private.tt_today()+7, 'due in 7 days');
 oid := (r->>'id')::uuid;
 r := test.place('b1', b); perform test.ok((r->>'id')::uuid=oid and (select count(*) from public.tt_orders)=1, 'the same request twice is one order');
 r := test.get('b1',$q$select public.tt_my_orders('w1')$q$);
 perform test.ok(jsonb_array_length(r->'bestellungen')=1 and r::text !~* 'lieferant|ek_netto|marge|TESTLIEFERANT', 'workshop sees its order without supplier and purchase price');
 perform test.ok(jsonb_array_length(test.get('c1',$q$select public.tt_my_orders('w2')$q$)->'bestellungen')=0 and test.try('c1',$q$select public.tt_my_orders('w1')$q$)='42501', 'another workshop does not see it');
 r := test.get('a0','select public.tt_owner_orders()');
 perform test.ok(r->0->>'werkstatt'='w1' and r->0->'positionen'->0->>'lieferant'='TESTLIEFERANT' and (r->0->'positionen'->0->>'ek_netto')::numeric=10, 'owner sees workshop, supplier and purchase price');

 -- refusals leave nothing behind
 perform test.ok(test.place('b1', test.body('w1','b1',900))->>'fehler'='limit', 'over the limit');
 perform test.ok(test.place('b1', test.body('w1','b1',10,1,'versand'))->>'fehler'='address', 'shipping without an address');
 perform test.ok(test.place('d1', test.body('w3','d1',10))->>'fehler'='no_account', 'no account');
 perform test.ok(test.place_err('b1', test.body('w1','b1',-50,1))<>'ok' and test.place_err('b1', test.body('w1','b1',10,0))<>'ok', 'negative price or no quantity');
 perform test.ok((select count(*) from public.tt_orders)=1 and (select count(*) from public.tt_order_lines)=2, 'refused orders are not stored');
 perform test.get('a0',$q$select public.tt_owner_account_set('w1',null,null,true)$q$);
 perform test.ok(test.place('b1', test.body('w1','b1',10))->>'fehler'='blocked', 'blocked by the owner');
 perform test.get('a0',$q$select public.tt_owner_account_set('w1',null,null,false,'{"strasse":"Teststr. 1","plz":"00000","ort":"Teststadt"}')$q$);
 r := test.place('b1', test.body('w1','b1',10,1,'versand')); perform test.ok((r->>'ok')::boolean, 'shipping with an address');
 perform test.ok((select margin from public.tt_accounts where company_id='w1')=12, 'changing one value keeps the others');

 -- overdue, payment, block lifted
 update public.tt_orders set due_on = private.tt_today()-1 where id=oid;
 perform test.ok(test.place('b1', test.body('w1','b1',10))->>'text' like '%überfällig%', 'overdue stops further orders');
 r := test.get('a0', format($q$select public.tt_owner_payment('w1',%L,244.19,'ueberweisung',%L)$q$, op, private.tt_today()));
 perform test.ok((r->>'ueberfaellig')::numeric=0 and (r->>'offen')::numeric=17.85, 'payment settles the oldest order first');
 r := test.get('a0', format($q$select public.tt_owner_payment('w1',%L,244.19,'ueberweisung',%L)$q$, op, private.tt_today()));
 perform test.ok((r->>'offen')::numeric=17.85 and (select count(*) from public.tt_payments)=1, 'the same payment twice books once');
 perform test.ok(test.try('a0', format($q$select public.tt_owner_payment('w1',%L,99,'ueberweisung',%L)$q$, op, private.tt_today()))='23505', 'its number cannot carry another amount');
 perform test.ok(test.try('a0', format($q$select public.tt_owner_payment('w1',gen_random_uuid(),10,'bar',%L)$q$, private.tt_today()))='23514', 'cash is refused here');
 perform test.ok((test.place('b1', test.body('w1','b1',10))->>'ok')::boolean, 'paid: may order again');
 r := test.get('a0', format($q$select public.tt_owner_payment('w1',gen_random_uuid(),-244.19,'lastschrift',%L)$q$, private.tt_today()));
 perform test.ok((r->>'ueberfaellig')::numeric=244.19, 'a returned direct debit opens it again');

 -- lines and status
 select id into line from public.tt_order_lines where order_id=oid and pos=1;
 perform test.get('a0', format($q$select to_jsonb(1) from public.tt_owner_line_set(%s,'bestellt','AB-77')$q$, line));
 perform test.ok((select state='bestellt' and supplier_order='AB-77' and supplier='TESTLIEFERANT' from public.tt_line_sources where line_id=line), 'line marked as ordered from the supplier');
 perform test.get('a0', format($q$select public.tt_owner_order_set(%L,'bestellt','RE-TEST-1')$q$, oid));
 perform test.ok(test.try('a0', format($q$select public.tt_owner_order_set(%L,'storniert')$q$, oid))='55000', 'an order with an invoice is not cancelled');
 perform test.ok(test.try('a0', format($q$select public.tt_owner_order_set(%L,null,'RE-TEST-2')$q$, oid))='55000', 'its invoice number does not change');
 perform test.get('c1',$q$select to_jsonb(1)$q$); r := test.place('c1', test.body('w2','c1',100));
 perform test.ok((test.get('c1',$q$select public.tt_my_account('w2')$q$)->>'offen')::numeric=124.95, 'open amount of the other workshop');
 perform test.get('a0', format($q$select public.tt_owner_order_set(%L,'storniert')$q$, r->>'id'));
 perform test.ok((test.get('c1',$q$select public.tt_my_account('w2')$q$)->>'offen')::numeric=0, 'a cancelled order no longer counts');
 perform test.ok(test.try('a0', format($q$select public.tt_owner_order_set(%L,'neu')$q$, r->>'id'))='55000', 'cancelled stays cancelled');

 -- a locked workshop
 insert into public.workshop_access(company_id,plan,trial_ends_at) values ('w2','locked',now()-interval '1 day');
 perform test.ok(test.try('c1',$q$select public.tt_my_account('w2')$q$)='42501' and test.place_err('c1', test.body('w2','c1',10))='42501', 'a locked workshop is refused');

 -- two tickets for the parallel check: about 600 each, limit 1000, nothing open
 perform test.get('a0', format($q$select public.tt_owner_payment('w1',gen_random_uuid(),%s,'ueberweisung',%L)$q$, (select (private.tt_balance('w1')).open), private.tt_today()));
 insert into test.ticket select g, x.b, test.sign(x.b) from generate_series(1,2) g cross join lateral (select test.body('w1','b1',500+0*g) as b) x;
end $$;
