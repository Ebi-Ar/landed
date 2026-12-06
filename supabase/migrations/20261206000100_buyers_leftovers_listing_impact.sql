-- Four ideas from the December 2026 planning talks:
--
-- 1. Licensed seafood buyers. Without a checked seafood buyer's licence, a
--    buyer can order up to 50 kg of fish and seafood a day (setting
--    buyer.seafood_kg_per_day). A restaurant, store or plant with a licence
--    sends it under Account, and the team checks it in Admin → Buyers.
-- 2. Nothing Wasted. Fishers post shells, fish waste and dead seafood; farms
--    post spoiled produce. Farms ask for it, and Local Root delivers when
--    asked: arranged by hand during the pilot, with the price confirmed by
--    the team. Never food for people: sea leftovers go to compost or soil
--    only, produce to animal feed or compost.
-- 3. "We list it for you". The team adds farmers who don't use technology,
--    lists their food after a call, and handles their orders in Admin. Local
--    Root keeps a share of what sells (managed.commission_pct, 20).
-- 4. The impact counter on the home page: money paid to sellers, seconds sold
--    and leftovers sent to farms. Example numbers until the first real sale.

insert into private.settings (key, value, note) values
  ('buyer.seafood_kg_per_day', '50', 'Most fish and seafood (kg) one buyer can order in a day without a checked seafood buyer''s licence.'),
  ('managed.commission_pct', '20', 'Share of sales (%) Local Root keeps when it lists for a seller who doesn''t use technology (Admin → We list for you).')
on conflict (key) do nothing;

-- ================================================================ 1. licensed seafood buyers

-- About how much one unit weighs. Pounds are exact; bags, dozens and quarts
-- are close enough for a daily limit and the impact counter.
alter table public.products add column kg_per_unit numeric(8, 3) check (kg_per_unit is null or kg_per_unit > 0);
comment on column public.products.kg_per_unit is 'About how much one unit weighs, in kg (a 3 lb bag is 1.361). Used for the daily seafood limit and the impact counter.';

update public.products set kg_per_unit = case slug
    when 'oysters' then 1.2        -- a dozen, in the shell
    when 'mussels' then 0.907      -- 2 lb bag
    when 'dulse' then 0.1          -- 100 g bag
    when 'potatoes' then 9.072     -- 20 lb bag
    when 'carrots' then 2.268      -- 5 lb bag
    when 'onions' then 1.361       -- 3 lb bag
    when 'apples' then 1.361       -- 3 lb bag
    when 'squash' then 1.0
    when 'corn' then 3.0           -- a dozen ears
    when 'broccoli' then 0.5
    when 'cabbage' then 1.2
    when 'garlic' then 0.05
    when 'blueberries' then 0.65   -- quart
    when 'strawberries' then 0.6   -- quart
    when 'raspberries' then 0.35   -- pint
    when 'haskap' then 0.35        -- pint
    when 'maple' then 0.66         -- 500 ml
    when 'honey' then 0.5          -- 500 g
    when 'eggs' then 0.7           -- a dozen
    else case when unit = 'lb' then 0.454 end
  end;

-- The weight of an amount of a product. A product added later without a
-- weight counts a pound as 0.454 kg and anything else as 1 kg.
create function private.kg_of(p_product text, p_qty numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(p_qty, 0) * coalesce((select coalesce(pr.kg_per_unit, case when pr.unit = 'lb' then 0.454 else 1 end)
                                          from public.products pr where pr.slug = p_product), 1)
$$;

create type public.buyer_licence_status as enum ('pending', 'approved', 'rejected');

create table public.buyer_licences (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  business_name text not null check (char_length(business_name) between 2 and 120),
  licence_number text check (licence_number is null or char_length(licence_number) between 2 and 60),
  photo_path text,
  status public.buyer_licence_status not null default 'pending',
  team_note text check (team_note is null or char_length(team_note) <= 300),
  submitted_at timestamptz not null default now(),
  checked_at timestamptz,
  checked_by uuid references public.profiles (id) on delete set null,
  check (licence_number is not null or photo_path is not null or status <> 'pending')
);
comment on table public.buyer_licences is 'Seafood buyer''s licences. A checked one lifts the daily seafood limit. The photo is deleted once the team has checked it.';

alter table public.buyer_licences enable row level security;
revoke all on public.buyer_licences from anon, authenticated;
grant select on public.buyer_licences to authenticated;
create policy buyer_licences_select on public.buyer_licences for select to authenticated
  using (profile_id = auth.uid() or private.is_admin());

create function private.has_seafood_licence(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.buyer_licences bl where bl.profile_id = p_uid and bl.status = 'approved')
$$;

-- Fish and seafood ordered today (Moncton time), in kg. Declined orders don't count.
create function private.seafood_kg_today(p_uid uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(private.kg_of(b.product_id, o.qty)), 0)
    from public.orders o
    join public.batches b on b.id = o.batch_id
    join public.products p on p.slug = b.product_id
   where o.buyer_id = p_uid
     and p.category = 'sea'
     and o.status <> 'declined'
     and (o.created_at at time zone 'America/Moncton')::date = (now() at time zone 'America/Moncton')::date
$$;

-- For the order page: how much seafood I can still order today.
create function public.my_seafood_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_limit numeric := private.cfg_num('buyer.seafood_kg_per_day', 50);
  v_used numeric;
  v_status public.buyer_licence_status;
begin
  if v_uid is null then
    return null;
  end if;
  select bl.status into v_status from public.buyer_licences bl where bl.profile_id = v_uid;
  v_used := private.seafood_kg_today(v_uid);
  return jsonb_build_object(
    'licence', v_status,
    'licensed', coalesce(v_status = 'approved', false),
    'limit_kg', v_limit,
    'used_kg', round(v_used, 2),
    'left_kg', round(greatest(v_limit - v_used, 0), 2));
end $$;

-- A buyer sends their licence: its number, a photo of it, or both.
create function public.submit_buyer_licence(p_business text, p_number text, p_photo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_business text := left(trim(coalesce(p_business, '')), 120);
  v_number text := nullif(left(trim(coalesce(p_number, '')), 60), '');
  v_photo text := nullif(trim(coalesce(p_photo, '')), '');
  v_name text;
  v_sample boolean;
  bl public.buyer_licences%rowtype;
  t text;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if not private.hit_rate('buyer_licence:' || v_uid, 10, interval '1 hour') then
    raise exception 'Too many tries. Try again later.' using errcode = 'P0001';
  end if;
  if char_length(v_business) < 2 then
    raise exception 'Add the business name on the licence' using errcode = 'P0001';
  end if;
  if v_number is not null and char_length(v_number) < 2 then
    raise exception 'Check the licence number' using errcode = 'P0001';
  end if;
  -- A photo must be in the person's own folder of the private bucket.
  if v_photo is not null and v_photo !~ ('^' || v_uid::text || '/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$') then
    raise exception 'That photo can’t be used. Add it again.' using errcode = 'P0001';
  end if;
  if v_number is null and v_photo is null then
    raise exception 'Add the licence number or a photo of the licence' using errcode = 'P0001';
  end if;

  insert into public.buyer_licences (profile_id, business_name, licence_number, photo_path)
  values (v_uid, v_business, v_number, v_photo)
  on conflict (profile_id) do update
     set business_name = excluded.business_name,
         licence_number = excluded.licence_number,
         photo_path = excluded.photo_path,
         status = 'pending',
         team_note = null,
         submitted_at = now(),
         checked_at = null,
         checked_by = null
  returning * into bl;

  select p.full_name, p.is_sample into v_name, v_sample from public.profiles p where p.id = v_uid;
  if not coalesce(v_sample, false) then
    foreach t in array private.team_emails() loop
      perform private.send_email('team_buyer_licence', t, 'Seafood buyer’s licence to check: ' || v_business,
        coalesce(nullif(trim(v_name), ''), 'A buyer') || ' sent a seafood buyer’s licence',
        array[v_business || coalesce(' · licence ' || v_number, '') || case when v_photo is not null then ' · with a photo' else '' end,
              'Check it, then approve it so they can order more than ' || trim_scale(private.cfg_num('buyer.seafood_kg_per_day', 50))::text || ' kg of seafood a day.'],
        'Check in Admin', private.site_url() || '/admin?tab=buyers');
    end loop;
  end if;
  return to_jsonb(bl);
end $$;

-- The buyer takes their licence off (the page deletes the photo first).
create function public.withdraw_buyer_licence() returns void
language sql security definer set search_path = '' as $$
  delete from public.buyer_licences where profile_id = auth.uid();
$$;

-- For the team: every licence sent, with who sent it.
create function public.admin_buyer_licences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'profile_id', bl.profile_id, 'business_name', bl.business_name, 'licence_number', bl.licence_number,
             'photo_path', bl.photo_path, 'status', bl.status, 'team_note', bl.team_note,
             'submitted_at', bl.submitted_at, 'checked_at', bl.checked_at,
             'full_name', p.full_name, 'phone', p.phone, 'email', u.email, 'is_sample', p.is_sample)
           order by (bl.status = 'pending') desc, bl.submitted_at desc)
      from public.buyer_licences bl
      join public.profiles p on p.id = bl.profile_id
      left join auth.users u on u.id = bl.profile_id), '[]'::jsonb);
