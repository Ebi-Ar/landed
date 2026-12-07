-- Acceptance checks for row-level security and the server functions, run
-- against the seeded sample world by supabase/tests/run-local.sh.
-- Each block switches to a person (anon, buyer, Marc, Lise, admin, server)
-- and asserts what they can and cannot see or do.

\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- expect_error('sql', 'pattern'): the statement must fail with a matching message.
create function pg_temp.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'EXPECTED ERROR matching "%" but it succeeded: %', p_pattern, p_sql;
exception when others then
  if sqlerrm like 'EXPECTED ERROR%' then raise; end if;
  if sqlerrm not ilike p_pattern then
    raise exception 'Expected error like "%", got "%" for: %', p_pattern, sqlerrm, p_sql;
  end if;
end $$;

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, false);
$$;

-- Codes the test needs but signed-in users can't compute themselves.
create temp table t_codes (name text primary key, code text);
insert into t_codes values
  ('lise1', private.sample_code('landed-demo-roll-lise-1')),
  ('lise5', private.sample_code('landed-demo-roll-lise-5'));
grant select on t_codes to authenticated, service_role;

-- ================================================================ public (signed out)
select pg_temp.login(null);
set role anon;
do $$
declare v int;
begin
  select count(*) into v from public.seller_directory;           assert v = 5, 'anon sees 5 approved sellers, got ' || v;
  select count(*) into v from public.batches where status = 'live'; assert v = 11, 'anon sees 11 live batches on September 1 (one is seconds), got ' || v;
  select count(*) into v from public.price_index_daily;          assert v > 250, 'anon reads the price index';
  select count(*) into v from public.markets;                    assert v = 1, 'one farmers market (Moncton), got ' || v;
  -- Every example pin is on the southeast coast, not in Sussex.
  assert not exists (select 1 from public.seller_directory where lat < 45.95 or lng < -64.9), 'example pins stay on the coast';
  assert (select count(*) from public.batches where status = 'live' and product_id in ('maple', 'honey')
            and seller_id = (select seller_id from public.seller_directory where display_name = 'Verger Richard')) = 2,
         'Verger Richard sells the maple syrup and honey';
  -- Denise has "Show my phone number" off.
  assert (select phone from public.seller_directory where display_name = 'Denise Cormier') is null, 'hidden phone must be null';
  assert (select phone from public.seller_directory where display_name = 'Marc Leblanc') = '(506) 555-0142', 'shown phone';
  perform pg_temp.expect_error('select * from public.profiles', '%permission denied%');
  perform pg_temp.expect_error('select * from public.labels', '%permission denied%');
  perform pg_temp.expect_error('select * from public.orders', '%permission denied%');
  perform pg_temp.expect_error('select * from public.seller_credentials', '%permission denied%');
  perform pg_temp.expect_error('select * from private.saved_pins', '%permission denied%');
  perform pg_temp.expect_error($q$select public.lookup_label('LR-8F3K2Q')$q$, '%permission denied%');
  perform pg_temp.expect_error($q$select public.place_order('30000000-0000-4000-8000-000000000001', 1)$q$, '%permission denied%');
  perform public.join_pilot('someone@example.org', 'sensors');
end $$;
reset role;

-- ================================================================ buyer
select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$
declare v int; o jsonb;
begin
  select count(*) into v from public.orders;                 assert v = 0, 'buyer starts with no orders, sees ' || v;
  select count(*) into v from public.profiles;               assert v = 1, 'buyer sees only own profile';
  select count(*) into v from public.seller_credentials;     assert v = 0, 'buyer sees no credentials';
  select count(*) into v from public.labels;                 assert v = 0, 'buyer sees no labels';
  select count(*) into v from public.scans;                  assert v = 0, 'buyer sees no scans';
  -- Order 5 lb of Marc's lobster for pickup at the wharf; the server sets the price.
  o := public.place_order('30000000-0000-4000-8000-000000000001', 5, 'pin');
  assert (o ->> 'total')::numeric = 43.75, 'total computed on the server: ' || (o ->> 'total');
  assert o ->> 'status' = 'ordered';
  assert o ->> 'buyer_name' = 'Sam G.', 'buyer name shortened: ' || (o ->> 'buyer_name');
  assert (o ->> 'id')::int = 1050, 'order numbers continue from 1050';
  select count(*) into v from public.orders;                 assert v = 1, 'buyer now sees one order';
  perform pg_temp.expect_error($q$select public.place_order('30000000-0000-4000-8000-000000000001', 500)$q$, 'Only % left%');
  perform pg_temp.expect_error($q$select public.set_order_status(1050, 'confirmed')$q$, '%Only the seller%');
  perform pg_temp.expect_error($q$insert into public.labels (code, roll_id, seller_id) select 'LR-AAAAAA', roll_id, seller_id from public.labels limit 1$q$, '%permission denied%');
  perform pg_temp.expect_error($q$update public.batches set price = 1$q$, '%permission denied%');
  perform pg_temp.expect_error($q$update public.profiles set is_admin = true$q$, '%permission denied%');
  perform pg_temp.expect_error($q$select public.reset_demo()$q$, '%Only the Local Root team%');
end $$;
do $$
begin
  assert (public.check_blank_label('LR-8F3K2Q') ->> 'error') = 'not_approved', 'a buyer cannot set up labels';
end $$;
reset role;

-- ================================================================ Marc (fisher)
select pg_temp.login('10000000-0000-4000-8000-000000000002');
set role authenticated;
do $$
declare
  v int; r jsonb; o jsonb;
  marc_blank text; lise_blank text;
begin
  select count(*) into v from public.orders;                 assert v = 4, 'Marc sees his 4 orders (incl. the new one), sees ' || v;
  select count(*) into v from public.orders where id = 1044; assert v = 0, 'Marc cannot see Lise''s order';
  select count(*) into v from public.seller_credentials;     assert v = 3, 'Marc sees only his own credentials';
  select count(*) into v from public.labels;                 assert v = 53, 'Marc sees his 53 labels, got ' || v;
  select count(*) into v from public.labels where status = 'blank'; assert v = 50, 'Marc has 50 blank labels';

  select code into marc_blank from public.labels where status = 'blank' order by code limit 1;
  -- One of Lise's blank codes (Marc can't read her labels; the test knows it).
  select code into lise_blank from t_codes where name = 'lise1';

  assert public.check_blank_label(marc_blank) ->> 'ok' = 'true', 'own blank label is ok';
  assert public.check_blank_label(lise_blank) ->> 'error' = 'other_seller', 'someone else''s label';
  assert public.check_blank_label('LR-8F3K2Q') ->> 'error' = 'in_use', 'used label';
  assert public.check_blank_label('LR-QQ7Z2W') ->> 'error' = 'not_found', 'fake label';

  -- Photo taken in the app at the wharf, uploaded to his own folder.
  insert into storage.objects (bucket_id, name, owner) values ('batch-photos', '20000000-0000-4000-8000-000000000001/t1.jpg', auth.uid());
  perform pg_temp.expect_error($q$insert into storage.objects (bucket_id, name, owner) values ('batch-photos', '20000000-0000-4000-8000-000000000002/x.jpg', auth.uid())$q$, '%row-level security%');

  r := public.create_batch(marc_blank, 'lobster', 80, 8.50, 'pin', '20000000-0000-4000-8000-000000000001/t1.jpg',
                           now() - interval '2 minutes', 46.2420, -64.5230);
  assert r ->> 'status' = 'live', 'all checks pass -> live: ' || r::text;
  assert jsonb_array_length(r -> 'checks') = 7, 'seven checks';
  assert (select status from public.labels where code = marc_blank) = 'active', 'label activated';
  perform pg_temp.expect_error(format($q$select public.create_batch(%L, 'lobster', 10, 8, 'pin', null, now(), null, null)$q$, marc_blank), '%already in use%');
  perform pg_temp.expect_error(format($q$select public.create_batch(%L, 'potatoes', 10, 8, 'pin', null, now(), null, null)$q$, lise_blank), '%belongs to another seller%');

  -- Another label joins the same batch.
  select code into marc_blank from public.labels where status = 'blank' order by code limit 1;
  assert (public.add_label_to_batch(marc_blank, (r ->> 'batch_id')::uuid) ->> 'labels_on_batch')::int = 2, 'second label on batch';

  -- A batch that fails a check is held: 5000 lb is too much for one boat, and no photo.
  select code into marc_blank from public.labels where status = 'blank' order by code limit 1;
  r := public.create_batch(marc_blank, 'lobster', 5000, 8.50, 'pin', null, null, null, null);
  assert r ->> 'status' = 'held', 'failed checks -> held';
  assert (select status from public.labels where code = marc_blank) = 'blank', 'held batch does not activate its label';

  -- Foods Local Root can't sell are refused outright.
  select code into marc_blank from public.labels where status = 'blank' and batch_id is null order by code limit 1;
  perform pg_temp.expect_error(format($q$select public.create_batch(%L, 'mackerel', 10, 3, 'pin', null, now(), null, null)$q$, marc_blank), '%can’t be sold on Local Root%');
  perform pg_temp.expect_error(format($q$select public.create_batch(%L, 'bass', 10, 3, 'pin', null, now(), null, null)$q$, marc_blank), '%can’t be sold on Local Root%');

  -- In December, lobster from LFA 25 is out of season and waits for review.
  perform set_config('landed.today', '2026-12-15', false);
  r := public.create_batch(marc_blank, 'lobster', 50, 8.50, 'pin', '20000000-0000-4000-8000-000000000001/t1.jpg',
                           now() - interval '2 minutes', 46.2420, -64.5230);
  perform set_config('landed.today', '2026-09-01', false);
  assert r ->> 'status' = 'held', 'out-of-season lobster is held: ' || r::text;
  assert (select e ->> 'detail' from jsonb_array_elements(r -> 'checks') e where e ->> 'key' = 'season') like '%LFA 25%opens August 10%',
    'season check names the area and the opening: ' || r::text;

  -- Orders: confirm reduces qty_left, ready, picked up records a sale price.
  o := public.set_order_status(1050, 'confirmed');
  assert (select qty_left from public.batches where id = '30000000-0000-4000-8000-000000000001') = 115, 'qty_left 120 - 5';
  perform pg_temp.expect_error($q$select public.set_order_status(1050, 'picked_up')$q$, '%already confirmed%');
  perform public.set_order_status(1050, 'ready');
  perform public.set_order_status(1050, 'picked_up');
  perform pg_temp.expect_error($q$select public.set_order_status(1044, 'confirmed')$q$, '%Only the seller%');

  -- Available now and phone switches; can't touch Lise's pin.
  update public.seller_locations set available_now = false, available_since = null where seller_id = private.my_seller_id();
  update public.seller_locations set show_phone = false where seller_id = private.my_seller_id();
  update public.seller_locations set available_now = false where seller_id = '20000000-0000-4000-8000-000000000002';
  get diagnostics v = row_count;
  assert v = 0, 'cannot change another seller''s pin';
  perform pg_temp.expect_error($q$update public.seller_locations set seller_id = '20000000-0000-4000-8000-000000000002'$q$, '%permission denied%');

  -- Switch to the saved pickup spot, then back.
  r := public.use_pin('pickup');
  assert r -> 'active' ->> 'place_name' = 'Shediac waterfront parking lot', 'switched to pickup spot';
  r := public.use_pin('exact');
  assert r -> 'active' ->> 'place_name' = 'Pointe-du-Chêne wharf', 'back to the wharf';
