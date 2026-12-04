-- Licence photos, and small producers.
--
-- Sellers can send a photo of their fishing licence, boat registration, lease or
-- farm registration instead of (or as well as) typing its number. Photos sit in
-- a private bucket that only the seller and the Local Root team can open, and the
-- team deletes them once they've checked them (Admin → Sellers).
--
-- New Brunswick's farm registration is voluntary, so farmers who don't have one
-- can still apply, as small producers. The team checks them another way (a call
-- or a visit). Buyers see "Licensed" or "Small producer" on the seller.

-- ---------------------------------------------------------------- photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seller-documents', 'seller-documents', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- One folder per person (<user id>/...), so the photo can be sent before the
-- seller row exists. The team can open and delete any of them.
create policy "People upload licence photos to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'seller-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "People and the team see licence photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'seller-documents' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()));
create policy "People and the team delete licence photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'seller-documents' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin()));

alter table public.seller_credentials add column photo_path text;
comment on column public.seller_credentials.photo_path is 'Photo in the private seller-documents bucket, until the team has checked it and deleted it.';

-- ---------------------------------------------------------------- small producers
alter table public.sellers add column small_producer boolean not null default false;
comment on column public.sellers.small_producer is 'Applied without a farm registration (it is voluntary in NB). Checked by the team another way.';

-- Buyers see whether a seller's licence or registration was checked, or that
-- they're a small producer. (Columns are added at the end, as a view requires.)
create or replace view public.seller_directory
with (security_invoker = false) as
select
  s.id as seller_id,
  s.kind,
  s.display_name,
  s.business_name,
  s.story,
  s.verified_note,
  l.pin_type,
  l.site_kind,
  l.place_name,
  l.lat,
  l.lng,
  l.area_label,
  l.hours_text,
  l.show_phone,
  case when l.show_phone then p.phone end as phone,
  l.available_now,
  l.available_since,
  coalesce((select array_agg(sm.market_id order by sm.market_id) from public.seller_markets sm where sm.seller_id = s.id), '{}') as market_ids,
  coalesce((select array_agg(sp.product_id order by sp.product_id) from public.seller_products sp where sp.seller_id = s.id and sp.approved), '{}') as product_ids,
  s.is_sample,
  exists (select 1 from public.seller_credentials c where c.seller_id = s.id and c.checked_at is not null) as licensed,
  s.small_producer
from public.sellers s
join public.seller_locations l on l.seller_id = s.id
join public.profiles p on p.id = s.profile_id
where s.status = 'approved';

