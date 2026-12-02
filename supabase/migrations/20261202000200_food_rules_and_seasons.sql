-- Foods Landed can and can't sell, and seasons by fishing area.
--
-- Checked on 2026-12-02 against DFO notices (sources are stored with each rule):
-- * Atlantic mackerel: the commercial fishery has been closed since 2022 and
--   stays closed in 2026; only bait and recreational fishing are open, and
--   that catch can't be sold. Not sellable.
-- * Striped bass: no commercial fishery in the southern Gulf since 1996, and
--   recreational catch can't be sold. Not sellable.
-- * Herring: the southern Gulf spring fishery is closed through 2026; the fall
--   fishery is open. Herring is now August to October.
-- * Lobster: the season depends on the Lobster Fishing Area (LFA). Shediac and
--   the Northumberland Strait (LFA 25) fish about August 10 to October 12.
-- * Smelt: the Eastern New Brunswick commercial season, about October 1 to March 16.
-- * Haddock: sold whole. Filleting counts as processing under New Brunswick
--   rules (Reg. 2009-20) and needs a processing licence.
--
-- The example world now follows these seasons: Marc lands lobster from August
-- to October, snow crab in spring and smelt in winter, and farm foods out of
-- season don't show.

-- ---------------------------------------------------------------- rules on each food
alter table public.products
  add column sellable boolean not null default true,
  add column rules_note text,
  add column rules_checked_on date,
  add column rules_source text;

-- The area a seller fishes a product in, for foods whose season depends on it.
alter table public.seller_products add column area text;

-- Season windows as month-day pairs, the same every year (DFO moves the dates
-- by a few days each season). area null = the whole province. A window can wrap
-- past New Year (opens 11-10, closes 01-14).
create table public.product_seasons (
  id bigint generated always as identity primary key,
  product_id text not null references public.products (slug) on delete cascade,
  area text,
  area_name text,
  opens text not null check (opens ~ '^\d{2}-\d{2}$'),
  closes text not null check (closes ~ '^\d{2}-\d{2}$'),
  source text,
  checked_on date
);
create index on public.product_seasons (product_id);
alter table public.product_seasons enable row level security;
revoke all on public.product_seasons from anon, authenticated;
grant select on public.product_seasons to anon, authenticated;
create policy product_seasons_select on public.product_seasons for select to anon, authenticated using (true);

insert into public.product_seasons (product_id, area, area_name, opens, closes, source, checked_on) values
  ('lobster', 'LFA 23', 'Lobster Fishing Area 23 (Chaleur Bay and Miramichi)', '04-30', '06-30', 'https://www.glf.dfo-mpo.gc.ca/en/node/20568', '2026-12-02'),
  ('lobster', 'LFA 25', 'Lobster Fishing Area 25 (Northumberland Strait)', '08-10', '10-12', 'https://www.glf.dfo-mpo.gc.ca/en/node/20472', '2026-12-02'),
  ('lobster', 'LFA 35', 'Lobster Fishing Area 35 (Upper Bay of Fundy)', '10-14', '12-31', 'https://atlanticfisherman.com/fall-lobster-seasons-getting-ready-to-open/', '2026-12-02'),
  ('lobster', 'LFA 35', 'Lobster Fishing Area 35 (Upper Bay of Fundy)', '02-28', '07-31', 'https://atlanticfisherman.com/fall-lobster-seasons-getting-ready-to-open/', '2026-12-02'),
  ('lobster', 'LFA 36', 'Lobster Fishing Area 36 (Bay of Fundy, Saint John area)', '11-10', '01-14', 'https://atlanticfisherman.com/fall-lobster-seasons-getting-ready-to-open/', '2026-12-02'),
  ('lobster', 'LFA 36', 'Lobster Fishing Area 36 (Bay of Fundy, Saint John area)', '03-31', '06-29', 'https://atlanticfisherman.com/fall-lobster-seasons-getting-ready-to-open/', '2026-12-02'),
  ('lobster', 'LFA 38', 'Lobster Fishing Area 38 (Grand Manan)', '11-10', '06-29', 'https://atlanticfisherman.com/fall-lobster-seasons-getting-ready-to-open/', '2026-12-02'),
  ('smelt', null, null, '10-01', '03-16', 'https://www.glf.dfo-mpo.gc.ca/en/node/12770', '2026-12-02');

-- ---------------------------------------------------------------- season helpers
-- "Today" in Moncton. Tests set landed.today to check other dates; nothing
-- else does (PostgREST can't set it).
create function private.local_today() returns date
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('landed.today', true), '')::date, (now() at time zone 'America/Moncton')::date)
$$;

create function private.md_in(p_md text, p_opens text, p_closes text) returns boolean
language sql immutable set search_path = '' as $$
  select case when p_opens <= p_closes then p_md between p_opens and p_closes
              else p_md >= p_opens or p_md <= p_closes end
$$;

-- '08-10' -> 'August 10'
create function private.md_text(p_md text) returns text
language sql immutable set search_path = '' as $$
  select to_char(to_date('2000-' || p_md, 'YYYY-MM-DD'), 'FMMonth FMDD')
$$;

