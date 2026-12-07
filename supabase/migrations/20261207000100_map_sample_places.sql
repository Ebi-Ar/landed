-- The shop map shows the example world as it really is (decided 2026-12-07).
--
-- * Five example sellers, all on the southeast coast. Kim MacLean (Sussex,
--   80 km inland) leaves; Verger Richard takes over the maple syrup and honey,
--   labels LR-1C6F9R and LR-8B5Y3N included.
-- * Pins sit on the real public places, checked on OpenStreetMap:
--   Pointe-du-Chêne wharf, Cormierville wharf (Cocagne; the old pin was in
--   the harbour), Cap-Pelé harbour (the old pin was inland), and Lise's stand
--   beside the road instead of on the Memramcook riverbank.
-- * One farmers' market: the Moncton Market at 120 Westmorland Street. The
--   example Dieppe Market (on the wrong street) goes, unless a real seller
--   picked it.
--
-- Only the loader's body changes. private.load_sample_world() still runs
-- load_sample_world_base(), sample_seconds() and sample_leftovers().

create or replace function private.load_sample_world_base() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tz constant text := 'America/Moncton';
  v_now timestamptz := now();
  v_year smallint := extract(year from now() at time zone 'America/Moncton')::smallint;
  v_today date := private.local_today();
  v_noon timestamptz := ((now() at time zone 'America/Moncton')::date + time '12:00') at time zone 'America/Moncton';

  -- people (fixed ids so the demo accounts survive resets)
  u_buyer constant uuid := '10000000-0000-4000-8000-000000000001';
  u_marc constant uuid := '10000000-0000-4000-8000-000000000002';
  u_lise constant uuid := '10000000-0000-4000-8000-000000000003';
  u_admin constant uuid := '10000000-0000-4000-8000-000000000004';
  u_bay constant uuid := '10000000-0000-4000-8000-000000000005';
  u_denise constant uuid := '10000000-0000-4000-8000-000000000006';
  u_verger constant uuid := '10000000-0000-4000-8000-000000000007';
  u_coq constant uuid := '10000000-0000-4000-8000-000000000009';
  u_sophie constant uuid := '10000000-0000-4000-8000-00000000000a';
  u_jean constant uuid := '10000000-0000-4000-8000-00000000000b';

  s_marc constant uuid := '20000000-0000-4000-8000-000000000001';
  s_lise constant uuid := '20000000-0000-4000-8000-000000000002';
  s_bay constant uuid := '20000000-0000-4000-8000-000000000003';
  s_denise constant uuid := '20000000-0000-4000-8000-000000000004';
  s_verger constant uuid := '20000000-0000-4000-8000-000000000005';

  b_lobster constant uuid := '30000000-0000-4000-8000-000000000001';
  b_herring constant uuid := '30000000-0000-4000-8000-000000000002';
  b_potatoes constant uuid := '30000000-0000-4000-8000-000000000003';
  b_carrots constant uuid := '30000000-0000-4000-8000-000000000004';
  b_squash constant uuid := '30000000-0000-4000-8000-000000000005';
  b_oysters constant uuid := '30000000-0000-4000-8000-000000000006';
  b_scallops constant uuid := '30000000-0000-4000-8000-000000000007';
  b_apples constant uuid := '30000000-0000-4000-8000-000000000008';
  b_maple constant uuid := '30000000-0000-4000-8000-000000000009';
  b_honey constant uuid := '30000000-0000-4000-8000-00000000000a';
  b_copied constant uuid := '30000000-0000-4000-8000-00000000000b';

  v_checks_sea jsonb;
  v_checks_land jsonb;
  r record;
  v_roll uuid;
  v_n integer;
  v_i integer;
  v_d integer;
  v_k integer;
  v_center numeric;
  v_span numeric;
  v_city text;
  v_km integer;
  v_catch text;         -- what Marc lands today, or last landed between seasons
  v_catch_day date;
  v_live boolean;
  v_old text;           -- what he sold the restaurant six days ago
  v_old_day date;
  v_old_at timestamptz;
  c record;
