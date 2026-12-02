-- One email sender for everything Local Root sends: password resets and other
-- account emails (through the Supabase "Send Email" auth hook), order updates
-- for buyers and sellers, seller approvals, and notes to the team.
--
-- Mail goes out through Resend (resend.com) from the database with pg_net.
-- Switch it on in Admin → Email: paste the Resend API key (kept in Supabase
-- Vault, never shown again) and the sender address on your own domain, then
-- send yourself a test. Until then nothing is sent, every email is logged as
-- "not sent", and orders work as before. Example accounts (@example.com) never
-- get email. Every email is logged in private.email_log for the team.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  else
    raise notice 'pg_net is not available here; emails will be logged as not sent.';
  end if;
end $$;

insert into private.settings (key, value, note) values
  ('site.url', '"https://localroot.ca"', 'The public address of the site, used for links in emails.'),
  ('auth.url', '"https://mugmkobeeaoiukomolxa.supabase.co"', 'The Supabase project address, used for sign-in links in account emails.')
on conflict (key) do update set value = excluded.value, note = excluded.note;

create table private.email_log (
  id bigint generated always as identity primary key,
  kind text not null,
  recipient text not null,
  subject text not null,
  status text not null check (status in ('sent', 'not_sent', 'failed')),
  detail text,
  request_id bigint,
  created_at timestamptz not null default now()
);
create index on private.email_log (created_at desc);

-- ---------------------------------------------------------------- building blocks
create function private.html(t text) returns text
language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$$;

create function private.email_key() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into v using 'resend_api_key';
  return nullif(v, '');
exception when others then
  return null;
end $$;