-- Is a food in season on a day, for a seller fishing in p_area? Returns
-- {ok, detail}; the detail is the line sellers see on the "In season" check.
create function private.season_check(p_product text, p_area text, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.products%rowtype;
  v_md text := to_char(p_day, 'MM-DD');
  v_by_area boolean;
  v_where text := '';
  v_ok boolean;
  w record;
  v_cand date;
  v_next date;
begin
  select * into pr from public.products where slug = p_product;
  if not found then
    return jsonb_build_object('ok', false, 'detail', 'Unknown product');
  end if;
  if not exists (select 1 from public.product_seasons s where s.product_id = p_product) then
    v_ok := extract(month from p_day)::smallint = any (pr.season_months);
    return jsonb_build_object('ok', v_ok, 'detail',
      case when v_ok then pr.short_name || ': in season this month'
           else pr.short_name || ': not in season in ' || to_char(p_day, 'FMMonth') end);
  end if;

  v_by_area := exists (select 1 from public.product_seasons s where s.product_id = p_product and s.area is not null);
  if v_by_area then
    if not exists (select 1 from public.product_seasons s where s.product_id = p_product and s.area = p_area) then
      return jsonb_build_object('ok', false, 'detail',
        pr.short_name || ': the season depends on your fishing area, and yours isn’t on file yet. Contact the Landed team to add it.');
    end if;
    v_where := ' in ' || p_area;
  end if;

  for w in
    select * from public.product_seasons s
     where s.product_id = p_product and s.area is not distinct from (case when v_by_area then p_area end)
  loop
    if private.md_in(v_md, w.opens, w.closes) then
      return jsonb_build_object('ok', true, 'detail',
        pr.short_name || ': in season' || v_where || ' (' || private.md_text(w.opens) || ' to ' || private.md_text(w.closes) || ')');
    end if;
    v_cand := to_date(extract(year from p_day)::text || '-' || case when w.opens = '02-29' then '02-28' else w.opens end, 'YYYY-MM-DD');
    if v_cand <= p_day then
      v_cand := (v_cand + interval '1 year')::date;
    end if;
    if v_next is null or v_cand < v_next then
      v_next := v_cand;
    end if;
  end loop;
  return jsonb_build_object('ok', false, 'detail',
    pr.short_name || ': not in season' || v_where || ' right now. It opens ' || private.md_text(to_char(v_next, 'MM-DD')) || '.');
end $$;

create function private.in_season(p_product text, p_area text, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.season_check(p_product, p_area, p_day) ->> 'ok')::boolean
$$;

-- ---------------------------------------------------------------- Marc's seasons (example data)
-- What Marc lands on a day: lobster in LFA 25, else snow crab, else smelt.
-- Null between seasons (late March, while the ice goes out).
create function private.sample_marc_catch(p_day date) returns text
language sql stable security definer set search_path = '' as $$
  select x.slug
    from (values ('lobster', 'LFA 25', 1), ('snowcrab', null, 2), ('smelt', null, 3)) as x(slug, area, pref)
   where private.in_season(x.slug, x.area, p_day)
   order by x.pref
   limit 1
$$;

-- Amount, today's price, the older (copied-label) batch's price, and where it was caught.
create function private.sample_catch(p_slug text) returns table (qty numeric, price numeric, old_price numeric, origin text)
language sql immutable set search_path = '' as $$
  select c.qty, c.price, c.old_price, c.origin
    from (values
      ('lobster', 124::numeric, 8.75::numeric, 8.40::numeric, 'Lobster Fishing Area 25, Northumberland Strait'),
      ('snowcrab', 150, 10.50, 10.25, 'Crab Fishing Area 12, southern Gulf'),
      ('smelt', 60, 6.25, 6.00, 'Shediac Bay')
    ) as c(slug, qty, price, old_price, origin)
   where c.slug = p_slug
$$;

revoke all on function private.local_today(), private.md_in(text, text, text), private.md_text(text),
  private.season_check(text, text, date), private.in_season(text, text, date),
  private.sample_marc_catch(date), private.sample_catch(text) from public;

-- ---------------------------------------------------------------- catalogue: haddock whole, fall herring, smelt to mid-March
create or replace function private.sample_catalogue() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.products (slug, name, short_name, unit, category, food_group, icon, harvest_verb, season_months, shelf_days, boat_limit, sort) values
    ('mackerel', 'Atlantic mackerel', 'Mackerel', 'lb', 'sea', 'fish', 'fish', 'Landed', '{5,6,7,8,9,10,11}', 4, 3000, 10),
    ('salmon', 'Atlantic salmon, farmed', 'Salmon', 'lb', 'sea', 'fish', 'fish', 'Harvested', '{1,2,3,4,5,6,7,8,9,10,11,12}', 4, 1500, 11),
    ('bass', 'Striped bass', 'Striped bass', 'lb', 'sea', 'fish', 'fish', 'Landed', '{5,6,7,8,9,10,11}', 3, 300, 12),
    ('halibut', 'Atlantic halibut', 'Halibut', 'lb', 'sea', 'fish', 'fish', 'Landed', '{5,6,7,8,9,10}', 4, 1500, 13),
    ('haddock', 'Haddock, whole', 'Haddock', 'lb', 'sea', 'fish', 'fish', 'Landed', '{1,2,3,4,5,6,7,8,9,10,11,12}', 3, 2000, 14),
    ('herring', 'Atlantic herring', 'Herring', 'lb', 'sea', 'fish', 'fish', 'Landed', '{8,9,10}', 3, 5000, 15),
    ('smelt', 'Rainbow smelt', 'Smelt', 'lb', 'sea', 'fish', 'fish', 'Landed', '{1,2,3,10,11,12}', 3, 800, 16),
    ('lobster', 'Live lobster', 'Lobster', 'lb', 'sea', 'seafood', 'lobster', 'Landed', '{1,2,3,4,5,6,7,8,9,10,11,12}', 7, 2000, 20),
    ('oysters', 'Oysters', 'Oysters', 'dozen', 'sea', 'seafood', 'shell', 'Harvested', '{1,2,3,4,5,6,7,8,9,10,11,12}', 10, 600, 21),
    ('scallops', 'Sea scallops', 'Scallops', 'lb', 'sea', 'seafood', 'shell', 'Landed', '{1,2,3,4,5,6,7,8,9,10,11,12}', 7, 1500, 22),
    ('snowcrab', 'Snow crab', 'Snow crab', 'lb', 'sea', 'seafood', 'crab', 'Landed', '{4,5,6,7}', 5, 4000, 23),
    ('mussels', 'Blue mussels, 2 lb bag', 'Mussels', 'bag', 'sea', 'seafood', 'mussel', 'Harvested', '{1,2,3,4,5,6,7,8,9,10,11,12}', 7, 1000, 24),
    ('clams', 'Soft-shell clams', 'Clams', 'lb', 'sea', 'seafood', 'shell', 'Dug', '{4,5,6,7,8,9,10,11}', 7, 600, 25),
    ('dulse', 'Dulse, 100 g bag', 'Dulse', 'bag', 'sea', 'seafood', 'seaweed', 'Harvested', '{1,2,3,4,5,6,7,8,9,10,11,12}', 365, 300, 26),
    ('potatoes', 'Potatoes, 20 lb bag', 'Potatoes', 'bag', 'land', 'vegetables', 'tuber', 'Dug', '{1,2,3,4,5,6,7,8,9,10,11,12}', 150, null, 30),
    ('carrots', 'Carrots, 5 lb bag', 'Carrots', 'bag', 'land', 'vegetables', 'carrot', 'Pulled', '{1,2,3,7,8,9,10,11,12}', 90, null, 31),
    ('squash', 'Butternut squash', 'Squash', 'each', 'land', 'vegetables', 'squash', 'Harvested', '{1,2,8,9,10,11,12}', 120, null, 32),
    ('fiddleheads', 'Fiddleheads', 'Fiddleheads', 'lb', 'land', 'vegetables', 'sprout', 'Picked', '{5,6}', 10, null, 33),
    ('corn', 'Sweet corn, dozen', 'Corn', 'dozen', 'land', 'vegetables', 'corn', 'Picked', '{8,9}', 5, null, 34),
    ('broccoli', 'Broccoli', 'Broccoli', 'head', 'land', 'vegetables', 'broccoli', 'Harvested', '{7,8,9,10}', 10, null, 35),
    ('cabbage', 'Green cabbage', 'Cabbage', 'head', 'land', 'vegetables', 'cabbage', 'Harvested', '{1,2,3,7,8,9,10,11,12}', 60, null, 36),
    ('beets', 'Beets', 'Beets', 'lb', 'land', 'vegetables', 'beet', 'Pulled', '{1,2,3,7,8,9,10,11,12}', 90, null, 37),
    ('onions', 'Yellow onions, 3 lb bag', 'Onions', 'bag', 'land', 'vegetables', 'onion', 'Pulled', '{1,2,3,4,8,9,10,11,12}', 120, null, 38),
    ('garlic', 'Garlic', 'Garlic', 'bulb', 'land', 'vegetables', 'garlic', 'Pulled', '{1,2,3,8,9,10,11,12}', 150, null, 39),
    ('apples', 'Honeycrisp apples, 3 lb bag', 'Apples', 'bag', 'land', 'fruit', 'apple', 'Picked', '{1,2,3,8,9,10,11,12}', 90, null, 50),
    ('blueberries', 'Wild blueberries, quart', 'Blueberries', 'quart', 'land', 'fruit', 'berries', 'Picked', '{8,9}', 7, null, 51),
    ('strawberries', 'Strawberries, quart', 'Strawberries', 'quart', 'land', 'fruit', 'strawberry', 'Picked', '{6,7}', 4, null, 52),
    ('raspberries', 'Raspberries, pint', 'Raspberries', 'pint', 'land', 'fruit', 'berries', 'Picked', '{7,8,9}', 3, null, 53),
    ('cranberries', 'Cranberries', 'Cranberries', 'lb', 'land', 'fruit', 'berries', 'Harvested', '{10,11,12}', 45, null, 54),
    ('haskap', 'Haskap berries, pint', 'Haskap', 'pint', 'land', 'fruit', 'berries', 'Picked', '{6,7}', 5, null, 55),
    ('maple', 'Maple syrup, 500 ml', 'Maple syrup', 'bottle', 'land', 'pantry', 'drop', 'Made', '{1,2,3,4,5,6,7,8,9,10,11,12}', 730, null, 60),
    ('honey', 'Local honey, 500 g', 'Honey', 'jar', 'land', 'pantry', 'honey', 'Harvested', '{1,2,3,4,5,6,7,8,9,10,11,12}', 730, null, 61),
    ('eggs', 'Farm eggs, dozen', 'Eggs', 'dozen', 'land', 'pantry', 'egg', 'Collected', '{1,2,3,4,5,6,7,8,9,10,11,12}', 28, null, 62)
  on conflict (slug) do update set
    name = excluded.name, short_name = excluded.short_name, unit = excluded.unit, category = excluded.category,
    food_group = excluded.food_group, icon = excluded.icon, harvest_verb = excluded.harvest_verb,
    season_months = excluded.season_months, shelf_days = excluded.shelf_days, boat_limit = excluded.boat_limit, sort = excluded.sort;
end $$;

-- ---------------------------------------------------------------- example prices: no mackerel or bass, sales only in season
create or replace function private.sample_prices(p_only text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := now();
  v_noon timestamptz := ((now() at time zone 'America/Moncton')::date + time '12:00') at time zone 'America/Moncton';
  r record;
  v_n integer;
  v_i integer;
  v_k integer;
  v_center numeric;
  v_span numeric;
  v_today date := private.local_today();
begin
  for r in
    select * from (values
      ('salmon', 10.50, 13.50, 12.00, 0.10, 10, 3),
      ('halibut', 18.00, 24.00, 21.00, 0.40, 5, 2),
      ('haddock', 4.00, 6.00, 5.00, 0.00, 8, 2),
      ('herring', 1.75, 3.00, 2.40, 0.05, 4, 2),
      ('smelt', 5.00, 7.50, 6.20, 0.20, 5, 2),
      ('lobster', 7.80, 9.20, 8.45, 0.30, 14, 6),
      ('oysters', 15.00, 19.00, 17.25, 0.00, 9, 3),
      ('scallops', 14.00, 17.50, 15.80, -0.40, 6, 2),
      ('snowcrab', 9.00, 12.50, 10.75, -0.30, 7, 3),
      ('mussels', 6.00, 8.50, 7.25, 0.00, 9, 2),
      ('clams', 5.50, 8.00, 6.75, 0.15, 4, 2),
      ('dulse', 5.00, 7.00, 6.00, 0.00, 6, 1),
      ('potatoes', 12.00, 16.00, 13.90, 0.25, 22, 5),
      ('carrots', 5.00, 7.00, 6.10, 0.00, 11, 2),
      ('squash', 2.50, 4.00, 3.10, -0.20, 8, 1),
      ('fiddleheads', 6.00, 9.00, 7.50, 0.25, 6, 2),
      ('corn', 6.00, 9.00, 7.50, -0.25, 12, 3),
      ('broccoli', 2.50, 4.00, 3.25, 0.05, 9, 2),
      ('cabbage', 2.50, 4.50, 3.40, 0.00, 7, 1),
      ('beets', 1.75, 3.00, 2.40, 0.05, 6, 1),
      ('onions', 3.50, 5.50, 4.40, 0.00, 10, 2),
      ('garlic', 1.75, 3.25, 2.50, 0.10, 8, 2),
      ('apples', 5.50, 7.50, 6.40, 0.10, 17, 4),
      ('blueberries', 6.00, 9.00, 7.50, -0.20, 13, 3),
      ('strawberries', 6.00, 8.50, 7.20, 0.30, 15, 4),
      ('raspberries', 5.50, 7.50, 6.50, 0.10, 8, 2),
      ('cranberries', 3.25, 5.00, 4.10, -0.10, 6, 1),
      ('haskap', 6.00, 8.50, 7.25, 0.15, 3, 1),
      ('maple', 13.00, 17.00, 15.20, 0.00, 3, 1),
      ('honey', 9.00, 13.00, 11.00, 0.50, 5, 1),
      ('eggs', 5.00, 7.00, 6.00, 0.00, 18, 4)
    ) as t(slug, low, high, avg, chg, sales, reports)
    where p_only is null or t.slug = any (p_only)
  loop
    v_span := r.high - r.low;
    v_i := 0;
    for v_d in 0..43 loop
      v_center := r.avg + r.chg * (6.5 - v_d) / 7;
      -- sales, only on days it is in season (southeast NB lobster: LFA 25)
      v_n := case when private.in_season(r.slug, case when r.slug = 'lobster' then 'LFA 25' end, v_today - v_d)
                  then floor((v_d + 1) * r.sales / 7.0) - floor(v_d * r.sales / 7.0) else 0 end;
      for v_k in 1..v_n loop
        v_i := v_i + 1;
        insert into public.price_points (product_id, price, source, recorded_at)
        values (r.slug,
                greatest(0.5, round(v_center + (mod(v_i * 0.6180339887 + private.sample_rand(r.slug)::numeric, 1) - 0.5) * v_span * 1.25, 2)),
                'sale', least(v_noon - make_interval(days => v_d) + make_interval(mins => v_k * 23), v_now - make_interval(mins => 5 + v_k)));
      end loop;
      -- price reports
      v_n := floor((v_d + 1) * r.reports / 7.0) - floor(v_d * r.reports / 7.0);
      for v_k in 1..v_n loop
        v_i := v_i + 1;
        insert into public.price_points (product_id, price, source, recorded_at)
        values (r.slug,
                greatest(0.5, round(v_center + (mod(v_i * 0.6180339887 + private.sample_rand(r.slug)::numeric, 1) - 0.5) * v_span * 1.25, 2)),
                'report', least(v_noon - make_interval(days => v_d) - make_interval(mins => 30 + v_k * 17), v_now - make_interval(mins => 8 + v_k)));
      end loop;
    end loop;
  end loop;
end $$;


-- ---------------------------------------------------------------- example sellers: no bass; Marc also fishes smelt
create or replace function private.sample_seller_extras() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- The newer foods, spread across the sample sellers that would sell them.
  insert into public.seller_products (seller_id, product_id, approved)
  select s.id, x.product_id, true
    from (values
      ('20000000-0000-4000-8000-000000000001'::uuid, 'snowcrab'), ('20000000-0000-4000-8000-000000000001'::uuid, 'herring'),
      ('20000000-0000-4000-8000-000000000001'::uuid, 'smelt'),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'corn'), ('20000000-0000-4000-8000-000000000002'::uuid, 'broccoli'),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'cabbage'), ('20000000-0000-4000-8000-000000000002'::uuid, 'beets'),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'onions'), ('20000000-0000-4000-8000-000000000002'::uuid, 'garlic'),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'eggs'),
      ('20000000-0000-4000-8000-000000000003'::uuid, 'mussels'), ('20000000-0000-4000-8000-000000000003'::uuid, 'clams'),
      ('20000000-0000-4000-8000-000000000004'::uuid, 'halibut'), ('20000000-0000-4000-8000-000000000004'::uuid, 'haddock'),
      ('20000000-0000-4000-8000-000000000004'::uuid, 'salmon'), ('20000000-0000-4000-8000-000000000004'::uuid, 'smelt'),
      ('20000000-0000-4000-8000-000000000004'::uuid, 'dulse'),
      ('20000000-0000-4000-8000-000000000005'::uuid, 'strawberries'), ('20000000-0000-4000-8000-000000000005'::uuid, 'raspberries'),
      ('20000000-0000-4000-8000-000000000005'::uuid, 'blueberries'), ('20000000-0000-4000-8000-000000000005'::uuid, 'cranberries'),
      ('20000000-0000-4000-8000-000000000006'::uuid, 'haskap'), ('20000000-0000-4000-8000-000000000006'::uuid, 'fiddleheads')
    ) as x(seller_id, product_id)
    join public.sellers s on s.id = x.seller_id
  on conflict do nothing;

  -- Farm foods are checked against a season plan, so the sample farms get one.
  insert into public.season_plans (seller_id, product_id, size_text, expected_qty, year)
  select s.id, x.product_id, x.size_text, x.qty, extract(year from now() at time zone 'America/Moncton')::smallint
    from (values
      ('20000000-0000-4000-8000-000000000002'::uuid, 'corn', '2 acres', 900),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'broccoli', '1 acre', 1500),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'cabbage', '1 acre', 1200),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'beets', 'Half an acre', 2000),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'onions', '1 acre', 800),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'garlic', 'Quarter acre', 3000),
      ('20000000-0000-4000-8000-000000000002'::uuid, 'eggs', '150 hens', 2500),
      ('20000000-0000-4000-8000-000000000005'::uuid, 'strawberries', '2 acres', 3000),
      ('20000000-0000-4000-8000-000000000005'::uuid, 'raspberries', '1 acre', 1500),
      ('20000000-0000-4000-8000-000000000005'::uuid, 'blueberries', '5 acres of wild field', 4000),
      ('20000000-0000-4000-8000-000000000005'::uuid, 'cranberries', '1 acre bog', 2000),
      ('20000000-0000-4000-8000-000000000006'::uuid, 'haskap', 'Half an acre', 800),
      ('20000000-0000-4000-8000-000000000006'::uuid, 'fiddleheads', 'River flats', 400)
    ) as x(seller_id, product_id, size_text, qty)
    join public.sellers s on s.id = x.seller_id
  on conflict do nothing;
