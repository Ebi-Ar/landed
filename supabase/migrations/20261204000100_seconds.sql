-- Seconds: food that looks imperfect but is just as good to eat, sold for less.
--
-- Stores turn away odd-shaped, bruised or blemished produce (and lobster
-- missing a claw), so farmers and fishers often can't sell it. A seller can
-- now mark a batch as Seconds, with a short note on what is different.
-- Buyers see a Seconds badge and can filter for them in Shop.
--
-- 1. batches.seconds and batches.seconds_note.
-- 2. create_batch takes p_seconds and p_seconds_note (new signature).
-- 3. Seconds sales stay out of the fair-price range: their lower prices would
--    pull the range down for everyone else.
-- 4. The example world gets seconds apples from Verger Richard.

-- ---------------------------------------------------------------- 1. columns
alter table public.batches add column seconds boolean not null default false;
alter table public.batches add column seconds_note text
  constraint batches_seconds_note_length check (seconds_note is null or length(seconds_note) <= 140);
comment on column public.batches.seconds is 'Looks imperfect but is just as good to eat, sold for less. Kept out of the fair-price range.';
comment on column public.batches.seconds_note is 'What is different about these seconds, in the seller''s words (optional).';

-- ---------------------------------------------------------------- 2. create_batch with Seconds
drop function public.create_batch(text, text, numeric, numeric, text, text, timestamptz, double precision, double precision, text, text);

