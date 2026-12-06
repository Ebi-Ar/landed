-- Checks for licensed seafood buyers and the daily seafood limit, the Nothing
-- Wasted board, "we list it for you", and the impact counter. Runs after
-- test_security_and_flows.sql (files run in name order), which ends with a
-- fresh example world.

\set ON_ERROR_STOP 1
set client_min_messages = warning;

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

-- People in the example world.
--   buyer  10000000-…-0001 (Sam)        Marc   10000000-…-0002 (fisher)
--   Lise   10000000-…-0003 (farmer)     admin  10000000-…-0004
--   Bay    10000000-…-0005 (oysters)    Verger 10000000-…-0007 (orchard)

-- ================================================================ the example world
do $$ begin
  assert (select count(*) from public.leftovers where is_sample) = 6, 'six example leftover posts';
  assert (select count(*) from public.leftovers where is_sample and status = 'open') = 2, 'two on offer';
  assert (private.impact_for(true) ->> 'leftovers_kg')::numeric = 555, 'example leftovers moved: ' || private.impact_for(true)::text;
  assert (private.impact_for(true) ->> 'seconds_kg')::numeric = 14, 'example seconds sold (10 bags of 3 lb): ' || private.impact_for(true)::text;
  assert (select kg_per_unit from public.products where slug = 'lobster') = 0.454, 'a pound of lobster';
  assert (select kg_per_unit from public.products where slug = 'potatoes') = 9.072, 'a 20 lb bag of potatoes';
  assert (select qty_total from public.batches where id = '30000000-0000-4000-8000-000000000101') = 40, '40 seconds bags listed, 10 sold';
end $$;

-- ================================================================ signed out
select pg_temp.login(null);
set role anon;
do $$
declare j jsonb;
begin
  j := public.impact_stats();
  assert j ? 'paid' and j ? 'seconds_kg' and j ? 'leftovers_kg' and j ? 'sample', 'impact counter: ' || j::text;
  perform pg_temp.expect_error('select * from public.buyer_licences', '%permission denied%');
  perform pg_temp.expect_error('select * from public.leftovers', '%permission denied%');
  perform pg_temp.expect_error('select * from public.leftover_requests', '%permission denied%');
  perform pg_temp.expect_error('select public.my_seafood_today()', '%permission denied%');
  perform pg_temp.expect_error('select public.leftover_board()', '%permission denied%');
  perform pg_temp.expect_error($q$select public.admin_add_managed_seller('{}')$q$, '%permission denied%');
end $$;
reset role;

-- ================================================================ the daily seafood limit
-- 5 kg for the test, so small orders reach it.
update private.settings set value = '5' where key = 'buyer.seafood_kg_per_day';

select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$
declare j jsonb;
begin
  j := public.my_seafood_today();
  assert not (j ->> 'licensed')::boolean and (j ->> 'left_kg')::numeric = 5, 'starts with 5 kg: ' || j::text;
  perform public.place_order('30000000-0000-4000-8000-000000000001', 10, 'pin');   -- 10 lb lobster, 4.54 kg
  j := public.my_seafood_today();
  assert (j ->> 'used_kg')::numeric = 4.54 and (j ->> 'left_kg')::numeric = 0.46, 'after 10 lb: ' || j::text;
  perform pg_temp.expect_error($q$select public.place_order('30000000-0000-4000-8000-000000000001', 2, 'pin')$q$,
    'Without a seafood buyer’s licence, you can order up to 5 kg%You can order 1 lb of lobster more today.%Add it under Account.');
  perform pg_temp.expect_error($q$select public.place_order('30000000-0000-4000-8000-000000000006', 1, 'pin')$q$,
    '%You’ve reached today’s limit.%');                                            -- a dozen oysters, 1.2 kg
  perform public.place_order('30000000-0000-4000-8000-000000000001', 1, 'pin');    -- 1 more lb still fits
  perform public.place_order('30000000-0000-4000-8000-000000000003', 2, 'pin');    -- potatoes have no limit
end $$;
reset role;

-- A declined order stops counting.
select pg_temp.login('10000000-0000-4000-8000-000000000002');
set role authenticated;
do $$
begin
  perform public.set_order_status((select id from public.orders where buyer_id = '10000000-0000-4000-8000-000000000001'
                                    and batch_id = '30000000-0000-4000-8000-000000000001' and qty = 10), 'declined');