end $$;

drop function if exists private.sample_new_listings();

-- ---------------------------------------------------------------- the example world follows the seasons
create or replace function private.load_sample_world() returns void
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
  u_kim constant uuid := '10000000-0000-4000-8000-000000000008';
  u_coq constant uuid := '10000000-0000-4000-8000-000000000009';
  u_sophie constant uuid := '10000000-0000-4000-8000-00000000000a';
  u_jean constant uuid := '10000000-0000-4000-8000-00000000000b';

  s_marc constant uuid := '20000000-0000-4000-8000-000000000001';
  s_lise constant uuid := '20000000-0000-4000-8000-000000000002';
  s_bay constant uuid := '20000000-0000-4000-8000-000000000003';
  s_denise constant uuid := '20000000-0000-4000-8000-000000000004';
  s_verger constant uuid := '20000000-0000-4000-8000-000000000005';
  s_kim constant uuid := '20000000-0000-4000-8000-000000000006';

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
    ('moncton', 'Moncton Market', 'Downtown Moncton, Westmorland Street', 46.0886, -64.7786, 'Saturday mornings, 7 am–1 pm (sample hours)'),
    ('dieppe',  'Dieppe Market',  'Dieppe, Acadie Avenue',               46.0968, -64.7262, 'Saturday mornings, 7 am–1 pm (sample hours)')
  on conflict (id) do update set name = excluded.name, place = excluded.place, lat = excluded.lat, lng = excluded.lng, days_text = excluded.days_text;

  -- ---------------------------------------------------------- people
  -- Demo logins (sample data): buyer, Marc and Lise share the password "landed-demo".
  -- The admin account has no password here; set one in the Supabase SQL editor (see README).
  perform private.sample_user(u_buyer,  'buyer@example.com', 'landed-demo', 'Sam Gallant', '(506) 555-0101');
  perform private.sample_user(u_marc,   'marc@example.com',  'landed-demo', 'Marc Leblanc', '(506) 555-0142');
  perform private.sample_user(u_lise,   'lise@example.com',  'landed-demo', 'Lise Ouellette', '(506) 555-0187');
  perform private.sample_user(u_admin,  'admin@example.com', null, 'Landed team', null);
  perform private.sample_user(u_bay,    'bayshore@example.com', null, 'Paul Cormier', '(506) 555-0119');
  perform private.sample_user(u_denise, 'denise@example.com', null, 'Denise Cormier', '(506) 555-0163');
  perform private.sample_user(u_verger, 'verger@example.com', null, 'Rémi Richard', '(506) 555-0128');
  perform private.sample_user(u_kim,    'kim@example.com', null, 'Kim MacLean', '(506) 555-0174');
  perform private.sample_user(u_coq,    'coquillage@example.com', null, 'Le Coquillage (restaurant)', null);
  perform private.sample_user(u_sophie, 'sophie@example.com', null, 'Sophie Tremblay', null);
  perform private.sample_user(u_jean,   'jean@example.com', null, 'Jean Belliveau', null);
  update public.profiles set is_admin = true where id = u_admin;
  update public.profiles set is_seller = true where id in (u_marc, u_lise, u_bay, u_denise, u_verger, u_kim);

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
    (s_verger, u_verger, 'farmer', 'Verger Richard',    'Richard family orchard',     'Family orchard with pick-your-own in the fall',
     'approved', 'Farm registration checked', 'Verger Richard, Saint-Antoine', 'Verger Richard', true, v_now - interval '120 days', u_admin),
    (s_kim,    u_kim,    'farmer', 'Kim MacLean',       'Kennebecasis Valley Maple',  'Maple syrup and honey from the valley',
     'approved', 'Farm registration checked', 'Near Sussex', 'Kennebecasis Valley Maple', true, v_now - interval '120 days', u_admin);

  insert into public.seller_credentials (seller_id, type, number, checked_by, checked_at) values
    (s_marc,   'fishing_licence',   'Lobster, LFA 25 (sample no. NB-25-0142)', u_admin, v_now - interval '200 days'),
    (s_marc,   'vessel',            'Marie-Claire II (sample reg. 812345)',    u_admin, v_now - interval '200 days'),
    (s_marc,   'fishing_licence',   'Snow crab, Area 12, and smelt (sample no. NB-12-0577)', u_admin, v_now - interval '200 days'),
    (s_lise,   'farm_registration', 'NB farm registration (sample no. F-20871)', u_admin, v_now - interval '200 days'),
    (s_bay,    'aquaculture_lease', 'Cocagne Bay lease 112 (sample)',          u_admin, v_now - interval '150 days'),
    (s_denise, 'fishing_licence',   'Scallop and groundfish (sample no. NB-SF-0163)', u_admin, v_now - interval '150 days'),
    (s_denise, 'vessel',            'Lady Denise (sample reg. 806611)',        u_admin, v_now - interval '150 days'),
    (s_verger, 'farm_registration', 'NB farm registration (sample no. F-18342)', u_admin, v_now - interval '120 days'),
    (s_kim,    'farm_registration', 'NB farm registration (sample no. F-19907)', u_admin, v_now - interval '120 days');

  -- Pins at real public places (wharves, a farm stand, village centres). Sample sellers.
  insert into public.seller_locations (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text, show_phone, available_now, available_since) values
    (s_marc,   'exact',  'wharf', 'Pointe-du-Chêne wharf',        46.2416, -64.5228, 'Near Shediac',       'Most days 1–5 pm, after landing',   true,  true,  v_now - interval '40 min'),
    (s_lise,   'exact',  'farm',  'Ouellette Family Farm stand',  46.0152, -64.5703, 'Near Memramcook',    'Farm stand Thu–Sun, 10 am–6 pm',    true,  true,  v_now - interval '3 hours'),
    (s_bay,    'pickup', null,    'Cocagne wharf parking lot',    46.3368, -64.6061, 'Near Cocagne',       'Pickup Fri and Sat, 9 am–noon',     true,  false, null),
    (s_denise, 'pickup', null,    'Cap-Pelé harbour',             46.2262, -64.2859, 'Near Cap-Pelé',      'Pickup most afternoons',            false, true,  v_now - interval '1 hour'),
    (s_verger, 'exact',  'farm',  'Verger Richard orchard store', 46.3702, -64.7651, 'Near Saint-Antoine', 'Orchard store Sat–Sun, 9 am–5 pm',  true,  false, null),
    (s_kim,    'pickup', null,    'Main Street pickup, Sussex',   45.7246, -65.5103, 'Near Sussex',        'Pickup Wednesdays, 4–6 pm',         true,  false, null);

  insert into private.saved_pins (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text)
  select seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text from public.seller_locations
   where seller_id in (s_marc, s_lise, s_bay, s_denise, s_verger, s_kim);
  -- Marc and Lise also have a pickup spot saved, for the "Use a pickup spot instead" switch.
  insert into private.saved_pins (seller_id, pin_type, site_kind, place_name, lat, lng, area_label, hours_text) values
    (s_marc, 'pickup', null, 'Shediac waterfront parking lot', 46.2236, -64.5396, 'Near Shediac', 'Most days 2–5 pm'),
    (s_lise, 'pickup', null, 'Memramcook village centre',      46.0004, -64.5509, 'Near Memramcook', 'Thu–Sun, 10 am–6 pm');

  insert into public.seller_products (seller_id, product_id, approved) values
    (s_marc, 'lobster', true),
    (s_lise, 'potatoes', true), (s_lise, 'carrots', true), (s_lise, 'squash', true),
    (s_bay, 'oysters', true),
    (s_denise, 'scallops', true),
    (s_verger, 'apples', true), (s_verger, 'honey', true),
    (s_kim, 'maple', true), (s_kim, 'honey', true);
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
    (s_kim, 'maple', '1,200 taps', 500, v_year),
    (s_kim, 'honey', '12 hives', 200, v_year);

  insert into public.seller_markets (seller_id, market_id) values
    (s_marc, 'dieppe'), (s_lise, 'moncton'), (s_bay, 'moncton'), (s_denise, 'dieppe'), (s_verger, 'moncton');

  -- ---------------------------------------------------------- batches (each with its label)
  v_checks_sea := '[
    {"key":"seller","label":"Seller verified","ok":true,"detail":"Licence and boat checked"},
    {"key":"product","label":"Right product","ok":true,"detail":"On the approved list"},
    {"key":"season","label":"In season","ok":true,"detail":"In season this month"},
    {"key":"amount","label":"Realistic amount","ok":true,"detail":"Realistic for one boat"},
    {"key":"photo_time","label":"Photo is fresh","ok":true,"detail":"Photo taken in Landed"},
    {"key":"photo_place","label":"Photo place","ok":true,"detail":"Taken at the wharf"},
    {"key":"label","label":"Label belongs to you","ok":true,"detail":"On the seller''s roll"}]';
  v_checks_land := '[
    {"key":"seller","label":"Seller verified","ok":true,"detail":"Farm registration checked"},
    {"key":"product","label":"Right product","ok":true,"detail":"Matches the season plan"},
    {"key":"season","label":"In season","ok":true,"detail":"In season this month"},
    {"key":"amount","label":"Realistic amount","ok":true,"detail":"Fits the expected harvest"},
    {"key":"photo_time","label":"Photo is fresh","ok":true,"detail":"Photo taken in Landed"},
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
     'Cocagne Bay, lease 112', 'Bay Shore Oysters', 'pin', 'Cocagne wharf parking lot', v_checks_sea, 'live', true, v_now - interval '4 hours'),
    (b_scallops, s_denise, 'scallops', 25,  25,  16.50, v_now - interval '25 hours', null,
     'Northumberland Strait', 'Lady Denise', 'pin', 'Cap-Pelé harbour', v_checks_sea, 'live', true, v_now - interval '24 hours'),
    (b_apples,   s_verger, 'apples',   50,  50,  6.50,  v_now - interval '3 days',   null,
     'Block B, Verger Richard', 'Verger Richard', 'pin', 'Verger Richard orchard store', v_checks_land, 'live', true, v_now - interval '2 days'),
    (b_maple,    s_kim,    'maple',    40,  40,  15.00, v_now - interval '200 days',
     (case when extract(month from v_now - interval '200 days') between 3 and 5 then 'Spring '
           when extract(month from v_now - interval '200 days') between 6 and 8 then 'Summer '
           when extract(month from v_now - interval '200 days') between 9 and 11 then 'Fall ' else 'Winter ' end)
       || extract(year from v_now - interval '200 days')::text || ' batch',
     'Sugar bush near Sussex', 'Kennebecasis Valley Maple', 'pin', 'Main Street pickup, Sussex', v_checks_land, 'live', true, v_now - interval '20 days'),
    (b_honey,    s_kim,    'honey',    25,  25,  13.50, v_now - interval '40 days',  null,
     'Hives near Sussex', 'Kennebecasis Valley Maple', 'pin', 'Main Street pickup, Sussex', v_checks_land, 'live', true, v_now - interval '15 days');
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
      (s_marc,   array['LD-8F3K2Q', 'LD-4R7T1M', 'LD-0X4K8L'], array[b_lobster, b_herring, b_copied]),
      (s_lise,   array['LD-9W2E6H', 'LD-3J8N5C', 'LD-6P1Q8V'], array[b_potatoes, b_carrots, b_squash]),
      (s_bay,    array['LD-2K9D4S'], array[b_oysters]),
      (s_denise, array['LD-5H3X7B'], array[b_scallops]),
      (s_verger, array['LD-7M4A2Z'], array[b_apples]),
      (s_kim,    array['LD-1C6F9R', 'LD-8B5Y3N'], array[b_maple, b_honey])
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
      ('LD-8F3K2Q', array['Moncton', 'Shediac', 'Moncton']),
      ('LD-4R7T1M', array['Shediac']),
      ('LD-9W2E6H', array['Moncton', 'Dieppe', 'Moncton', 'Moncton', 'Dieppe', 'Moncton']),
      ('LD-3J8N5C', array['Moncton', 'Moncton']),
      ('LD-2K9D4S', array['Moncton', 'Cocagne', 'Moncton', 'Cocagne']),
      ('LD-5H3X7B', array['Cap-Pelé', 'Cap-Pelé']),
      ('LD-7M4A2Z', array['Moncton', 'Bouctouche', 'Moncton', 'Bouctouche', 'Moncton']),
      ('LD-1C6F9R', array['Sussex', 'Sussex', 'Sussex']),
      ('LD-8B5Y3N', array['Sussex'])
    ) as t(code, cities)
  loop
    continue when not exists (select 1 from public.labels l where l.code = r.code);
    for v_i in 1..array_length(r.cities, 1) loop
      insert into public.scans (label_code, scanned_at, city, region, country, device_hash, km_from_sale, result)
      values (r.code, v_now - make_interval(mins => 15 + v_i * 37), r.cities[v_i], 'NB', 'CA',
              md5('sample-device-' || r.code || '-' || v_i), 20 + v_i * 3, 'active');
    end loop;
  end loop;

  -- LD-0X4K8L: 47 scans, nearly all far from the wharf it was sold at.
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
    values ('LD-0X4K8L', v_old_at + make_interval(hours => 3 + v_i * 2), v_city,
            case v_city when 'Halifax' then 'NS' when 'Toronto' then 'ON' when 'Montréal' then 'QC' else 'NB' end, 'CA',
            md5('sample-device-copied-' || v_i), v_km, 'active');
  end loop;

  insert into public.flags (kind, label_code, batch_id, seller_id, details, created_at) values
    ('too_many_scans', 'LD-0X4K8L', b_copied, s_marc, '{"devices": 47, "limit": 30}', v_now - interval '3 days'),
    ('far_scans', 'LD-0X4K8L', b_copied, s_marc, '{"devices": 45, "cities": ["Halifax", "Toronto", "Montréal"]}', v_now - interval '4 days');

  -- ---------------------------------------------------------- price points
  perform private.sample_prices();

  -- Build the index for each of the last 30 days, so charts have history.
  for v_d in reverse 29..0 loop
    perform private.compute_price_index((v_now at time zone v_tz)::date - v_d);
  end loop;
