-- Follow a seller, take two (asked for on 2026-12-05).
--
-- The founder's feedback on the first version: following shouldn't mean email
-- by default, and "when they list something" sounded like one email per
-- product. Now:
--   * Following sends no email by itself. Followed sellers show under
--     Account → Sellers you follow and in the Shop's "Following" filter.
--   * A buyer picks which of a seller's foods they want an email about, or
--     "anything new they list". Still at most one email a day in all.
--   * Every seller has a public page with how many people follow them, how
--     many batches they have listed and which foods they sell. Never who
--     follows them.
--   * A seller sees how many followers asked for an email about each food.

-- ---------------------------------------------------------------- which foods to email about
alter table public.follows
  add column notify_all boolean not null default false,
  add column notify text[] not null default '{}';
comment on column public.follows.notify_all is 'Email this buyer about anything new this seller lists.';
comment on column public.follows.notify is 'Foods (products.slug) this buyer wants an email about when this seller lists them.';

-- People who followed before today were told they'd get an email about anything new: keep that.
update public.follows set notify_all = true;
-- The demo buyer (Sam) follows Marc for smelt and lobster, so the demo shows a pick.
update public.follows set notify_all = false, notify = '{smelt,lobster}'
 where buyer_id = '10000000-0000-4000-8000-000000000001' and seller_id = '20000000-0000-4000-8000-000000000001';

-- The demo reset keeps real people's follows of example sellers, with their picks.
alter table private.kept_follows
  add column notify_all boolean not null default false,
  add column notify text[] not null default '{}';

create or replace function private.keep_sample_follows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.kept_follows where kept_at < now() - interval '1 day';
  insert into private.kept_follows (buyer_id, seller_id, created_at, notify_all, notify)
  select f.buyer_id, f.seller_id, f.created_at, f.notify_all, f.notify
    from public.follows f join public.profiles p on p.id = f.buyer_id
   where f.seller_id = old.id and not p.is_sample
  on conflict (buyer_id, seller_id) do nothing;
  return old;
end $$;

create or replace function private.restore_sample_follows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.follows (buyer_id, seller_id, created_at, notify_all, notify)
  select k.buyer_id, k.seller_id, k.created_at, k.notify_all, k.notify
    from private.kept_follows k
   where k.seller_id = new.id and exists (select 1 from public.profiles p where p.id = k.buyer_id)
  on conflict (buyer_id, seller_id) do nothing;
  delete from private.kept_follows where seller_id = new.id;
  if new.id = '20000000-0000-4000-8000-000000000001'
     and exists (select 1 from public.profiles p where p.id = '10000000-0000-4000-8000-000000000001') then
    insert into public.follows (buyer_id, seller_id, created_at, notify)
    values ('10000000-0000-4000-8000-000000000001', new.id, now() - interval '3 days', '{smelt,lobster}')
    on conflict (buyer_id, seller_id) do nothing;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- server functions
-- The sellers I follow, now with the foods I get emails about.
create or replace function public.my_follows() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'emails', coalesce((select fe.emails_on from private.follow_emails fe where fe.buyer_id = auth.uid()), true),
    'sellers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'seller_id', s.id, 'display_name', s.display_name, 'business_name', s.business_name, 'kind', s.kind,
               'pin_type', l.pin_type, 'site_kind', l.site_kind, 'area_label', l.area_label, 'followed_at', f.created_at,
               'live', (select count(*) from public.batches b where b.seller_id = s.id and b.status = 'live'),
               'notify_all', f.notify_all, 'notify', to_jsonb(f.notify))
             order by f.created_at desc)
        from public.follows f
        join public.sellers s on s.id = f.seller_id and s.status = 'approved'
        left join public.seller_locations l on l.seller_id = s.id
       where f.buyer_id = auth.uid()), '[]'::jsonb))
$$;

