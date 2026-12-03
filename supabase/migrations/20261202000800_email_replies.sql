-- Replies to Local Root's email address (decided 2026-12-02). Email that people
-- send or reply to hello@localroot.ca lands in Admin → Messages, next to the
-- contact form, and the team answers from there. Every answer goes out from
-- the Local Root address, so nobody's own inbox is shown to buyers or sellers,
-- and the conversation stays in one place.
--
-- How mail gets here: Resend receives mail for localroot.ca (an MX record,
-- switched on in Resend → Domains → localroot.ca → Receiving) and calls a
-- webhook for each email: https://localroot.ca/api/inbound-email
-- (api/inbound-email.ts). That function reads the whole email back from Resend
-- with the saved API key, so a made-up webhook call can't add anything, then
-- hands it to receive_email() below.

-- ---------------------------------------------------------------- messages can come from email
alter table public.contact_messages
  add column source text not null default 'form' check (source in ('form', 'email')),
  add column subject text check (length(subject) <= 200),
  add column resend_id text unique,
  add column email_message_id text check (length(email_message_id) <= 500);
comment on column public.contact_messages.source is 'form: the Contact page. email: an email to Local Root''s address, received through Resend.';
comment on column public.contact_messages.resend_id is 'Resend''s id for a received email, so the same email is never saved twice.';
comment on column public.contact_messages.email_message_id is 'The email''s Message-ID, so an answer shows in the same conversation in the person''s mail app.';

create table public.contact_replies (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.contact_messages (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4000),
  status text not null check (status in ('sent', 'not_sent', 'failed')),
  sent_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.contact_replies (message_id, created_at);
alter table public.contact_replies enable row level security;
revoke all on public.contact_replies from public, anon, authenticated;
grant select on public.contact_replies to authenticated;
create policy contact_replies_select on public.contact_replies for select to authenticated using (private.is_admin());

-- ---------------------------------------------------------------- sending: extra headers, and a footer that invites replies
-- p_headers carries In-Reply-To and References for answers, so they thread.
drop function private.send_email(text, text, text, text, text[], text, text);
create function private.send_email(p_kind text, p_to text, p_subject text, p_heading text, p_lines text[],
                                   p_button text default null, p_url text default null, p_headers jsonb default null) returns text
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
         || E'\n\n--\nLocal Root · Local food from New Brunswick fishers and farmers';
  v_body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(p_to), 'subject', p_subject,
                               'html', private.email_html(p_heading, p_lines, p_button, p_url), 'text', v_text);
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
revoke all on function private.send_email(text, text, text, text, text[], text, text, jsonb) from public;

create or replace function private.email_html(p_heading text, p_lines text[], p_button text default null, p_url text default null) returns text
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
    || '</td></tr></table></td></tr></table></body></html>';
end $$;

-- ---------------------------------------------------------------- the team hears about every new message
create or replace function private.contact_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_team text[] := private.team_emails();
  t text;
begin
  -- A team member's own email to the Local Root address (say, a reply to one of
  -- these notes) is saved, but nobody is told about it, so notes can't loop.
  if exists (select 1 from unnest(v_team) x where lower(x) = lower(new.email)) then
    return new;
  end if;
  foreach t in array v_team loop
    if new.source = 'email' then
      perform private.send_email('team_message', t, 'Email from ' || new.name || coalesce(': ' || new.subject, ''),
        new.name || ' emailed Local Root',
        array[coalesce('Subject: ' || new.subject, ''), left(new.message, 1500), 'From: ' || new.email,
              'Answer it in Admin → Messages, so your answer comes from the Local Root address.'],
        'Open messages', private.site_url() || '/admin?tab=messages');
    else
      perform private.send_email('team_message', t, 'New message on Local Root from ' || new.name,
        new.name || ' sent a message (' || new.topic || ')',
        array[left(new.message, 1500), 'From: ' || new.email,
              'Answer it in Admin → Messages, so your answer comes from the Local Root address.'],
        'Open messages', private.site_url() || '/admin?tab=messages');
    end if;
  end loop;
  return new;
exception when others then
  raise warning 'Local Root contact email not sent: %', sqlerrm;
  return new;
end $$;