end $$;

revoke all on function private.load_sample_world() from public;

-- ---------------------------------------------------------------- new batches: no unsellable foods, seasons by area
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
    raise exception 'This label was never issued by Landed' using errcode = 'P0001';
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
    raise exception '% can’t be sold on Landed. %', pr.name, coalesce(pr.rules_note, '') using errcode = 'P0001';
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
    v_ok := exists (select 1 from public.seller_credentials c where c.seller_id = v_seller.id and c.type = 'farm_registration' and c.checked_at is not null);
    v_detail := case when v_ok then coalesce(v_seller.verified_note, 'Farm registration checked') else 'Your farm registration hasn’t been checked yet' end;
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
  v_detail := case when v_ok then 'Photo taken in Landed ' || greatest(0, round(extract(epoch from now() - p_photo_taken_at) / 60))::text || ' min ago'
                   when p_photo_path is null then 'No photo yet. Take one in Landed.'
                   else 'Take the photo in Landed within ' || case when v_sea then private.cfg_num('checks.photo_max_hours_sea', 12)::text || ' hours' else private.cfg_num('checks.photo_max_days_land', 7)::text || ' days' end || ' of listing' end;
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
    v_detail := case when v_km is null then 'No location on the photo. Allow location for Landed and retake it.'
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

-- ---------------------------------------------------------------- seller applications: sellable foods and the fishing area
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
  if jsonb_array_length(coalesce(p -> 'credentials', '[]'::jsonb)) = 0 then
    raise exception 'Add at least one licence or registration' using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(p -> 'products', '[]'::jsonb)) = 0 then
    raise exception 'Pick what you sell' using errcode = 'P0001';
  end if;

  if v_seller.id is null then
    insert into public.sellers (profile_id, kind, display_name, business_name, story, default_origin, default_source)
    values (v_uid, v_kind, left(trim(p ->> 'display_name'), 120), left(trim(p ->> 'business_name'), 120),
            left(coalesce(trim(p ->> 'story'), ''), 400), nullif(left(trim(coalesce(p ->> 'origin', '')), 200), ''),
            left(trim(p ->> 'business_name'), 120))
    returning id into v_id;
  else
    v_id := v_seller.id;
    update public.sellers
       set kind = v_kind, display_name = left(trim(p ->> 'display_name'), 120), business_name = left(trim(p ->> 'business_name'), 120),
           story = left(coalesce(trim(p ->> 'story'), ''), 400), default_origin = nullif(left(trim(coalesce(p ->> 'origin', '')), 200), ''),
           default_source = left(trim(p ->> 'business_name'), 120)
     where id = v_id;
  end if;

  delete from public.seller_credentials where seller_id = v_id;
  insert into public.seller_credentials (seller_id, type, number)
  select v_id, (c ->> 'type')::public.credential_type, left(trim(c ->> 'number'), 80)
    from jsonb_array_elements(p -> 'credentials') with ordinality as t(c, i)
   where i <= 6 and coalesce(trim(c ->> 'number'), '') <> '';

  delete from public.seller_products where seller_id = v_id;
  -- Only foods Landed can sell. For lobster, also the fishing area (its season depends on it).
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