-- "Email me when they list…": anything new, or only these foods. Nothing
-- picked means no email about this seller. Picking something turns the emails
-- back on if they were stopped.
create function public.set_follow_notify(p_seller uuid, p_all boolean, p_products text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_all boolean := coalesce(p_all, false);
  v_products text[];
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if not private.hit_rate('follow_notify:' || v_uid, 120, interval '1 hour') then
    raise exception 'Too many tries. Try again later.' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(pr.slug order by pr.sort, pr.slug), '{}') into v_products
    from public.products pr
   where pr.slug = any(coalesce(p_products, '{}'));
  if v_all then
    v_products := '{}';
  end if;
  update public.follows set notify_all = v_all, notify = v_products
   where buyer_id = v_uid and seller_id = p_seller;
  if not found then
    raise exception 'Follow this seller first.' using errcode = 'P0001';
  end if;
  if v_all or cardinality(v_products) > 0 then
    insert into private.follow_emails (buyer_id, emails_on) values (v_uid, true)
    on conflict (buyer_id) do update set emails_on = true;
  end if;
  return public.my_follows();
end $$;

-- For a seller's public page: followers (how many, never who), batches listed
-- and since when. Null for anyone who isn't an approved seller.
create function public.seller_stats(p_seller uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.follows f where f.seller_id = s.id),
    'listed', (select count(*) from public.batches b where b.seller_id = s.id and b.status in ('live', 'sold_out')),
    -- Example sellers are re-made every morning, so their start date means nothing.
    'since', case when not s.is_sample then coalesce(s.approved_at, s.created_at) end)
    from public.sellers s
   where s.id = p_seller and s.status = 'approved'
$$;

-- For the seller: how many follow them, and which foods their followers asked to hear about.
create function public.my_followers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.follows f where f.seller_id = private.my_seller_id()),
    'anything', (select count(*) from public.follows f where f.seller_id = private.my_seller_id() and f.notify_all),
    'foods', coalesce((
      select jsonb_object_agg(x.slug, x.n)
        from (select u.slug, count(*) as n
                from public.follows f cross join lateral unnest(f.notify) as u(slug)
               where f.seller_id = private.my_seller_id() and not f.notify_all
               group by u.slug) x), '{}'::jsonb))
$$;