end $$;
reset role;

-- The held batch is invisible to the public; the switches show for everyone.
select pg_temp.login(null);
set role anon;
do $$
declare v int;
begin
  select count(*) into v from public.batches where status = 'held'; assert v = 0, 'held batches are not public';
  select count(*) into v from public.batches where status = 'live'; assert v = 12, 'new live batch is public, got ' || v;
  assert (select available_now from public.seller_directory where display_name = 'Marc Leblanc') = false, 'pin outlined for everyone';
  assert (select phone from public.seller_directory where display_name = 'Marc Leblanc') is null, 'phone hidden when switched off';
end $$;
reset role;

-- ================================================================ label page (server function, service role)
set role service_role;
do $$
declare r jsonb;
begin
  r := public.lookup_label('LR-0X4K8L', 'dev-a', 'Moncton', 'NB', 'CA', 46.09, -64.78, 'net-a');
  assert r ->> 'status' = 'active';
  assert (r -> 'warnings' ->> 'copied')::boolean, 'copied sample shows the copy warning';
  assert r -> 'sold' ->> 'to' = 'Le Coquillage (restaurant), Moncton', 'sold-to shown';
  assert r -> 'warnings' -> 'far_cities' ? 'Halifax', 'far cities listed';

  r := public.lookup_label('lr-8f3k2q', 'dev-a', 'Moncton', 'NB', 'CA', 46.09, -64.78, 'net-a');
  assert r ->> 'status' = 'active' and not (r -> 'warnings' ->> 'copied')::boolean, 'real label, no warning';
  assert (r -> 'batch' ->> 'checks_passed')::boolean, 'passed the automatic checks';
  assert r -> 'seller' ->> 'phone' is null, 'Marc turned his phone off above';

  r := public.lookup_label('LR-QQ7Z2W', 'dev-a', null, null, null, null, null, 'net-a');
  assert r ->> 'status' = 'not_found', 'fake label';

  r := public.lookup_label((select code from t_codes where name = 'lise5'), 'dev-a', null, null, null, null, null, 'net-a');
  assert r ->> 'status' = 'blank', 'blank label';
  assert exists (select 1 from public.flags where kind = 'blank_scanned'), 'blank scan flags the roll';
  assert (select count(*) from public.scans where label_code = 'LR-QQ7Z2W') = 1, 'every view adds a scan';
end $$;
reset role;

-- ================================================================ seasons
do $$ begin
  assert private.in_season('lobster', 'LFA 25', '2026-08-10') and private.in_season('lobster', 'LFA 25', '2026-10-12'), 'LFA 25 open Aug 10 to Oct 12';
  assert not private.in_season('lobster', 'LFA 25', '2026-10-13') and not private.in_season('lobster', 'LFA 25', '2027-01-22'), 'LFA 25 closed in winter';
  assert private.in_season('lobster', 'LFA 36', '2026-12-31') and private.in_season('lobster', 'LFA 36', '2027-01-14'), 'a window that wraps past New Year';
  assert not private.in_season('lobster', 'LFA 36', '2027-02-01') and private.in_season('lobster', 'LFA 36', '2027-04-15'), 'LFA 36 closed in February, open in spring';
  assert not private.in_season('lobster', null, '2026-09-01'), 'lobster needs a fishing area';
  assert private.in_season('smelt', null, '2027-01-22') and not private.in_season('smelt', null, '2027-03-20'), 'smelt to mid-March';
  assert not private.in_season('herring', null, '2026-05-15') and private.in_season('herring', null, '2026-09-15'), 'fall herring only';
  assert private.sample_marc_catch('2027-01-22') = 'smelt', 'Marc lands smelt on pitch day';
  assert private.sample_marc_catch('2026-05-20') = 'snowcrab' and private.sample_marc_catch('2026-09-01') = 'lobster', 'Marc follows the seasons';
  assert (select not sellable from public.products where slug = 'mackerel') and (select not sellable from public.products where slug = 'bass'), 'mackerel and bass not sellable';
  assert not exists (select 1 from public.batches b join public.products p on p.slug = b.product_id where not p.sellable), 'no example listings of unsellable foods';
  assert not exists (select 1 from public.seller_products sp join public.products p on p.slug = sp.product_id join public.sellers s on s.id = sp.seller_id
                     where s.is_sample and not p.sellable), 'no example seller approved for an unsellable food';
end $$;

-- ================================================================ new seller onboarding + admin
insert into auth.users (id, email, raw_user_meta_data) values ('10000000-0000-4000-8000-0000000000ff', 'new@example.org', '{"full_name":"Nora Gallant","phone":"(506) 555-0199"}');
select pg_temp.login('10000000-0000-4000-8000-0000000000ff');
set role authenticated;
do $$
declare r jsonb;
begin
  assert (select full_name from public.profiles) = 'Nora Gallant', 'profile created on sign-up';
  r := public.submit_seller_application('{
    "kind":"farmer","display_name":"Nora Gallant","business_name":"Gallant Gardens","story":"Market garden",
    "credentials":[{"type":"farm_registration","number":"F-1"}],"products":["carrots","squash"],
    "season_plan":[{"product":"carrots","size_text":"half an acre","expected_qty":80}],
    "markets":["moncton"],"show_phone":true,
    "pin":{"pin_type":"pickup","place_name":"Dieppe Market parking","area_label":"Dieppe","hours_text":"Sat 8-12","lat":46.097,"lng":-64.726}}'::jsonb);
  assert r ->> 'status' = 'pending';
  assert public.check_blank_label('LR-8F3K2Q') ->> 'error' = 'not_approved', 'pending sellers cannot activate labels';
  -- Try once as a fisher: mackerel is dropped, lobster keeps its fishing area.
  r := public.submit_seller_application('{
    "kind":"fisher","display_name":"Nora Gallant","business_name":"Gallant Gardens","story":"Market garden",
    "credentials":[{"type":"fishing_licence","number":"L-1"}],"products":["lobster","mackerel"],"areas":{"lobster":"LFA 35"},
    "markets":[],"show_phone":true,
    "pin":{"pin_type":"pickup","place_name":"Dieppe Market parking","area_label":"Dieppe","hours_text":"Sat 8-12","lat":46.097,"lng":-64.726}}'::jsonb);
  assert (select area from public.seller_products where product_id = 'lobster' and seller_id = (r ->> 'seller_id')::uuid) = 'LFA 35', 'lobster area stored';
  assert not exists (select 1 from public.seller_products where product_id = 'mackerel' and seller_id = (r ->> 'seller_id')::uuid), 'unsellable food dropped';
  -- Back to the farm application the rest of the test uses.
  r := public.submit_seller_application('{
    "kind":"farmer","display_name":"Nora Gallant","business_name":"Gallant Gardens","story":"Market garden",
    "credentials":[{"type":"farm_registration","number":"F-1"}],"products":["carrots","squash"],
    "season_plan":[{"product":"carrots","size_text":"half an acre","expected_qty":80}],
    "markets":["moncton"],"show_phone":true,
    "pin":{"pin_type":"pickup","place_name":"Dieppe Market parking","area_label":"Dieppe","hours_text":"Sat 8-12","lat":46.097,"lng":-64.726}}'::jsonb);