-- Approving a small producer says so on their labels and pin.
create or replace function public.admin_set_seller_status(p_seller uuid, p_status public.seller_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.sellers
     set status = p_status,
         approved_at = case when p_status = 'approved' then coalesce(approved_at, now()) else approved_at end,
         approved_by = case when p_status = 'approved' then auth.uid() else approved_by end
   where id = p_seller;
  if not found then
    raise exception 'Seller not found' using errcode = 'P0001';
  end if;
  if p_status = 'approved' then
    update public.seller_credentials set checked_by = auth.uid(), checked_at = now() where seller_id = p_seller and checked_at is null;
    update public.seller_products set approved = true where seller_id = p_seller;
    update public.sellers s
       set verified_note = coalesce(nullif(concat_ws(' · ', private.verified_note_for(p_seller),
                                                     case when s.small_producer then 'Small producer, checked by Local Root' end), ''),
                                    s.verified_note)
     where s.id = p_seller;
  end if;
  perform private.log_admin('seller_' || p_status::text, p_seller::text);
end $$;

-- After the team has looked at the photos and deleted the files (the app does
-- that through Storage), forget where they were.
create function public.admin_forget_licence_photos(p_seller uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform private.require_admin();
  update public.seller_credentials set photo_path = null where seller_id = p_seller and photo_path is not null;
  get diagnostics n = row_count;
  perform private.log_admin('licence_photos_deleted', p_seller::text, jsonb_build_object('photos', n));
  return n;
end $$;
revoke all on function public.admin_forget_licence_photos(uuid) from public, anon;
grant execute on function public.admin_forget_licence_photos(uuid) to authenticated;

-- ---------------------------------------------------------------- applying, listing

-- A licence counts with its number or a photo; farmers may apply without a registration.
create or replace function public.submit_seller_application(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_seller public.sellers%rowtype;
  v_kind public.seller_kind;
  v_pin jsonb := p -> 'pin';
  v_year integer := extract(year from now() at time zone 'America/Moncton')::integer;
  v_id uuid;
  v_pin_type public.pin_type;
  v_site public.site_kind;
  v_lat double precision;
  v_lng double precision;
  -- A licence photo must be in the person's own folder of the private bucket.
  v_photo text := '^' || v_uid::text || '/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$';
  v_no_reg boolean := coalesce((p ->> 'no_registration')::boolean, false);
  v_small boolean;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if not private.hit_rate('apply:' || v_uid, 20, interval '1 hour') then
    raise exception 'Too many tries. Try again later.' using errcode = 'P0001';
  end if;
  select * into v_seller from public.sellers where profile_id = v_uid;
  if found and v_seller.status <> 'pending' then
    raise exception 'Your seller account is already set up. Change details in Profile.' using errcode = 'P0001';
  end if;

  begin
    v_kind := (p ->> 'kind')::public.seller_kind;
    v_pin_type := (v_pin ->> 'pin_type')::public.pin_type;
    v_lat := (v_pin ->> 'lat')::double precision;
    v_lng := (v_pin ->> 'lng')::double precision;
  exception when others then
    raise exception 'Some details are missing' using errcode = 'P0001';
  end;
  if v_kind is null or coalesce(trim(p ->> 'display_name'), '') = '' or coalesce(trim(p ->> 'business_name'), '') = '' then
    raise exception 'Add your name and business name' using errcode = 'P0001';
  end if;
  if v_pin_type is null or coalesce(trim(v_pin ->> 'place_name'), '') = '' or coalesce(trim(v_pin ->> 'area_label'), '') = ''
     or v_lat is null or v_lng is null or v_lat not between 40 and 52 or v_lng not between -72 and -56 then
    raise exception 'Add your pin: a place name, area and location in the Maritimes' using errcode = 'P0001';
  end if;
  -- Each licence or registration needs its number or a photo. Farmers without a
  -- farm registration can apply as small producers; fishers always need a licence.
  if not exists (select 1 from jsonb_array_elements(coalesce(p -> 'credentials', '[]'::jsonb)) c
                  where coalesce(trim(c ->> 'number'), '') <> '' or coalesce(c ->> 'photo', '') ~ v_photo)
     and not (v_kind = 'farmer' and v_no_reg) then
    raise exception 'Add at least one licence or registration: its number or a photo' using errcode = 'P0001';
  end if;
  v_small := v_kind <> 'fisher' and v_no_reg
    and not exists (select 1 from jsonb_array_elements(coalesce(p -> 'credentials', '[]'::jsonb)) c
                     where c ->> 'type' = 'farm_registration' and (coalesce(trim(c ->> 'number'), '') <> '' or coalesce(c ->> 'photo', '') ~ v_photo));
  if jsonb_array_length(coalesce(p -> 'products', '[]'::jsonb)) = 0 then
    raise exception 'Pick what you sell' using errcode = 'P0001';
  end if;

  if v_seller.id is null then
    insert into public.sellers (profile_id, kind, small_producer, display_name, business_name, story, default_origin, default_source)
    values (v_uid, v_kind, v_small, left(trim(p ->> 'display_name'), 120), left(trim(p ->> 'business_name'), 120),
            left(coalesce(trim(p ->> 'story'), ''), 400), nullif(left(trim(coalesce(p ->> 'origin', '')), 200), ''),
            left(trim(p ->> 'business_name'), 120))
    returning id into v_id;
  else
    v_id := v_seller.id;
    update public.sellers
       set kind = v_kind, small_producer = v_small, display_name = left(trim(p ->> 'display_name'), 120), business_name = left(trim(p ->> 'business_name'), 120),
           story = left(coalesce(trim(p ->> 'story'), ''), 400), default_origin = nullif(left(trim(coalesce(p ->> 'origin', '')), 200), ''),
           default_source = left(trim(p ->> 'business_name'), 120)
     where id = v_id;
  end if;

  delete from public.seller_credentials where seller_id = v_id;
  insert into public.seller_credentials (seller_id, type, number, photo_path)
  select v_id, (c ->> 'type')::public.credential_type, left(coalesce(trim(c ->> 'number'), ''), 80),
         case when coalesce(c ->> 'photo', '') ~ v_photo then c ->> 'photo' end
    from jsonb_array_elements(coalesce(p -> 'credentials', '[]'::jsonb)) with ordinality as t(c, i)
   where i <= 6 and (coalesce(trim(c ->> 'number'), '') <> '' or coalesce(c ->> 'photo', '') ~ v_photo);

  delete from public.seller_products where seller_id = v_id;
  -- Only foods Local Root can sell. For lobster, also the fishing area (its season depends on it).
  insert into public.seller_products (seller_id, product_id, area)
  select v_id, pr.slug,
         (select s.area from public.product_seasons s where s.product_id = pr.slug and s.area = p -> 'areas' ->> pr.slug limit 1)
    from public.products pr
   where pr.sellable and pr.slug in (select jsonb_array_elements_text(p -> 'products'));

  delete from public.season_plans where seller_id = v_id and year = v_year;
  insert into public.season_plans (seller_id, product_id, size_text, expected_qty, year)
  select v_id, x ->> 'product', left(coalesce(x ->> 'size_text', ''), 60), (x ->> 'expected_qty')::numeric, v_year
    from jsonb_array_elements(coalesce(p -> 'season_plan', '[]'::jsonb)) x
   where x ->> 'product' in (select slug from public.products) and coalesce((x ->> 'expected_qty')::numeric, 0) > 0;

  delete from public.seller_markets where seller_id = v_id;
  insert into public.seller_markets (seller_id, market_id)
  select v_id, m.id from public.markets m where m.id in (select jsonb_array_elements_text(coalesce(p -> 'markets', '[]'::jsonb)));

  v_site := case when v_pin_type = 'exact'
                 then coalesce((v_pin ->> 'site_kind')::public.site_kind, case when v_kind = 'farmer' then 'farm'::public.site_kind else 'wharf'::public.site_kind end) end;
  insert into public.seller_locations (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text, show_phone)
  values (v_id, v_pin_type, v_site, left(trim(v_pin ->> 'place_name'), 120), v_lat, v_lng, left(trim(v_pin ->> 'area_label'), 80),
          left(coalesce(trim(v_pin ->> 'hours_text'), ''), 120), coalesce((p ->> 'show_phone')::boolean, true))
  on conflict (seller_id) do update
    set pin_type = excluded.pin_type, site_kind = excluded.site_kind, place_name = excluded.place_name, lat = excluded.lat,
        lng = excluded.lng, area_label = excluded.area_label, hours_text = excluded.hours_text, show_phone = excluded.show_phone, updated_at = now();
  insert into private.saved_pins (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text)
  select seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text from public.seller_locations where seller_id = v_id
  on conflict (seller_id, pin_type) do update
    set site_kind = excluded.site_kind, place_name = excluded.place_name, lat = excluded.lat, lng = excluded.lng,
        area_label = excluded.area_label, hours_text = excluded.hours_text;

  update public.profiles
     set is_seller = true,
         phone = coalesce(nullif(left(trim(coalesce(p ->> 'phone', '')), 40), ''), phone),
         full_name = case when full_name = '' then left(trim(p ->> 'display_name'), 120) else full_name end
   where id = v_uid;

  return jsonb_build_object('seller_id', v_id, 'status', 'pending');
end $$;

-- Farm food from an approved small producer passes the seller check.
create or replace function public.create_batch(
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
  p_source text default null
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
                              check_results, status)
  values (v_seller.id, pr.slug, p_qty, p_qty, round(p_price, 2), coalesce(least(p_photo_taken_at, now()), now()),
          left(coalesce(nullif(trim(p_origin), ''), v_seller.default_origin, ''), 200),
          left(coalesce(nullif(trim(p_source), ''), v_seller.default_source, v_seller.business_name), 200),
          v_pickup, v_pickup_place, p_photo_path, p_photo_taken_at, v_checks, v_status)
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