-- ---------------------------------------------------------------- the daily email: only the foods picked
create or replace function private.send_follow_emails(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (p_now at time zone 'America/Moncton')::date;
  v_cap integer := greatest(private.cfg_num('follow.max_emails_per_day', 50), 0)::integer;
  v_site text := private.site_url();
  v_done integer;
  v_count integer := 0;
  r record;
  v_news jsonb;
  v_n integer;
  v_sellers integer;
  v_lines text[];
  v_subject text;
  v_heading text;
  v_button text;
  v_url text;
  v_stop text;
begin
  select count(*) into v_done from private.follow_emails where last_sent_on = v_day;

  for r in
    select fe.buyer_id, fe.stop_token, fe.last_sent_at, u.email::text as email
      from private.follow_emails fe
      join auth.users u on u.id = fe.buyer_id
     where fe.emails_on
       and fe.last_sent_on is distinct from v_day
       and coalesce(u.email, '') <> '' and u.email not ilike '%@example.com'
       and exists (select 1 from public.follows f where f.buyer_id = fe.buyer_id and (f.notify_all or cardinality(f.notify) > 0))
     order by fe.last_sent_at nulls first, fe.buyer_id
  loop
    exit when v_done >= v_cap;

    select coalesce(jsonb_agg(x order by x.seller, x.live_at), '[]'::jsonb) into v_news
      from (
        select s.id as seller_id, s.display_name as seller, b.id as batch_id, coalesce(b.reviewed_at, b.created_at) as live_at,
               lower(pr.short_name) || case when b.seconds then ' (seconds)' else '' end || ', ' || trim_scale(b.qty_left)::text
                 || case when pr.unit = 'each' then ' at $' || to_char(b.price, 'FM999990.00') || ' each'
                         else ' ' || case when b.qty_left = 1 or pr.unit in ('lb', 'dozen') then pr.unit else pr.unit || 's' end
                              || ' at $' || to_char(b.price, 'FM999990.00') || '/' || pr.unit end
                 || coalesce(' · ' || coalesce(nullif(b.pickup_place, ''), l.place_name), '') as line
          from public.follows f
          join public.sellers s on s.id = f.seller_id and s.status = 'approved' and not s.is_sample
          join public.batches b on b.seller_id = s.id and b.status = 'live' and not b.is_sample
          join public.products pr on pr.slug = b.product_id
          left join public.seller_locations l on l.seller_id = s.id
         where f.buyer_id = r.buyer_id
           and (f.notify_all or b.product_id = any(f.notify))
           and coalesce(b.reviewed_at, b.created_at) <= p_now
           and coalesce(b.reviewed_at, b.created_at) > greatest(f.created_at, coalesce(r.last_sent_at, '-infinity'), p_now - interval '1 day')
      ) x;
    v_n := jsonb_array_length(v_news);
    continue when v_n = 0;

    select count(distinct e ->> 'seller_id') into v_sellers from jsonb_array_elements(v_news) e;
    v_stop := v_site || '/stop-emails?t=' || r.stop_token;
    select array_agg(case when v_sellers > 1 then (t.e ->> 'seller') || ': ' else '' end || (t.e ->> 'line') order by t.i)
      into v_lines
      from jsonb_array_elements(v_news) with ordinality t(e, i)
     where t.i <= 10;
    if v_n > 10 then
      v_lines := v_lines || ('And ' || (v_n - 10) || ' more on Local Root.');
    end if;
    v_lines := v_lines || ('You follow ' || case when v_sellers > 1 then 'these sellers' else (v_news -> 0 ->> 'seller') end
                           || ' on Local Root and asked for an email when they list these foods. At most one email a day. '
                           || 'To change which foods, open Account, then Sellers you follow. Pay the seller at pickup.');

    if v_sellers = 1 then
      v_subject := 'New from ' || (v_news -> 0 ->> 'seller') || ': '
                || (select string_agg(distinct split_part(split_part(e ->> 'line', ',', 1), ' (', 1), ', '
                                      order by split_part(split_part(e ->> 'line', ',', 1), ' (', 1))
                    from jsonb_array_elements(v_news) e);
      v_heading := 'New from ' || (v_news -> 0 ->> 'seller');
    else
      v_subject := 'New from ' || v_sellers || ' sellers you follow on Local Root';
      v_heading := 'New from sellers you follow';
    end if;
    if v_n = 1 then
      v_button := 'See it and order';
      v_url := v_site || '/b/' || (v_news -> 0 ->> 'batch_id');
    elsif v_sellers = 1 then
      v_button := 'See what’s for sale';
      v_url := v_site || '/s/' || (v_news -> 0 ->> 'seller_id');
    else
      v_button := 'See what’s for sale';
      v_url := v_site || '/shop?f=following';
    end if;

    perform private.send_email('follow_news', r.email, left(v_subject, 150), v_heading, v_lines, v_button, v_url,
      jsonb_build_object('List-Unsubscribe', '<' || v_site || '/api/stop-emails?t=' || r.stop_token || '>',
                         'List-Unsubscribe-Post', 'List-Unsubscribe=One-Click'),
      v_stop);
    update private.follow_emails set last_sent_on = v_day, last_sent_at = p_now where buyer_id = r.buyer_id;
    v_done := v_done + 1;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function public.set_follow_notify(uuid, boolean, text[]), public.seller_stats(uuid), public.my_followers()
  from public, anon, authenticated;
grant execute on function public.set_follow_notify(uuid, boolean, text[]), public.my_followers() to authenticated;
grant execute on function public.seller_stats(uuid) to anon, authenticated;