end $$;
reset role;
select pg_temp.login(null);
set role anon;
do $$ begin
  assert not exists (select 1 from public.seller_directory where display_name = 'Nora Gallant'), 'pending seller not on the map';
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare v int; sid uuid; r jsonb;
begin
  select count(*) into v from public.seller_credentials;   assert v >= 9, 'admin sees all credentials';
  select count(*) into v from public.flags where status = 'open'; assert v >= 3, 'admin sees flags';
  select id into sid from public.sellers where display_name = 'Nora Gallant';
  perform pg_temp.expect_error(format('select public.admin_issue_roll(%L, 10)', sid), '%Approve the seller%');
  perform public.admin_set_seller_status(sid, 'approved');
  r := public.admin_issue_roll(sid, 20);
  assert (r ->> 'size')::int = 20, 'roll of 20 issued';
  select count(*) into v from public.labels where seller_id = sid and status = 'blank' and code ~ '^LR-[ABCDEFGHJKMNPQRSTWXYZ2-9]{6}$';
  assert v = 20, 'codes use the no-look-alike alphabet';
  perform public.admin_review_batch(id, true) from public.batches where status = 'held';
  assert not exists (select 1 from public.batches where status = 'held'), 'held batches approved';
  select count(distinct product_id) into v from public.price_points;
  assert public.admin_run_price_index() = v, 'index rebuilt for every product with prices';
end $$;
reset role;
select pg_temp.login(null);
set role anon;
do $$ begin
  assert exists (select 1 from public.seller_directory where display_name = 'Nora Gallant' and phone = '(506) 555-0199'), 'approved seller on the map';
end $$;
reset role;

-- A real buyer orders from Nora (a real seller), and someone scans her label.
insert into auth.users (id, email, raw_user_meta_data) values ('10000000-0000-4000-8000-0000000000fe', 'real.buyer@example.org', '{"full_name":"Rita Buyer"}');
do $$
declare sid uuid := (select id from public.sellers where display_name = 'Nora Gallant');
        bid uuid := '30000000-0000-4000-8000-0000000000fe';
        v_code text := (select code from public.labels where seller_id = (select id from public.sellers where display_name = 'Nora Gallant') limit 1);
        oid bigint;
begin
  insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, status) values (bid, sid, 'carrots', 20, 19, 6, 'live');
  update public.labels set status = 'active', batch_id = bid, activated_at = now() where labels.code = v_code;
  insert into public.orders (batch_id, buyer_id, seller_id, qty, unit_price, total, pickup_place, status)
  values (bid, '10000000-0000-4000-8000-0000000000fe', sid, 1, 6, 6, 'Dieppe Market parking', 'picked_up') returning id into oid;
  assert oid >= 1050, 'real orders number from 1050';
  insert into public.price_points (product_id, price, source, order_id) values ('carrots', 6, 'sale', oid);
  insert into public.scans (label_code, result) values (v_code, 'verified');
end $$;

-- Reset demo restores the example world and leaves real sellers and buyers alone.
select pg_temp.login('10000000-0000-4000-8000-000000000004');
set role authenticated;
select public.reset_demo();
do $$
declare v int; sid uuid := (select id from public.sellers where display_name = 'Nora Gallant');
begin
  select count(*) into v from public.orders where seller_id in (select id from public.sellers where is_sample);  assert v = 6, 'seed orders restored (incl. two seconds orders), got ' || v;
  select count(*) into v from public.batches where status = 'live' and is_sample; assert v = 11, 'seed batches restored (with the seconds apples)';
  assert (select available_now from public.seller_locations l join public.sellers s on s.id = l.seller_id where s.display_name = 'Marc Leblanc'), 'Marc available again';
  assert (select count(*) from public.labels where seller_id = (select id from public.sellers where display_name = 'Marc Leblanc') and status = 'blank') = 50, 'demo roll back to 50';
  assert exists (select 1 from public.sellers where display_name = 'Nora Gallant'), 'real sign-ups keep their seller account';
  assert (select count(*) from public.labels where seller_id = sid) = 20, 'real seller keeps her labels';
  assert exists (select 1 from public.batches where seller_id = sid and status = 'live'), 'real seller keeps her batch';
  assert exists (select 1 from public.orders where buyer_id = '10000000-0000-4000-8000-0000000000fe'), 'real order kept';
  assert exists (select 1 from public.price_points where order_id is not null and product_id = 'carrots'), 'real sale price kept';
  assert exists (select 1 from public.scans s join public.labels l on l.code = s.label_code where l.seller_id = sid), 'scan of a real label kept';
  assert not exists (select 1 from public.scans where label_code = 'LR-QQ7Z2W'), 'demo scans of made-up codes cleared';
end $$;
reset role;
-- The next real order still gets a fresh number after the reset.
do $$
declare oid bigint;
begin
  insert into public.orders (batch_id, buyer_id, seller_id, qty, unit_price, total, pickup_place)
  select id, '10000000-0000-4000-8000-0000000000fe', seller_id, 1, 6, 6, 'Dieppe Market parking' from public.batches where id = '30000000-0000-4000-8000-0000000000fe'
  returning id into oid;
  assert oid > 1050, 'order numbers never rewind below a real order, got ' || oid;
  delete from public.orders where id = oid;
end $$;

-- Contact form: anyone can send, only admins can read.
select pg_temp.login(null);
set role anon;
do $$ begin
  perform public.send_contact_message('Rita', 'rita@example.org', 'selling', 'How do I join?');
  perform pg_temp.expect_error($q$select public.send_contact_message('', 'not-an-email', 'other', '')$q$, '%valid email%');
  perform pg_temp.expect_error('select * from public.contact_messages', '%permission denied%');
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- a buyer
set role authenticated;
do $$ begin
  assert not exists (select 1 from public.contact_messages), 'buyers cannot read contact messages';
  perform pg_temp.expect_error('select public.admin_mark_contact_handled(1)', '%Local Root team%');
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare mid bigint;
begin
  select id into mid from public.contact_messages where email = 'rita@example.org';
  assert mid is not null, 'admin reads contact messages';
  perform public.admin_mark_contact_handled(mid);
  assert (select handled_at from public.contact_messages where id = mid) is not null, 'marked handled';
end $$;
reset role;

-- Nightly reset: only from the server, only at the set Moncton hour, only while switched on.
select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$ begin
  perform pg_temp.expect_error('select private.nightly_demo_reset()', '%permission denied%');
end $$;
reset role;
select pg_temp.login(null);
do $$
declare hr int := extract(hour from now() at time zone 'America/Moncton');
begin
  delete from public.orders;
  update private.settings set value = to_jsonb((hr + 1) % 24) where key = 'demo.reset_hour';
  assert not private.nightly_demo_reset(), 'no reset outside the set hour';
  assert not exists (select 1 from public.orders), 'nothing restored outside the set hour';
  update private.settings set value = to_jsonb(hr) where key = 'demo.reset_hour';
  update private.settings set value = 'false' where key = 'demo.nightly_reset';
  assert not private.nightly_demo_reset(), 'no reset while switched off';
  update private.settings set value = 'true' where key = 'demo.nightly_reset';
  assert private.nightly_demo_reset(), 'resets at the set hour';
  assert (select count(*) from public.orders) = 6, 'seed orders restored by the nightly reset';
  assert exists (select 1 from private.admin_log where action = 'reset_demo' and admin_id is null and details @> '{"automatic": true}'),
    'automatic reset is logged';
end $$;

-- ================================================================ price reports
select pg_temp.login(null);
set role anon;
do $$ begin
  perform pg_temp.expect_error($q$select public.report_price('lobster', 8.5, 'bought')$q$, '%permission denied%');
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- buyer
set role authenticated;
do $$
declare r jsonb;
begin
  r := public.report_price('lobster', 8.50, 'bought', 'Shediac wharf');
  assert not (r ->> 'replaced')::boolean, 'first report today';
  r := public.report_price('lobster', 8.25, 'saw', 'Sobeys Dieppe');
  assert (r ->> 'replaced')::boolean, 'a second report the same day replaces the first';
  perform pg_temp.expect_error($q$select public.report_price('lobster', 95, 'bought')$q$, '%far from today’s range%');
  perform pg_temp.expect_error($q$select public.report_price('mackerel', 3, 'bought')$q$, '%Pick a food%');
  perform pg_temp.expect_error($q$select public.report_price('lobster', 8, 'guess')$q$, '%where the price is from%');
  perform pg_temp.expect_error($q$select public.report_price('lobster', 0, 'bought')$q$, '%price per lb%');
  perform pg_temp.expect_error($q$select public.admin_price_reports()$q$, '%Local Root team%');
  assert not exists (select 1 from public.price_points), 'buyers cannot read price points';
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare r jsonb; v_id bigint;
begin
  r := public.admin_price_reports(10);
  assert jsonb_array_length(r) = 1, 'one report from the buyer: ' || r::text;
  assert r -> 0 ->> 'place' = 'Sobeys Dieppe' and (r -> 0 ->> 'price')::numeric = 8.25 and r -> 0 ->> 'report_kind' = 'saw', 'latest report kept';
  v_id := (r -> 0 ->> 'id')::bigint;
  perform public.admin_remove_price_report(v_id);
  assert jsonb_array_length(public.admin_price_reports(10)) = 0, 'report removed';
end $$;
reset role;