end $$;
reset role;

-- ================================================================ sending a licence
select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$
declare j jsonb;
begin
  assert (public.my_seafood_today() ->> 'used_kg')::numeric = 0.45, 'the declined 10 lb no longer counts';
  perform pg_temp.expect_error($q$select public.submit_buyer_licence('', 'FB-1', null)$q$, 'Add the business name%');
  perform pg_temp.expect_error($q$select public.submit_buyer_licence('Chez Sam', '', null)$q$, 'Add the licence number or a photo%');
  perform pg_temp.expect_error($q$select public.submit_buyer_licence('Chez Sam', null, '10000000-0000-4000-8000-000000000002/x.jpg')$q$, 'That photo can’t be used%');
  j := public.submit_buyer_licence('  Chez Sam  ', 'NB fish buyer 4471', '10000000-0000-4000-8000-000000000001/licence_1.jpg');
  assert j ->> 'status' = 'pending' and j ->> 'business_name' = 'Chez Sam', 'licence sent: ' || j::text;
  assert (select count(*) from public.buyer_licences) = 1, 'the buyer sees their own licence';
  -- Still the limit while it's waiting.
  perform pg_temp.expect_error($q$select public.place_order('30000000-0000-4000-8000-000000000001', 20, 'pin')$q$, 'Without a seafood buyer’s licence%');
  perform pg_temp.expect_error($q$select public.admin_set_buyer_licence('10000000-0000-4000-8000-000000000001', 'approved')$q$, 'Only the Local Root team%');
  perform pg_temp.expect_error('select public.admin_buyer_licences()', 'Only the Local Root team%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000002');  -- Marc can't see it
set role authenticated;
do $$ begin
  assert (select count(*) from public.buyer_licences) = 0, 'other people don''t see a buyer''s licence';
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- admin
set role authenticated;
do $$
declare j jsonb;
begin
  j := public.admin_buyer_licences();
  assert jsonb_array_length(j) = 1 and j -> 0 ->> 'email' = 'buyer@example.com' and j -> 0 ->> 'photo_path' is not null, 'team sees the licence: ' || j::text;
  perform public.admin_set_buyer_licence('10000000-0000-4000-8000-000000000001', 'approved');
  assert (select status = 'approved' and photo_path is null and checked_by is not null from public.buyer_licences), 'approved, photo forgotten';
  perform pg_temp.expect_error($q$select public.admin_set_buyer_licence('10000000-0000-4000-8000-000000000001', 'pending')$q$, 'Approve it or turn it down');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$
begin
  assert (public.my_seafood_today() ->> 'licensed')::boolean, 'licensed now';
  perform public.place_order('30000000-0000-4000-8000-000000000001', 20, 'pin');   -- 9 kg, over the limit, fine with a licence
  perform public.withdraw_buyer_licence();
  assert not (public.my_seafood_today() ->> 'licensed')::boolean, 'licence taken off';
end $$;
reset role;
update private.settings set value = '50' where key = 'buyer.seafood_kg_per_day';

-- ================================================================ Nothing Wasted
select pg_temp.login('10000000-0000-4000-8000-000000000001');  -- a buyer, not a seller
set role authenticated;
do $$ begin
  perform pg_temp.expect_error('select public.leftover_board()', 'Only approved sellers%');
  perform pg_temp.expect_error($q$select public.post_leftover('shells', 10)$q$, 'Only approved sellers%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000002');  -- Marc, fisher
set role authenticated;
do $$
declare j jsonb; v_id bigint;
begin
  j := public.leftover_board();
  assert not (j ->> 'can_request')::boolean and (j ->> 'can_post_sea')::boolean and not (j ->> 'can_post_land')::boolean, 'a fisher posts sea leftovers';
  assert jsonb_array_length(j -> 'mine') = 2, 'Marc''s two posts: ' || (j -> 'mine')::text;
  assert jsonb_array_length(j -> 'open') = 1 and j -> 'open' -> 0 ->> 'kind' = 'shells', 'Bay Shore''s shells on offer';
  assert j -> 'open' -> 0 -> 'requests' = 'null'::jsonb, 'others don''t see who asked for a post';
  perform pg_temp.expect_error($q$select public.post_leftover('produce_feed', 10)$q$, 'Spoiled fruit and vegetables come from farms%');
  perform pg_temp.expect_error($q$select public.post_leftover('shells', 0)$q$, 'Add about how many kg%');
  perform pg_temp.expect_error($q$select public.post_leftover('shells', 10, '2020-01-01')$q$, 'Pick a day in the next two months');
  v_id := public.post_leftover('shells', 120, null, '  Lobster shells from the cannery run  ');
  perform set_config('test.shells', v_id::text, false);
  perform pg_temp.expect_error(format('select public.request_leftover(%s)', (j -> 'open' -> 0 ->> 'id')), 'Leftovers go to farms%');