begin
  -- ---------------------------------------------------------- wipe the old example world
  -- Only example data goes. Real sellers keep their labels, batches, orders,
  -- scans and flags; real sales keep their price points.
  perform private.wipe_sample_world();

  -- ---------------------------------------------------------- catalogue
  perform private.sample_catalogue();

  -- ---------------------------------------------------------- Marc's catch follows the real seasons
  -- Lobster in LFA 25 (August to October), snow crab in spring, smelt in winter.
  v_catch_day := v_today;
  v_catch := private.sample_marc_catch(v_catch_day);
  while v_catch is null and v_catch_day > v_today - 120 loop
    v_catch_day := v_catch_day - 1;
    v_catch := private.sample_marc_catch(v_catch_day);
  end loop;
  v_catch := coalesce(v_catch, 'lobster');
  v_live := v_catch_day = v_today;
  v_old_day := v_today - 6;
  v_old := private.sample_marc_catch(v_old_day);
  while v_old is null and v_old_day > v_today - 120 loop
    v_old_day := v_old_day - 1;
    v_old := private.sample_marc_catch(v_old_day);
  end loop;
  v_old := coalesce(v_old, v_catch);
  v_old_at := case when v_old_day = v_today - 6 then v_now - interval '6 days'
                   else (v_old_day + time '10:00') at time zone v_tz end;

  insert into public.markets (id, name, place, lat, lng, days_text) values
    ('moncton', 'Moncton Market', '120 Westmorland Street, downtown Moncton', 46.0873, -64.7788, 'Saturday mornings, 7 am–1 pm (sample hours)')
  on conflict (id) do update set name = excluded.name, place = excluded.place, lat = excluded.lat, lng = excluded.lng, days_text = excluded.days_text;

  -- ---------------------------------------------------------- people
  -- Demo logins (sample data): buyer, Marc and Lise share the password "landed-demo".
  -- The admin account has no password here; set one in the Supabase SQL editor (see README).
  perform private.sample_user(u_buyer,  'buyer@example.com', 'landed-demo', 'Sam Gallant', '(506) 555-0101');
  perform private.sample_user(u_marc,   'marc@example.com',  'landed-demo', 'Marc Leblanc', '(506) 555-0142');
  perform private.sample_user(u_lise,   'lise@example.com',  'landed-demo', 'Lise Ouellette', '(506) 555-0187');
  perform private.sample_user(u_admin,  'admin@example.com', null, 'Local Root team', null);
  perform private.sample_user(u_bay,    'bayshore@example.com', null, 'Paul Cormier', '(506) 555-0119');
  perform private.sample_user(u_denise, 'denise@example.com', null, 'Denise Cormier', '(506) 555-0163');
  perform private.sample_user(u_verger, 'verger@example.com', null, 'Rémi Richard', '(506) 555-0128');
  perform private.sample_user(u_coq,    'coquillage@example.com', null, 'Le Coquillage (restaurant)', null);
  perform private.sample_user(u_sophie, 'sophie@example.com', null, 'Sophie Tremblay', null);
  perform private.sample_user(u_jean,   'jean@example.com', null, 'Jean Belliveau', null);
  update public.profiles set is_admin = true where id = u_admin;
  update public.profiles set is_seller = true where id in (u_marc, u_lise, u_bay, u_denise, u_verger);

  insert into public.sellers (id, profile_id, kind, display_name, business_name, story, status, verified_note,
                              default_origin, default_source, is_sample, approved_at, approved_by) values
    (s_marc,   u_marc,   'fisher', 'Marc Leblanc',      'Boat: Marie-Claire II',      'Fishing out of Shediac for 22 years',
     'approved', 'Fishing licence and registered boat checked', 'Lobster Fishing Area 25, Northumberland Strait', 'Marie-Claire II', true, v_now - interval '200 days', u_admin),
    (s_lise,   u_lise,   'farmer', 'Lise Ouellette',    'Ouellette Family Farm',      'Third-generation family farm',
     'approved', 'Farm registration checked', 'Ouellette Family Farm, Memramcook', 'Ouellette Family Farm', true, v_now - interval '200 days', u_admin),
    (s_bay,    u_bay,    'fisher', 'Bay Shore Oysters', 'Paul and Luc Cormier',       'Small oyster lease run by two brothers',
     'approved', 'Aquaculture lease checked', 'Cocagne Bay, lease 112', 'Bay Shore Oysters', true, v_now - interval '150 days', u_admin),
    (s_denise, u_denise, 'fisher', 'Denise Cormier',    'Boat: Lady Denise',          'Scallop and groundfish fisher',
     'approved', 'Fishing licence and registered boat checked', 'Northumberland Strait', 'Lady Denise', true, v_now - interval '150 days', u_admin),
    (s_verger, u_verger, 'farmer', 'Verger Richard',    'Richard family orchard',     'Family orchard and sugar bush, with pick-your-own in the fall',
     'approved', 'Farm registration checked', 'Verger Richard, Saint-Antoine', 'Verger Richard', true, v_now - interval '120 days', u_admin);

  insert into public.seller_credentials (seller_id, type, number, checked_by, checked_at) values
    (s_marc,   'fishing_licence',   'Lobster, LFA 25 (sample no. NB-25-0142)', u_admin, v_now - interval '200 days'),
    (s_marc,   'vessel',            'Marie-Claire II (sample reg. 812345)',    u_admin, v_now - interval '200 days'),
    (s_marc,   'fishing_licence',   'Snow crab, Area 12, and smelt (sample no. NB-12-0577)', u_admin, v_now - interval '200 days'),
    (s_lise,   'farm_registration', 'NB farm registration (sample no. F-20871)', u_admin, v_now - interval '200 days'),
    (s_bay,    'aquaculture_lease', 'Cocagne Bay lease 112 (sample)',          u_admin, v_now - interval '150 days'),
    (s_denise, 'fishing_licence',   'Scallop and groundfish (sample no. NB-SF-0163)', u_admin, v_now - interval '150 days'),
    (s_denise, 'vessel',            'Lady Denise (sample reg. 806611)',        u_admin, v_now - interval '150 days'),
    (s_verger, 'farm_registration', 'NB farm registration (sample no. F-18342)', u_admin, v_now - interval '120 days');

  -- Pins at real public places (wharves, a farm stand, village centres). Sample sellers.
  insert into public.seller_locations (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text, show_phone, available_now, available_since) values
    (s_marc,   'exact',  'wharf', 'Pointe-du-Chêne wharf',        46.2403, -64.5296, 'Near Shediac',       'Most days 1–5 pm, after landing',   true,  true,  v_now - interval '40 min'),
    (s_lise,   'exact',  'farm',  'Ouellette Family Farm stand',  46.0144, -64.5524, 'Near Memramcook',    'Farm stand Thu–Sun, 10 am–6 pm',    true,  true,  v_now - interval '3 hours'),
    (s_bay,    'pickup', null,    'Cormierville wharf, Cocagne',  46.4070, -64.6164, 'Near Cocagne',       'Pickup Fri and Sat, 9 am–noon',     true,  false, null),
    (s_denise, 'pickup', null,    'Cap-Pelé harbour',             46.2308, -64.2968, 'Cap-Pelé',           'Pickup most afternoons',            false, true,  v_now - interval '1 hour'),
    (s_verger, 'exact',  'farm',  'Verger Richard orchard store', 46.3702, -64.7651, 'Near Saint-Antoine', 'Orchard store Sat–Sun, 9 am–5 pm',  true,  false, null);

  insert into private.saved_pins (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text)
  select seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text from public.seller_locations
   where seller_id in (s_marc, s_lise, s_bay, s_denise, s_verger);
  -- Marc and Lise also have a pickup spot saved, for the "Use a pickup spot instead" switch.
  insert into private.saved_pins (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text) values
    (s_marc, 'pickup', null, 'Shediac waterfront parking lot', 46.2236, -64.5396, 'Near Shediac', 'Most days 2–5 pm'),
    (s_lise, 'pickup', null, 'Memramcook village centre',      46.0004, -64.5509, 'Near Memramcook', 'Thu–Sun, 10 am–6 pm');

  insert into public.seller_products (seller_id, product_id, approved) values
    (s_marc, 'lobster', true),
    (s_lise, 'potatoes', true), (s_lise, 'carrots', true), (s_lise, 'squash', true),
    (s_bay, 'oysters', true),
    (s_denise, 'scallops', true),
    (s_verger, 'apples', true), (s_verger, 'honey', true), (s_verger, 'maple', true);
  perform private.sample_seller_extras();
  -- Lobster seasons depend on the fishing area; Marc fishes LFA 25.
  update public.seller_products set area = 'LFA 25' where seller_id = s_marc and product_id = 'lobster';
  -- Between his seasons Marc isn't at the wharf.
  update public.seller_locations set available_now = v_live, available_since = case when v_live then available_since end
   where seller_id = s_marc;

  insert into public.season_plans (seller_id, product_id, size_text, expected_qty, year) values
    (s_lise, 'potatoes', '4 acres', 400, v_year),
    (s_lise, 'carrots', '1 acre', 200, v_year),
    (s_lise, 'squash', '1.5 acres', 600, v_year),
    (s_verger, 'apples', 'Block B, 6 acres', 800, v_year),
    (s_verger, 'honey', '20 hives', 300, v_year),
    (s_verger, 'maple', '800 taps', 300, v_year);

  insert into public.seller_markets (seller_id, market_id) values
    (s_marc, 'moncton'), (s_lise, 'moncton'), (s_bay, 'moncton'), (s_verger, 'moncton');

  -- ---------------------------------------------------------- batches (each with its label)
  v_checks_sea := '[
    {"key":"seller","label":"Seller verified","ok":true,"detail":"Licence and boat checked"},
    {"key":"product","label":"Right product","ok":true,"detail":"On the approved list"},
    {"key":"season","label":"In season","ok":true,"detail":"In season this month"},
    {"key":"amount","label":"Realistic amount","ok":true,"detail":"Realistic for one boat"},
    {"key":"photo_time","label":"Photo is fresh","ok":true,"detail":"Photo taken in Local Root"},
    {"key":"photo_place","label":"Photo place","ok":true,"detail":"Taken at the wharf"},
    {"key":"label","label":"Label belongs to you","ok":true,"detail":"On the seller''s roll"}]';
  v_checks_land := '[
    {"key":"seller","label":"Seller verified","ok":true,"detail":"Farm registration checked"},
    {"key":"product","label":"Right product","ok":true,"detail":"Matches the season plan"},
    {"key":"season","label":"In season","ok":true,"detail":"In season this month"},
    {"key":"amount","label":"Realistic amount","ok":true,"detail":"Fits the expected harvest"},
    {"key":"photo_time","label":"Photo is fresh","ok":true,"detail":"Photo taken in Local Root"},
    {"key":"photo_place","label":"Photo place","ok":true,"detail":"Taken at the farm"},
    {"key":"label","label":"Label belongs to you","ok":true,"detail":"On the seller''s roll"}]';

  insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                              origin_text, source_text, pickup_option, pickup_place, check_results, status, is_sample, created_at) values
    (b_potatoes, s_lise,   'potatoes', 35,  35,  14.00, v_now - interval '3 days',   null,
     'Field 2, Ouellette Family Farm', 'Ouellette Family Farm', 'pin', 'Ouellette Family Farm stand', v_checks_land, 'live', true, v_now - interval '2 days'),
    (b_carrots,  s_lise,   'carrots',  20,  20,  6.00,  v_now - interval '4 days',   null,
     'Field 4, Ouellette Family Farm', 'Ouellette Family Farm', 'pin', 'Ouellette Family Farm stand', v_checks_land, 'live', true, v_now - interval '3 days'),
    (b_squash,   s_lise,   'squash',   60,  60,  3.00,  v_now - interval '12 days',  null,
     'Field 1, Ouellette Family Farm', 'Ouellette Family Farm', 'pin', 'Ouellette Family Farm stand', v_checks_land, 'live', true, v_now - interval '10 days'),
    (b_oysters,  s_bay,    'oysters',  30,  30,  17.00, v_now - interval '5 hours',  null,
     'Cocagne Bay, lease 112', 'Bay Shore Oysters', 'pin', 'Cormierville wharf, Cocagne', v_checks_sea, 'live', true, v_now - interval '4 hours'),
    (b_scallops, s_denise, 'scallops', 25,  25,  16.50, v_now - interval '25 hours', null,
     'Northumberland Strait', 'Lady Denise', 'pin', 'Cap-Pelé harbour', v_checks_sea, 'live', true, v_now - interval '24 hours'),
    (b_apples,   s_verger, 'apples',   50,  50,  6.50,  v_now - interval '3 days',   null,
     'Block B, Verger Richard', 'Verger Richard', 'pin', 'Verger Richard orchard store', v_checks_land, 'live', true, v_now - interval '2 days'),
    (b_maple,    s_verger, 'maple',    40,  40,  15.00, v_now - interval '200 days',
     (case when extract(month from v_now - interval '200 days') between 3 and 5 then 'Spring '
           when extract(month from v_now - interval '200 days') between 6 and 8 then 'Summer '
           when extract(month from v_now - interval '200 days') between 9 and 11 then 'Fall ' else 'Winter ' end)
       || extract(year from v_now - interval '200 days')::text || ' batch',
     'Sugar bush, Verger Richard', 'Verger Richard', 'pin', 'Verger Richard orchard store', v_checks_land, 'live', true, v_now - interval '20 days'),
    (b_honey,    s_verger, 'honey',    25,  25,  13.50, v_now - interval '40 days',  null,
     'Hives, Verger Richard', 'Verger Richard', 'pin', 'Verger Richard orchard store', v_checks_land, 'live', true, v_now - interval '15 days');
  -- Farm foods out of season today don't show.
  delete from public.batches where is_sample and not private.in_season(product_id, null, v_today);

  -- Marc's catch: landed two hours ago in season, or his last catch, sold out, between seasons.
  select * into c from private.sample_catch(v_catch);
  insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                              origin_text, source_text, pickup_option, pickup_place, check_results, status, is_sample, created_at)
  values (b_lobster, s_marc, v_catch, c.qty, case when v_live then c.qty - 4 else 0 end, c.price,
          case when v_live then v_now - interval '2 hours' else (v_catch_day + time '11:00') at time zone v_tz end, null,
          c.origin, 'Marie-Claire II', 'pin', 'Pointe-du-Chêne wharf', v_checks_sea,
          case when v_live then 'live' else 'sold_out' end::public.batch_status, true,
          case when v_live then v_now - interval '110 min' else (v_catch_day + time '12:00') at time zone v_tz end);
  -- Fall herring, when it's open.
  if private.in_season('herring', null, v_today) then
    insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                                origin_text, source_text, pickup_option, pickup_place, check_results, status, is_sample, created_at)
    values (b_herring, s_marc, 'herring', 40, 40, 2.50, v_now - interval '6 hours', null,
            'Shediac Bay', 'Marie-Claire II', 'pin', 'Pointe-du-Chêne wharf', v_checks_sea, 'live', true, v_now - interval '5 hours');
  end if;
  -- The copied-label example: sold to a Moncton restaurant, then scanned far away.
  select * into c from private.sample_catch(v_old);
  insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                              origin_text, source_text, pickup_option, pickup_place, check_results, status, is_sample, created_at)
  values (b_copied, s_marc, v_old, 30, 0, c.old_price, v_old_at, null,
          c.origin, 'Marie-Claire II', 'pin', 'Pointe-du-Chêne wharf', v_checks_sea, 'sold_out', true, v_old_at);

  -- Earlier rolls holding the labels already on those batches.
  for r in
    select * from (values
      (s_marc,   array['LR-8F3K2Q', 'LR-4R7T1M', 'LR-0X4K8L'], array[b_lobster, b_herring, b_copied]),
      (s_lise,   array['LR-9W2E6H', 'LR-3J8N5C', 'LR-6P1Q8V'], array[b_potatoes, b_carrots, b_squash]),
      (s_bay,    array['LR-2K9D4S'], array[b_oysters]),
      (s_denise, array['LR-5H3X7B'], array[b_scallops]),
      (s_verger, array['LR-7M4A2Z', 'LR-1C6F9R', 'LR-8B5Y3N'], array[b_apples, b_maple, b_honey])
    ) as t(seller, codes, batch_ids)
  loop
    insert into public.label_rolls (seller_id, size, issued_at, issued_by, note)
    values (r.seller, array_length(r.codes, 1), v_now - interval '60 days', u_admin, 'Sample roll')
    returning id into v_roll;
    for v_i in 1..array_length(r.codes, 1) loop
      insert into public.labels (code, roll_id, seller_id, status, batch_id, activated_at)
      select r.codes[v_i], v_roll, r.seller, 'active', r.batch_ids[v_i], b.created_at
        from public.batches b where b.id = r.batch_ids[v_i];
    end loop;
  end loop;

  -- Demo rolls: 50 blank labels each for Marc and Lise, the same codes every reset.
  for r in select * from (values (s_marc, 'marc'), (s_lise, 'lise')) as t(seller, seed) loop
    insert into public.label_rolls (seller_id, size, issued_at, issued_by, note)
    values (r.seller, 50, v_now - interval '7 days', u_admin, 'Demo roll (printed sheet)')
    returning id into v_roll;
    v_n := 0;
    v_i := 0;
    while v_n < 50 loop
      v_i := v_i + 1;
      insert into public.labels (code, roll_id, seller_id)
      values (private.sample_code('landed-demo-roll-' || r.seed || '-' || v_i), v_roll, r.seller)
      on conflict (code) do nothing;
      if found then
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;

  -- ---------------------------------------------------------- orders
  insert into public.orders (id, batch_id, buyer_id, seller_id, buyer_name, qty, unit_price, total, pickup_option, pickup_place,
                             pickup_when, status, created_at, confirmed_at, ready_at, picked_up_at, updated_at) values
    (1044, b_potatoes, u_jean,   s_lise, 'Jean B., Moncton', 2, 14.00, 28.00, 'pin', 'Ouellette Family Farm stand',
     'Saturday', 'ordered', v_now - interval '3 hours', null, null, null, v_now - interval '3 hours');
  select * into c from private.sample_catch(v_old);
  insert into public.orders (id, batch_id, buyer_id, seller_id, buyer_name, qty, unit_price, total, pickup_option, pickup_place,
                             pickup_when, status, created_at, confirmed_at, ready_at, picked_up_at, updated_at) values
    (1031, b_copied, u_coq, s_marc, 'Le Coquillage (restaurant), Moncton', 30, c.old_price, 30 * c.old_price, 'pin', 'Pointe-du-Chêne wharf',
     'Picked up', 'picked_up', v_old_at, v_old_at + interval '20 min', v_old_at + interval '1 hour', v_old_at + interval '2 hours', v_old_at + interval '2 hours');
  if v_live then
    select * into c from private.sample_catch(v_catch);
    insert into public.orders (id, batch_id, buyer_id, seller_id, buyer_name, qty, unit_price, total, pickup_option, pickup_place,
                             pickup_when, status, created_at, confirmed_at, ready_at, picked_up_at, updated_at) values
      (1039, b_lobster, u_sophie, s_marc, 'Sophie T., Dieppe', 4, c.price, 4 * c.price, 'pin', 'Pointe-du-Chêne wharf',
       'Today, 5:30 pm', 'confirmed', v_now - interval '90 min', v_now - interval '80 min', null, null, v_now - interval '80 min'),
      (1042, b_lobster, u_coq, s_marc, 'Le Coquillage (restaurant), Moncton', 30, c.price, 30 * c.price, 'pin', 'Pointe-du-Chêne wharf',
       'Today, 4:00 pm', 'ordered', v_now - interval '50 min', null, null, null, v_now - interval '50 min');
  end if;
  -- Never rewind below a real order's number.
  perform setval('public.order_number_seq', greatest(1050, (select coalesce(max(id), 0) + 1 from public.orders)), false);

  -- ---------------------------------------------------------- scans
  for r in
    select * from (values
      ('LR-8F3K2Q', array['Moncton', 'Shediac', 'Moncton']),
      ('LR-4R7T1M', array['Shediac']),
      ('LR-9W2E6H', array['Moncton', 'Dieppe', 'Moncton', 'Moncton', 'Dieppe', 'Moncton']),
      ('LR-3J8N5C', array['Moncton', 'Moncton']),
      ('LR-2K9D4S', array['Moncton', 'Cocagne', 'Moncton', 'Cocagne']),
      ('LR-5H3X7B', array['Cap-Pelé', 'Cap-Pelé']),
      ('LR-7M4A2Z', array['Moncton', 'Bouctouche', 'Moncton', 'Bouctouche', 'Moncton']),
      ('LR-1C6F9R', array['Moncton', 'Bouctouche', 'Moncton']),
      ('LR-8B5Y3N', array['Moncton'])
    ) as t(code, cities)
  loop
    continue when not exists (select 1 from public.labels l where l.code = r.code);
    for v_i in 1..array_length(r.cities, 1) loop
      insert into public.scans (label_code, scanned_at, city, region, country, device_hash, km_from_sale, result)
      values (r.code, v_now - make_interval(mins => 15 + v_i * 37), r.cities[v_i], 'NB', 'CA',
              md5('sample-device-' || r.code || '-' || v_i), 20 + v_i * 3, 'active');
    end loop;
  end loop;

  -- LR-0X4K8L: 47 scans, nearly all far from the wharf it was sold at.
  for v_i in 1..47 loop
    if v_i <= 2 then
      v_city := 'Moncton'; v_km := 25;
    elsif v_i <= 19 then
      v_city := 'Halifax'; v_km := 205;
    elsif v_i <= 34 then
      v_city := 'Toronto'; v_km := 1290;
    else
      v_city := 'Montréal'; v_km := 880;
    end if;
    insert into public.scans (label_code, scanned_at, city, region, country, device_hash, km_from_sale, result)
    values ('LR-0X4K8L', v_old_at + make_interval(hours => 3 + v_i * 2), v_city,
            case v_city when 'Halifax' then 'NS' when 'Toronto' then 'ON' when 'Montréal' then 'QC' else 'NB' end, 'CA',
            md5('sample-device-copied-' || v_i), v_km, 'active');
  end loop;

  insert into public.flags (kind, label_code, batch_id, seller_id, details, created_at) values
    ('too_many_scans', 'LR-0X4K8L', b_copied, s_marc, '{"devices": 47, "limit": 30}', v_now - interval '3 days'),
    ('far_scans', 'LR-0X4K8L', b_copied, s_marc, '{"devices": 45, "cities": ["Halifax", "Toronto", "Montréal"]}', v_now - interval '4 days');

  -- ---------------------------------------------------------- price points
  perform private.sample_prices();

  -- Build the index for each of the last 30 days, so charts have history.
  for v_d in reverse 29..0 loop
    perform private.compute_price_index((v_now at time zone v_tz)::date - v_d);
  end loop;
end $$;

revoke all on function private.load_sample_world_base() from public;

-- ---------------------------------------------------------------- rebuild the running example world
do $$
begin
  if exists (select 1 from public.sellers where is_sample) then
    perform private.load_sample_world();
  end if;
end $$;

-- The example Dieppe Market, unless a real seller sells there.
delete from public.markets m
 where m.id = 'dieppe'
   and not exists (select 1 from public.seller_markets sm where sm.market_id = m.id);

-- Kim's example account: no seller, orders or labels left.
do $$
begin
  delete from auth.users u
   where u.id = '10000000-0000-4000-8000-000000000008' and u.email = 'kim@example.com'
     and exists (select 1 from public.profiles p where p.id = u.id and p.is_sample)
     and not exists (select 1 from public.sellers s where s.profile_id = u.id);
exception when foreign_key_violation then
  null;  -- something real points at it; leave the account
end $$;