-- ================================================================ visitor counts
select pg_temp.login(null);
set role anon;
do $$ begin
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile","x-forwarded-for":"203.0.113.7, 10.0.0.1"}', false);
  perform public.track_view('/shop?view=map', 'https://www.facebook.com/groups/x', null);
  perform public.track_view('/l/LR-8F3K2Q', null, null);
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0 (Macintosh) Safari","x-forwarded-for":"198.51.100.2"}', false);
  perform public.track_view('/', null, 'apex');
  perform set_config('request.headers', '{"user-agent":"Googlebot/2.1","x-forwarded-for":"66.249.66.1"}', false);
  perform public.track_view('/', null, null);
  perform pg_temp.expect_error('select * from private.page_views', '%permission denied%');
  perform pg_temp.expect_error('select public.admin_traction(30)', '%permission denied%');
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin: own visits don't count
set role authenticated;
do $$
declare t jsonb;
begin
  perform public.track_view('/admin', null, null);
  t := public.admin_traction(30);
  assert (t -> 'visitors' ->> 'today')::int = 2, 'two people today (bot and admin left out): ' || (t -> 'visitors')::text;
  assert (t -> 'visitors' ->> 'views_period')::int = 3, 'three page views';
  assert (t -> 'visitors' ->> 'mobile_share')::int = 50, 'half on phones';
  assert t -> 'sources' @> '[{"name": "facebook.com"}]' and t -> 'sources' @> '[{"name": "apex"}]', 'sources: ' || (t -> 'sources')::text;
  assert t -> 'pages' @> '[{"path": "/l/:code"}]' and t -> 'pages' @> '[{"path": "/shop"}]', 'paths without codes or queries: ' || (t -> 'pages')::text;
  assert (t -> 'people' ->> 'accounts')::int = 2, 'two real accounts (Nora and Rita): ' || (t -> 'people')::text;
  assert (t -> 'people' ->> 'sellers')::int = 1 and (t -> 'people' ->> 'buyers')::int = 1, 'one seller, one buyer';
  assert (t -> 'activity' ->> 'label_scans')::int = 1, 'one scan of a real label';
  assert jsonb_array_length(t -> 'daily') = 30, 'thirty days';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from private.page_views where path = '/admin'), 'admin visit not stored';
  assert not exists (select 1 from private.page_views where visitor like '%203.0.113%'), 'no address stored';
end $$;

-- ================================================================ email (no sender set up here)
select pg_temp.login(null);
do $$
declare r jsonb;
begin
  -- No pg_net and no key locally: nothing goes out, and that is logged.
  assert private.send_email('test', 'someone@example.org', 'Hi', 'Hi', array['x']) = 'not_sent', 'not sent without a sender';
  assert exists (select 1 from private.email_log where recipient = 'someone@example.org' and status = 'not_sent'), 'logged';
  assert private.send_email('order_new', 'marc@example.com', 'Hi', 'Hi', array['x']) = 'not_sent', 'example accounts never get email';
  assert not exists (select 1 from private.email_log where recipient = 'marc@example.com'), 'example order emails are not logged';
  -- The auth hook: example accounts succeed quietly; real people get a clear message until the sender is on.
  r := public.send_auth_email('{"user":{"email":"buyer@example.com"},"email_data":{"email_action_type":"recovery","token_hash":"abc","redirect_to":"https://landed-nb.vercel.app/reset-password"}}');
  assert r = '{}'::jsonb, 'hook ok for an example account: ' || r::text;
  assert exists (select 1 from private.email_log where recipient = 'buyer@example.com' and kind = 'recovery'), 'hook call logged';
  r := public.send_auth_email('{"user":{"email":"rita@example.org"},"email_data":{"email_action_type":"recovery","token_hash":"abc"}}');
  assert r -> 'error' ->> 'message' like '%can’t send email yet%', 'clear message without a sender: ' || r::text;
  assert private.email_html('A <b>', array['x & y'], 'Go', 'https://x.test/?a=1&b=2') like '%A &lt;b&gt;%x &amp; y%a=1&amp;b=2%', 'html is escaped';
end $$;
select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- buyer
set role authenticated;
do $$ begin
  perform pg_temp.expect_error('select public.admin_email_status()', '%Local Root team%');
  perform pg_temp.expect_error($q$select public.admin_set_email_sender('re_1234567890abc', null)$q$, '%Local Root team%');
  perform pg_temp.expect_error($q$select public.send_auth_email('{}')$q$, '%permission denied%');
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare r jsonb;
begin
  r := public.admin_email_status();
  assert not (r ->> 'key_set')::boolean and not (r ->> 'pg_net')::boolean, 'status shows the sender is off: ' || r::text;
  assert jsonb_array_length(r -> 'recent') >= 2, 'recent emails listed';
  perform pg_temp.expect_error($q$select public.admin_set_email_sender('sk_live_123', null)$q$, '%starts with re_%');
  perform pg_temp.expect_error($q$select public.admin_set_email_sender(null, 'not an address')$q$, '%Local Root <hello@%');
  perform public.admin_set_email_sender(null, 'Local Root <hello@localroot.ca>');
  assert public.admin_email_status() ->> 'from' = 'Local Root <hello@localroot.ca>', 'sender address saved';
  assert public.admin_send_test_email() ->> 'status' = 'not_sent', 'test email reports not sent';
end $$;
reset role;

-- ================================================================ Local Root rename
do $$
declare r jsonb;
begin
  assert private.new_label_code() like 'LR-______', 'new codes start with LR-';
  -- LD- codes are retired: no label can have one.
  assert not exists (select 1 from public.labels where code like 'LD-%'), 'no LD- labels left';
  perform pg_temp.expect_error($q$insert into public.labels (code, roll_id, seller_id) select 'LD-ZZZZZZ', roll_id, seller_id from public.labels limit 1$q$, '%labels_code_check%');
  perform pg_temp.expect_error($q$insert into public.labels (code, roll_id, seller_id) select 'XX-ZZZZZZ', roll_id, seller_id from public.labels limit 1$q$, '%labels_code_check%');
  assert (select count(*) from public.labels where code like 'LR-%') > 100, 'example labels use LR-';
  assert (select full_name from public.profiles where id = '10000000-0000-4000-8000-000000000004') = 'Local Root team', 'example admin renamed';
end $$;