end $$;
reset role;
do $$ begin
  assert (select is_sample and note = 'Lobster shells from the cannery run' from public.leftovers where id = current_setting('test.shells')::bigint),
    'posted, trimmed, and an example because Marc is one';
end $$;

select pg_temp.login('10000000-0000-4000-8000-000000000003');  -- Lise, farmer
set role authenticated;
do $$
declare j jsonb; v_req bigint; v_shells bigint := current_setting('test.shells')::bigint;
begin
  j := public.leftover_board();
  assert (j ->> 'can_request')::boolean and not (j ->> 'can_post_sea')::boolean, 'a farm asks for leftovers';
  assert jsonb_array_length(j -> 'open') = 3, 'Marc''s fish waste and shells, and Bay Shore''s shells: ' || (j -> 'open')::text;
  assert (j -> 'open' -> 0 ->> 'km') is not null, 'distance from the farm';
  perform pg_temp.expect_error($q$select public.post_leftover('shells', 10)$q$, 'Shells and fish waste come from fishers%');
  v_req := public.request_leftover(v_shells, true, 'For the compost pile');
  perform set_config('test.req', v_req::text, false);
  perform pg_temp.expect_error(format('select public.request_leftover(%s)', v_shells), 'You already asked for this');
  perform pg_temp.expect_error(format('select public.answer_leftover_request(%s, true)', v_req), 'Only the person who posted it can answer');
  perform pg_temp.expect_error(format('select public.complete_leftover(%s)', v_req), 'Say yes to the request first');
  j := public.leftover_board();
  -- She already has two from the example world: Verger's apples (accepted) and Denise's scallop waste (done).
  assert jsonb_array_length(j -> 'open') = 2 and jsonb_array_length(j -> 'asked') = 3, 'asked moves out of the open list: ' || j::text;
  assert exists (select 1 from jsonb_array_elements(j -> 'asked') x where (x -> 'my_request' ->> 'id')::bigint = v_req
                   and x -> 'my_request' ->> 'status' = 'requested' and x -> 'my_request' ->> 'seller_phone' is null), 'no phone until accepted';
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000002');  -- Marc says yes
set role authenticated;
do $$
declare j jsonb; v_req bigint := current_setting('test.req')::bigint; v_post jsonb;
begin
  select x into v_post from jsonb_array_elements(public.leftover_board() -> 'mine') x where (x ->> 'id')::bigint = current_setting('test.shells')::bigint;
  assert v_post -> 'requests' -> 0 -> 'farm' ->> 'display_name' = 'Lise Ouellette' and v_post -> 'requests' -> 0 -> 'farm' ->> 'phone' is null, 'Marc sees who asked';
  perform public.answer_leftover_request(v_req, true);
  select x into v_post from jsonb_array_elements(public.leftover_board() -> 'mine') x where (x ->> 'id')::bigint = current_setting('test.shells')::bigint;
  assert v_post ->> 'status' = 'claimed' and v_post -> 'requests' -> 0 -> 'farm' ->> 'phone' = '(506) 555-0187', 'claimed, and Lise''s number shows: ' || v_post::text;
  perform pg_temp.expect_error(format('select public.answer_leftover_request(%s, false)', v_req), 'This request was already answered');
  perform pg_temp.expect_error(format('select public.admin_set_delivery(%s, 25, %L)', v_req, 'Friday'), 'Only the Local Root team%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000004');  -- the team books the delivery
set role authenticated;
do $$
declare v_req bigint := current_setting('test.req')::bigint;
begin
  assert jsonb_array_length(public.admin_leftovers()) >= 7, 'the team sees every post';
  perform pg_temp.expect_error(format('select public.admin_set_delivery(%s, 25, %L)', v_req, ''), 'Add the delivery day');
  perform public.admin_set_delivery(v_req, 25, 'Friday morning');
