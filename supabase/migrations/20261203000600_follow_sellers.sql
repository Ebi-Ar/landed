-- Follow a seller (asked for on 2026-12-03).
--
-- A buyer taps Follow on a seller's pin or listing. Once a day, the buyer gets
-- one email with what the sellers they follow listed that day. Nothing more:
--   * Only the buyer sees who they follow. A seller sees how many people
--     follow them, never who.
--   * At most one email per buyer per day, sent at follow.email_hour (Moncton
--     time), and at most follow.max_emails_per_day in all, so Resend's free
--     plan (about 100 emails a day) keeps room for orders and password resets.
--   * Only real sellers' new batches count. Example sellers (Marc, Lise…) are
--     reset every morning, so their listings never go out by email, and
--     example accounts (@example.com) never get email.
--   * Every email has a "Stop these emails" link that works with one tap and
--     no sign-in, and mail apps get a one-click unsubscribe header
--     (api/stop-emails.ts). Buyers can also turn the emails off, or unfollow,
--     in Account.

insert into private.settings (key, value, note) values
  ('follow.emails',              'true', 'Email buyers once a day when sellers they follow list something new. false stops every follower email.'),
  ('follow.email_hour',          '16',   'Hour of the daily email to followers, Moncton time (0–23). It has the batches listed since the last one, at most a day back.'),
  ('follow.max_emails_per_day',  '50',   'Most follower emails in one day. Resend''s free plan sends about 100 a day in all, so this keeps room for orders and account emails.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- who follows whom
create table public.follows (
  buyer_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.sellers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (buyer_id, seller_id)
);
create index on public.follows (seller_id);
comment on table public.follows is 'Buyers following sellers. Each buyer sees only their own rows; sellers get a count from my_follower_count().';

alter table public.follows enable row level security;
revoke all on public.follows from public, anon, authenticated;
grant select, delete on public.follows to authenticated;
grant insert (buyer_id, seller_id) on public.follows to authenticated;
create policy follows_select on public.follows for select to authenticated
  using (buyer_id = auth.uid());
create policy follows_insert on public.follows for insert to authenticated
  with check (buyer_id = auth.uid() and private.seller_is_approved(seller_id) and not private.owns_seller(seller_id));
create policy follows_delete on public.follows for delete to authenticated
  using (buyer_id = auth.uid());

-- One row per buyer who has followed someone: emails on or off, the secret
-- for the stop link, and when the last email went out.
create table private.follow_emails (
  buyer_id uuid primary key references public.profiles (id) on delete cascade,
  emails_on boolean not null default true,
  stop_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_sent_on date,          -- Moncton day of the last email: one a day at most
  last_sent_at timestamptz    -- batches listed after this go in the next email
);
alter table private.follow_emails enable row level security;
revoke all on private.follow_emails from public, anon, authenticated;

create function private.follow_email_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.follow_emails (buyer_id) values (new.buyer_id) on conflict (buyer_id) do nothing;
  return new;
end $$;
create trigger follow_email_row after insert on public.follows
  for each row execute function private.follow_email_row();

-- ---------------------------------------------------------------- the demo reset keeps real people's follows
-- Resetting the demo deletes and re-creates the example sellers, which would
-- drop everyone's follows of them. Real people's follows are kept aside and
-- put back when the seller comes back. The demo buyer (Sam) always starts out
-- following Marc, so the demo shows both Follow and Following.
create table private.kept_follows (
  buyer_id uuid not null,
  seller_id uuid not null,
  created_at timestamptz not null,
  kept_at timestamptz not null default now(),
  primary key (buyer_id, seller_id)
);
alter table private.kept_follows enable row level security;
revoke all on private.kept_follows from public, anon, authenticated;

create function private.keep_sample_follows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.kept_follows where kept_at < now() - interval '1 day';
  insert into private.kept_follows (buyer_id, seller_id, created_at)
  select f.buyer_id, f.seller_id, f.created_at
    from public.follows f join public.profiles p on p.id = f.buyer_id
   where f.seller_id = old.id and not p.is_sample
  on conflict (buyer_id, seller_id) do nothing;
  return old;
end $$;

create function private.restore_sample_follows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.follows (buyer_id, seller_id, created_at)
  select k.buyer_id, k.seller_id, k.created_at
    from private.kept_follows k
   where k.seller_id = new.id and exists (select 1 from public.profiles p where p.id = k.buyer_id)
  on conflict (buyer_id, seller_id) do nothing;
  delete from private.kept_follows where seller_id = new.id;
  if new.id = '20000000-0000-4000-8000-000000000001'
     and exists (select 1 from public.profiles p where p.id = '10000000-0000-4000-8000-000000000001') then
    insert into public.follows (buyer_id, seller_id, created_at)
    values ('10000000-0000-4000-8000-000000000001', new.id, now() - interval '3 days')
    on conflict (buyer_id, seller_id) do nothing;
  end if;
  return new;
end $$;

-- BEFORE DELETE runs before the cascade removes the follows.
create trigger keep_sample_follows before delete on public.sellers
  for each row when (old.is_sample) execute function private.keep_sample_follows();
create trigger restore_sample_follows after insert on public.sellers
  for each row when (new.is_sample) execute function private.restore_sample_follows();

-- The example world is already loaded: Sam follows Marc from now on.
insert into public.follows (buyer_id, seller_id, created_at)
select '10000000-0000-4000-8000-000000000001', s.id, now() - interval '3 days'
  from public.sellers s
 where s.id = '20000000-0000-4000-8000-000000000001' and s.is_sample
   and exists (select 1 from public.profiles p where p.id = '10000000-0000-4000-8000-000000000001')
on conflict (buyer_id, seller_id) do nothing;

-- ---------------------------------------------------------------- server functions
-- The sellers I follow (approved ones only), newest first, and whether I get emails.
create function public.my_follows() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'emails', coalesce((select fe.emails_on from private.follow_emails fe where fe.buyer_id = auth.uid()), true),
    'sellers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'seller_id', s.id, 'display_name', s.display_name, 'business_name', s.business_name, 'kind', s.kind,
               'pin_type', l.pin_type, 'site_kind', l.site_kind, 'area_label', l.area_label, 'followed_at', f.created_at,
               'live', (select count(*) from public.batches b where b.seller_id = s.id and b.status = 'live'))
             order by f.created_at desc)
        from public.follows f
        join public.sellers s on s.id = f.seller_id and s.status = 'approved'
        left join public.seller_locations l on l.seller_id = s.id
       where f.buyer_id = auth.uid()), '[]'::jsonb))