end $$;

-- The team approves or turns down a licence. The page deletes the photo from
-- storage first; this forgets it, and tells the buyer.
create function public.admin_set_buyer_licence(p_profile uuid, p_status public.buyer_licence_status, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  bl public.buyer_licences%rowtype;
  v_to text;
  v_limit text := trim_scale(private.cfg_num('buyer.seafood_kg_per_day', 50))::text;
begin
  perform private.require_admin();
  if p_status not in ('approved', 'rejected') then
    raise exception 'Approve it or turn it down' using errcode = 'P0001';
  end if;
  update public.buyer_licences
     set status = p_status,
         team_note = nullif(left(trim(coalesce(p_note, '')), 300), ''),
         checked_at = now(),
         checked_by = auth.uid(),
         photo_path = null
   where profile_id = p_profile
  returning * into bl;
  if not found then
    raise exception 'Licence not found' using errcode = 'P0001';
  end if;
  perform private.log_admin('buyer_licence_' || p_status::text, p_profile::text, jsonb_build_object('business', bl.business_name));

  select u.email into v_to from auth.users u where u.id = p_profile;
  if p_status = 'approved' then
    perform private.send_email('buyer_licence_approved', v_to, 'Your seafood buyer’s licence is checked',
      'You can order more seafood now',
      array['The Local Root team checked the seafood buyer’s licence for ' || bl.business_name || '.',
            'You can now order more than ' || v_limit || ' kg of fish and seafood a day.'],
      'Shop seafood', private.site_url() || '/shop');
  else
    perform private.send_email('buyer_licence_rejected', v_to, 'We couldn’t check your seafood buyer’s licence',
      'We couldn’t check your licence',
      array[coalesce(bl.team_note, 'The number or photo didn’t match a seafood buyer’s licence.'),
            'You can still order up to ' || v_limit || ' kg of fish and seafood a day. Send it again from your account any time.'],
      'Open your account', private.site_url() || '/account');
  end if;
end $$;

-- place_order: as before, plus the daily seafood limit for buyers without a
-- checked licence. A lock per buyer stops two orders at once from both fitting.
create or replace function public.place_order(p_batch uuid, p_qty numeric, p_pickup text default 'pin') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  b public.batches%rowtype;
  pr public.products%rowtype;
  loc public.seller_locations%rowtype;
  v_name text;
  v_place text;
  v_pickup text := coalesce(nullif(trim(p_pickup), ''), 'pin');
  v_limit numeric;
  v_used numeric;
  v_left numeric;
  v_more numeric;
  o public.orders%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in to order' using errcode = '28000';
  end if;
  if not private.hit_rate('order:' || v_uid, private.cfg_num('rate.orders_per_hour', 20)::integer, interval '1 hour') then
    raise exception 'Too many orders in a short time. Try again later.' using errcode = 'P0001';
  end if;
  select * into b from public.batches where id = p_batch;
  if not found or b.status <> 'live' or not private.seller_is_approved(b.seller_id) then
    raise exception 'This batch is no longer available' using errcode = 'P0001';
  end if;
  if private.owns_seller(b.seller_id) then
    raise exception 'You can’t order from your own batch' using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'Choose how much you want' using errcode = 'P0001';
  end if;
  if p_qty > b.qty_left then
    raise exception 'Only % left in this batch', trim_scale(b.qty_left) using errcode = 'P0001';
  end if;

  -- Seafood: up to the daily limit, unless the buyer has a checked licence.
  select * into pr from public.products where slug = b.product_id;
  if pr.category = 'sea' and not private.has_seafood_licence(v_uid) then
    perform pg_advisory_xact_lock(hashtextextended('seafood:' || v_uid::text, 0));
    v_limit := private.cfg_num('buyer.seafood_kg_per_day', 50);
    v_used := private.seafood_kg_today(v_uid);
    if v_used + private.kg_of(pr.slug, p_qty) > v_limit + 0.001 then
      v_left := greatest(v_limit - v_used, 0);
      v_more := floor(v_left / nullif(private.kg_of(pr.slug, 1), 0));
      raise exception 'Without a seafood buyer’s licence, you can order up to % kg of fish and seafood a day. %Have a licence? Add it under Account.',
        trim_scale(v_limit),
        case when coalesce(v_more, 0) >= 1
             then 'You can order ' || trim_scale(v_more)::text || ' ' || case when pr.unit in ('lb', 'each', 'dozen') or v_more = 1 then pr.unit else pr.unit || 's' end
                  || ' of ' || lower(pr.short_name) || ' more today. '
             else 'You’ve reached today’s limit. ' end
        using errcode = 'P0001';
    end if;
  end if;

  select * into loc from public.seller_locations where seller_id = b.seller_id;
  if v_pickup = 'pin' then
    v_place := loc.place_name;
  elsif v_pickup like 'market:%' then
    select m.name into v_place from public.markets m
      join public.seller_markets sm on sm.market_id = m.id and sm.seller_id = b.seller_id
     where m.id = substr(v_pickup, 8);
  end if;
  if v_place is null then
    raise exception 'Pick a pickup place' using errcode = 'P0001';
  end if;

  -- "Sophie Tremblay" -> "Sophie T." so sellers see who's coming without a full name.
  select trim(coalesce(p.full_name, '')) into v_name from public.profiles p where p.id = v_uid;
  v_name := case when v_name = '' then 'Local Root buyer'
                 when position(' ' in v_name) = 0 then v_name
                 else split_part(v_name, ' ', 1) || ' ' || left(split_part(v_name, ' ', array_length(string_to_array(v_name, ' '), 1)), 1) || '.' end;

  insert into public.orders (batch_id, buyer_id, seller_id, buyer_name, qty, unit_price, total, pickup_option, pickup_place, pickup_when)
  values (b.id, v_uid, b.seller_id, v_name, p_qty, b.price, round(b.price * p_qty, 2), v_pickup, v_place,
          case when loc.available_now then 'Today' else 'Time to be confirmed' end)
  returning * into o;
  return to_jsonb(o);
end $$;

-- ================================================================ 2. Nothing Wasted

create type public.leftover_kind as enum ('shells', 'fish_waste', 'dead_seafood', 'produce_feed', 'produce_compost');
create type public.leftover_status as enum ('open', 'claimed', 'done', 'withdrawn');
create type public.leftover_request_status as enum ('requested', 'accepted', 'declined', 'cancelled', 'done');

create table public.leftovers (
  id bigint generated always as identity primary key,
  seller_id uuid not null references public.sellers (id) on delete cascade,
  kind public.leftover_kind not null,
  kg numeric(8, 1) not null check (kg > 0 and kg <= 20000),
  ready_until date,
  note text check (note is null or char_length(note) <= 280),
  status public.leftover_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_sample boolean not null default false
);
create index on public.leftovers (status, created_at desc);
create index on public.leftovers (seller_id);
comment on table public.leftovers is 'Nothing Wasted: shells, fish waste, dead seafood and spoiled produce a seller gives to farms. Never food for people.';

create table public.leftover_requests (
  id bigint generated always as identity primary key,
  leftover_id bigint not null references public.leftovers (id) on delete cascade,
  farm_id uuid not null references public.sellers (id) on delete cascade,
  delivery boolean not null default false,
  note text check (note is null or char_length(note) <= 280),
  status public.leftover_request_status not null default 'requested',
  delivery_fee numeric(8, 2) check (delivery_fee is null or delivery_fee between 0 and 10000),
  delivery_when text check (delivery_when is null or char_length(delivery_when) <= 120),
  kg_moved numeric(8, 1) check (kg_moved is null or (kg_moved > 0 and kg_moved <= 20000)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz,
  unique (leftover_id, farm_id)
);
create index on public.leftover_requests (farm_id);
comment on column public.leftover_requests.delivery is 'The farm asked Local Root to deliver it. The team sets the price and day by hand during the pilot.';

-- Only through the functions below.
alter table public.leftovers enable row level security;
alter table public.leftover_requests enable row level security;
revoke all on public.leftovers, public.leftover_requests from anon, authenticated;

create function private.leftover_sea(p_kind public.leftover_kind) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind in ('shells', 'fish_waste', 'dead_seafood')
$$;

-- One post, as the board shows it to a seller. The poster sees every request;
-- a farm sees its own. Phone numbers show once a request is accepted.
create function private.leftover_json(p_id bigint, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'kind', l.kind, 'kg', l.kg, 'ready_until', l.ready_until, 'note', l.note, 'status', l.status,
    'created_at', l.created_at, 'is_sample', l.is_sample,
    'seller', jsonb_build_object('id', s.id, 'display_name', s.display_name, 'kind', s.kind,
                                 'area_label', sl.area_label, 'place_name', sl.place_name,
                                 'phone', case when private.is_admin() then sp.phone end),
    'km', case when me.lat is null or sl.lat is null then null else round(private.km(me.lat, me.lng, sl.lat, sl.lng)::numeric, 0) end,
    'requests', case when l.seller_id = p_viewer or private.is_admin() then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', r.id, 'status', r.status, 'delivery', r.delivery, 'note', r.note,
                 'delivery_fee', r.delivery_fee, 'delivery_when', r.delivery_when, 'kg_moved', r.kg_moved,
                 'created_at', r.created_at, 'done_at', r.done_at,
                 'farm', jsonb_build_object('id', f.id, 'display_name', f.display_name, 'area_label', fl.area_label,
                                            'phone', case when r.status in ('accepted', 'done') or private.is_admin() then fp.phone end))
               order by r.created_at)
          from public.leftover_requests r
          join public.sellers f on f.id = r.farm_id
          join public.profiles fp on fp.id = f.profile_id
          left join public.seller_locations fl on fl.seller_id = f.id
         where r.leftover_id = l.id), '[]'::jsonb) end,
    'my_request', (
        select jsonb_build_object('id', r.id, 'status', r.status, 'delivery', r.delivery, 'note', r.note,
                                  'delivery_fee', r.delivery_fee, 'delivery_when', r.delivery_when, 'kg_moved', r.kg_moved,
                                  'seller_phone', case when r.status in ('accepted', 'done') then sp.phone end)
          from public.leftover_requests r where r.leftover_id = l.id and r.farm_id = p_viewer))
  from public.leftovers l
  join public.sellers s on s.id = l.seller_id
  join public.profiles sp on sp.id = s.profile_id
  left join public.seller_locations sl on sl.seller_id = s.id
  left join public.seller_locations me on me.seller_id = p_viewer
  where l.id = p_id