end $$;
reset role;
do $$ begin
  assert (select delivery_fee = 25 and delivery_when = 'Friday morning' from public.leftover_requests where id = current_setting('test.req')::bigint), 'delivery booked';
end $$;

select pg_temp.login('10000000-0000-4000-8000-000000000003');  -- Lise: delivered, and she changes her mind on another
set role authenticated;
do $$
declare v_req bigint := current_setting('test.req')::bigint; j jsonb; v_other bigint;
begin
  j := public.leftover_board();
  assert exists (select 1 from jsonb_array_elements(j -> 'asked') x where (x -> 'my_request' ->> 'id')::bigint = v_req
                   and x -> 'my_request' ->> 'seller_phone' = '(506) 555-0142' and x -> 'my_request' ->> 'delivery_when' = 'Friday morning'),
    'Lise sees Marc''s number once accepted, and the delivery day';
  perform public.complete_leftover(v_req, 90);
  select (x ->> 'id')::bigint into v_other from jsonb_array_elements(j -> 'open') x where x ->> 'kind' = 'fish_waste';
  perform set_config('test.fish_post', v_other::text, false);
  v_other := public.request_leftover(v_other, false);
  perform public.cancel_leftover_request(v_other);
  assert exists (select 1 from jsonb_array_elements(public.leftover_board() -> 'asked') x
                  where (x -> 'my_request' ->> 'id')::bigint = v_other and x -> 'my_request' ->> 'status' = 'cancelled'), 'cancelled';
  v_other := public.request_leftover(current_setting('test.fish_post')::bigint, false, 'Asking again');
  perform set_config('test.fish_req', v_other::text, false);
end $$;
reset role;
do $$ begin
  assert (select status = 'done' and kg_moved = 90 from public.leftover_requests where id = current_setting('test.req')::bigint), 'done, 90 kg';
  assert (select status = 'done' from public.leftovers where id = current_setting('test.shells')::bigint), 'post done';
  assert (select status = 'requested' and note = 'Asking again' from public.leftover_requests where id = current_setting('test.fish_req')::bigint), 'asked again';
  assert (private.impact_for(true) ->> 'leftovers_kg')::numeric = 645, 'example world now 555 + 90 kg: ' || private.impact_for(true)::text;
end $$;

select pg_temp.login('10000000-0000-4000-8000-000000000002');  -- Marc takes his fish waste off the board
set role authenticated;
do $$
declare v_id bigint := current_setting('test.fish_post')::bigint;
begin
  perform public.withdraw_leftover(v_id);
  perform pg_temp.expect_error(format('select public.withdraw_leftover(%s)', v_id), 'This post is already withdrawn');
end $$;
reset role;
do $$ begin
  assert (select status = 'withdrawn' from public.leftovers where id = current_setting('test.fish_post')::bigint), 'withdrawn';
  assert (select status = 'cancelled' from public.leftover_requests where id = current_setting('test.fish_req')::bigint), 'Lise''s request is cancelled with it';
end $$;

-- ================================================================ we list it for you
select pg_temp.login('10000000-0000-4000-8000-000000000003');
set role authenticated;
do $$ begin
  perform pg_temp.expect_error($q$select public.admin_add_managed_seller('{"name":"X"}')$q$, 'Only the Local Root team%');
  perform pg_temp.expect_error('select public.admin_managed()', 'Only the Local Root team%');
end $$;
reset role;

select pg_temp.login('10000000-0000-4000-8000-000000000004');
set role authenticated;
do $$
declare
  v_seller uuid;
  p jsonb := '{"name":"Gérald Roy","business_name":"Roy farm","kind":"farmer","phone":"(506) 555-0190",
               "place_name":"Roy farm stand, Route 134","area_label":"Cocagne","site_kind":"farm","lat":46.33,"lng":-64.62,
               "hours_text":"Saturdays 9 to 2","products":["potatoes","carrots"],"contact_note":"Calls back in the evening"}';
  r jsonb;
  m jsonb;
