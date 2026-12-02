-- Price reports: anyone signed in can report a price they paid, sold at or saw
-- (on the Prices pages). Reports feed the nightly Local Root Price Index next to
-- real sales on Local Root. The Local Root team can remove a bad report (Admin → Prices).

alter table public.price_points
  add column report_kind text check (report_kind in ('bought', 'sold', 'saw')),
  add column place text check (length(place) <= 80);

create function public.report_price(p_product text, p_price numeric, p_kind text, p_place text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'America/Moncton')::date;
  pr public.products%rowtype;
  ix public.price_index_daily%rowtype;
  v_place text := nullif(left(trim(coalesce(p_place, '')), 80), '');
  v_id bigint;
  v_replaced boolean := false;
begin
  if v_uid is null then
    raise exception 'Sign in to report a price' using errcode = '28000';
  end if;
  select * into pr from public.products where slug = p_product;
  if not found or not pr.sellable then
    raise exception 'Pick a food' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('bought', 'sold', 'saw') then
    raise exception 'Say where the price is from' using errcode = 'P0001';
  end if;
  if p_price is null or p_price <= 0 or p_price > 1000 then
    raise exception 'Add the price per %', pr.unit using errcode = 'P0001';
  end if;
  if not private.hit_rate('report:' || v_uid, 20, interval '1 day') then
    raise exception 'That’s a lot of reports for one day. Try again tomorrow.' using errcode = 'P0001';
  end if;

  -- A price far outside today's range is usually a typo or a different unit.
  select * into ix from public.price_index_daily
   where product_id = pr.slug and region = 'se-nb' order by date desc limit 1;
  if found and (p_price < ix.low / 3 or p_price > ix.high * 3) then
    raise exception 'That’s far from today’s range of $% to $% per %. Check the price is per %.',
      to_char(ix.low, 'FM9990.00'), to_char(ix.high, 'FM9990.00'), pr.unit, pr.unit using errcode = 'P0001';
  end if;

  -- One report per food per person per day: a second one replaces the first.
  update public.price_points
     set price = round(p_price, 2), report_kind = p_kind, place = v_place, recorded_at = now()
   where reporter_id = v_uid and product_id = pr.slug and source = 'report'
     and (recorded_at at time zone 'America/Moncton')::date = v_today
  returning id into v_id;
  v_replaced := v_id is not null;
  if v_id is null then
    insert into public.price_points (product_id, price, source, reporter_id, report_kind, place)
    values (pr.slug, round(p_price, 2), 'report', v_uid, p_kind, v_place)
    returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'replaced', v_replaced);
end $$;

-- The latest reports from real people, for the team to check.
create function public.admin_price_reports(p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(x order by x.recorded_at desc)
      from (select pp.id, pp.product_id, pp.price, pp.report_kind, pp.place, pp.recorded_at,
                   coalesce(nullif(p.full_name, ''), 'Local Root member') as reporter, p.is_sample, p.is_seller
              from public.price_points pp
              join public.profiles p on p.id = pp.reporter_id
             where pp.source = 'report'
             order by pp.recorded_at desc
             limit least(greatest(coalesce(p_limit, 100), 1), 500)) x), '[]'::jsonb);
end $$;

create function public.admin_remove_price_report(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.price_points where id = p_id and source = 'report';
  if not found then
    raise exception 'Report not found' using errcode = 'P0001';
  end if;
  perform private.log_admin('price_report_removed', p_id::text);
end $$;

revoke all on function public.report_price(text, numeric, text, text), public.admin_price_reports(integer),
  public.admin_remove_price_report(bigint) from public, anon, authenticated;
grant execute on function public.report_price(text, numeric, text, text), public.admin_price_reports(integer),
  public.admin_remove_price_report(bigint) to authenticated;
