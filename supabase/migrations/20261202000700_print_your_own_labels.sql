-- Sellers can print their own labels (decided 2026-12-02). Ordering a printed
-- roll from the team stays for now (request_label_roll, Admin → Issue roll).
--
-- * An approved seller makes labels from their profile: 1 to 5 pages, printed
--   at home or at a print shop on Letter or A4 sticker paper, in two sizes:
--   small (20 a page, about 5 × 5 cm, for jars, bags and cartons) or large
--   (6 a page, about 9 × 8.5 cm, for crates and boxes). Each set is a
--   label_rolls row with the note "Printed by the seller" and its print_size.
-- * A seller can hold at most labels.max_blank (300) blank labels, so codes
--   aren't stockpiled. Printing a set again doesn't make new codes.
-- * Admins still see every set and can still make one for a seller (the demo sheet).

alter table public.label_rolls add column print_size text check (print_size in ('small', 'large'));
comment on column public.label_rolls.print_size is 'How the seller printed this set: small (20 a page) or large (6 a page). Null for rolls the team issued (printed small).';

create function public.print_labels(p_sheets integer, p_size text default 'small') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_seller uuid := private.my_seller_id();
  v_print_size text := lower(trim(coalesce(p_size, 'small')));
  v_per_sheet integer;
  v_max integer := private.cfg_num('labels.max_blank', 300)::integer;
  v_blank integer;
  v_size integer;
  v_roll uuid;
  v_made integer := 0;
  v_tries integer := 0;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if v_seller is null or not private.seller_is_approved(v_seller) then
    raise exception 'Labels open once your seller account is approved' using errcode = '42501';
  end if;
  if v_print_size not in ('small', 'large') then
    raise exception 'Choose small or large labels' using errcode = 'P0001';
  end if;
  if p_sheets is null or p_sheets < 1 or p_sheets > 5 then
    raise exception 'Choose 1 to 5 pages' using errcode = 'P0001';
  end if;
  v_per_sheet := case v_print_size when 'large' then 6 else 20 end;
  v_size := p_sheets * v_per_sheet;

  -- One set at a time per seller, so two taps can't pass the limit together.
  perform 1 from public.sellers where id = v_seller for update;
  select count(*) into v_blank from public.labels where seller_id = v_seller and status = 'blank' and batch_id is null;
  if v_blank + v_size > v_max then
    raise exception 'You already have % blank labels, and you can have up to % at a time. Use those first, or print them again from your list.', v_blank, v_max
      using errcode = 'P0001';
  end if;
  if not private.hit_rate('print_labels:' || v_uid, private.cfg_num('rate.label_sets_per_day', 10)::integer, interval '1 day') then
    raise exception 'Too many label sets today. Try again tomorrow.' using errcode = 'P0001';
  end if;

  insert into public.label_rolls (seller_id, size, issued_by, note, print_size)
  values (v_seller, v_size, v_uid, 'Printed by the seller', v_print_size) returning id into v_roll;
  while v_made < v_size and v_tries < v_size * 5 loop
    v_tries := v_tries + 1;
    insert into public.labels (code, roll_id, seller_id) values (private.new_label_code(), v_roll, v_seller)
    on conflict (code) do nothing;
    if found then
      v_made := v_made + 1;
    end if;
  end loop;
  if v_made <> v_size then
    update public.label_rolls set size = v_made where id = v_roll;
  end if;
  return jsonb_build_object('roll_id', v_roll, 'size', v_made);
end $$;

revoke all on function public.print_labels(integer, text) from public, anon;
grant execute on function public.print_labels(integer, text) to authenticated;

insert into private.settings (key, value, note) values
  ('labels.max_blank',        '300', 'Most blank labels one seller can hold. Sellers print their own, so this stops codes being stockpiled.'),
  ('rate.label_sets_per_day', '10',  'Label sets a seller can make in a day.')
on conflict (key) do nothing;