$$;

-- The board for the signed-in seller: their posts, what's on offer near
-- them, and what they asked for.
create function public.leftover_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.sellers%rowtype;
  v_today date := (now() at time zone 'America/Moncton')::date;
begin
  select * into v_me from public.sellers where profile_id = auth.uid();
  if not found or v_me.status <> 'approved' then
    raise exception 'Only approved sellers can use the Nothing Wasted board' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_request', v_me.kind in ('farmer', 'both'),
    'can_post_sea', v_me.kind in ('fisher', 'both'),
    'can_post_land', v_me.kind in ('farmer', 'both'),
    'mine', coalesce((
      select jsonb_agg(private.leftover_json(l.id, v_me.id) order by (l.status in ('open', 'claimed')) desc, l.created_at desc)
        from public.leftovers l
       where l.seller_id = v_me.id and (l.status in ('open', 'claimed') or l.updated_at > now() - interval '30 days')), '[]'::jsonb),
    'open', coalesce((
      select jsonb_agg(x.j order by (x.j ->> 'km')::numeric nulls last, (x.j ->> 'created_at') desc)
        from (select private.leftover_json(l.id, v_me.id) as j
                from public.leftovers l
                join public.sellers s on s.id = l.seller_id
               where l.status = 'open' and l.seller_id <> v_me.id and s.status = 'approved'
                 and (l.ready_until is null or l.ready_until >= v_today)
                 and not exists (select 1 from public.leftover_requests r
                                  where r.leftover_id = l.id and r.farm_id = v_me.id and r.status in ('requested', 'accepted'))) x), '[]'::jsonb),
    'asked', coalesce((
      select jsonb_agg(private.leftover_json(l.id, v_me.id) order by r.updated_at desc)
        from public.leftover_requests r
        join public.leftovers l on l.id = r.leftover_id
       where r.farm_id = v_me.id and (r.status in ('requested', 'accepted') or r.updated_at > now() - interval '30 days')), '[]'::jsonb));
end $$;