-- ---------------------------------------------------------------- receiving (called by api/inbound-email.ts with the service key)
-- The Resend key, for reading received emails back from Resend.
create function public.inbound_email_key() returns text
language sql stable security definer set search_path = '' as $$
  select private.email_key()
$$;

-- Save one received email as a message. p_email: id (Resend's), from_email,
-- from_name, subject, text (quoted earlier messages already cut off),
-- message_id, headers (a few, lowercase names) and authentication (spf, dkim,
-- dmarc). Returns {status: saved | duplicate | ignored, reason}.
create function public.receive_email(p_email jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_email ->> 'id';
  v_addr text := lower(trim(coalesce(p_email ->> 'from_email', '')));
  v_name text := left(nullif(trim(coalesce(p_email ->> 'from_name', '')), ''), 120);
  v_subject text := left(nullif(trim(coalesce(p_email ->> 'subject', '')), ''), 200);
  v_text text := trim(coalesce(p_email ->> 'text', ''));
  v_headers jsonb := coalesce(p_email -> 'headers', '{}'::jsonb);
  v_local text;
  v_row bigint;
begin
  if v_id is null or v_id !~ '^[0-9A-Za-z-]{8,64}$' then
    return jsonb_build_object('status', 'ignored', 'reason', 'no id');
  end if;
  if exists (select 1 from public.contact_messages where resend_id = v_id) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  if v_addr !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' or length(v_addr) > 254 then
    return jsonb_build_object('status', 'ignored', 'reason', 'no sender');
  end if;
  v_local := split_part(v_addr, '@', 1);
  -- Mail from our own address, bounce notices and automatic replies (out of
  -- office, mailing lists) aren't messages from people.
  if split_part(v_addr, '@', 2) = 'localroot.ca'
     or v_local in ('mailer-daemon', 'postmaster', 'noreply', 'no-reply', 'donotreply', 'do-not-reply') then
    return jsonb_build_object('status', 'ignored', 'reason', 'automatic sender');
  end if;
  if lower(coalesce(v_headers ->> 'auto-submitted', 'no')) <> 'no'
     or lower(coalesce(v_headers ->> 'precedence', '')) in ('bulk', 'junk', 'list', 'auto_reply')
     or v_headers ? 'x-autoreply' or v_headers ? 'x-autorespond' or v_headers ? 'list-id' then
    return jsonb_build_object('status', 'ignored', 'reason', 'automatic reply');
  end if;
  -- The sender's domain says this email didn't come from them.
  if lower(coalesce(p_email -> 'authentication' ->> 'dmarc', '')) = 'fail' then
    return jsonb_build_object('status', 'ignored', 'reason', 'failed sender check');
  end if;
  if not private.hit_rate('inbound:' || v_addr, 10, interval '1 hour')
     or not private.hit_rate('inbound:all', 300, interval '1 hour') then
    return jsonb_build_object('status', 'ignored', 'reason', 'too many');
  end if;

  insert into public.contact_messages (name, email, topic, message, profile_id, source, subject, resend_id, email_message_id)
  values (coalesce(v_name, left(v_local, 120)), v_addr, 'other',
          left(coalesce(nullif(v_text, ''), '(This email had no text.)'), 4000),
          (select u.id from auth.users u where lower(u.email) = v_addr limit 1),
          'email', v_subject, v_id, left(nullif(trim(coalesce(p_email ->> 'message_id', '')), ''), 500))
  returning id into v_row;

  insert into private.settings (key, value, note) values ('email.inbound_last', to_jsonb(now()), 'When the last email to Local Root was received.')
  on conflict (key) do update set value = excluded.value;
  delete from private.settings where key = 'email.inbound_problem';
  return jsonb_build_object('status', 'saved', 'id', v_row);
end $$;

-- Something stopped an email from being read back from Resend (most often a
-- key with "Sending access" only). Shown in Admin → Email until the next email
-- arrives fine.
create function public.note_inbound_problem(p_detail text) returns void
language sql security definer set search_path = '' as $$
  insert into private.settings (key, value, note)
  values ('email.inbound_problem', jsonb_build_object('at', now(), 'detail', left(coalesce(p_detail, ''), 300)),
          'Why the last received email couldn’t be read from Resend.')
  on conflict (key) do update set value = excluded.value;
$$;

revoke all on function public.inbound_email_key(), public.receive_email(jsonb), public.note_inbound_problem(text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.inbound_email_key(), public.receive_email(jsonb), public.note_inbound_problem(text) to service_role;
  end if;
end $$;

-- ---------------------------------------------------------------- answering from Admin → Messages
create function public.admin_reply_contact(p_id bigint, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.contact_messages;
  v_body text := trim(coalesce(p_body, ''));
  v_me text;
  v_subject text;
  v_lines text[];
  v_headers jsonb;
  v_status text;
begin
  perform private.require_admin();
  select * into m from public.contact_messages where id = p_id;
  if not found then
    raise exception 'That message isn’t there any more' using errcode = 'P0001';
  end if;
  if length(v_body) < 1 or length(v_body) > 4000 then
    raise exception 'Write an answer first (up to 4,000 characters).' using errcode = 'P0001';
  end if;
  if not private.hit_rate('reply:' || auth.uid(), 60, interval '1 hour') then
    raise exception 'Too many answers in an hour. Try again later.' using errcode = 'P0001';
  end if;

  select nullif(split_part(trim(p.full_name), ' ', 1), '') into v_me from public.profiles p where p.id = auth.uid() and not p.is_sample;
  v_subject := case when m.subject is null then 'Re: your message to Local Root'
                    when m.subject ~* '^\s*re:' then m.subject
                    else left('Re: ' || m.subject, 200) end;
  v_lines := regexp_split_to_array(v_body, '\s*\n\s*')
          || array[coalesce(v_me || ' at Local Root', 'The Local Root team'),
                   'You wrote: “' || left(m.message, 600) || case when length(m.message) > 600 then '…' else '' end || '”'];
  if m.email_message_id is not null then
    v_headers := jsonb_build_object('In-Reply-To', m.email_message_id, 'References', m.email_message_id);
  end if;

  v_status := private.send_email('team_reply', m.email, v_subject, 'A reply from Local Root', v_lines, null, null, v_headers);
  insert into public.contact_replies (message_id, body, status, sent_by) values (m.id, v_body, v_status, auth.uid());
  if v_status = 'sent' then
    update public.contact_messages set handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, auth.uid()) where id = m.id;
  end if;
  perform private.log_admin('contact_reply', m.id::text, jsonb_build_object('status', v_status));
  return jsonb_build_object('status', v_status, 'to', m.email);
end $$;

revoke all on function public.admin_reply_contact(bigint, text) from public, anon, authenticated;
grant execute on function public.admin_reply_contact(bigint, text) to authenticated;

-- ---------------------------------------------------------------- Admin → Email shows whether replies arrive
create or replace function public.admin_email_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := private.email_key();
  v_recent jsonb;
  v_net boolean := exists (select 1 from pg_extension where extname = 'pg_net');
begin
  perform private.require_admin();
  if v_net then
    execute $q$
      select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
        select e.id, e.kind, e.recipient, e.subject, e.status, e.detail, e.created_at,
               r.status_code, left(coalesce(r.error_msg, case when r.status_code >= 300 then r.content::text end), 300) as reply
          from private.email_log e
          left join net._http_response r on r.id = e.request_id
         order by e.created_at desc limit 30) x $q$ into v_recent;
  else
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v_recent
      from (select e.id, e.kind, e.recipient, e.subject, e.status, e.detail, e.created_at, null::int as status_code, null::text as reply
              from private.email_log e order by e.created_at desc limit 30) x;
  end if;
  return jsonb_build_object(
    'pg_net', v_net,
    'key_set', v_key is not null,
    'key_hint', case when v_key is not null then '…' || right(v_key, 4) end,
    'from', (select s.value #>> '{}' from private.settings s where s.key = 'email.from'),
    'site_url', private.site_url(),
    'inbound_last', (select s.value #>> '{}' from private.settings s where s.key = 'email.inbound_last'),
    'inbound_problem', (select s.value from private.settings s where s.key = 'email.inbound_problem'),
    'emails_received', (select count(*) from public.contact_messages where source = 'email'),
    'recent', v_recent);
end $$;