create function private.site_url() returns text
language sql stable security definer set search_path = '' as $$
  select rtrim(coalesce((select s.value #>> '{}' from private.settings s where s.key = 'site.url'), 'https://localroot.ca'), '/')
$$;

-- A plain, branded email: heading, short paragraphs, one button.
create function private.email_html(p_heading text, p_lines text[], p_button text default null, p_url text default null) returns text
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
    || 'Local Root · Local food from New Brunswick fishers and farmers. You get this email because of your account on Local Root.'
    || '</td></tr></table></td></tr></table></body></html>';
end $$;

-- Send one email. Returns 'sent', 'not_sent' or 'failed'; never raises, so an
-- email problem can't block an order or a sign-in.
create function private.send_email(p_kind text, p_to text, p_subject text, p_heading text, p_lines text[],
                                   p_button text default null, p_url text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
  v_from text;
  v_req bigint;
  v_text text;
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
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', v_from, 'to', jsonb_build_array(p_to), 'subject', p_subject,
                               'html', private.email_html(p_heading, p_lines, p_button, p_url), 'text', v_text)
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

-- Every real admin's address, for notes to the team.
create function private.team_emails() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(u.email::text), '{}') from public.profiles p join auth.users u on u.id = p.id
   where p.is_admin and not p.is_sample and u.email is not null and u.email not ilike '%@example.com'
$$;

-- ---------------------------------------------------------------- orders: buyer and seller
create or replace function private.order_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_site text := private.site_url();
  v_buyer text;
  v_seller_email text;
  v_seller text;
  v_phone text;
  v_product text;
  v_unit text;
  v_what text;
  v_pickup text;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;
  select u.email into v_buyer from auth.users u where u.id = new.buyer_id;
  select s.display_name, case when l.show_phone then p.phone end, u.email
    into v_seller, v_phone, v_seller_email
    from public.sellers s
    join public.profiles p on p.id = s.profile_id
    left join auth.users u on u.id = s.profile_id
    left join public.seller_locations l on l.seller_id = s.id
   where s.id = new.seller_id;
  select pr.short_name, pr.unit into v_product, v_unit
    from public.batches b join public.products pr on pr.slug = b.product_id where b.id = new.batch_id;
  v_what := trim_scale(new.qty)::text || ' ' || coalesce(v_unit, '') || ' ' || lower(coalesce(v_product, ''))
         || ' · $' || to_char(new.total, 'FM999990.00') || ', paid at pickup';
  v_pickup := 'Pickup: ' || new.pickup_place || coalesce(' · ' || nullif(new.pickup_when, ''), '');

  -- The buyer, at every step.
  perform private.send_email('order_' || new.status::text, v_buyer,
    'Order #' || new.id || ': ' || case new.status
      when 'ordered' then 'sent to ' || v_seller
      when 'confirmed' then 'confirmed by ' || v_seller
      when 'ready' then 'ready for pickup'
      when 'picked_up' then 'picked up. Thanks!'
      when 'declined' then v_seller || ' can’t do this order' end,
    case new.status
      when 'ordered' then 'Your order is with ' || v_seller
      when 'confirmed' then v_seller || ' confirmed your order'
      when 'ready' then 'Your order is ready for pickup'
      when 'picked_up' then 'Enjoy your local food'
      when 'declined' then v_seller || ' can’t fill this order' end,
    array[
      case new.status
        when 'ordered' then 'You’ll get an email when they confirm it.'
        when 'confirmed' then 'We’ll email you again when it’s packed and ready.'
        when 'ready' then 'Show the order number when you pick it up, and pay the seller then.'
        when 'picked_up' then 'Scan the Local Root label any time to see where your food came from.'
        when 'declined' then 'Nothing was charged. Try another seller on the map.' end,
      v_what,
      v_pickup,
      coalesce('Call ' || v_seller || ': ' || v_phone, '')],
    'See your order', v_site || '/orders');

  -- The seller, when a new order comes in.
  if tg_op = 'INSERT' then
    perform private.send_email('order_new', v_seller_email,
      'New order #' || new.id || ': ' || trim_scale(new.qty)::text || ' ' || coalesce(v_unit, '') || ' ' || lower(coalesce(v_product, '')),
      new.buyer_name || ' ordered from you',
      array[v_what, v_pickup, 'Confirm it, or say you can’t do it, so they know what to expect.'],
      'Open your orders', v_site || '/sell/orders');
  end if;
  return new;
exception when others then
  raise warning 'Local Root order email not sent: %', sqlerrm;
  return new;
end $$;

-- ---------------------------------------------------------------- sellers: the team hears about applications, sellers about approval
create function private.seller_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_to text;
  t text;
begin
  if new.is_sample then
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

create trigger seller_email_on_insert after insert on public.sellers
  for each row execute function private.seller_email();
create trigger seller_email_on_status after update of status on public.sellers
  for each row execute function private.seller_email();

-- ---------------------------------------------------------------- contact form: a note to the team
create function private.contact_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t text;
begin
  foreach t in array private.team_emails() loop
    perform private.send_email('team_message', t, 'New message on Local Root from ' || new.name,
      new.name || ' sent a message (' || new.topic || ')',
      array[left(new.message, 1500), 'Reply to: ' || new.email],
      'Open messages', private.site_url() || '/admin');
  end loop;
  return new;
exception when others then
  raise warning 'Local Root contact email not sent: %', sqlerrm;
  return new;
end $$;

create trigger contact_email_on_insert after insert on public.contact_messages
  for each row execute function private.contact_email();

-- ---------------------------------------------------------------- account emails (Supabase auth hook)
-- Supabase calls this instead of sending its own email, once the hook is on
-- (supabase/config.toml → [auth.hook.send_email]). Links go to Supabase's
-- verify endpoint, which signs the person in and returns them to the site.
create function public.send_auth_email(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_type text := event -> 'email_data' ->> 'email_action_type';
  v_auth text := rtrim(coalesce((select s.value #>> '{}' from private.settings s where s.key = 'auth.url'), ''), '/');
  v_redirect text := coalesce(nullif(event -> 'email_data' ->> 'redirect_to', ''), private.site_url());
  v_email text := event -> 'user' ->> 'email';
  v_new text := event -> 'user' ->> 'new_email';
  v_status text;
  v_link text;
  v_code text;
begin
  if private.email_key() is null and coalesce(v_email, '') not ilike '%@example.com' then
    perform private.send_email(v_type, v_email, 'Local Root account email', 'Not sent', '{}');
    return jsonb_build_object('error', jsonb_build_object('http_code', 503,
      'message', 'Local Root can’t send email yet. Use the contact form and we’ll help you get into your account.'));
  end if;

  v_link := v_auth || '/auth/v1/verify?token=' || (event -> 'email_data' ->> 'token_hash')
         || '&type=' || v_type || '&redirect_to=' || replace(v_redirect, '&', '%26');
  v_code := event -> 'email_data' ->> 'token';

  if v_type = 'recovery' then
    v_status := private.send_email(v_type, v_email, 'Reset your Local Root password', 'Reset your password',
      array['Someone asked to reset the password for this Local Root account. If it was you, use the button below within an hour.',
            'If it wasn’t you, ignore this email. Your password stays the same.'],
      'Choose a new password', v_link);
  elsif v_type in ('signup', 'invite') then
    v_status := private.send_email(v_type, v_email, 'Confirm your email for Local Root', 'Confirm your email',
      array['Welcome to Local Root. Confirm this is your email address to finish setting up your account.'],
      'Confirm my email', v_link);
  elsif v_type = 'magiclink' then
    v_status := private.send_email(v_type, v_email, 'Your Local Root sign-in link', 'Sign in to Local Root',
      array['Use the button below to sign in. The link works once, for one hour.'], 'Sign in', v_link);
  elsif v_type = 'email_change' then
    -- Supabase's naming is reversed here: token_hash_new goes with the current
    -- address, token_hash with the new one.
    if coalesce(event -> 'email_data' ->> 'token_hash_new', '') <> '' then
      v_status := private.send_email(v_type, v_email, 'Confirm your new email for Local Root', 'Confirm the change of email',
        array['Someone asked to change this account’s email to ' || coalesce(v_new, 'a new address') || '. Confirm it if it was you.'],
        'Confirm the change', v_auth || '/auth/v1/verify?token=' || (event -> 'email_data' ->> 'token_hash_new')
          || '&type=email_change&redirect_to=' || replace(v_redirect, '&', '%26'));
    end if;
    v_status := private.send_email(v_type, coalesce(nullif(v_new, ''), v_email), 'Confirm your new email for Local Root', 'Confirm your new email',
      array['Confirm this address to use it for your Local Root account.'], 'Confirm my new email', v_link);
  else
    v_status := private.send_email(v_type, v_email, 'Your Local Root code', 'Your Local Root code',
      array['Your code is ' || coalesce(v_code, '') || '. It works for one hour.'], null, null);
  end if;

  if v_status = 'failed' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 500, 'message', 'The email couldn’t be sent. Try again in a minute.'));
  end if;
  return '{}'::jsonb;
end $$;

revoke all on function public.send_auth_email(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.send_auth_email(jsonb) to supabase_auth_admin;
  end if;
end $$;

-- ---------------------------------------------------------------- Admin → Email
create function public.admin_email_status() returns jsonb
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
    'recent', v_recent);
end $$;

-- Save the Resend key (into Vault) and/or the sender address. Blank leaves a value as it is.
create function public.admin_set_email_sender(p_key text default null, p_from text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := nullif(trim(coalesce(p_key, '')), '');
  v_from text := nullif(trim(coalesce(p_from, '')), '');
  v_id uuid;
begin
  perform private.require_admin();
  if v_key is not null then
    if v_key !~ '^re_[A-Za-z0-9_]{10,}$' then
      raise exception 'That doesn’t look like a Resend API key. It starts with re_.' using errcode = 'P0001';
    end if;
    execute 'select id from vault.secrets where name = $1 limit 1' into v_id using 'resend_api_key';
    if v_id is null then
      execute 'select vault.create_secret($1, $2, $3)' using v_key, 'resend_api_key', 'Resend API key for Local Root emails';
    else
      execute 'select vault.update_secret($1, $2)' using v_id, v_key;
    end if;
  end if;
  if v_from is not null then
    if v_from !~ '^([^<>@]+<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>|[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)$' then
      raise exception 'Write the sender like this: Local Root <hello@localroot.ca>' using errcode = 'P0001';
    end if;
    insert into private.settings (key, value, note) values ('email.from', to_jsonb(v_from), 'Sender for every Local Root email, on a domain verified in Resend.')
    on conflict (key) do update set value = excluded.value;
  end if;
  perform private.log_admin('email_sender_set', null, jsonb_build_object('key_changed', v_key is not null, 'from', v_from));
end $$;

create function public.admin_send_test_email() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_to text;
  v_status text;
begin
  perform private.require_admin();
  select u.email into v_to from auth.users u where u.id = auth.uid();
  v_status := private.send_email('test', v_to, 'Local Root test email', 'Email works',
    array['This is a test from Admin → Email. Order updates, seller approvals and password resets will come from this address.'],
    'Open Local Root', private.site_url());
  return jsonb_build_object('status', v_status, 'to', v_to);
end $$;

revoke all on function public.admin_email_status(), public.admin_set_email_sender(text, text), public.admin_send_test_email()
  from public, anon, authenticated;
grant execute on function public.admin_email_status(), public.admin_set_email_sender(text, text), public.admin_send_test_email()
  to authenticated;
revoke all on function private.html(text), private.email_key(), private.site_url(), private.email_html(text, text[], text, text),
  private.send_email(text, text, text, text, text[], text, text), private.team_emails(), private.seller_email(),
  private.contact_email() from public;
