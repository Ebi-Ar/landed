-- Error reports (Admin → Errors).
--
-- The live site sends a short report when a screen crashes, a script error goes
-- unhandled, or a server function answers with an error nobody expected. The
-- same problem on the same page is counted on one row, so one bug makes one
-- card in Admin. The team gets an email the first time a new problem shows up,
-- or when one marked fixed comes back (at most 5 emails a day).
--
-- Stored: the message, the technical details (stack), the page without ids or
-- codes, the browser name, phone or not, the site version, and the account if
-- the person was signed in. Never the network address or a location.

create table private.error_reports (
  id bigint generated always as identity primary key,
  fingerprint text not null unique,
  kind text not null check (kind in ('crash', 'error', 'promise', 'server')),
  message text not null,
  stack text,
  path text,
  release text,
  browser text,
  mobile boolean not null default false,
  user_id uuid references auth.users (id) on delete set null,
  hits integer not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  resolved_at timestamptz
);
create index on private.error_reports (last_seen desc);

-- "Safari on iPhone", "Chrome on Android"… from the browser's user agent.
create function private.browser_name(ua text) returns text
language sql immutable set search_path = '' as $$
  select nullif(concat_ws(' on ',
    case when ua ~* 'edg(e|a|ios)?/' then 'Edge'
         when ua ~* 'samsungbrowser' then 'Samsung Internet'
         when ua ~* '(fxios|firefox)/' then 'Firefox'
         when ua ~* '(crios|chrome)/' then 'Chrome'
         when ua ~* 'safari/' then 'Safari' end,
    case when ua ~* 'iphone' then 'iPhone'
         when ua ~* 'ipad' then 'iPad'
         when ua ~* 'android' then 'Android'
         when ua ~* 'mac os' then 'Mac'
         when ua ~* 'windows' then 'Windows'
         when ua ~* 'linux' then 'Linux' end), '')
$$;

