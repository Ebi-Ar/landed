-- Visitor and sign-up numbers for the team (Admin → Traction).
--
-- Visits are counted without cookies. Each visitor gets a code made from a
-- random salt that changes every day, plus their network address and browser.
-- That counts people once per day, but the address is never stored, and once
-- the day's salt is deleted (after two days) nobody can follow a person across
-- days. Bots, preview crawlers and the Local Root team's own visits aren't counted.

create table private.visit_salts (
  day date primary key,
  salt text not null
);

create table private.page_views (
  id bigint generated always as identity primary key,
  day date not null,
  visitor text not null,
  path text not null,
  referrer text,        -- the other site's host only, e.g. facebook.com
  source text,          -- ?utm_source= or ?ref= on the link
  mobile boolean not null default false,
  signed_in boolean not null default false,
  created_at timestamptz not null default now()
);
create index on private.page_views (day);

create function public.track_view(p_path text, p_referrer text default null, p_source text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'America/Moncton')::date;
  v_headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ua text := left(coalesce(v_headers ->> 'user-agent', ''), 400);
  v_ip text := trim(coalesce(v_headers ->> 'cf-connecting-ip', split_part(v_headers ->> 'x-forwarded-for', ',', 1), v_headers ->> 'x-real-ip', ''));
  v_salt text;
  v_visitor text;
  v_path text;
  v_ref text;