create function public.post_leftover(p_kind public.leftover_kind, p_kg numeric, p_ready_until date default null, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.sellers%rowtype;
  v_today date := (now() at time zone 'America/Moncton')::date;
  v_id bigint;
begin
  select * into v_me from public.sellers where profile_id = auth.uid();
  if not found or v_me.status <> 'approved' then
    raise exception 'Only approved sellers can post leftovers' using errcode = '42501';
  end if;
  if not private.hit_rate('leftover:' || v_me.id, 20, interval '1 day') then
    raise exception 'Too many posts today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  if p_kind is null then
    raise exception 'Pick what you have' using errcode = 'P0001';
  end if;
  if private.leftover_sea(p_kind) and v_me.kind = 'farmer' then
    raise exception 'Shells and fish waste come from fishers. Pick spoiled fruit or vegetables.' using errcode = 'P0001';
  end if;
  if not private.leftover_sea(p_kind) and v_me.kind = 'fisher' then
    raise exception 'Spoiled fruit and vegetables come from farms. Pick shells, fish waste or dead seafood.' using errcode = 'P0001';
  end if;
  if p_kg is null or p_kg <= 0 or p_kg > 20000 then
    raise exception 'Add about how many kg you have' using errcode = 'P0001';
  end if;
  if p_ready_until is not null and (p_ready_until < v_today or p_ready_until > v_today + 60) then
    raise exception 'Pick a day in the next two months' using errcode = 'P0001';
  end if;
  insert into public.leftovers (seller_id, kind, kg, ready_until, note, is_sample)
  values (v_me.id, p_kind, round(p_kg, 1), p_ready_until, nullif(left(trim(coalesce(p_note, '')), 280), ''), v_me.is_sample)
  returning id into v_id;
  return v_id;
end $$;

create function public.withdraw_leftover(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.leftovers%rowtype;
begin
  select * into l from public.leftovers where id = p_id for update;
  if not found or not private.owns_seller(l.seller_id) then
    raise exception 'Post not found' using errcode = 'P0001';
  end if;
  if l.status not in ('open', 'claimed') then
    raise exception 'This post is already %', l.status using errcode = 'P0001';
  end if;
  update public.leftovers set status = 'withdrawn', updated_at = now() where id = p_id;
  update public.leftover_requests set status = 'cancelled', updated_at = now()
   where leftover_id = p_id and status in ('requested', 'accepted');
end $$;

-- A farm asks for a post, and says whether Local Root should deliver it.
create function public.request_leftover(p_id bigint, p_delivery boolean default false, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.sellers%rowtype;
  l public.leftovers%rowtype;
  r public.leftover_requests%rowtype;
  v_to text;
  v_what text;
begin
  select * into v_me from public.sellers where profile_id = auth.uid();
  if not found or v_me.status <> 'approved' then
    raise exception 'Only approved farms can ask for leftovers' using errcode = '42501';
  end if;
  if v_me.kind not in ('farmer', 'both') then
    raise exception 'Leftovers go to farms, for compost, soil or animal feed' using errcode = '42501';
  end if;
  if not private.hit_rate('leftover_request:' || v_me.id, 30, interval '1 day') then
    raise exception 'Too many requests today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  select * into l from public.leftovers where id = p_id for update;
  if not found or l.status <> 'open' or (l.ready_until is not null and l.ready_until < (now() at time zone 'America/Moncton')::date) then
    raise exception 'This post isn’t available any more' using errcode = 'P0001';
  end if;
  if l.seller_id = v_me.id then
    raise exception 'This is your own post' using errcode = 'P0001';
  end if;
  select * into r from public.leftover_requests where leftover_id = p_id and farm_id = v_me.id;
  if found and r.status in ('requested', 'accepted') then
    raise exception 'You already asked for this' using errcode = 'P0001';
  end if;

  insert into public.leftover_requests (leftover_id, farm_id, delivery, note)
  values (p_id, v_me.id, coalesce(p_delivery, false), nullif(left(trim(coalesce(p_note, '')), 280), ''))
  on conflict (leftover_id, farm_id) do update
     set delivery = excluded.delivery, note = excluded.note, status = 'requested', delivery_fee = null,
         delivery_when = null, kg_moved = null, done_at = null, created_at = now(), updated_at = now()
  returning * into r;

  select u.email into v_to from public.sellers s join auth.users u on u.id = s.profile_id where s.id = l.seller_id;
  v_what := private.leftover_text(l.kind) || ', about ' || trim_scale(l.kg)::text || ' kg';
  perform private.send_email('leftover_requested', v_to, v_me.display_name || ' wants your ' || lower(private.leftover_text(l.kind)),
    v_me.display_name || ' asked for your leftovers',
    array[v_what,
          case when r.delivery then 'They asked Local Root to deliver it. We’ll set the day with you.' else 'They’ll pick it up themselves.' end,
          coalesce('Their note: ' || r.note, ''),
          'Say yes or no on Local Root.'],
    'Answer on Local Root', private.site_url() || '/sell/leftovers');
  return r.id;
end $$;

-- The poster says yes (the post is theirs, other requests are turned down) or no.
create function public.answer_leftover_request(p_request bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.leftover_requests%rowtype;
  l public.leftovers%rowtype;
  v_farm public.sellers%rowtype;
  v_poster text;
  v_to text;
  t text;
begin
  select * into r from public.leftover_requests where id = p_request for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0001';
  end if;
  select * into l from public.leftovers where id = r.leftover_id for update;
  if not private.owns_seller(l.seller_id) then
    raise exception 'Only the person who posted it can answer' using errcode = '42501';
  end if;
  if r.status <> 'requested' or l.status <> 'open' then
    raise exception 'This request was already answered' using errcode = 'P0001';
  end if;
  select * into v_farm from public.sellers where id = r.farm_id;
  select display_name into v_poster from public.sellers where id = l.seller_id;
  select u.email into v_to from auth.users u where u.id = v_farm.profile_id;

  if p_accept then
    update public.leftover_requests set status = 'accepted', updated_at = now() where id = r.id;
    update public.leftover_requests set status = 'declined', updated_at = now()
     where leftover_id = l.id and id <> r.id and status = 'requested';
    update public.leftovers set status = 'claimed', updated_at = now() where id = l.id;
    perform private.send_email('leftover_accepted', v_to, v_poster || ' said yes to your request',
      'The ' || lower(private.leftover_text(l.kind)) || ' are yours',
      array[v_poster || ' said yes: about ' || trim_scale(l.kg)::text || ' kg.',
            case when r.delivery then 'Local Root will call you with the delivery day and price.'
                 else 'Call them to set a pickup time. Their number is on your Nothing Wasted page.' end],
      'Open Nothing Wasted', private.site_url() || '/sell/leftovers');
    if r.delivery and not l.is_sample then
      foreach t in array private.team_emails() loop
        perform private.send_email('team_leftover_delivery', t, 'Delivery to arrange: ' || lower(private.leftover_text(l.kind)) || ' to ' || v_farm.display_name,
          'A Nothing Wasted delivery to arrange',
          array['From ' || v_poster || ' to ' || v_farm.display_name || ': ' || private.leftover_text(l.kind) || ', about ' || trim_scale(l.kg)::text || ' kg.',
                'Call both, set the day and price, and mark it delivered when it’s done.'],
          'Open in Admin', private.site_url() || '/admin?tab=leftovers');
      end loop;
    end if;
  else
    update public.leftover_requests set status = 'declined', updated_at = now() where id = r.id;
    perform private.send_email('leftover_declined', v_to, v_poster || ' can’t give you this one',
      'This one went elsewhere',
      array[v_poster || ' can’t give you the ' || lower(private.leftover_text(l.kind)) || ' this time.',
            'Check the board for other leftovers near you.'],
      'Open Nothing Wasted', private.site_url() || '/sell/leftovers');
  end if;
end $$;

-- The farm changes its mind. An accepted post goes back on the board.
create function public.cancel_leftover_request(p_request bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.leftover_requests%rowtype;
begin
  select * into r from public.leftover_requests where id = p_request for update;
  if not found or not private.owns_seller(r.farm_id) then
    raise exception 'Request not found' using errcode = 'P0001';
  end if;
  if r.status not in ('requested', 'accepted') then
    raise exception 'This request is already %', r.status using errcode = 'P0001';
  end if;
  update public.leftover_requests set status = 'cancelled', updated_at = now() where id = r.id;
  if r.status = 'accepted' then
    update public.leftovers set status = 'open', updated_at = now() where id = r.leftover_id and status = 'claimed';
  end if;
end $$;

-- Picked up or delivered: the poster, the farm or the team says how much went.
create function public.complete_leftover(p_request bigint, p_kg numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.leftover_requests%rowtype;
  l public.leftovers%rowtype;
  v_kg numeric;
begin
  select * into r from public.leftover_requests where id = p_request for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0001';
  end if;
  select * into l from public.leftovers where id = r.leftover_id for update;
  if not (private.owns_seller(l.seller_id) or private.owns_seller(r.farm_id) or private.is_admin()) then
    raise exception 'Request not found' using errcode = 'P0001';
  end if;
  if r.status <> 'accepted' then
    raise exception 'Say yes to the request first' using errcode = 'P0001';
  end if;
  v_kg := round(coalesce(p_kg, l.kg), 1);
  if v_kg <= 0 or v_kg > 20000 then
    raise exception 'Add about how many kg went' using errcode = 'P0001';
  end if;
  update public.leftover_requests set status = 'done', kg_moved = v_kg, done_at = now(), updated_at = now() where id = r.id;
  update public.leftovers set status = 'done', updated_at = now() where id = l.id;
  if private.is_admin() and not (private.owns_seller(l.seller_id) or private.owns_seller(r.farm_id)) then
    perform private.log_admin('leftover_done', r.id::text, jsonb_build_object('kg', v_kg));
  end if;
end $$;

-- For the team: every post that's open, taken or recently done.
create function public.admin_leftovers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(private.leftover_json(l.id, null) order by
             (l.status = 'claimed') desc, (l.status = 'open') desc, l.updated_at desc)
      from public.leftovers l
     where l.status in ('open', 'claimed') or l.updated_at > now() - interval '60 days'), '[]'::jsonb);
end $$;

-- The team sets the delivery day and price, and tells the farm.
create function public.admin_set_delivery(p_request bigint, p_fee numeric, p_when text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.leftover_requests%rowtype;
  l public.leftovers%rowtype;
  v_to text;
  v_when text := nullif(left(trim(coalesce(p_when, '')), 120), '');
begin
  perform private.require_admin();
  select * into r from public.leftover_requests where id = p_request for update;
  if not found or not r.delivery or r.status <> 'accepted' then
    raise exception 'Only accepted delivery requests get a day and price' using errcode = 'P0001';
  end if;
  if p_fee is null or p_fee < 0 or p_fee > 10000 then
    raise exception 'Add the delivery price' using errcode = 'P0001';
  end if;
  if v_when is null then
    raise exception 'Add the delivery day' using errcode = 'P0001';
  end if;
  update public.leftover_requests set delivery_fee = round(p_fee, 2), delivery_when = v_when, updated_at = now() where id = r.id;
  perform private.log_admin('leftover_delivery_set', r.id::text, jsonb_build_object('fee', p_fee, 'when', v_when));
  select * into l from public.leftovers where id = r.leftover_id;
  select u.email into v_to from public.sellers s join auth.users u on u.id = s.profile_id where s.id = r.farm_id;
  perform private.send_email('leftover_delivery', v_to, 'Delivery booked: ' || v_when,
    'Your Nothing Wasted delivery is booked',
    array[private.leftover_text(l.kind) || ', about ' || trim_scale(l.kg)::text || ' kg.',
          'Day: ' || v_when || '. Price: $' || to_char(round(p_fee, 2), 'FM999990.00') || ', paid to Local Root when it’s delivered.'],
    'Open Nothing Wasted', private.site_url() || '/sell/leftovers');
end $$;

create function private.leftover_text(p_kind public.leftover_kind) returns text
language sql immutable set search_path = '' as $$
  select case p_kind
    when 'shells' then 'Shells'
    when 'fish_waste' then 'Fish heads, frames and guts'
    when 'dead_seafood' then 'Dead lobster or crab'
    when 'produce_feed' then 'Spoiled fruit and vegetables for animals'
    when 'produce_compost' then 'Spoiled fruit and vegetables for compost' end
$$;

-- ================================================================ 3. "We list it for you"

alter table public.sellers add column managed boolean not null default false;
comment on column public.sellers.managed is 'Local Root lists for this seller after talking with them, and handles their orders (Admin → We list for you).';

-- How the team keeps in touch, and Local Root's share. Team only.
create table private.managed_sellers (
  seller_id uuid primary key references public.sellers (id) on delete cascade,
  contact_note text not null default '' check (char_length(contact_note) <= 500),
  commission_pct numeric(5, 2) not null check (commission_pct between 0 and 50),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);

-- Buyers see that Local Root lists for them. (Columns are added at the end, as a view requires.)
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
  s.small_producer,
  s.managed
from public.sellers s
join public.seller_locations l on l.seller_id = s.id
join public.profiles p on p.id = s.profile_id
where s.status = 'approved';

-- A seller the team adds is approved by the team, so the "new application"
-- note to the team is skipped for them.
create or replace function private.seller_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_to text;
  t text;
begin
  if new.is_sample or new.managed then
    return new;
  end if;
  if tg_op = 'INSERT' then
    foreach t in array private.team_emails() loop
      perform private.send_email('team_application', t, 'New seller application: ' || new.display_name,
        new.display_name || ' applied to sell on Local Root',
        array[new.business_name || ' · ' || new.kind::text, 'Check their licence or registration, then approve them.'],
        'Review in Admin', private.site_url() || '/admin');
    end loop;
  elsif new.status = 'approved' and old.status is distinct from 'approved' then
    select u.email into v_to from auth.users u where u.id = new.profile_id;
    perform private.send_email('seller_approved', v_to, 'You’re approved to sell on Local Root',
      'Welcome to Local Root, ' || split_part(new.display_name, ' ', 1),
      array['The Local Root team checked your details. You now have a verified badge, and buyers can find you on the map.',
            'Next: ask for your first roll of labels on your dashboard. When it arrives, scan a label to list your first batch.'],
      'Open your dashboard', private.site_url() || '/sell');
  end if;
  return new;
exception when others then
  raise warning 'Local Root seller email not sent: %', sqlerrm;
  return new;
end $$;

-- The team adds a seller who doesn't use technology. They get an account
-- with no password and a placeholder address, so they never sign in and
-- never get email; the team gets their order emails instead.
create function public.admin_add_managed_seller(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(trim(coalesce(p ->> 'name', '')), 80);
  v_business text := left(trim(coalesce(nullif(trim(p ->> 'business_name'), ''), p ->> 'name', '')), 120);
  v_kind public.seller_kind;
  v_phone text := left(trim(coalesce(p ->> 'phone', '')), 40);
  v_place text := left(trim(coalesce(p ->> 'place_name', '')), 120);
  v_area text := left(trim(coalesce(p ->> 'area_label', '')), 60);
  v_site text := nullif(trim(coalesce(p ->> 'site_kind', '')), '');
  v_lat double precision;
  v_lng double precision;
  v_hours text := left(coalesce(nullif(trim(p ->> 'hours_text'), ''), 'Call first'), 120);
  v_story text := left(trim(coalesce(p ->> 'story', '')), 200);
  v_note text := left(trim(coalesce(p ->> 'contact_note', '')), 500);
  v_small boolean := coalesce((p ->> 'small_producer')::boolean, false);
  v_products text[];
  v_bad text;
  v_uid uuid := gen_random_uuid();
  v_seller uuid;
  v_email text;
begin
  perform private.require_admin();
  begin
    v_kind := coalesce(nullif(p ->> 'kind', ''), 'farmer')::public.seller_kind;
    v_lat := (p ->> 'lat')::double precision;
    v_lng := (p ->> 'lng')::double precision;
  exception when others then
    raise exception 'Check the seller type and the place on the map' using errcode = 'P0001';
  end;
  if char_length(v_name) < 2 then
    raise exception 'Add the seller’s name' using errcode = 'P0001';
  end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) < 7 then
    raise exception 'Add a phone number the team can call' using errcode = 'P0001';
  end if;
  if char_length(v_place) < 2 or char_length(v_area) < 2 then
    raise exception 'Add where buyers pick up, and the town' using errcode = 'P0001';
  end if;
  if v_lat is null or v_lng is null or v_lat not between 43 and 49 or v_lng not between -70 and -59 then
    raise exception 'Pick a place in the Maritimes' using errcode = 'P0001';
  end if;
  if v_site is not null and v_site not in ('farm', 'wharf') then
    raise exception 'Pick farm, wharf or a meeting spot' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_products from jsonb_array_elements_text(coalesce(p -> 'products', '[]'::jsonb)) x;
  if cardinality(v_products) = 0 then
    raise exception 'Pick at least one food they sell' using errcode = 'P0001';
  end if;
  select x into v_bad from unnest(v_products) x
   where not exists (select 1 from public.products pr where pr.slug = x
                     and (pr.category = 'land' and v_kind in ('farmer', 'both') or pr.category = 'sea' and v_kind in ('fisher', 'both')))
   limit 1;
  if v_bad is not null then
    raise exception '% doesn’t fit a % on Local Root', coalesce((select name from public.products where slug = v_bad), v_bad), v_kind using errcode = 'P0001';
  end if;

  v_email := 'listed-' || v_uid::text || '@example.com';
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email, '', null,
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('full_name', v_name, 'phone', v_phone), now(), now(), '', '', '', '');
  insert into public.profiles (id, full_name, phone)
  values (v_uid, v_name, v_phone)
  on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone;

  insert into public.sellers (profile_id, kind, display_name, business_name, story, status, verified_note,
                              default_origin, default_source, approved_at, approved_by, small_producer, managed)
  values (v_uid, v_kind, v_name, v_business, v_story, 'approved',
          left(coalesce(nullif(trim(p ->> 'verified_note'), ''), 'Checked in person by Local Root'), 200),
          v_business || ', ' || v_area, v_business, now(), auth.uid(), v_small, true)
  returning id into v_seller;
  update public.profiles set is_seller = true where id = v_uid;

  insert into public.seller_locations (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text, show_phone)
  values (v_seller, case when v_site is null then 'pickup' else 'exact' end::public.pin_type, v_site::public.site_kind,
          v_place, v_lat, v_lng, v_area, v_hours, coalesce((p ->> 'show_phone')::boolean, true));
  insert into public.seller_products (seller_id, product_id, approved)
  select v_seller, x, true from unnest(v_products) x;
  insert into private.managed_sellers (seller_id, contact_note, commission_pct, added_by)
  values (v_seller, v_note, least(greatest(private.cfg_num('managed.commission_pct', 20), 0), 50), auth.uid());

  perform private.log_admin('managed_seller_added', v_seller::text, jsonb_build_object('name', v_name));
  return v_seller;
end $$;

-- The team lists a batch after a call. The seller, product, season and amount
-- are checked like any batch; instead of the photo checks, the listing says
-- Local Root listed it. A blank label is used, or one is made for it.
create function public.admin_create_batch(p_seller uuid, p_product text, p_qty numeric, p_price numeric,
                                          p_when text default null, p_seconds boolean default false,
                                          p_seconds_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers%rowtype;
  pr public.products%rowtype;
  loc public.seller_locations%rowtype;
  v_area text;
  v_season jsonb;
  v_limit numeric;
  v_unit text;
  v_code text;
  v_roll uuid;
  v_batch uuid;
  v_checks jsonb;
begin
  perform private.require_admin();
  select * into s from public.sellers where id = p_seller;
  if not found or not s.managed then
    raise exception 'Only sellers Local Root lists for' using errcode = 'P0001';
  end if;
  if s.status <> 'approved' then
    raise exception '% is %', s.display_name, s.status using errcode = 'P0001';
  end if;
  select * into pr from public.products where slug = p_product;
  if not found then
    raise exception 'Pick a product' using errcode = 'P0001';
  end if;
  if not pr.sellable then
    raise exception '% can’t be sold on Local Root. %', pr.name, coalesce(pr.rules_note, '') using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.seller_products sp where sp.seller_id = s.id and sp.product_id = pr.slug and sp.approved) then
    raise exception '% isn’t on %’s list', pr.short_name, s.display_name using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > 100000 then
    raise exception 'Add how much they have' using errcode = 'P0001';
  end if;
  if p_price is null or p_price <= 0 or p_price > 10000 then
    raise exception 'Add their price' using errcode = 'P0001';
  end if;
  select sp.area into v_area from public.seller_products sp where sp.seller_id = s.id and sp.product_id = pr.slug;
  v_season := private.season_check(pr.slug, v_area, private.local_today());
  if not (v_season ->> 'ok')::boolean then
    raise exception 'Not in season: %', v_season ->> 'detail' using errcode = 'P0001';
  end if;
  v_unit := case when pr.unit in ('lb', 'each', 'dozen') or p_qty = 1 then pr.unit else pr.unit || 's' end;
  if pr.category = 'sea' then
    v_limit := coalesce(pr.boat_limit, private.cfg_num('limits.boat_qty_default', 2000));
    if p_qty > v_limit then
      raise exception 'More than one boat usually lands (limit % %)', trim_scale(v_limit), v_unit using errcode = 'P0001';
    end if;
  end if;
  select * into loc from public.seller_locations where seller_id = s.id;
  if loc.seller_id is null then
    raise exception 'Add their pickup place first' using errcode = 'P0001';
  end if;

  -- A blank label of theirs, or a new one-label roll.
  select code into v_code from public.labels
   where seller_id = s.id and status = 'blank' and batch_id is null
   order by code limit 1 for update skip locked;
  if v_code is null then
    insert into public.label_rolls (seller_id, size, issued_by, note)
    values (s.id, 1, auth.uid(), 'Listed by Local Root')
    returning id into v_roll;
    loop
      v_code := private.new_label_code();
      exit when not exists (select 1 from public.labels where code = v_code);
    end loop;
    insert into public.labels (code, roll_id, seller_id) values (v_code, v_roll, s.id);
  end if;

  v_checks := jsonb_build_array(
    jsonb_build_object('key', 'seller', 'label', 'Seller verified', 'ok', true, 'detail', coalesce(s.verified_note, 'Checked in person by Local Root')),
    jsonb_build_object('key', 'product', 'label', 'Right product', 'ok', true, 'detail', pr.short_name || ' is on the list Local Root agreed with them'),
    jsonb_build_object('key', 'season', 'label', 'In season', 'ok', true, 'detail', v_season ->> 'detail'),
    jsonb_build_object('key', 'amount', 'label', 'Realistic amount', 'ok', true, 'detail', trim_scale(p_qty)::text || ' ' || v_unit),
    jsonb_build_object('key', 'listed_by', 'label', 'Listed by Local Root', 'ok', true, 'detail', 'Local Root listed this for ' || split_part(s.display_name, ' ', 1) || ' after talking with them'),
    jsonb_build_object('key', 'label', 'label', 'Label belongs to the seller', 'ok', true, 'detail', 'Label ' || v_code || ' is on their roll'));

  insert into public.batches (seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                              origin_text, source_text, pickup_option, pickup_place, check_results, status, seconds, seconds_note)
  values (s.id, pr.slug, p_qty, p_qty, round(p_price, 2), now(), nullif(left(trim(coalesce(p_when, '')), 60), ''),
          left(coalesce(s.default_origin, s.business_name), 200), left(coalesce(s.default_source, s.business_name), 200),
          'pin', loc.place_name, v_checks, 'live', coalesce(p_seconds, false),
          case when coalesce(p_seconds, false) then nullif(left(trim(coalesce(p_seconds_note, '')), 140), '') end)
  returning id into v_batch;
  update public.labels set batch_id = v_batch, status = 'active', activated_at = now() where code = v_code;
  perform private.log_admin('managed_batch_listed', v_batch::text, jsonb_build_object('seller', s.id, 'product', pr.slug, 'qty', p_qty));
  return jsonb_build_object('batch_id', v_batch, 'code', v_code);
end $$;

-- Sales in one month (Moncton time) for a seller Local Root lists for.
-- Buyers pay the seller at pickup, so the seller owes Local Root its share.
create function private.managed_month(p_seller uuid, p_month date, p_pct numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'month', p_month,
    'orders', count(*),
    'sales', coalesce(sum(o.total), 0),
    'fee', round(coalesce(sum(o.total), 0) * p_pct / 100, 2),
    'seller_keeps', coalesce(sum(o.total), 0) - round(coalesce(sum(o.total), 0) * p_pct / 100, 2))
  from public.orders o
  where o.seller_id = p_seller and o.status = 'picked_up'
    and date_trunc('month', o.picked_up_at at time zone 'America/Moncton')::date = p_month
$$;

-- For the team: each seller Local Root lists for, with their listings, open
-- orders, and this month's and last month's statement.
create function public.admin_managed() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', now() at time zone 'America/Moncton')::date;
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'seller_id', s.id, 'display_name', s.display_name, 'business_name', s.business_name, 'kind', s.kind,
             'status', s.status, 'phone', p.phone, 'place_name', l.place_name, 'area_label', l.area_label,
             'hours_text', l.hours_text, 'contact_note', m.contact_note, 'commission_pct', m.commission_pct,
             'added_at', m.added_at,
             'products', coalesce((select jsonb_agg(sp.product_id order by sp.product_id) from public.seller_products sp
                                    where sp.seller_id = s.id and sp.approved), '[]'::jsonb),
             'batches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'product_id', b.product_id, 'qty_left', b.qty_left,
                                                                      'qty_total', b.qty_total, 'price', b.price, 'status', b.status,
                                                                      'seconds', b.seconds, 'created_at', b.created_at)
                                                   order by b.created_at desc)
                                    from public.batches b
                                   where b.seller_id = s.id and (b.status = 'live' or b.created_at > now() - interval '14 days')), '[]'::jsonb),
             'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'status', o.status, 'buyer_name', o.buyer_name,
                                                                     'qty', o.qty, 'total', o.total, 'pickup_place', o.pickup_place,
                                                                     'pickup_when', o.pickup_when, 'created_at', o.created_at,
                                                                     'product_id', b.product_id)
                                                  order by o.created_at desc)
                                   from public.orders o join public.batches b on b.id = o.batch_id
                                  where o.seller_id = s.id
                                    and (o.status in ('ordered', 'confirmed', 'ready') or o.updated_at > now() - interval '7 days')), '[]'::jsonb),
             'months', jsonb_build_array(private.managed_month(s.id, v_month, m.commission_pct),
                                         private.managed_month(s.id, (v_month - interval '1 month')::date, m.commission_pct)))
           order by s.display_name)
      from private.managed_sellers m
      join public.sellers s on s.id = m.seller_id
      join public.profiles p on p.id = s.profile_id
      left join public.seller_locations l on l.seller_id = s.id), '[]'::jsonb);
