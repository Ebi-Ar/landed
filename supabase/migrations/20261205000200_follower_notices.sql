-- Following, simplified, and a notifications bell for sellers (asked for on 2026-12-05).
--
--   * There are no real users yet, so the follows made while testing are
--     deleted. Only the demo follow (Sam follows Marc) stays.
--   * A seller sees only how many people follow them: not who, and not which
--     foods their followers picked.
--   * Sellers get a bell in the seller app for notifications. For now it shows
--     new followers: when someone followed, never who.

-- ---------------------------------------------------------------- clear out test follows
delete from public.follows
 where not (buyer_id = '10000000-0000-4000-8000-000000000001' and seller_id = '20000000-0000-4000-8000-000000000001');
delete from private.kept_follows;

-- ---------------------------------------------------------------- the seller sees the count only
create or replace function public.my_followers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.follows f where f.seller_id = private.my_seller_id()))
$$;

-- ---------------------------------------------------------------- the bell: new followers
-- When the seller last opened the bell. Goes with the seller row, so an example
-- seller re-made at the morning reset sees its demo follower as new again.
create table private.follower_notices_seen (
  seller_id uuid primary key references public.sellers (id) on delete cascade,
  seen_at timestamptz not null default now()
);

-- The seller's newest followers (last 60 days, at most 30): only when each one followed.
create function public.my_follower_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (
    select private.my_seller_id() as id,
           coalesce((select n.seen_at from private.follower_notices_seen n where n.seller_id = private.my_seller_id()),
                    '-infinity'::timestamptz) as seen_at
  )
  select jsonb_build_object(
    'unseen', (select count(*) from public.follows f, me
                where f.seller_id = me.id and f.created_at > me.seen_at and f.created_at > now() - interval '60 days'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('at', x.created_at, 'new', x.created_at > me.seen_at) order by x.created_at desc)
        from (select f.created_at
                from public.follows f, me
               where f.seller_id = me.id and f.created_at > now() - interval '60 days'
               order by f.created_at desc
               limit 30) x, me), '[]'::jsonb))
    from me
   where me.id is not null
$$;

-- The seller opened the bell.
create function public.seen_follower_notices() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_seller uuid := private.my_seller_id();
begin
  if v_seller is null then
    raise exception 'Only sellers have these notifications.' using errcode = 'P0001';
  end if;
  insert into private.follower_notices_seen (seller_id, seen_at) values (v_seller, now())
  on conflict (seller_id) do update set seen_at = excluded.seen_at;
end $$;

revoke all on function public.my_follower_notices(), public.seen_follower_notices() from public, anon, authenticated;
grant execute on function public.my_follower_notices(), public.seen_follower_notices() to authenticated;