begin
  perform pg_temp.expect_error(format('select public.admin_add_managed_seller(%L)', p - 'phone'), 'Add a phone number%');
  perform pg_temp.expect_error(format('select public.admin_add_managed_seller(%L)', p || '{"products":["lobster"]}'), 'Live lobster doesn’t fit a farmer%');
  perform pg_temp.expect_error(format('select public.admin_add_managed_seller(%L)', p || '{"lat":10}'), 'Pick a place in the Maritimes');
  v_seller := public.admin_add_managed_seller(p);
  perform set_config('test.managed', v_seller::text, false);
  assert (select managed and status = 'approved' and verified_note = 'Checked in person by Local Root' from public.sellers where id = v_seller), 'added and approved';
  perform pg_temp.expect_error(format('select public.admin_create_batch(%L, %L, 10, 5)', v_seller, 'apples'), 'Apples isn’t on Gérald Roy’s list');
  perform pg_temp.expect_error(format('select public.admin_create_batch(%L, %L, 10, 5)', '20000000-0000-4000-8000-000000000002', 'potatoes'), 'Only sellers Local Root lists for');
  r := public.admin_create_batch(v_seller, 'potatoes', 20, 14, 'Dug Thursday');
  perform set_config('test.managed_batch', r ->> 'batch_id', false);
  assert (select status = 'live' and photo_path is null and when_text = 'Dug Thursday' and pickup_place = 'Roy farm stand, Route 134'
            and check_results @> '[{"key":"listed_by","ok":true}]' from public.batches where id = (r ->> 'batch_id')::uuid), 'listed live: ' || r::text;
  assert (select status = 'active' from public.labels where code = r ->> 'code'), 'its label is active';
  r := public.admin_create_batch(v_seller, 'carrots', 10, 6, null, true, 'Crooked ones');
  assert (select seconds and seconds_note = 'Crooked ones' from public.batches where id = (r ->> 'batch_id')::uuid), 'seconds too';
  m := public.admin_managed();
  assert jsonb_array_length(m) = 1 and m -> 0 ->> 'contact_note' = 'Calls back in the evening' and (m -> 0 ->> 'commission_pct')::numeric = 20
         and jsonb_array_length(m -> 0 -> 'batches') = 2, 'the team''s list: ' || m::text;
end $$;
reset role;

-- He has no way to sign in, and never gets email.
do $$ begin
  assert (select email like 'listed-%@example.com' and encrypted_password = '' and email_confirmed_at is null
            from auth.users where id = (select profile_id from public.sellers where id = current_setting('test.managed')::uuid)), 'no sign-in';
  assert not exists (select 1 from private.managed_sellers m join public.sellers s on s.id = m.seller_id where s.is_sample), 'not an example';
end $$;

select pg_temp.login(null);
set role anon;
do $$ begin
  assert (select managed from public.seller_directory where seller_id = current_setting('test.managed')::uuid), 'buyers see Local Root lists for him';
end $$;
reset role;

-- A buyer orders; the team confirms it after calling him.
select pg_temp.login('10000000-0000-4000-8000-000000000001');
set role authenticated;
do $$ declare o jsonb; begin
  o := public.place_order(current_setting('test.managed_batch')::uuid, 2, 'pin');
  perform set_config('test.managed_order', o ->> 'id', false);
end $$;
reset role;
select pg_temp.login('10000000-0000-4000-8000-000000000004');
set role authenticated;
do $$
declare v_id bigint := current_setting('test.managed_order')::bigint; m jsonb;
begin
  assert jsonb_array_length(public.admin_managed() -> 0 -> 'orders') = 1, 'the order shows for the team';
  perform public.set_order_status(v_id, 'confirmed');
  perform public.set_order_status(v_id, 'ready');
  perform public.set_order_status(v_id, 'picked_up');
  m := public.admin_managed() -> 0 -> 'months' -> 0;
  assert (m ->> 'orders')::integer = 1 and (m ->> 'sales')::numeric = 28 and (m ->> 'fee')::numeric = 5.6 and (m ->> 'seller_keeps')::numeric = 22.4,
    'this month: ' || m::text;
end $$;
reset role;

-- ================================================================ the impact counter goes real
select pg_temp.login(null);
set role anon;
do $$ declare j jsonb := public.impact_stats(); begin
  assert not (j ->> 'sample')::boolean and (j ->> 'paid')::numeric >= 28, 'real numbers after a real sale: ' || j::text;
end $$;
reset role;

select 'buyers, leftovers, listing and impact checks passed' as result;