end $$;

-- New orders for a seller Local Root lists for go to the team, who call them.
create function private.managed_order_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.sellers%rowtype;
  v_phone text;
  v_what text;
  t text;
begin
  select * into s from public.sellers where id = new.seller_id;
  if not coalesce(s.managed, false) then
    return new;
  end if;
  select p.phone into v_phone from public.profiles p where p.id = s.profile_id;
  select trim_scale(new.qty)::text || ' ' || pr.unit || ' ' || lower(pr.short_name) into v_what
    from public.batches b join public.products pr on pr.slug = b.product_id where b.id = new.batch_id;
  foreach t in array private.team_emails() loop
    perform private.send_email('team_managed_order', t, 'Order #' || new.id || ' for ' || s.display_name || ': call them',
      new.buyer_name || ' ordered from ' || s.display_name,
      array[v_what || ' · $' || to_char(new.total, 'FM999990.00') || ', paid at pickup',
            'Pickup: ' || new.pickup_place,
            'Call ' || s.display_name || coalesce(' at ' || v_phone, '') || ', then confirm the order in Admin.'],
      'Open in Admin', private.site_url() || '/admin?tab=listed');
  end loop;
  return new;
exception when others then
  raise warning 'Local Root managed order email not sent: %', sqlerrm;
  return new;