-- ---------------------------------------------------------------- apply the rules
select private.sample_catalogue();

update public.products set sellable = false, rules_checked_on = '2026-12-02',
  rules_note = 'DFO has kept the commercial Atlantic mackerel fishery closed since 2022, and it stays closed in 2026. Only bait and recreational fishing are open, and that catch can’t be sold.',
  rules_source = 'https://www.canada.ca/en/fisheries-oceans/news/2026/07/fisheries-and-oceans-canada-increases-total-allowable-catch-for-atlantic-mackerel-and-southern-gulf-of-st-lawrence-fall-herring-fishery.html'
where slug = 'mackerel';
update public.products set sellable = false, rules_checked_on = '2026-12-02',
  rules_note = 'There has been no commercial striped bass fishery in the southern Gulf since 1996, and recreational catch can’t be sold.',
  rules_source = 'https://www.glf.dfo-mpo.gc.ca/en/frequently-asked-questions-faq-about-striped-bass'
where slug = 'bass';
update public.products set rules_checked_on = '2026-12-02',
  rules_note = 'Fall herring only (August to October). The southern Gulf spring herring fishery is closed through 2026.',
  rules_source = 'https://www.glf.dfo-mpo.gc.ca/en/node/20434'
where slug = 'herring';
update public.products set rules_checked_on = '2026-12-02',
  rules_note = 'The season depends on the Lobster Fishing Area. DFO moves the dates by a few days each year.',
  rules_source = 'https://www.glf.dfo-mpo.gc.ca/en/node/20472'
where slug = 'lobster';
update public.products set rules_checked_on = '2026-12-02',
  rules_note = 'Eastern New Brunswick commercial season, about October 1 to March 16.',
  rules_source = 'https://www.glf.dfo-mpo.gc.ca/en/node/12770'
where slug = 'smelt';
update public.products set rules_checked_on = '2026-12-02',
  rules_note = 'Sold whole. Filleting counts as processing in New Brunswick and needs a processing licence.'
where slug = 'haddock';

-- Rebuild a running example world now, instead of waiting for 6 a.m.
do $$
begin
  if exists (select 1 from public.sellers where is_sample) then
    perform private.load_sample_world();
  end if;
end $$;
