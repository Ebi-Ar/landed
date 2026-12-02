-- Landed is now Local Root (localroot.ca), decided 2026-12-02.
--
-- * Label codes start with LR- (LR-8F3K2Q). LD- codes are retired: the
--   example world is rebuilt with LR- codes, and any other label still on an
--   LD- code moves to LR- with the same six characters (with its scans and
--   flags). An LD- code is no longer a valid label.
-- * Messages from the server say Local Root.
-- * The example world is rebuilt with LR- codes. Its printed demo sheet needs
--   reprinting from Admin → Label rolls.

-- The LR- only rule is added at the end, once no LD- code is left.
alter table public.labels drop constraint labels_code_check;

-- ---------------------------------------------------------------- label codes
create or replace function private.new_label_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTWXYZ23456789';
  b bytea := extensions.gen_random_bytes(6);
  s text := 'LR-';
begin
  for i in 0..5 loop
    s := s || substr(alphabet, (get_byte(b, i) % length(alphabet)) + 1, 1);
  end loop;
  return s;
end $$;

create or replace function private.sample_code(p_seed text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTWXYZ23456789';
  h bytea := decode(md5(p_seed), 'hex');
  s text := 'LR-';
begin
  for i in 0..5 loop
    s := s || substr(alphabet, (get_byte(h, i) % length(alphabet)) + 1, 1);
  end loop;
  return s;
end $$;

-- ---------------------------------------------------------------- messages that name the service
create or replace function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Local Root team can do this' using errcode = '42501';
  end if;
end $$;

create or replace function public.check_blank_label(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := private.normalize_code(p_code);
  v_seller uuid := private.my_seller_id();
  l public.labels%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if v_seller is null or not private.seller_is_approved(v_seller) then
    return jsonb_build_object('ok', false, 'error', 'not_approved',
      'message', 'Your seller account is waiting for approval. Only approved sellers can set up labels.');
  end if;
  if not private.hit_rate('label:' || v_seller, private.cfg_num('rate.label_checks_per_hour', 120)::integer, interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'message', 'Too many label checks in a short time. Try again in a few minutes.');
  end if;
  select * into l from public.labels where code = v_code;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'This label was never issued by Local Root. Check the code and try again.');
  end if;
  if l.seller_id <> v_seller then
    return jsonb_build_object('ok', false, 'error', 'other_seller', 'message', 'This label belongs to another seller.');
  end if;
  if l.status <> 'blank' or l.batch_id is not null then
    return jsonb_build_object('ok', false, 'error', 'in_use', 'message', 'This label is already in use.');
  end if;
  return jsonb_build_object('ok', true, 'code', v_code);
end $$;

create or replace function public.add_label_to_batch(p_code text, p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_seller uuid := private.my_seller_id();
  v_code text := private.normalize_code(p_code);
  l public.labels%rowtype;
  b public.batches%rowtype;
  n integer;
begin
  if v_seller is null or not private.seller_is_approved(v_seller) then
    raise exception 'Only approved sellers can set up labels' using errcode = '42501';
  end if;
  if not private.hit_rate('label:' || v_seller, private.cfg_num('rate.label_checks_per_hour', 120)::integer, interval '1 hour') then
    raise exception 'Too many label checks in a short time. Try again in a few minutes.' using errcode = 'P0001';
  end if;
  select * into b from public.batches where id = p_batch and seller_id = v_seller;
  if not found or b.status <> 'live' then
    raise exception 'Labels can only be added to your live batches' using errcode = 'P0001';
  end if;
  select * into l from public.labels where code = v_code for update;
  if not found then
    raise exception 'This label was never issued by Local Root' using errcode = 'P0001';
  elsif l.seller_id <> v_seller then
    raise exception 'This label belongs to another seller' using errcode = 'P0001';
  elsif l.status <> 'blank' or l.batch_id is not null then
    raise exception 'This label is already in use' using errcode = 'P0001';
  end if;
  update public.labels set batch_id = b.id, status = 'active', activated_at = now() where code = v_code;
  select count(*) into n from public.labels where batch_id = b.id;
  return jsonb_build_object('ok', true, 'code', v_code, 'labels_on_batch', n);
end $$;

create or replace function public.place_order(p_batch uuid, p_qty numeric, p_pickup text default 'pin') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  b public.batches%rowtype;
  loc public.seller_locations%rowtype;
  v_name text;
  v_place text;
  v_pickup text := coalesce(nullif(trim(p_pickup), ''), 'pin');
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

-- ---------------------------------------------------------------- rebuild the running example world with LR- codes
do $$
begin
  if exists (select 1 from public.sellers where is_sample) then
    perform private.load_sample_world();
  end if;
end $$;

-- ---------------------------------------------------------------- retire LD- codes
update public.scans set label_code = 'LR-' || substr(label_code, 4)
 where label_code in (select code from public.labels where code like 'LD-%');
update public.flags set label_code = 'LR-' || substr(label_code, 4)
 where label_code in (select code from public.labels where code like 'LD-%');
update public.labels set code = 'LR-' || substr(code, 4) where code like 'LD-%';

alter table public.labels add constraint labels_code_check check (code ~ '^LR-[A-Z0-9]{6}$');