end $$;

create trigger managed_order_email_on_insert after insert on public.orders
  for each row execute function private.managed_order_email();

-- ================================================================ 4. the impact counter

-- Money paid to sellers at pickup, seconds sold, and leftovers taken to farms,
-- for real sellers (p_sample false) or the example world (true).
create function private.impact_for(p_sample boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'paid', coalesce((select sum(o.total) from public.orders o join public.sellers s on s.id = o.seller_id
                       where o.status = 'picked_up' and s.is_sample = p_sample), 0),
    'orders', (select count(*) from public.orders o join public.sellers s on s.id = o.seller_id
                where o.status = 'picked_up' and s.is_sample = p_sample),
    'seconds_kg', round(coalesce((select sum(private.kg_of(b.product_id, o.qty))
                                    from public.orders o
                                    join public.batches b on b.id = o.batch_id
                                    join public.sellers s on s.id = o.seller_id
                                   where o.status = 'picked_up' and b.seconds and s.is_sample = p_sample), 0)),
    'leftovers_kg', round(coalesce((select sum(r.kg_moved) from public.leftover_requests r
                                      join public.leftovers l on l.id = r.leftover_id
                                     where r.status = 'done' and l.is_sample = p_sample), 0)),
    'sellers', (select count(*) from public.sellers s where s.status = 'approved' and s.is_sample = p_sample))