-- ================================================================ sellers print their own labels
select pg_temp.login(null);
set role anon;
do $$ begin
  perform pg_temp.expect_error('select public.print_labels(1)', '%permission denied%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- a buyer, not a seller
set role authenticated;
do $$ begin
  perform pg_temp.expect_error('select public.print_labels(1)', '%once your seller account is approved%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000002');  -- Marc
set role authenticated;
do $$
declare r jsonb; v_before int; v_blank int; v int;
begin
  perform pg_temp.expect_error('select public.print_labels(0)', '%1 to 5 pages%');
  perform pg_temp.expect_error('select public.print_labels(6)', '%1 to 5 pages%');
  perform pg_temp.expect_error($q$select public.print_labels(1, 'huge')$q$, '%small or large%');

  select count(*) into v_before from public.labels where status = 'blank' and batch_id is null;
  r := public.print_labels(1);
  assert (r ->> 'size')::int = 20, 'one sheet is 20 labels: ' || r::text;
  assert (select note from public.label_rolls where id = (r ->> 'roll_id')::uuid) = 'Printed by the seller', 'set is marked as printed by the seller';
  assert (select print_size from public.label_rolls where id = (r ->> 'roll_id')::uuid) = 'small', 'small is the default size';
  select count(*) into v from public.labels where roll_id = (r ->> 'roll_id')::uuid and status = 'blank' and code ~ '^LR-[ABCDEFGHJKMNPQRSTWXYZ2-9]{6}$';
  assert v = 20, 'the set has 20 blank LR- labels, got ' || v;

  -- Fill up to the limit of 300 blank labels, then one more sheet is refused.
  r := public.print_labels(1, 'Large');
  assert (r ->> 'size')::int = 6, 'one large page is 6 labels: ' || r::text;
  assert (select print_size from public.label_rolls where id = (r ->> 'roll_id')::uuid) = 'large', 'large set remembered';
  select count(*) into v_blank from public.labels where status = 'blank' and batch_id is null;
  assert v_blank = v_before + 26, 'blank count went up by 20 + 6';
  while v_blank + 100 <= 300 loop
    perform public.print_labels(5);
    v_blank := v_blank + 100;
  end loop;
  if (300 - v_blank) / 20 > 0 then
    perform public.print_labels((300 - v_blank) / 20);
  end if;
  select count(*) into v_blank from public.labels where status = 'blank' and batch_id is null;
  assert v_blank between 281 and 300, 'filled close to the limit, got ' || v_blank;
  perform pg_temp.expect_error('select public.print_labels(1)', '%can have up to 300 at a time%');
  -- Ordering a printed roll from the team still works alongside printing.
  perform public.request_label_roll();
  assert (select roll_requested_at from public.sellers where id = private.my_seller_id()) is not null, 'roll request saved';
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000003');  -- Lise
set role authenticated;
do $$ begin
  assert not exists (select 1 from public.label_rolls where note = 'Printed by the seller'), 'Lise can’t see Marc’s label sets';
end $$;
reset role;

-- ================================================================ emails to Local Root land in Messages
select pg_temp.login(null);
set role anon;
do $$ begin
  perform pg_temp.expect_error($q$select public.receive_email('{}')$q$, '%permission denied%');
  perform pg_temp.expect_error('select public.inbound_email_key()', '%permission denied%');
  perform pg_temp.expect_error($q$select public.note_inbound_problem('x')$q$, '%permission denied%');
end $$;
reset role;

set role service_role;
do $$
declare
  r jsonb;
  v_id bigint;
  i int;
begin
  assert public.inbound_email_key() is null, 'no Resend key saved here';
  r := public.receive_email('{"id":"11111111-1111-4111-8111-111111111111","from_email":"Jane.Doe@Example.org","from_name":"Jane Doe",
    "subject":"Re: Your order is ready","text":"Can I pick it up at 5?","message_id":"<abc@mail.example.org>","headers":{},"authentication":{"dmarc":"pass"}}');
  assert r ->> 'status' = 'saved', 'email saved: ' || r::text;
  v_id := (r ->> 'id')::bigint;
  assert (select source = 'email' and topic = 'other' and subject = 'Re: Your order is ready' and email = 'jane.doe@example.org'
            and name = 'Jane Doe' and message = 'Can I pick it up at 5?' and email_message_id = '<abc@mail.example.org>'
            from public.contact_messages where id = v_id), 'saved as an email message';
  assert public.receive_email('{"id":"11111111-1111-4111-8111-111111111111","from_email":"jane.doe@example.org","text":"again"}') ->> 'status' = 'duplicate',
    'the same email is saved once';
  -- No name: the address's first part. No text: a placeholder.
  r := public.receive_email('{"id":"22222222-2222-4222-8222-222222222222","from_email":"sam@example.net","text":""}');
  assert (select name = 'sam' and message = '(This email had no text.)' and subject is null from public.contact_messages where id = (r ->> 'id')::bigint),
    'name and text filled in: ' || r::text;
  -- Not from people: skipped.
  assert public.receive_email('{"id":"33333333-3333-4333-8333-333333333333","from_email":"x@example.org","text":"Away","headers":{"auto-submitted":"auto-replied"}}') ->> 'reason' = 'automatic reply', 'out-of-office skipped';
  assert public.receive_email('{"id":"33333333-3333-4333-8333-333333333334","from_email":"news@example.org","text":"Hi","headers":{"list-id":"<news.example.org>"}}') ->> 'reason' = 'automatic reply', 'mailing list skipped';
  assert public.receive_email('{"id":"33333333-3333-4333-8333-333333333335","from_email":"hello@localroot.ca","text":"loop"}') ->> 'reason' = 'automatic sender', 'own address skipped';
  assert public.receive_email('{"id":"33333333-3333-4333-8333-333333333336","from_email":"MAILER-DAEMON@mail.example.org","text":"bounce"}') ->> 'reason' = 'automatic sender', 'bounces skipped';
  assert public.receive_email('{"id":"33333333-3333-4333-8333-333333333337","from_email":"ceo@bank.example","text":"pay","authentication":{"dmarc":"fail"}}') ->> 'reason' = 'failed sender check', 'spoofed sender skipped';
  assert public.receive_email('{"id":"33333333-3333-4333-8333-333333333338","from_email":"not an address","text":"x"}') ->> 'reason' = 'no sender', 'no sender skipped';
  assert public.receive_email('{"id":"bad id!","from_email":"a@example.org","text":"x"}') ->> 'reason' = 'no id', 'bad id skipped';
  assert not exists (select 1 from public.contact_messages where resend_id like '33333333-%'), 'nothing skipped was saved';
  -- Ten an hour from one sender.
  for i in 1..10 loop
    assert public.receive_email(jsonb_build_object('id', 'flood-' || i || '-0000000', 'from_email', 'flood@example.org', 'text', 'hi ' || i)) ->> 'status' = 'saved', 'flood ' || i;
  end loop;
  assert public.receive_email('{"id":"flood-11-0000000","from_email":"flood@example.org","text":"hi"}') ->> 'reason' = 'too many', '11th in an hour skipped';
  -- A reading problem shows until the next email arrives fine.
  perform public.note_inbound_problem('Resend said no (401)');
end $$;
reset role;
do $$ begin
  assert (select value ->> 'detail' from private.settings where key = 'email.inbound_problem') = 'Resend said no (401)', 'problem noted';
end $$;
set role service_role;
select public.receive_email('{"id":"44444444-4444-4444-8444-444444444444","from_email":"kim@example.org","text":"Hello"}') ->> 'status' as kim;
reset role;
do $$ begin
  assert not exists (select 1 from private.settings where key = 'email.inbound_problem'), 'problem cleared by the next email';
end $$;

select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- buyer
set role authenticated;
do $$ begin
  assert not exists (select 1 from public.contact_replies), 'buyers can’t see answers';
  perform pg_temp.expect_error($q$select public.admin_reply_contact(1, 'hi')$q$, '%Local Root team%');
  perform pg_temp.expect_error($q$select public.receive_email('{}')$q$, '%permission denied%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare
  r jsonb;
  v_id bigint := (select id from public.contact_messages where resend_id = '11111111-1111-4111-8111-111111111111');
begin
  r := public.admin_email_status();
  assert (r ->> 'emails_received')::int = 13 and r ->> 'inbound_last' is not null and r -> 'inbound_problem' = 'null'::jsonb, 'reply status: ' || r::text;
  perform pg_temp.expect_error(format('select public.admin_reply_contact(%s, %L)', v_id, '   '), '%Write an answer first%');
  perform pg_temp.expect_error('select public.admin_reply_contact(-1, ''hi'')', '%isn’t there any more%');
  r := public.admin_reply_contact(v_id, E'Yes, 5 works.\n\nSee you then.');
  assert r ->> 'status' = 'not_sent' and r ->> 'to' = 'jane.doe@example.org', 'no sender here, so not sent: ' || r::text;
  assert exists (select 1 from public.contact_replies where message_id = v_id and status = 'not_sent' and body = E'Yes, 5 works.\n\nSee you then.'), 'answer kept';
  assert (select handled_at from public.contact_messages where id = v_id) is null, 'not handled when the answer didn’t go out';
end $$;
reset role;
do $$ begin
  assert exists (select 1 from private.email_log where kind = 'team_reply' and recipient = 'jane.doe@example.org' and subject = 'Re: Your order is ready'),
    'answer logged, keeping one Re:';
  assert private.email_html('Hi', array['x']) like '%Reply to this email%', 'emails invite replies';
end $$;

-- ================================================================ error reports
select pg_temp.login(null);
set role anon;
do $$
declare i int;
begin
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1","x-forwarded-for":"203.0.113.9"}', false);
  perform public.report_error('crash', 'Cannot read properties of undefined (reading ''price'')', 'TypeError: at Shop-Db3WldtX.js:1:200',
                              '/b/30000000-0000-4000-8000-000000000001?x=1#top', 'abc1234');
  perform public.report_error('crash', 'Cannot read   properties of undefined (reading ''price'')', null,
                              '/b/30000000-0000-4000-8000-000000000002', 'abc1234');
  perform public.report_error('promise', 'Failed to fetch dynamically imported module: https://localroot.ca/assets/Shop-Db3WldtX.js', null, '/shop', 'abc1234');
  perform public.report_error('promise', 'Failed to fetch dynamically imported module: https://localroot.ca/assets/Shop-Zq81Kd0a.js', null, '/shop', 'def5678');
  perform public.report_error('error', 'Label code LR-8F3K2Q broke', null, '/l/LR-8F3K2Q', null);
  perform public.report_error('nonsense', 'Odd kind', null, '/', null);
  -- Not ours: browser extensions, the browser itself, empty reports.
  perform public.report_error('error', 'ResizeObserver loop completed with undelivered notifications.', null, '/shop', null);
  perform public.report_error('error', 'x is not defined', 'at chrome-extension://abc/content.js:1:1', '/shop', null);
  perform public.report_error('error', '   ', null, '/shop', null);
  perform set_config('request.headers', '{"user-agent":"Googlebot/2.1","x-forwarded-for":"66.249.66.1"}', false);
  perform public.report_error('error', 'From a crawler', null, '/', null);
  -- 30 an hour from one network and browser.
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36","x-forwarded-for":"198.51.100.20"}', false);
  for i in 1..31 loop
    perform public.report_error('error', 'Flood ' || chr(64 + i), null, '/flood', null);
  end loop;
  perform pg_temp.expect_error('select * from private.error_reports', '%permission denied%');
  perform pg_temp.expect_error('select public.admin_errors()', '%permission denied%');
  perform pg_temp.expect_error('select public.admin_set_error_fixed(1)', '%permission denied%');
end $$;
reset role;
do $$ begin
  assert (select hits from private.error_reports where message like 'Cannot read properties%') = 2, 'same problem counted on one row';
  assert (select path = '/b/:id' and browser = 'Safari on iPhone' and mobile and release = 'abc1234' and stack like 'TypeError%'
            from private.error_reports where message like 'Cannot read properties%'), 'page without ids, browser named';
  assert (select hits from private.error_reports where message like 'Failed to fetch dynamically%') = 2, 'file versions don’t split a problem';
  assert exists (select 1 from private.error_reports where path = '/l/:code'), 'label codes left out of the page';
  assert exists (select 1 from private.error_reports where message = 'Odd kind' and kind = 'error'), 'unknown kinds become error';
  assert not exists (select 1 from private.error_reports where message ~* '(ResizeObserver|not defined|crawler)' or message = ''), 'noise skipped';
  assert (select count(*) from private.error_reports where path = '/flood') = 30, '30 an hour from one visitor';
  assert (select browser from private.error_reports where path = '/flood' limit 1) = 'Chrome on Android', 'Chrome on Android';
  assert not exists (select 1 from private.error_reports where message like '%203.0.113%' or stack like '%203.0.113%'), 'no address stored';
end $$;

select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- buyer
set role authenticated;
do $$ begin
  perform set_config('request.headers', '{"user-agent":"Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/130.0 Safari/537.36"}', false);
  perform public.report_error('server', '[42883] function public.missing() does not exist', null, '/orders', null);
  perform pg_temp.expect_error('select public.admin_errors()', '%Local Root team%');
  perform pg_temp.expect_error('select public.admin_set_error_fixed(1)', '%Local Root team%');
end $$;
reset role;
do $$ begin
  assert (select user_id = '10000000-0000-4000-8000-000000000001' and browser = 'Chrome on Mac' and not mobile
            from private.error_reports where kind = 'server'), 'signed-in account kept';
end $$;

select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare
  r jsonb;
  v_id bigint;
begin
  r := public.admin_errors();
  assert (r ->> 'open')::int = 35 and (r ->> 'fixed')::int = 0, 'open count: ' || (r - 'list')::text;
  assert r -> 'list' -> 0 ->> 'kind' = 'server' and r -> 'list' -> 0 ->> 'who' = 'Sam Gallant', 'newest first, with the account: ' || (r -> 'list' -> 0)::text;
  v_id := (r -> 'list' -> 0 ->> 'id')::bigint;
  perform public.admin_set_error_fixed(v_id);
  r := public.admin_errors(true);
  assert (r ->> 'fixed')::int = 1 and (r -> 'list' -> 0 ->> 'id')::bigint = v_id, 'moved to fixed';
  perform pg_temp.expect_error('select public.admin_set_error_fixed(-1)', '%isn’t there any more%');
  -- It happens again: back to open.
  perform public.report_error('server', '[42883] function public.missing() does not exist', null, '/orders', null);
  r := public.admin_errors();
  assert (r ->> 'fixed')::int = 0 and (r -> 'list' -> 0 ->> 'id')::bigint = v_id and (r -> 'list' -> 0 ->> 'hits')::int = 2, 'came back after the fix';
end $$;
reset role;
do $$ begin
  assert exists (select 1 from private.admin_log where action = 'error_fixed'), 'marking fixed is logged';
end $$;

-- ================================================================ licence photos and small producers
insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-0000000000f1', 'bea@example.org', '{"full_name":"Bea Keeper","phone":"(506) 555-0181"}'),
  ('10000000-0000-4000-8000-0000000000f2', 'paul@example.org', '{"full_name":"Paul Photo","phone":"(506) 555-0182"}');
create temp table t_apply (name text primary key, body jsonb);
insert into t_apply values
  ('fisher', '{"kind":"fisher","display_name":"Paul Photo","business_name":"Paul''s boat","products":["lobster"],"areas":{"lobster":"LFA 25"},
     "pin":{"pin_type":"pickup","place_name":"Shediac wharf lot","area_label":"Shediac","lat":46.23,"lng":-64.52}}'),
  ('farmer', '{"kind":"farmer","display_name":"Bea Keeper","business_name":"Bea''s Garden","products":["carrots"],"credentials":[],
     "pin":{"pin_type":"pickup","place_name":"Memramcook church lot","area_label":"Memramcook","lat":46.0,"lng":-64.55}}');
grant select on t_apply to authenticated, anon;

-- Paul, a fisher, sends a photo of his licence instead of typing the number.
select pg_temp.login('10000000-0000-4000-8000-0000000000f2');
set role authenticated;
do $$
declare
  me text := '10000000-0000-4000-8000-0000000000f2';
  base jsonb := (select body from t_apply where name = 'fisher');
  r jsonb;
begin
  insert into storage.objects (bucket_id, name, owner) values ('seller-documents', me || '/licence-1.jpg', auth.uid());
  perform pg_temp.expect_error($q$insert into storage.objects (bucket_id, name) values ('seller-documents', '10000000-0000-4000-8000-0000000000f1/x.jpg')$q$, '%row-level security%');
  -- A fisher always needs a licence: "no registration" doesn't help.
  perform pg_temp.expect_error(format('select public.submit_seller_application(%L::jsonb)',
    base || '{"no_registration":true,"credentials":[]}'), '%licence or registration%');
  -- A photo in someone else's folder doesn't count.
  perform pg_temp.expect_error(format('select public.submit_seller_application(%L::jsonb)',
    base || jsonb_build_object('credentials', jsonb_build_array(jsonb_build_object('type', 'fishing_licence', 'number', '', 'photo', '10000000-0000-4000-8000-0000000000f1/x.jpg')))),
    '%licence or registration%');
  -- His own photo does, with no number.
  r := public.submit_seller_application(base || jsonb_build_object('credentials',
         jsonb_build_array(jsonb_build_object('type', 'fishing_licence', 'number', '', 'photo', me || '/licence-1.jpg'))));
  assert (select photo_path from public.seller_credentials where seller_id = (r ->> 'seller_id')::uuid) = me || '/licence-1.jpg', 'licence photo kept';
  assert (select number from public.seller_credentials where seller_id = (r ->> 'seller_id')::uuid) = '', 'no number needed with a photo';
  assert not (select small_producer from public.sellers where id = (r ->> 'seller_id')::uuid), 'a fisher is never a small producer';
end $$;
reset role;

-- Bea, a gardener with no farm registration, applies as a small producer.
select pg_temp.login('10000000-0000-4000-8000-0000000000f1');
set role authenticated;
do $$
declare
  base jsonb := (select body from t_apply where name = 'farmer');
  r jsonb;
begin
  assert not exists (select 1 from storage.objects where bucket_id = 'seller-documents'), 'other people''s licence photos are hidden';
  perform pg_temp.expect_error(format('select public.submit_seller_application(%L::jsonb)', base), '%licence or registration%');
  r := public.submit_seller_application(base || '{"no_registration":true}');
  assert (select small_producer from public.sellers where id = (r ->> 'seller_id')::uuid), 'small producer';
  perform pg_temp.expect_error(format('select public.admin_forget_licence_photos(%L)', r ->> 'seller_id'), '%team can do this%');
end $$;
reset role;

-- The team sees the photo, approves both, deletes the photo and forgets it.
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare
  bea uuid := (select id from public.sellers where display_name = 'Bea Keeper');
  paul uuid := (select id from public.sellers where display_name = 'Paul Photo');
begin
  assert exists (select 1 from storage.objects where bucket_id = 'seller-documents'), 'the team sees licence photos';
  perform public.admin_set_seller_status(bea, 'approved');
  perform public.admin_set_seller_status(paul, 'approved');
  assert (select verified_note from public.sellers where id = bea) = 'Small producer, checked by Local Root', 'small producer note';
  assert (select verified_note from public.sellers where id = paul) = 'Fishing licence checked', 'licence note';
  delete from storage.objects where bucket_id = 'seller-documents' and name like '10000000-0000-4000-8000-0000000000f2/%';
  assert public.admin_forget_licence_photos(paul) = 1, 'one photo forgotten';
  assert not exists (select 1 from public.seller_credentials where seller_id = paul and photo_path is not null), 'no photo left';
  perform public.admin_issue_roll(bea, 5);
end $$;
reset role;

-- Buyers see who is licensed and who is a small producer.
select pg_temp.login(null);
set role anon;
do $$ begin
  assert (select small_producer and not licensed from public.seller_directory where display_name = 'Bea Keeper'), 'Bea shows as a small producer';
  assert (select licensed and not small_producer from public.seller_directory where display_name = 'Paul Photo'), 'Paul shows as licensed';
end $$;
reset role;

-- Bea's carrots pass the seller check without a farm registration.
select pg_temp.login('10000000-0000-4000-8000-0000000000f1');
set role authenticated;
do $$
declare r jsonb; v_code text := (select code from public.labels where status = 'blank' order by code limit 1);
begin
  r := public.create_batch(v_code, 'carrots', 20, 2.50, 'pin', null, now() - interval '2 minutes', null, null);
  assert (select (c ->> 'ok')::boolean from jsonb_array_elements(r -> 'checks') c where c ->> 'key' = 'seller'), 'small producer passes the seller check: ' || r::text;
  assert (select c ->> 'detail' from jsonb_array_elements(r -> 'checks') c where c ->> 'key' = 'seller') = 'Small producer, checked by Local Root', 'says small producer';
end $$;
reset role;
do $$ begin
  assert exists (select 1 from private.admin_log where action = 'licence_photos_deleted'), 'deleting licence photos is logged';
end $$;

-- ================================================================ follow a seller
do $$ begin
  assert (select count(*) from public.follows) = 1
     and exists (select 1 from public.follows where buyer_id = '10000000-0000-4000-8000-000000000001' and seller_id = '20000000-0000-4000-8000-000000000001'),
    'the only follow to start with is the demo one: Sam follows Marc';
end $$;
select pg_temp.login(null);
set role anon;
do $$ begin
  perform pg_temp.expect_error('select public.my_follower_notices()', '%permission denied%');
  perform pg_temp.expect_error('select public.seen_follower_notices()', '%permission denied%');
  perform pg_temp.expect_error('select * from public.follows', '%permission denied%');
  perform pg_temp.expect_error($q$select public.follow_seller('20000000-0000-4000-8000-000000000001')$q$, '%permission denied%');
  perform pg_temp.expect_error('select public.my_follows()', '%permission denied%');
  perform pg_temp.expect_error('select public.my_follower_count()', '%permission denied%');
  perform pg_temp.expect_error('select private.send_follow_emails()', '%permission denied%');
  perform pg_temp.expect_error($q$select public.set_follow_notify('20000000-0000-4000-8000-000000000001', true, null)$q$, '%permission denied%');
  perform pg_temp.expect_error('select public.my_followers()', '%permission denied%');
  -- A seller's page shows how many follow them (never who) to anyone.
  assert (public.seller_stats('20000000-0000-4000-8000-000000000001') ->> 'followers')::int >= 1, 'anyone can see how many follow Marc';
  assert (public.seller_stats('20000000-0000-4000-8000-000000000001') ->> 'listed')::int >= 1, 'and how many batches he has listed';
  assert public.seller_stats('20000000-0000-4000-8000-000000000001') ->> 'since' is null, 'no start date for an example seller';
  assert public.seller_stats(gen_random_uuid()) is null, 'nothing for someone who isn''t a seller';
  -- The stop link works without signing in, but only with a real token.
  assert not (public.follow_emails_by_link('nope') ->> 'ok')::boolean, 'a made-up stop link does nothing';
  assert not (public.follow_emails_by_link(repeat('a', 64)) ->> 'ok')::boolean, 'an unknown stop link does nothing';
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-0000000000fe');  -- Rita, a real buyer
set role authenticated;
do $$
declare
  r jsonb;
  nora uuid := (select seller_id from public.seller_directory where display_name = 'Nora Gallant');
begin
  r := public.follow_seller(nora);
  assert (r ->> 'emails')::boolean and r -> 'sellers' -> 0 ->> 'display_name' = 'Nora Gallant', 'Rita follows Nora: ' || r::text;
  assert not (r -> 'sellers' -> 0 ->> 'notify_all')::boolean and r -> 'sellers' -> 0 -> 'notify' = '[]'::jsonb, 'following alone asks for no email: ' || r::text;
  r := public.follow_seller(nora);
  assert jsonb_array_length(r -> 'sellers') = 1, 'following twice is still one follow';
  r := public.follow_seller('20000000-0000-4000-8000-000000000001');  -- Marc, an example seller
  assert jsonb_array_length(r -> 'sellers') = 2, 'Rita follows two sellers';
  assert (select count(*) from public.follows) = 2, 'Rita sees her own two follows';
  -- Not for someone else, and only approved sellers.
  perform pg_temp.expect_error(format($q$insert into public.follows (buyer_id, seller_id) values ('10000000-0000-4000-8000-000000000001', %L)$q$, nora), '%row-level security%');
  perform pg_temp.expect_error('select public.follow_seller(gen_random_uuid())', '%isn’t on Local Root%');
  assert public.my_follower_count() = 0, 'a buyer has no followers';
  -- Pick the foods to hear about: unknown ones are dropped, and only for sellers you follow.
  r := public.set_follow_notify(nora, false, array['squash', 'carrots', 'not-a-food']);
  assert (select notify @> '{squash,carrots}' and cardinality(notify) = 2 and not notify_all from public.follows where seller_id = nora), 'Rita picks squash and carrots: ' || r::text;
  r := public.set_follow_notify(nora, true, array['squash']);
  assert (select notify_all and cardinality(notify) = 0 from public.follows where seller_id = nora), 'or anything new';
  r := public.set_follow_notify(nora, false, '{}');
  assert (select not notify_all and cardinality(notify) = 0 from public.follows where seller_id = nora), 'or nothing';
  perform pg_temp.expect_error($q$select public.set_follow_notify('20000000-0000-4000-8000-000000000002', true, null)$q$, '%Follow this seller first%');
  -- The seller's bell is for sellers.
  assert public.my_follower_notices() is null, 'a buyer has no seller notifications';
  perform pg_temp.expect_error('select public.seen_follower_notices()', '%Only sellers%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- Sam, the example buyer
set role authenticated;
do $$
declare
  r jsonb;
  v int;
  nora uuid := (select seller_id from public.seller_directory where display_name = 'Nora Gallant');
begin
  r := public.my_follows();
  assert jsonb_array_length(r -> 'sellers') = 1 and r -> 'sellers' -> 0 ->> 'display_name' = 'Marc Leblanc', 'the demo buyer starts out following Marc: ' || r::text;
  assert (r -> 'sellers' -> 0 ->> 'live')::int > 0, 'with how many batches are for sale';
  assert r -> 'sellers' -> 0 -> 'notify' = '["smelt", "lobster"]'::jsonb and not (r -> 'sellers' -> 0 ->> 'notify_all')::boolean,
    'and emails about Marc''s smelt and lobster: ' || r::text;
  perform public.follow_seller(nora);
  perform public.follow_seller('20000000-0000-4000-8000-000000000002');  -- Lise
  select count(*) into v from public.follows;   assert v = 3, 'Sam sees his own three follows, got ' || v;
  assert not exists (select 1 from public.follows where buyer_id <> auth.uid()), 'and nobody else''s';
  -- Someone else's follows can't be removed or taken over.
  delete from public.follows where buyer_id = '10000000-0000-4000-8000-0000000000fe';
  get diagnostics v = row_count;
  assert v = 0, 'cannot remove Rita''s follows';
  perform pg_temp.expect_error('update public.follows set buyer_id = auth.uid()', '%permission denied%');
  r := public.unfollow_seller('20000000-0000-4000-8000-000000000002');
  assert jsonb_array_length(r -> 'sellers') = 2, 'Sam unfollowed Lise';
  perform public.follow_seller('20000000-0000-4000-8000-000000000002');  -- and back, for the reset below
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000002');  -- Marc
set role authenticated;
do $$ begin
  assert public.my_follower_count() = 2, 'Marc sees that two people follow him';
  assert not exists (select 1 from public.follows), 'but not who they are';
  perform pg_temp.expect_error($q$select public.follow_seller('20000000-0000-4000-8000-000000000001')$q$, '%That’s you%');
  perform pg_temp.expect_error($q$insert into public.follows (buyer_id, seller_id) values (auth.uid(), '20000000-0000-4000-8000-000000000001')$q$, '%row-level security%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-0000000000ff');  -- Nora
set role authenticated;
do $$ begin
  assert public.my_follower_count() = 2, 'Nora sees that two people follow her';
  assert not exists (select 1 from public.follows), 'but not who they are';
end $$;
reset role;

-- ================================================================ the daily email to followers
-- Yesterday at noon (Moncton) is "day 1". Rita (real) and Sam (example) both follow Nora (real) and Marc (example).
create temp table t_follow (day1 timestamptz, nora uuid);
insert into t_follow
select ((now() at time zone 'America/Moncton')::date - 1 + time '12:00') at time zone 'America/Moncton',
       (select id from public.sellers where display_name = 'Nora Gallant');
do $$
declare
  d timestamptz := (select day1 from t_follow);
  nora uuid := (select nora from t_follow);
  n int;
begin
  update public.follows set created_at = d - interval '3 days';
  update public.batches set created_at = d - interval '20 days' where seller_id = nora;
  -- Before day 1's email: Nora lists squash; Marc (an example seller) lists lobster, which never goes out by email.
  insert into public.batches (seller_id, product_id, qty_total, qty_left, price, status, pickup_place, created_at)
  values (nora, 'squash', 30, 30, 2.5, 'live', 'Dieppe Market parking', d - interval '2 hours'),
         ('20000000-0000-4000-8000-000000000001', 'lobster', 40, 40, 8.5, 'live', 'Pointe-du-Chêne wharf', d - interval '1 hour');

  -- Following alone, or picking only carrots, sends nothing about Nora's squash, and nobody is counted as emailed.
  assert private.send_follow_emails(d) = 0, 'no email without picked foods';
  update public.follows set notify = '{carrots}' where buyer_id = '10000000-0000-4000-8000-0000000000fe' and seller_id = nora;
  assert private.send_follow_emails(d) = 0, 'no email about foods Rita didn''t pick';
  assert (select last_sent_on from private.follow_emails where buyer_id = '10000000-0000-4000-8000-0000000000fe') is null, 'and Rita isn''t counted as emailed';
  update public.follows set notify = '{squash,carrots}' where buyer_id = '10000000-0000-4000-8000-0000000000fe' and seller_id = nora;

  n := private.send_follow_emails(d);
  assert n = 1, 'one email on day 1, to Rita only, got ' || n;
  assert (select count(*) from private.email_log where kind = 'follow_news' and recipient = 'real.buyer@example.org') = 1, 'Rita got one email';
  assert (select subject from private.email_log where kind = 'follow_news' and recipient = 'real.buyer@example.org') = 'New from Nora Gallant: squash',
    'about Nora''s squash only: ' || (select subject from private.email_log where kind = 'follow_news');
  assert not exists (select 1 from private.email_log where kind = 'follow_news' and recipient ilike '%@example.com'), 'no follower email to example accounts';
  assert (select last_sent_on from private.follow_emails where buyer_id = '10000000-0000-4000-8000-000000000001') is null, 'Sam is never counted as emailed';

  -- Nora lists more that afternoon: no second email the same day.
  insert into public.batches (seller_id, product_id, qty_total, qty_left, price, status, created_at)
  values (nora, 'squash', 10, 10, 2.75, 'live', d + interval '1 hour');
  assert private.send_follow_emails(d + interval '2 hours') = 0, 'at most one email per buyer per day';
  assert private.send_follow_emails(d + interval '3 hours') = 0, 'still one, however often the job runs';
  assert (select count(*) from private.email_log where kind = 'follow_news') = 1, 'still one email in all';

  -- A batch the team approves the next morning counts from when it was approved.
  insert into public.batches (seller_id, product_id, qty_total, qty_left, price, status, created_at, reviewed_at)
  values (nora, 'carrots', 15, 15, 6, 'live', d - interval '5 days', d + interval '23 hours');

  -- Day 2: the afternoon squash and the approved carrots, in one email.
  n := private.send_follow_emails(d + interval '1 day');
  assert n = 1, 'one email on day 2, got ' || n;
  assert (select count(*) from private.email_log where kind = 'follow_news' and recipient = 'real.buyer@example.org') = 2, 'Rita''s second email';
  assert (select subject from private.email_log where kind = 'follow_news' order by id desc limit 1) = 'New from Nora Gallant: carrots, squash',
    'day 2 has only what''s new: ' || (select subject from private.email_log where kind = 'follow_news' order by id desc limit 1);

  -- The daily cap: none at all when it is 0, and nobody is marked as emailed.
  insert into public.batches (seller_id, product_id, qty_total, qty_left, price, status, created_at)
  values (nora, 'squash', 5, 5, 2.5, 'live', d + interval '1 day 2 hours');
  update private.settings set value = '0' where key = 'follow.max_emails_per_day';
  assert private.send_follow_emails(d + interval '2 days') = 0, 'no emails past the daily cap';
  update private.settings set value = '50' where key = 'follow.max_emails_per_day';

  -- The job sends only at the set hour.
  update private.settings set value = to_jsonb((extract(hour from now() at time zone 'America/Moncton')::int + 1) % 24) where key = 'follow.email_hour';
  assert private.follow_email_job() = 0, 'nothing outside the set hour';

  -- Each email has a stop link and a one-click unsubscribe header.
  assert private.email_html('Hi', array['x'], null, null, 'https://localroot.ca/stop-emails?t=abc') like '%href="https://localroot.ca/stop-emails?t=abc"%Stop these emails%',
    'stop link in the footer';
  assert private.email_html('Hi', array['x']) not like '%Stop these emails%', 'other emails have no stop link';
end $$;
create temp table t_stop as select stop_token from private.follow_emails where buyer_id = '10000000-0000-4000-8000-0000000000fe';
grant select on t_stop to anon;

-- "Stop these emails", with one tap and no sign-in.
select pg_temp.login(null);
set role anon;
do $$
declare r jsonb;
begin
  r := public.follow_emails_by_link((select stop_token from t_stop));
  assert (r ->> 'ok')::boolean and not (r ->> 'emails')::boolean, 'stopped: ' || r::text;
end $$;
reset role;
do $$ begin
  assert private.send_follow_emails((select day1 from t_follow) + interval '2 days') = 0, 'no email once stopped';
end $$;
set role anon;
do $$ begin
  assert (public.follow_emails_by_link((select stop_token from t_stop), true) ->> 'emails')::boolean, 'turned back on from the same link';
end $$;
reset role;

-- Rita turns them off in Account; the demo reset keeps real people's follows.
select pg_temp.login('10000000-0000-4000-8000-0000000000fe');
set role authenticated;
do $$ begin
  assert not (public.set_follow_emails(false) ->> 'emails')::boolean, 'emails off from Account';
  assert not (public.my_follows() ->> 'emails')::boolean, 'and it stays off';
  assert (public.set_follow_notify('20000000-0000-4000-8000-000000000001', false, '{lobster}') ->> 'emails')::boolean, 'picking a food turns the emails back on';
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
select public.reset_demo();
reset role;
do $$ begin
  assert exists (select 1 from public.follows where buyer_id = '10000000-0000-4000-8000-0000000000fe' and seller_id = '20000000-0000-4000-8000-000000000001' and notify = '{lobster}'),
    'a real buyer still follows Marc after the reset, with her picks';
  assert exists (select 1 from public.follows where buyer_id = '10000000-0000-4000-8000-000000000001' and seller_id = '20000000-0000-4000-8000-000000000001'),
    'Sam follows Marc again';
  assert not exists (select 1 from public.follows where buyer_id = '10000000-0000-4000-8000-000000000001' and seller_id = '20000000-0000-4000-8000-000000000002'),
    'Sam''s demo follow of Lise is reset';
  assert exists (select 1 from public.follows where buyer_id = '10000000-0000-4000-8000-000000000001' and seller_id = (select nora from t_follow)),
    'follows of real sellers are untouched';
  assert not exists (select 1 from private.kept_follows), 'nothing left aside';
end $$;

-- Nora sees how many people follow her, and nothing else: not who, not what they picked.
select pg_temp.login('10000000-0000-4000-8000-0000000000ff');
set role authenticated;
do $$
declare r jsonb := public.my_followers();
begin
  assert r = '{"followers": 2}'::jsonb, 'Nora sees only her follower count: ' || r::text;
  -- Her bell: two new followers, newest first, only when they followed.
  r := public.my_follower_notices();
  assert (r ->> 'unseen')::int = 2 and jsonb_array_length(r -> 'items') = 2, 'Nora has two new followers: ' || r::text;
  assert (r -> 'items' -> 0 ->> 'at')::timestamptz >= (r -> 'items' -> 1 ->> 'at')::timestamptz, 'newest first';
  assert (select bool_and((i ->> 'new')::boolean and (select count(*) from jsonb_object_keys(i)) = 2) from jsonb_array_elements(r -> 'items') i),
    'both new, and nothing but when and new: ' || r::text;
  perform public.seen_follower_notices();
  r := public.my_follower_notices();
  assert (r ->> 'unseen')::int = 0 and jsonb_array_length(r -> 'items') = 2, 'after opening the bell nothing is new: ' || r::text;
  assert not (select bool_or((i ->> 'new')::boolean) from jsonb_array_elements(r -> 'items') i), 'and no item is marked new';
end $$;
reset role;

-- ================================================================ seconds
-- The example world has seconds apples, listed at about half price.
select pg_temp.login(null);
set role anon;
do $$ begin
  assert (select seconds and price = 3.25 and seconds_note like 'Bruises%' from public.batches where id = '30000000-0000-4000-8000-000000000101'),
    'the example seconds apples are listed';
  assert (select count(*) from public.batches where status = 'live' and seconds) = 1, 'one seconds listing in the example world';
end $$;
reset role;

-- Lise lists carrots as seconds. The note is trimmed, and kept only for seconds.
select pg_temp.login('10000000-0000-4000-8000-000000000003');
set role authenticated;
do $$
declare r jsonb;
begin
  r := public.create_batch(p_code => (select code from public.labels where status = 'blank' and batch_id is null order by code limit 1),
                           p_product => 'carrots', p_qty => 10, p_price => 3, p_pickup => 'pin', p_photo_path => null,
                           p_photo_taken_at => now(), p_photo_lat => null, p_photo_lng => null,
                           p_seconds => true, p_seconds_note => '  Odd shapes, same taste  ');
  assert (select seconds and seconds_note = 'Odd shapes, same taste' from public.batches where id = (r ->> 'batch_id')::uuid), 'seconds batch: ' || r::text;
  r := public.create_batch(p_code => (select code from public.labels where status = 'blank' and batch_id is null order by code limit 1),
                           p_product => 'carrots', p_qty => 10, p_price => 6, p_pickup => 'pin', p_photo_path => null,
                           p_photo_taken_at => now(), p_photo_lat => null, p_photo_lng => null,
                           p_seconds_note => 'not seconds, so dropped');
  assert (select not seconds and seconds_note is null from public.batches where id = (r ->> 'batch_id')::uuid), 'not seconds, no note: ' || r::text;
end $$;
reset role;

-- A picked-up seconds order comes off the batch but doesn't move the fair price.
select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$
declare o jsonb;
begin
  o := public.place_order('30000000-0000-4000-8000-000000000101', 2, 'pin');
  perform set_config('test.seconds_order', o ->> 'id', false);
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare v_id bigint := current_setting('test.seconds_order')::bigint;
begin
  perform public.set_order_status(v_id, 'confirmed');
  perform public.set_order_status(v_id, 'ready');
  perform public.set_order_status(v_id, 'picked_up');
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.price_points where order_id = current_setting('test.seconds_order')::bigint), 'seconds sales stay out of the fair price';
  assert (select qty_left from public.batches where id = '30000000-0000-4000-8000-000000000101') = 28, 'the order comes off the seconds batch';
  -- The reset brings the seconds back with the rest of the example world.
  perform private.load_sample_world();
  assert (select qty_left from public.batches where id = '30000000-0000-4000-8000-000000000101') = 30, 'reset restores the seconds apples';
  assert (select count(*) from public.label_rolls where note = 'Demo roll (seconds)') = 1, 'one seconds roll after a reset';
end $$;

select 'security and flow checks passed' as result;