create function public.create_batch(
  p_code text,
  p_product text,
  p_qty numeric,
  p_price numeric,
  p_pickup text,
  p_photo_path text,
  p_photo_taken_at timestamptz,
  p_photo_lat double precision,
  p_photo_lng double precision,
  p_origin text default null,
  p_source text default null,
  p_seconds boolean default false,
  p_seconds_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tz constant text := 'America/Moncton';
  v_now_local timestamp := now() at time zone 'America/Moncton';
  v_month integer := extract(month from v_now_local)::integer;
  v_year integer := extract(year from v_now_local)::integer;
  v_seller public.sellers%rowtype;
  v_code text := private.normalize_code(p_code);
  l public.labels%rowtype;
  pr public.products%rowtype;
  loc public.seller_locations%rowtype;
  v_plan public.season_plans%rowtype;
  v_has_plan boolean := false;
  v_sea boolean;
  v_checks jsonb := '[]'::jsonb;
  v_ok boolean;
  v_detail text;
  v_limit numeric;
  v_listed numeric;
  v_max_age interval;
  v_km double precision;
  v_radius numeric := private.cfg_num('checks.photo_radius_km', 5);
  v_pickup text := coalesce(nullif(trim(p_pickup), ''), 'pin');
  v_pickup_place text;
  v_all boolean;
  v_status public.batch_status;
  v_batch uuid;
  v_unit text;
  v_area text;
  v_season jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  select * into v_seller from public.sellers where profile_id = auth.uid();
  if not found then
    raise exception 'Only sellers can add batches' using errcode = '42501';
  end if;
  if v_seller.status <> 'approved' then
    raise exception 'Your seller account is waiting for approval' using errcode = '42501';
  end if;
  if not private.hit_rate('batch:' || v_seller.id, private.cfg_num('rate.batches_per_hour', 30)::integer, interval '1 hour') then
    raise exception 'Too many batches in a short time. Try again later.' using errcode = 'P0001';
  end if;

  -- The label: exists, mine, blank, unused. Lock it so it can't be used twice at once.
  select * into l from public.labels where code = v_code for update;
  if not found then
    raise exception 'This label was never issued by Local Root' using errcode = 'P0001';
  elsif l.seller_id <> v_seller.id then
    raise exception 'This label belongs to another seller' using errcode = 'P0001';
  elsif l.status <> 'blank' or l.batch_id is not null then
    raise exception 'This label is already in use' using errcode = 'P0001';
  end if;

  select * into pr from public.products where slug = p_product;
  if not found then
    raise exception 'Pick a product' using errcode = 'P0001';
  end if;
  if not pr.sellable then
    raise exception '% can’t be sold on Local Root. %', pr.name, coalesce(pr.rules_note, '') using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > 100000 then
    raise exception 'Add how much you have' using errcode = 'P0001';
  end if;
  if p_price is null or p_price <= 0 or p_price > 10000 then
    raise exception 'Add your price' using errcode = 'P0001';
  end if;

  select * into loc from public.seller_locations where seller_id = v_seller.id;
  if v_pickup = 'pin' then
    if loc.seller_id is null then
      raise exception 'Set up your pin in Profile first' using errcode = 'P0001';
    end if;
    v_pickup_place := loc.place_name;
  elsif v_pickup like 'market:%' then
    select m.name into v_pickup_place
      from public.markets m
      join public.seller_markets sm on sm.market_id = m.id and sm.seller_id = v_seller.id
     where m.id = substr(v_pickup, 8);
    if v_pickup_place is null then
      raise exception 'Pick a market you attend' using errcode = 'P0001';
    end if;
  else
    raise exception 'Pick where buyers collect' using errcode = 'P0001';
  end if;

  v_sea := pr.category = 'sea';
  v_unit := case when pr.unit in ('lb', 'each', 'dozen') or p_qty = 1 then pr.unit else pr.unit || 's' end;

  -- 1. Seller approved, with the right credentials checked.
  if v_sea then
    v_ok := (exists (select 1 from public.seller_credentials c where c.seller_id = v_seller.id and c.type = 'fishing_licence' and c.checked_at is not null)
         and exists (select 1 from public.seller_credentials c where c.seller_id = v_seller.id and c.type = 'vessel' and c.checked_at is not null))
         or exists (select 1 from public.seller_credentials c where c.seller_id = v_seller.id and c.type = 'aquaculture_lease' and c.checked_at is not null);
    v_detail := case when v_ok then coalesce(v_seller.verified_note, 'Licence and boat checked') else 'Your licence and boat haven’t been checked yet' end;
  else
    v_ok := exists (select 1 from public.seller_credentials c where c.seller_id = v_seller.id and c.type = 'farm_registration' and c.checked_at is not null)
         or (v_seller.small_producer and v_seller.status = 'approved');
    v_detail := case when v_ok then coalesce(v_seller.verified_note, case when v_seller.small_producer then 'Small producer, checked by Local Root' else 'Farm registration checked' end)
                     else 'Your farm registration hasn’t been checked yet' end;
  end if;
  v_checks := v_checks || jsonb_build_object('key', 'seller', 'label', 'Seller verified', 'ok', v_ok, 'detail', v_detail);

  -- 2. Right product.
  select * into v_plan from public.season_plans sp where sp.seller_id = v_seller.id and sp.product_id = pr.slug and sp.year = v_year;
  v_has_plan := found;
  if v_sea then
    v_ok := exists (select 1 from public.seller_products sp where sp.seller_id = v_seller.id and sp.product_id = pr.slug and sp.approved);
    v_detail := case when v_ok then pr.short_name || ' is on your approved list' else pr.short_name || ' isn’t on your approved list yet' end;
  else
    v_ok := v_has_plan;
    v_detail := case when v_ok then 'Matches your season plan (' || pr.short_name || coalesce(', ' || nullif(v_plan.size_text, ''), '') || ')'
                     else pr.short_name || ' isn’t in your ' || v_year || ' season plan' end;
  end if;
  v_checks := v_checks || jsonb_build_object('key', 'product', 'label', 'Right product', 'ok', v_ok, 'detail', v_detail);

  -- 3. In season today, in the seller's own fishing area when the season depends on it.
  select sp.area into v_area from public.seller_products sp where sp.seller_id = v_seller.id and sp.product_id = pr.slug;
  v_season := private.season_check(pr.slug, v_area, private.local_today());
  v_checks := v_checks || jsonb_build_object('key', 'season', 'label', 'In season', 'ok', (v_season ->> 'ok')::boolean,
                                             'detail', v_season ->> 'detail');

  -- 4. Realistic amount.
  if v_sea then
    v_limit := coalesce(pr.boat_limit, private.cfg_num('limits.boat_qty_default', 2000));
    v_ok := p_qty <= v_limit;
    v_detail := case when v_ok then trim_scale(p_qty)::text || ' ' || v_unit || ' is realistic for one boat'
                     else trim_scale(p_qty)::text || ' ' || v_unit || ' is more than one boat usually lands (limit ' || trim_scale(v_limit)::text || ')' end;
  elsif v_has_plan then
    select coalesce(sum(b.qty_total), 0) into v_listed
      from public.batches b
     where b.seller_id = v_seller.id and b.product_id = pr.slug and b.status <> 'removed'
       and extract(year from b.created_at at time zone v_tz) = v_year;
    v_ok := v_listed + p_qty <= v_plan.expected_qty;
    v_detail := case when v_ok then trim_scale(p_qty)::text || ' ' || v_unit || ' fits your expected harvest (' || trim_scale(v_listed + p_qty)::text || ' of ' || trim_scale(v_plan.expected_qty)::text || ' this year)'
                     else 'More than your expected harvest (' || trim_scale(v_listed + p_qty)::text || ' of ' || trim_scale(v_plan.expected_qty)::text || ' this year)' end;
  else
    v_ok := false;
    v_detail := 'No season plan to compare the amount with';
  end if;
  v_checks := v_checks || jsonb_build_object('key', 'amount', 'label', 'Realistic amount', 'ok', v_ok, 'detail', v_detail);

  -- 5. Photo is fresh and was taken in the app (uploaded to this seller's folder).
  v_max_age := case when v_sea then make_interval(hours => private.cfg_num('checks.photo_max_hours_sea', 12)::integer)
                    else make_interval(days => private.cfg_num('checks.photo_max_days_land', 7)::integer) end;
  v_ok := p_photo_path is not null
      and p_photo_taken_at is not null
      and p_photo_path like v_seller.id::text || '/%'
      and p_photo_taken_at <= now() + interval '5 minutes'
      and now() - p_photo_taken_at <= v_max_age
      and exists (select 1 from storage.objects o where o.bucket_id = 'batch-photos' and o.name = p_photo_path);
  v_detail := case when v_ok then 'Photo taken in Local Root ' || greatest(0, round(extract(epoch from now() - p_photo_taken_at) / 60))::text || ' min ago'
                   when p_photo_path is null then 'No photo yet. Take one in Local Root.'
                   else 'Take the photo in Local Root within ' || case when v_sea then private.cfg_num('checks.photo_max_hours_sea', 12)::text || ' hours' else private.cfg_num('checks.photo_max_days_land', 7)::text || ' days' end || ' of listing' end;
  v_checks := v_checks || jsonb_build_object('key', 'photo_time', 'label', 'Photo is fresh', 'ok', v_ok, 'detail', v_detail);

  -- 6. Photo place: within about 5 km of the seller's farm, wharf or pickup spot.
  if p_photo_lat is not null and p_photo_lng is not null then
    select min(private.km(p_photo_lat, p_photo_lng, x.lat, x.lng)) into v_km
      from (select sl.lat, sl.lng from public.seller_locations sl where sl.seller_id = v_seller.id
            union all
            select sp.lat, sp.lng from private.saved_pins sp where sp.seller_id = v_seller.id) x;
  end if;
  if v_seller.is_sample and private.cfg_bool('checks.demo_skip_photo_place', true) then
    v_ok := true;
    v_detail := 'Skipped for the demo account' || coalesce(' (' || round(v_km::numeric, 1)::text || ' km away)', '');
  else
    v_ok := v_km is not null and v_km <= v_radius;
    v_detail := case when v_km is null then 'No location on the photo. Allow location for Local Root and retake it.'
                     when v_ok then 'Taken ' || round(v_km::numeric, 1)::text || ' km from your ' || case when v_sea then 'wharf or pickup spot' else 'farm or pickup spot' end
                     else 'Taken ' || round(v_km::numeric)::text || ' km from your ' || case when v_sea then 'wharf or pickup spot' else 'farm or pickup spot' end end;
  end if;
  v_checks := v_checks || jsonb_build_object('key', 'photo_place', 'label', 'Photo place', 'ok', v_ok, 'detail', v_detail,
                                             'km', case when v_km is null then null else round(v_km::numeric, 1) end);

  -- 7. Label belongs to the seller (checked above, or we wouldn't be here).
  v_checks := v_checks || jsonb_build_object('key', 'label', 'label', 'Label belongs to you', 'ok', true,
                                             'detail', 'Label ' || v_code || ' is on your roll and still blank');

  v_all := not exists (select 1 from jsonb_array_elements(v_checks) e where (e ->> 'ok')::boolean is not true);
  v_status := case when v_all then 'live' else 'held' end;

  insert into public.batches (seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at,
                              origin_text, source_text, pickup_option, pickup_place, photo_path, photo_taken_at,
                              check_results, status, seconds, seconds_note)
  values (v_seller.id, pr.slug, p_qty, p_qty, round(p_price, 2), coalesce(least(p_photo_taken_at, now()), now()),
          left(coalesce(nullif(trim(p_origin), ''), v_seller.default_origin, ''), 200),
          left(coalesce(nullif(trim(p_source), ''), v_seller.default_source, v_seller.business_name), 200),
          v_pickup, v_pickup_place, p_photo_path, p_photo_taken_at, v_checks, v_status,
          coalesce(p_seconds, false),
          case when coalesce(p_seconds, false) then nullif(left(trim(coalesce(p_seconds_note, '')), 140), '') end)
  returning id into v_batch;

  update public.labels
     set batch_id = v_batch,
         status = case when v_all then 'active'::public.label_status else status end,
         activated_at = case when v_all then now() end
   where code = v_code;

  if not v_all then
    insert into public.flags (kind, label_code, batch_id, seller_id, details)
    values ('failed_check', v_code, v_batch, v_seller.id,
            jsonb_build_object('failed', (select jsonb_agg(e ->> 'key') from jsonb_array_elements(v_checks) e where (e ->> 'ok')::boolean is not true)));
  end if;

  return jsonb_build_object('batch_id', v_batch, 'status', v_status, 'code', v_code, 'checks', v_checks);
end $$;

revoke all on function public.create_batch(text, text, numeric, numeric, text, text, timestamptz, double precision, double precision, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.create_batch(text, text, numeric, numeric, text, text, timestamptz, double precision, double precision, text, text, boolean, text) to authenticated;

-- ---------------------------------------------------------------- 3. seconds sales don't set the fair price
create or replace function public.set_order_status(p_order bigint, p_status public.order_status) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders%rowtype;
  b public.batches%rowtype;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'Order not found' using errcode = 'P0001';
  end if;
  if not (private.owns_seller(o.seller_id) or private.is_admin()) then
    raise exception 'Only the seller can update this order' using errcode = '42501';
  end if;
  if not ((o.status = 'ordered' and p_status in ('confirmed', 'declined'))
       or (o.status = 'confirmed' and p_status = 'ready')
       or (o.status = 'ready' and p_status = 'picked_up')) then
    raise exception 'This order is already %', replace(o.status::text, '_', ' ') using errcode = 'P0001';
  end if;

  if p_status = 'confirmed' then
    select * into b from public.batches where id = o.batch_id for update;
    if b.qty_left < o.qty then
      raise exception 'Only % left in this batch', trim_scale(b.qty_left) using errcode = 'P0001';
    end if;
    update public.batches
       set qty_left = qty_left - o.qty,
           status = case when qty_left - o.qty <= 0 and status = 'live' then 'sold_out'::public.batch_status else status end
     where id = b.id;
  elsif p_status = 'picked_up' then
    insert into public.price_points (product_id, price, source, recorded_at, order_id)
    select b2.product_id, o.unit_price, 'sale', now(), o.id from public.batches b2 where b2.id = o.batch_id and not b2.seconds;
  end if;

  update public.orders
     set status = p_status,
         confirmed_at = case when p_status = 'confirmed' then now() else confirmed_at end,
         ready_at = case when p_status = 'ready' then now() else ready_at end,
         picked_up_at = case when p_status = 'picked_up' then now() else picked_up_at end,
         declined_at = case when p_status = 'declined' then now() else declined_at end,
         updated_at = now()
   where id = o.id
  returning * into o;
  return to_jsonb(o);
end $$;

-- ---------------------------------------------------------------- 4. example seconds
-- Verger Richard sells bruised and odd-shaped apples at half price, while
-- apples are in season. Added after the rest of the example world loads.
create function private.sample_seconds() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s_verger constant uuid := '20000000-0000-4000-8000-000000000005';
  u_admin constant uuid := '10000000-0000-4000-8000-000000000004';
  b_seconds constant uuid := '30000000-0000-4000-8000-000000000101';
  v_code constant text := private.sample_code('landed-demo-seconds-apples');
  v_now timestamptz := now();
  v_roll uuid;
begin
  delete from public.label_rolls where seller_id = s_verger and note = 'Demo roll (seconds)';  -- its label goes with it
  delete from public.labels where code = v_code;
  delete from public.batches where id = b_seconds;
  if not exists (select 1 from public.sellers where id = s_verger)
     or not private.in_season('apples', null, private.local_today()) then
    return;
  end if;

  insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                              origin_text, source_text, pickup_option, pickup_place, check_results, status, is_sample,
                              created_at, seconds, seconds_note)
  values (b_seconds, s_verger, 'apples', 30, 30, 3.25, v_now - interval '3 days', null,
          'Block B, Verger Richard', 'Verger Richard', 'pin', 'Verger Richard orchard store',
          '[
            {"key":"seller","label":"Seller verified","ok":true,"detail":"Farm registration checked"},
            {"key":"product","label":"Right product","ok":true,"detail":"Matches the season plan"},
            {"key":"season","label":"In season","ok":true,"detail":"In season this month"},
            {"key":"amount","label":"Realistic amount","ok":true,"detail":"Fits the expected harvest"},
            {"key":"photo_time","label":"Photo is fresh","ok":true,"detail":"Photo taken in Local Root"},
            {"key":"photo_place","label":"Photo place","ok":true,"detail":"Taken at the farm"},
            {"key":"label","label":"Label belongs to you","ok":true,"detail":"On the seller''s roll"}]'::jsonb,
          'live', true, v_now - interval '1 day', true, 'Bruises and odd shapes. Great for pies, sauce and juice.');

  insert into public.label_rolls (seller_id, size, issued_at, issued_by, note)
  values (s_verger, 1, v_now - interval '7 days', u_admin, 'Demo roll (seconds)')
  returning id into v_roll;
  insert into public.labels (code, roll_id, seller_id, status, batch_id, activated_at)
  values (v_code, v_roll, s_verger, 'active', b_seconds, v_now - interval '1 day');
end $$;
revoke all on function private.sample_seconds() from public;

-- The example world loader keeps its name for every caller (reset button,
-- 6 a.m. job, seed): the old body becomes load_sample_world_base, and the
-- loader runs it, then adds the seconds. A later migration that replaces
-- private.load_sample_world() must call private.sample_seconds() too.
alter function private.load_sample_world() rename to load_sample_world_base;
create function private.load_sample_world() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.load_sample_world_base();
  perform private.sample_seconds();
end $$;
revoke all on function private.load_sample_world() from public;

-- The running example world gets its seconds now.
do $$
begin
  if exists (select 1 from public.sellers where is_sample) then
    perform private.sample_seconds();
  end if;
end $$;