$$;

-- For the home page. Real numbers once there's a real sale or a real
-- leftover delivered; until then, the example world's, marked as examples.
create function public.impact_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_real jsonb := private.impact_for(false);
begin
  if (v_real ->> 'orders')::integer > 0 or (v_real ->> 'leftovers_kg')::numeric > 0 then
    return v_real || jsonb_build_object('sample', false);
  end if;
  return private.impact_for(true) || jsonb_build_object('sample', true);
end $$;

-- ================================================================ example world

-- Seconds: as before, and two orders picked up, so the impact counter has seconds to count.
create or replace function private.sample_seconds() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s_verger constant uuid := '20000000-0000-4000-8000-000000000005';
  u_admin constant uuid := '10000000-0000-4000-8000-000000000004';
  u_sophie constant uuid := '10000000-0000-4000-8000-00000000000a';
  u_jean constant uuid := '10000000-0000-4000-8000-00000000000b';
  b_seconds constant uuid := '30000000-0000-4000-8000-000000000101';
  v_code constant text := private.sample_code('landed-demo-seconds-apples');
  v_now timestamptz := now();
  v_roll uuid;
begin
  delete from public.label_rolls where seller_id = s_verger and note = 'Demo roll (seconds)';  -- its label goes with it
  delete from public.labels where code = v_code;
  delete from public.batches where id = b_seconds;  -- its orders go with it
  if not exists (select 1 from public.sellers where id = s_verger)
     or not private.in_season('apples', null, private.local_today()) then
    return;
  end if;

  insert into public.batches (id, seller_id, product_id, qty_total, qty_left, price, caught_or_harvested_at, when_text,
                              origin_text, source_text, pickup_option, pickup_place, check_results, status, is_sample,
                              created_at, seconds, seconds_note)
  values (b_seconds, s_verger, 'apples', 40, 30, 3.25, v_now - interval '3 days', null,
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

  -- 40 bags listed, 10 already picked up, 30 left. (Inserted as picked up, so
  -- they don't take stock off again: that happens when an order is confirmed.)
  insert into public.orders (id, batch_id, buyer_id, seller_id, buyer_name, qty, unit_price, total, pickup_option, pickup_place,
                             pickup_when, status, created_at, confirmed_at, ready_at, picked_up_at, updated_at) values
    (1035, b_seconds, u_sophie, s_verger, 'Sophie T., Dieppe', 4, 3.25, 13.00, 'pin', 'Verger Richard orchard store',
     'Picked up', 'picked_up', v_now - interval '20 hours', v_now - interval '19 hours', v_now - interval '18 hours', v_now - interval '17 hours', v_now - interval '17 hours'),
    (1036, b_seconds, u_jean, s_verger, 'Jean B., Moncton', 6, 3.25, 19.50, 'pin', 'Verger Richard orchard store',
     'Picked up', 'picked_up', v_now - interval '14 hours', v_now - interval '13 hours', v_now - interval '12 hours', v_now - interval '11 hours', v_now - interval '11 hours')
  on conflict (id) do nothing;
end $$;
revoke all on function private.sample_seconds() from public;

-- Nothing Wasted in the example world: shells and fish waste on offer, a
-- delivery being arranged, and three that went to farms.
create function private.sample_leftovers() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s_marc constant uuid := '20000000-0000-4000-8000-000000000001';
  s_lise constant uuid := '20000000-0000-4000-8000-000000000002';
  s_bay constant uuid := '20000000-0000-4000-8000-000000000003';
  s_denise constant uuid := '20000000-0000-4000-8000-000000000004';
  s_verger constant uuid := '20000000-0000-4000-8000-000000000005';
  v_today date := (now() at time zone 'America/Moncton')::date;
  v_now timestamptz := now();
  v_id bigint;
begin
  delete from public.leftovers where is_sample;  -- requests go with them
  if (select count(*) from public.sellers where id in (s_marc, s_lise, s_bay, s_denise, s_verger)) < 5 then
    return;
  end if;

  -- On offer.
  insert into public.leftovers (seller_id, kind, kg, ready_until, note, status, created_at, updated_at, is_sample)
  values (s_bay, 'shells', 400, v_today + 14, 'Oyster shells from this month’s shucking. Crushed, they add lime to soil.', 'open',
          v_now - interval '2 days', v_now - interval '2 days', true)
  returning id into v_id;
  insert into public.leftover_requests (leftover_id, farm_id, delivery, note, status, created_at, updated_at)
  values (v_id, s_verger, true, 'For the orchard. A Tuesday delivery would suit us.', 'requested', v_now - interval '5 hours', v_now - interval '5 hours');

  insert into public.leftovers (seller_id, kind, kg, ready_until, note, status, created_at, updated_at, is_sample)
  values (s_marc, 'fish_waste', 60, v_today + 2, 'Heads and frames from this week’s catch. Kept cold; use within two days.', 'open',
          v_now - interval '3 hours', v_now - interval '3 hours', true);

  -- Taken, with a delivery being arranged.
  insert into public.leftovers (seller_id, kind, kg, ready_until, note, status, created_at, updated_at, is_sample)
  values (s_verger, 'produce_feed', 150, v_today + 5, 'Stored apples gone soft. Good for pigs or cattle.', 'claimed',
          v_now - interval '4 days', v_now - interval '1 day', true)
  returning id into v_id;
  insert into public.leftover_requests (leftover_id, farm_id, delivery, note, status, delivery_fee, delivery_when, created_at, updated_at)
  values (v_id, s_lise, true, 'For our pigs.', 'accepted', 35, 'Thursday morning', v_now - interval '2 days', v_now - interval '1 day');

  -- Gone to farms.
  insert into public.leftovers (seller_id, kind, kg, note, status, created_at, updated_at, is_sample)
  values (s_denise, 'fish_waste', 220, 'Scallop guts and shells from the last trip.', 'done', v_now - interval '14 days', v_now - interval '12 days', true)
  returning id into v_id;
  insert into public.leftover_requests (leftover_id, farm_id, delivery, status, kg_moved, created_at, updated_at, done_at)
  values (v_id, s_lise, false, 'done', 220, v_now - interval '13 days', v_now - interval '12 days', v_now - interval '12 days');

  insert into public.leftovers (seller_id, kind, kg, note, status, created_at, updated_at, is_sample)
  values (s_marc, 'dead_seafood', 35, 'Lobsters that died in the crate. For compost only.', 'done', v_now - interval '27 days', v_now - interval '25 days', true)
  returning id into v_id;
  insert into public.leftover_requests (leftover_id, farm_id, delivery, status, delivery_fee, delivery_when, kg_moved, created_at, updated_at, done_at)
  values (v_id, s_verger, true, 'done', 30, 'Delivered', 35, v_now - interval '26 days', v_now - interval '25 days', v_now - interval '25 days');

  insert into public.leftovers (seller_id, kind, kg, note, status, created_at, updated_at, is_sample)
  values (s_bay, 'shells', 300, 'Oyster shells, rinsed.', 'done', v_now - interval '42 days', v_now - interval '40 days', true)
  returning id into v_id;
  insert into public.leftover_requests (leftover_id, farm_id, delivery, status, delivery_fee, delivery_when, kg_moved, created_at, updated_at, done_at)
  values (v_id, s_verger, true, 'done', 40, 'Delivered', 300, v_now - interval '41 days', v_now - interval '40 days', v_now - interval '40 days');
end $$;
revoke all on function private.sample_leftovers() from public;

-- Every caller of the loader (reset button, morning job, seed) gets the new
-- example data too. A later migration that replaces private.load_sample_world()
-- must keep all three calls.
create or replace function private.load_sample_world() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.load_sample_world_base();
  perform private.sample_seconds();
  perform private.sample_leftovers();
  -- Licences sent from example accounts (people trying the demo) go too.
  delete from public.buyer_licences where profile_id in (select id from public.profiles where is_sample);
end $$;
revoke all on function private.load_sample_world() from public;

do $$
begin
  if exists (select 1 from public.sellers where is_sample) then
    perform private.sample_seconds();
    perform private.sample_leftovers();
  end if;
end $$;

-- ================================================================ who can call what

revoke all on function private.kg_of(text, numeric), private.has_seafood_licence(uuid), private.seafood_kg_today(uuid),
  private.leftover_sea(public.leftover_kind), private.leftover_json(bigint, uuid), private.leftover_text(public.leftover_kind),
  private.managed_month(uuid, date, numeric), private.managed_order_email(), private.impact_for(boolean) from public;

revoke all on function public.my_seafood_today(), public.submit_buyer_licence(text, text, text), public.withdraw_buyer_licence(),
  public.admin_buyer_licences(), public.admin_set_buyer_licence(uuid, public.buyer_licence_status, text),
  public.leftover_board(), public.post_leftover(public.leftover_kind, numeric, date, text), public.withdraw_leftover(bigint),
  public.request_leftover(bigint, boolean, text), public.answer_leftover_request(bigint, boolean),
  public.cancel_leftover_request(bigint), public.complete_leftover(bigint, numeric), public.admin_leftovers(),
  public.admin_set_delivery(bigint, numeric, text), public.admin_add_managed_seller(jsonb),
  public.admin_create_batch(uuid, text, numeric, numeric, text, boolean, text), public.admin_managed(),
  public.impact_stats() from public, anon, authenticated;

grant execute on function public.my_seafood_today(), public.submit_buyer_licence(text, text, text), public.withdraw_buyer_licence(),
  public.admin_buyer_licences(), public.admin_set_buyer_licence(uuid, public.buyer_licence_status, text),
  public.leftover_board(), public.post_leftover(public.leftover_kind, numeric, date, text), public.withdraw_leftover(bigint),
  public.request_leftover(bigint, boolean, text), public.answer_leftover_request(bigint, boolean),
  public.cancel_leftover_request(bigint), public.complete_leftover(bigint, numeric), public.admin_leftovers(),
  public.admin_set_delivery(bigint, numeric, text), public.admin_add_managed_seller(jsonb),
  public.admin_create_batch(uuid, text, numeric, numeric, text, boolean, text), public.admin_managed() to authenticated;
grant execute on function public.impact_stats() to anon, authenticated;