create function public.report_error(p_kind text, p_message text, p_stack text default null,
                                    p_path text default null, p_release text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ua text := left(coalesce(v_headers ->> 'user-agent', ''), 400);
  v_ip text := trim(coalesce(v_headers ->> 'cf-connecting-ip', split_part(v_headers ->> 'x-forwarded-for', ',', 1), v_headers ->> 'x-real-ip', ''));
  v_day date := (now() at time zone 'America/Moncton')::date;
  v_kind text := lower(coalesce(p_kind, ''));
  v_msg text := left(trim(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g')), 500);
  v_stack text := nullif(left(coalesce(p_stack, ''), 2000), '');
  v_salt text;
  v_path text;
  v_print text;
  v_was_fixed boolean;
  v_id bigint;
  v_hits integer;
  v_browser text := private.browser_name(v_ua);
  t text;
begin
  if v_kind not in ('crash', 'error', 'promise', 'server') then
    v_kind := 'error';
  end if;
  if v_msg = '' or v_ua ~* '(bot|crawl|spider|slurp|headless|lighthouse)' then
    return;
  end if;
  -- Noise from browser extensions and the browser itself, not from Local Root.
  if v_msg ~* '(ResizeObserver loop|^Script error\.?$|extension://)' or coalesce(v_stack, '') ~* '(chrome|moz|safari(-web)?)-extension://' then
    return;
  end if;

  -- At most 30 reports an hour from one network and browser, 2,000 a day in all.
  -- The key uses the same daily salt as visit counts, so no address is kept.
  select s.salt into v_salt from private.visit_salts s where s.day = v_day;
  if v_salt is null then
    insert into private.visit_salts (day, salt)
    values (v_day, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
    on conflict (day) do nothing;
    select s.salt into v_salt from private.visit_salts s where s.day = v_day;
  end if;
  if not private.hit_rate('error:' || left(encode(sha256(convert_to(v_salt || '|' || v_ip || '|' || v_ua, 'UTF8')), 'hex'), 24), 30, interval '1 hour')
     or not private.hit_rate('error:all', 2000, interval '1 day') then
    return;
  end if;

  -- The page without queries, ids or label codes, like the visit counts.
  v_path := split_part(split_part(coalesce(p_path, ''), '?', 1), '#', 1);
  v_path := regexp_replace(v_path, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'gi');
  v_path := regexp_replace(v_path, '^/l/[^/]+', '/l/:code');
  v_path := nullif(left(v_path, 120), '');

  -- One row per problem: the same kind of error with the same message on the
  -- same page. Numbers and the version part of file names don't count.
  v_print := md5(v_kind || '|' || coalesce(v_path, '') || '|'
                 || regexp_replace(regexp_replace(v_msg, '-[A-Za-z0-9_]{8}\.(js|css)', '.\1', 'g'), '[0-9]+', '#', 'g'));

  select e.resolved_at is not null into v_was_fixed from private.error_reports e where e.fingerprint = v_print;
  if v_was_fixed is null and (select count(*) from private.error_reports e where e.resolved_at is null) >= 300 then
    return;  -- Admin → Errors is full of open problems; don't add more until some are fixed.
  end if;

  insert into private.error_reports as e (fingerprint, kind, message, stack, path, release, browser, mobile, user_id)
  values (v_print, v_kind, v_msg, v_stack, v_path, nullif(left(coalesce(p_release, ''), 40), ''),
          v_browser, v_ua ~* '(mobi|android|iphone|ipad)', auth.uid())
  on conflict (fingerprint) do update
     set hits = e.hits + 1,
         last_seen = now(),
         message = excluded.message,
         stack = coalesce(excluded.stack, e.stack),
         release = coalesce(excluded.release, e.release),
         browser = coalesce(excluded.browser, e.browser),
         mobile = excluded.mobile,
         user_id = coalesce(excluded.user_id, e.user_id),
         resolved_at = null
  returning e.id, e.hits into v_id, v_hits;

  if random() < 0.05 then
    delete from private.error_reports where last_seen < now() - interval '90 days';
  end if;

  -- Tell the team about a new problem, or one that came back after a fix.
  if (v_hits = 1 or v_was_fixed) and private.hit_rate('error:notes', 5, interval '1 day') then
    foreach t in array private.team_emails() loop
      perform private.send_email('error_note', t,
        case when v_hits = 1 then 'Local Root: a new error on the site' else 'Local Root: an error came back' end,
        case when v_hits = 1 then 'A new error on the site' else 'An error marked fixed happened again' end,
        array[v_msg,
              'Page: ' || coalesce(v_path, 'unknown') || coalesce(' · ' || v_browser, ''),
              'You get one email per new problem, at most 5 a day. Every report, with the technical details, is in Admin → Errors.'],
        'Open Admin → Errors', private.site_url() || '/admin?tab=errors');
    end loop;
  end if;
end $$;

-- Admin → Errors: open problems (or the ones marked fixed), newest first.
create function public.admin_errors(p_fixed boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'open', (select count(*) from private.error_reports where resolved_at is null),
    'fixed', (select count(*) from private.error_reports where resolved_at is not null),
    'list', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', e.id, 'kind', e.kind, 'message', e.message, 'stack', e.stack, 'path', e.path,
               'release', e.release, 'browser', e.browser, 'mobile', e.mobile, 'hits', e.hits,
               'first_seen', e.first_seen, 'last_seen', e.last_seen, 'resolved_at', e.resolved_at,
               'who', nullif(p.full_name, '')) order by e.last_seen desc), '[]'::jsonb)
        from (select * from private.error_reports x
               where (x.resolved_at is not null) = coalesce(p_fixed, false)
               order by x.last_seen desc limit 200) e
        left join public.profiles p on p.id = e.user_id));
end $$;

create function public.admin_set_error_fixed(p_id bigint, p_fixed boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update private.error_reports set resolved_at = case when coalesce(p_fixed, true) then now() end where id = p_id;
  if not found then
    raise exception 'That error report isn’t there any more.' using errcode = 'P0001';
  end if;
  perform private.log_admin('error_fixed', p_id::text, jsonb_build_object('fixed', coalesce(p_fixed, true)));
end $$;

revoke all on function private.browser_name(text) from public;
revoke all on function public.report_error(text, text, text, text, text), public.admin_errors(boolean),
  public.admin_set_error_fixed(bigint, boolean) from public, anon, authenticated;
grant execute on function public.report_error(text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.admin_errors(boolean), public.admin_set_error_fixed(bigint, boolean) to authenticated;