begin
  if v_ua ~* '(bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|uptime|monitor)' then
    return;
  end if;
  if private.is_admin() then
    return;
  end if;

  select s.salt into v_salt from private.visit_salts s where s.day = v_day;
  if v_salt is null then
    insert into private.visit_salts (day, salt)
    values (v_day, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
    on conflict (day) do nothing;
    select s.salt into v_salt from private.visit_salts s where s.day = v_day;
    delete from private.visit_salts where day < v_day - 1;
  end if;
  v_visitor := left(encode(sha256(convert_to(v_salt || '|' || v_ip || '|' || v_ua, 'UTF8')), 'hex'), 24);
  if not private.hit_rate('view:' || v_visitor, 500, interval '1 day') then
    return;
  end if;

  -- Paths only, without ids or label codes, so the list of pages stays readable.
  v_path := split_part(split_part(coalesce(p_path, '/'), '?', 1), '#', 1);
  v_path := regexp_replace(v_path, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'gi');
  v_path := regexp_replace(v_path, '^/l/[^/]+', '/l/:code');
  v_path := left(v_path, 120);
  if v_path !~ '^/' then
    v_path := '/';
  end if;
  v_ref := lower(substring(coalesce(p_referrer, '') from '^https?://([^/:?#]+)'));
  v_ref := nullif(regexp_replace(coalesce(v_ref, ''), '^(www|m|l|lm|mobile)\.', ''), '');

  insert into private.page_views (day, visitor, path, referrer, source, mobile, signed_in)
  values (v_day, v_visitor, v_path, v_ref, nullif(left(lower(trim(coalesce(p_source, ''))), 40), ''),
          v_ua ~* '(mobi|android|iphone|ipad)', auth.uid() is not null);
end $$;

-- Everything on Admin → Traction, for the last p_days days. Real people only:
-- example accounts and the team (admins) are left out.
create function public.admin_traction(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz constant text := 'America/Moncton';
  v_today date := (now() at time zone 'America/Moncton')::date;
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 366);
  v_from date := v_today - (v_days - 1);
  v_people jsonb;
  v_activity jsonb;
begin
  perform private.require_admin();

  select jsonb_build_object(
           'accounts', count(*),
           'accounts_period', count(*) filter (where (p.created_at at time zone v_tz)::date >= v_from),
           'sellers', count(s.id),
           'sellers_approved', count(s.id) filter (where s.status = 'approved'),
           'sellers_period', count(s.id) filter (where (s.created_at at time zone v_tz)::date >= v_from),
           'buyers', count(*) filter (where s.id is null))
    into v_people
    from public.profiles p
    left join public.sellers s on s.profile_id = p.id and not s.is_sample
   where not p.is_sample and not p.is_admin;

  select jsonb_build_object(
           'orders', (select count(*) from public.orders o
                       join public.sellers s on s.id = o.seller_id
                       join public.profiles b on b.id = o.buyer_id
                      where not s.is_sample and not b.is_sample),
           'orders_picked_up', (select count(*) from public.orders o
                       join public.sellers s on s.id = o.seller_id
                       join public.profiles b on b.id = o.buyer_id
                      where not s.is_sample and not b.is_sample and o.status = 'picked_up'),
           'sales_value', (select coalesce(sum(o.total), 0) from public.orders o
                       join public.sellers s on s.id = o.seller_id
                       join public.profiles b on b.id = o.buyer_id
                      where not s.is_sample and not b.is_sample and o.status = 'picked_up'),
           'label_scans', (select count(*) from public.scans sc
                       join public.labels l on l.code = sc.label_code
                       join public.sellers s on s.id = l.seller_id
                      where not s.is_sample),
           'price_reports', (select count(*) from public.price_points pp
                       join public.profiles p on p.id = pp.reporter_id
                      where pp.source = 'report' and not p.is_sample and not p.is_admin),
           'messages', (select count(*) from public.contact_messages))
    into v_activity;

  return jsonb_build_object(
    'today', v_today,
    'days', v_days,
    'tracking_since', (select min(day) from private.page_views),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'visitors', coalesce(v.visitors, 0), 'views', coalesce(v.views, 0),
                                          'signups', coalesce(s.signups, 0)) order by d.day)
        from (select g::date as day from generate_series(v_from, v_today, interval '1 day') g) d
        left join (select pv.day, count(distinct pv.visitor) as visitors, count(*) as views
                     from private.page_views pv where pv.day >= v_from group by pv.day) v on v.day = d.day
        left join (select (p.created_at at time zone v_tz)::date as day, count(*) as signups
                     from public.profiles p where not p.is_sample and not p.is_admin group by 1) s on s.day = d.day),
    'visitors', jsonb_build_object(
      'today', (select count(distinct visitor) from private.page_views where day = v_today),
      'week', (select count(distinct (day, visitor)) from private.page_views where day > v_today - 7),
      'period', (select count(distinct (day, visitor)) from private.page_views where day >= v_from),
      'all', (select count(distinct (day, visitor)) from private.page_views),
      'views_period', (select count(*) from private.page_views where day >= v_from),
      'mobile_share', (select round(100.0 * count(distinct (day, visitor)) filter (where mobile) / nullif(count(distinct (day, visitor)), 0))
                         from private.page_views where day >= v_from)),
    'people', v_people,
    'activity', v_activity,
    -- Where each visit started: the link's ?ref=, the other site, a label QR code, or direct.
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'visitors', x.n) order by x.n desc), '[]'::jsonb)
        from (select src as name, count(*) as n
                from (select coalesce((array_agg(coalesce(pv.source, pv.referrer) order by pv.created_at)
                                         filter (where coalesce(pv.source, pv.referrer) is not null))[1],
                                      case when (array_agg(pv.path order by pv.created_at))[1] = '/l/:code' then 'label scan' end,
                                      'direct') as src
                        from private.page_views pv where pv.day >= v_from group by pv.day, pv.visitor) f
               group by src order by count(*) desc limit 8) x),
    'pages', (
      select coalesce(jsonb_agg(jsonb_build_object('path', x.path, 'views', x.n, 'visitors', x.v) order by x.n desc), '[]'::jsonb)
        from (select pv.path, count(*) as n, count(distinct (pv.day, pv.visitor)) as v
                from private.page_views pv where pv.day >= v_from group by pv.path order by count(*) desc limit 8) x)
  );
end $$;

revoke all on function public.track_view(text, text, text), public.admin_traction(integer) from public, anon, authenticated;
grant execute on function public.track_view(text, text, text) to anon, authenticated;
grant execute on function public.admin_traction(integer) to authenticated;