$$;

create function public.follow_seller(p_seller uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if not private.seller_is_approved(p_seller) then
    raise exception 'This seller isn’t on Local Root right now.' using errcode = 'P0001';
  end if;
  if private.owns_seller(p_seller) then
    raise exception 'That’s you. Buyers can follow you from your pin.' using errcode = 'P0001';
  end if;
  if not private.hit_rate('follow:' || v_uid, 60, interval '1 hour') then
    raise exception 'Too many tries. Try again later.' using errcode = 'P0001';
  end if;
  insert into public.follows (buyer_id, seller_id) values (v_uid, p_seller)
  on conflict (buyer_id, seller_id) do nothing;
  return public.my_follows();
end $$;

create function public.unfollow_seller(p_seller uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  delete from public.follows where buyer_id = auth.uid() and seller_id = p_seller;
  return public.my_follows();
end $$;

-- Account → Sellers you follow → "Email me when they list something".
create function public.set_follow_emails(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  insert into private.follow_emails (buyer_id, emails_on) values (auth.uid(), coalesce(p_on, true))
  on conflict (buyer_id) do update set emails_on = excluded.emails_on;
  return public.my_follows();
end $$;

-- The "Stop these emails" link: works without signing in. The token is 64
-- random hex characters, one per buyer. p_on = true turns the emails back on.
create function public.follow_emails_by_link(p_token text, p_on boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_buyer uuid;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false);
  end if;
  update private.follow_emails set emails_on = coalesce(p_on, false)
   where stop_token = p_token
  returning buyer_id into v_buyer;
  return jsonb_build_object('ok', v_buyer is not null, 'emails', case when v_buyer is not null then coalesce(p_on, false) end);
end $$;

-- How many people follow me (a seller). Never who.
create function public.my_follower_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.follows f where f.seller_id = private.my_seller_id()
$$;

-- ---------------------------------------------------------------- email: a one-tap stop link
-- p_stop_url adds "Stop these emails" to the footer (and the plain-text copy).
-- Callers add the List-Unsubscribe headers themselves through p_headers.
drop function private.email_html(text, text[], text, text);
create function private.email_html(p_heading text, p_lines text[], p_button text default null, p_url text default null,
                                   p_stop_url text default null) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_body text := '';
  l text;
begin
  foreach l in array coalesce(p_lines, '{}'::text[]) loop
    if coalesce(l, '') <> '' then
      v_body := v_body || '<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#0f2a33">' || private.html(l) || '</p>';
    end if;
  end loop;
  return '<!doctype html><html><body style="margin:0;padding:0;background:#f4f7f6">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7f6;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #dbe4e5;border-radius:16px">'
    || '<tr><td style="padding:22px 26px 0;font-family:Barlow,Helvetica,Arial,sans-serif;font-size:22px;font-weight:700;color:#2e7a55">Local Root</td></tr>'
    || '<tr><td style="padding:14px 26px 8px;font-family:Barlow,Helvetica,Arial,sans-serif">'
    || '<h1 style="margin:0 0 14px;font-size:23px;line-height:1.25;color:#0f2a33">' || private.html(p_heading) || '</h1>'
    || v_body
    || case when p_button is not null and p_url is not null then
         '<p style="margin:20px 0 10px"><a href="' || private.html(p_url) || '" style="display:inline-block;background:#2e7a55;color:#ffffff;'
         || 'text-decoration:none;font-weight:700;font-size:16px;padding:12px 22px;border-radius:12px">' || private.html(p_button) || '</a></p>'
       else '' end
    || '</td></tr>'
    || '<tr><td style="padding:12px 26px 22px;font-family:Barlow,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#546f78">'
    || 'Local Root · Local food from New Brunswick fishers and farmers. Questions? Reply to this email.'
    || case when p_stop_url is not null then
         '<br><a href="' || private.html(p_stop_url) || '" style="color:#1f6f78;font-weight:700">Stop these emails</a> (one tap, no sign-in)'
       else '' end
    || '</td></tr></table></td></tr></table></body></html>';
end $$;

drop function private.send_email(text, text, text, text, text[], text, text, jsonb);
create function private.send_email(p_kind text, p_to text, p_subject text, p_heading text, p_lines text[],
                                   p_button text default null, p_url text default null, p_headers jsonb default null,
                                   p_stop_url text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
  v_from text;
  v_req bigint;
  v_text text;
  v_body jsonb;
  v_auth boolean := p_kind in ('signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email', 'reauthentication');
begin
  if coalesce(trim(p_to), '') = '' then
    return 'not_sent';
  end if;
  if p_to ilike '%@example.com' then
    -- Example accounts never get email. Account emails are still logged, so the hook can be checked.
    if v_auth then
      insert into private.email_log (kind, recipient, subject, status, detail) values (p_kind, p_to, p_subject, 'not_sent', 'Example account');
    end if;
    return 'not_sent';
  end if;

  delete from private.email_log where created_at < now() - interval '180 days';
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    insert into private.email_log (kind, recipient, subject, status, detail) values (p_kind, p_to, p_subject, 'not_sent', 'pg_net is off');
    return 'not_sent';
  end if;
  v_key := private.email_key();
  if v_key is null then
    insert into private.email_log (kind, recipient, subject, status, detail) values (p_kind, p_to, p_subject, 'not_sent', 'Email sender isn’t set up yet');
    return 'not_sent';
  end if;
  v_from := coalesce((select s.value #>> '{}' from private.settings s where s.key = 'email.from'), 'Local Root <onboarding@resend.dev>');

  v_text := p_heading || E'\n\n' || array_to_string(array_remove(p_lines, ''), E'\n\n')
         || case when p_url is not null then E'\n\n' || coalesce(p_button || ': ', '') || p_url else '' end
         || E'\n\n--\nLocal Root · Local food from New Brunswick fishers and farmers'
         || case when p_stop_url is not null then E'\nStop these emails: ' || p_stop_url else '' end;
  v_body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(p_to), 'subject', p_subject,
                               'html', private.email_html(p_heading, p_lines, p_button, p_url, p_stop_url), 'text', v_text);
  if p_headers is not null and p_headers <> '{}'::jsonb then
    v_body := v_body || jsonb_build_object('headers', p_headers);
  end if;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
    body := v_body
  ) into v_req;
  insert into private.email_log (kind, recipient, subject, status, request_id) values (p_kind, p_to, p_subject, 'sent', v_req);
  return 'sent';
exception when others then
  begin
    insert into private.email_log (kind, recipient, subject, status, detail) values (p_kind, p_to, p_subject, 'failed', left(sqlerrm, 300));
  exception when others then
    null;
  end;
  return 'failed';
end $$;

-- ---------------------------------------------------------------- the daily email
-- One email per buyer with the batches the sellers they follow listed since
-- the last one (at most a day back) that are still for sale. A batch counts
-- from when it went live: when it was added, or when the team approved it.
-- Returns how many buyers it emailed (or tried to: "not sent" counts, so a
-- buyer is never tried twice in a day).
create function private.send_follow_emails(p_now timestamptz default now()) returns integer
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
     order by fe.last_sent_at nulls first, fe.buyer_id
  loop
    exit when v_done >= v_cap;

    select coalesce(jsonb_agg(x order by x.seller, x.live_at), '[]'::jsonb) into v_news
      from (
        select s.id as seller_id, s.display_name as seller, b.id as batch_id, coalesce(b.reviewed_at, b.created_at) as live_at,
               lower(pr.short_name) || ', ' || trim_scale(b.qty_left)::text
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
                           || ' on Local Root, so we email you when they list something new, at most once a day. Pay the seller at pickup.');

    if v_sellers = 1 then
      v_subject := 'New from ' || (v_news -> 0 ->> 'seller') || ': '
                || (select string_agg(distinct split_part(e ->> 'line', ',', 1), ', ' order by split_part(e ->> 'line', ',', 1))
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
      v_url := v_site || '/shop?view=map&pin=' || (v_news -> 0 ->> 'seller_id') || '&focus=' || (v_news -> 0 ->> 'seller_id');
    else
      v_button := 'See what’s for sale';
      v_url := v_site || '/shop';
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

-- Runs every hour; sends only at follow.email_hour in Moncton, so the time
-- stays the same through daylight saving changes.
create function private.follow_email_job() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not private.cfg_bool('follow.emails', true)
     or extract(hour from now() at time zone 'America/Moncton') <> private.cfg_num('follow.email_hour', 16) then
    return 0;
  end if;
  return private.send_follow_emails(now());
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('local-root-follow-emails', '5 * * * *', 'select private.follow_email_job()');
  else
    raise notice 'pg_cron is not available here; call private.follow_email_job() every hour another way.';
  end if;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function private.follow_email_row(), private.keep_sample_follows(), private.restore_sample_follows(),
  private.email_html(text, text[], text, text, text), private.send_email(text, text, text, text, text[], text, text, jsonb, text),
  private.send_follow_emails(timestamptz), private.follow_email_job() from public;
revoke all on function public.my_follows(), public.follow_seller(uuid), public.unfollow_seller(uuid), public.set_follow_emails(boolean),
  public.follow_emails_by_link(text, boolean), public.my_follower_count() from public, anon, authenticated;
grant execute on function public.my_follows(), public.follow_seller(uuid), public.unfollow_seller(uuid), public.set_follow_emails(boolean),
  public.my_follower_count() to authenticated;
grant execute on function public.follow_emails_by_link(text, boolean) to anon, authenticated, service_role;
