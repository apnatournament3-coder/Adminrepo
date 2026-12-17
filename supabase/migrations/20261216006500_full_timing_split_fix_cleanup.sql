-- ============================================================
-- Full fix: separate organiser/user timings, custom splits,
-- private passwords, verification flow, cleanup tools
-- ============================================================

-- 1. Separate timing settings for organiser-created vs user-created tournaments
alter table public.app_settings
  add column if not exists org_join_close_minutes integer default 5,
  add column if not exists user_join_close_minutes integer default 5,
  add column if not exists org_room_reveal_minutes integer default 5,
  add column if not exists user_room_reveal_minutes integer default 5,
  add column if not exists org_room_add_grace_minutes integer default 15,
  add column if not exists user_room_add_grace_minutes integer default 15,
  add column if not exists org_result_deadline_hours integer default 6,
  add column if not exists user_result_deadline_hours integer default 6,
  add column if not exists org_start_open_minutes integer default 10,
  add column if not exists user_start_open_minutes integer default 10,
  add column if not exists org_start_grace_minutes integer default 5,
  add column if not exists user_start_grace_minutes integer default 5,
  add column if not exists org_verify_extra_hours integer default 1,
  add column if not exists user_verify_extra_hours integer default 1,
  add column if not exists prize_hold_hours integer default 24,
  add column if not exists report_window_hours integer default 10;

-- Backfill new per-type columns from existing shared timing values once
update public.app_settings set
  org_join_close_minutes = coalesce(org_join_close_minutes, join_close_minutes_before_start, 5),
  user_join_close_minutes = coalesce(user_join_close_minutes, join_close_minutes_before_start, 5),
  org_room_reveal_minutes = coalesce(org_room_reveal_minutes, room_reveal_minutes_before_start, 5),
  user_room_reveal_minutes = coalesce(user_room_reveal_minutes, room_reveal_minutes_before_start, 5),
  org_room_add_grace_minutes = coalesce(org_room_add_grace_minutes, room_add_grace_minutes_after_start, 15),
  user_room_add_grace_minutes = coalesce(user_room_add_grace_minutes, room_add_grace_minutes_after_start, 15),
  org_result_deadline_hours = coalesce(org_result_deadline_hours, result_deadline_hours, 6),
  user_result_deadline_hours = coalesce(user_result_deadline_hours, result_deadline_hours, 6),
  org_start_open_minutes = coalesce(org_start_open_minutes, 10),
  user_start_open_minutes = coalesce(user_start_open_minutes, 10),
  org_start_grace_minutes = coalesce(org_start_grace_minutes, 5),
  user_start_grace_minutes = coalesce(user_start_grace_minutes, 5),
  org_verify_extra_hours = coalesce(org_verify_extra_hours, 1),
  user_verify_extra_hours = coalesce(user_verify_extra_hours, 1),
  prize_hold_hours = coalesce(prize_hold_hours, 24),
  report_window_hours = coalesce(report_window_hours, 10)
where id = 1;

-- 2. Track whether tournament was created by a paid user creator
alter table public.tournaments add column if not exists is_user_created boolean not null default false;

update public.tournaments t
set is_user_created = not coalesce(p.can_organise, false)
from public.profiles p
where p.id = t.organiser_id
  and t.is_user_created = false
  and not coalesce(p.can_organise, false);

-- 3. Admin update settings with separate split/timing fields
create or replace function public.admin_update_settings(p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s public.app_settings;
  v_total integer;
begin
  perform public.assert_admin();
  select * into v_s from public.app_settings where id = 1;

  update public.app_settings set
    upi_id = coalesce(nullif(trim(p_patch->>'upi_id'), ''), upi_id),
    upi_name = coalesce(nullif(trim(p_patch->>'upi_name'), ''), upi_name),
    upi_qr_url = case when p_patch ? 'upi_qr_url' then nullif(p_patch->>'upi_qr_url','') else upi_qr_url end,
    winner_share = case when p_patch ? 'winner_share' then (p_patch->>'winner_share')::int else winner_share end,
    organiser_share = case when p_patch ? 'organiser_share' then (p_patch->>'organiser_share')::int else organiser_share end,
    checker_share = case when p_patch ? 'checker_share' then (p_patch->>'checker_share')::int else checker_share end,
    admin_share = case when p_patch ? 'admin_share' then (p_patch->>'admin_share')::int else admin_share end,
    min_deposit = case when p_patch ? 'min_deposit' then (p_patch->>'min_deposit')::numeric else min_deposit end,
    min_withdrawal = case when p_patch ? 'min_withdrawal' then (p_patch->>'min_withdrawal')::numeric else min_withdrawal end,
    razorpay_enabled = case when p_patch ? 'razorpay_enabled' then (p_patch->>'razorpay_enabled')::boolean else razorpay_enabled end,
    razorpay_key_id = case when p_patch ? 'razorpay_key_id' then nullif(p_patch->>'razorpay_key_id','') else razorpay_key_id end,
    stripe_enabled = case when p_patch ? 'stripe_enabled' then (p_patch->>'stripe_enabled')::boolean else stripe_enabled end,
    stripe_pk = case when p_patch ? 'stripe_pk' then nullif(p_patch->>'stripe_pk','') else stripe_pk end,
    privacy_policy = case when p_patch ? 'privacy_policy' then p_patch->>'privacy_policy' else privacy_policy end,
    terms = case when p_patch ? 'terms' then p_patch->>'terms' else terms end,
    support_email = case when p_patch ? 'support_email' then nullif(p_patch->>'support_email','') else support_email end,
    announcement = case when p_patch ? 'announcement' then nullif(p_patch->>'announcement','') else announcement end,
    app_version = case when p_patch ? 'app_version' then coalesce(nullif(p_patch->>'app_version',''), app_version) else app_version end,
    min_app_version = case when p_patch ? 'min_app_version' then coalesce(nullif(p_patch->>'min_app_version',''), min_app_version) else min_app_version end,
    update_url = case when p_patch ? 'update_url' then nullif(trim(p_patch->>'update_url'), '') else update_url end,
    force_update = case when p_patch ? 'force_update' then (p_patch->>'force_update')::boolean else force_update end,
    auto_notify = case when p_patch ? 'auto_notify' then (p_patch->>'auto_notify')::boolean else auto_notify end,
    logo_tap_admin = case when p_patch ? 'logo_tap_admin' then (p_patch->>'logo_tap_admin')::boolean else logo_tap_admin end,
    maintenance_message = case when p_patch ? 'maintenance_message' then nullif(p_patch->>'maintenance_message','') else maintenance_message end,
    enable_user_tournament_create = case when p_patch ? 'enable_user_tournament_create' then (p_patch->>'enable_user_tournament_create')::boolean else enable_user_tournament_create end,
    user_tournament_create_fee = case when p_patch ? 'user_tournament_create_fee' then (p_patch->>'user_tournament_create_fee')::numeric else user_tournament_create_fee end,
    tournament_promotion_fee = case when p_patch ? 'tournament_promotion_fee' then (p_patch->>'tournament_promotion_fee')::numeric else tournament_promotion_fee end,
    tournament_promotion_minutes = case when p_patch ? 'tournament_promotion_minutes' then (p_patch->>'tournament_promotion_minutes')::int else tournament_promotion_minutes end,
    promo_show_always = case when p_patch ? 'promo_show_always' then (p_patch->>'promo_show_always')::boolean else promo_show_always end,
    allow_private_tournaments = case when p_patch ? 'allow_private_tournaments' then (p_patch->>'allow_private_tournaments')::boolean else allow_private_tournaments end,
    allow_custom_splits_user_tournaments = case when p_patch ? 'allow_custom_splits_user_tournaments' then (p_patch->>'allow_custom_splits_user_tournaments')::boolean else allow_custom_splits_user_tournaments end,
    user_tournaments_admin_verify_no_checker = case when p_patch ? 'user_tournaments_admin_verify_no_checker' then (p_patch->>'user_tournaments_admin_verify_no_checker')::boolean else user_tournaments_admin_verify_no_checker end,
    user_tournament_winner_share = case when p_patch ? 'user_tournament_winner_share' then (p_patch->>'user_tournament_winner_share')::int else user_tournament_winner_share end,
    org_min_start_lead_minutes = case when p_patch ? 'org_min_start_lead_minutes' then (p_patch->>'org_min_start_lead_minutes')::int else org_min_start_lead_minutes end,
    user_min_start_lead_minutes = case when p_patch ? 'user_min_start_lead_minutes' then (p_patch->>'user_min_start_lead_minutes')::int else user_min_start_lead_minutes end,
    join_close_minutes_before_start = case when p_patch ? 'join_close_minutes_before_start' then (p_patch->>'join_close_minutes_before_start')::int else join_close_minutes_before_start end,
    room_reveal_minutes_before_start = case when p_patch ? 'room_reveal_minutes_before_start' then (p_patch->>'room_reveal_minutes_before_start')::int else room_reveal_minutes_before_start end,
    room_add_grace_minutes_after_start = case when p_patch ? 'room_add_grace_minutes_after_start' then (p_patch->>'room_add_grace_minutes_after_start')::int else room_add_grace_minutes_after_start end,
    result_deadline_hours = case when p_patch ? 'result_deadline_hours' then (p_patch->>'result_deadline_hours')::int else result_deadline_hours end,
    org_join_close_minutes = case when p_patch ? 'org_join_close_minutes' then (p_patch->>'org_join_close_minutes')::int else org_join_close_minutes end,
    user_join_close_minutes = case when p_patch ? 'user_join_close_minutes' then (p_patch->>'user_join_close_minutes')::int else user_join_close_minutes end,
    org_room_reveal_minutes = case when p_patch ? 'org_room_reveal_minutes' then (p_patch->>'org_room_reveal_minutes')::int else org_room_reveal_minutes end,
    user_room_reveal_minutes = case when p_patch ? 'user_room_reveal_minutes' then (p_patch->>'user_room_reveal_minutes')::int else user_room_reveal_minutes end,
    org_room_add_grace_minutes = case when p_patch ? 'org_room_add_grace_minutes' then (p_patch->>'org_room_add_grace_minutes')::int else org_room_add_grace_minutes end,
    user_room_add_grace_minutes = case when p_patch ? 'user_room_add_grace_minutes' then (p_patch->>'user_room_add_grace_minutes')::int else user_room_add_grace_minutes end,
    org_result_deadline_hours = case when p_patch ? 'org_result_deadline_hours' then (p_patch->>'org_result_deadline_hours')::int else org_result_deadline_hours end,
    user_result_deadline_hours = case when p_patch ? 'user_result_deadline_hours' then (p_patch->>'user_result_deadline_hours')::int else user_result_deadline_hours end,
    org_start_open_minutes = case when p_patch ? 'org_start_open_minutes' then (p_patch->>'org_start_open_minutes')::int else org_start_open_minutes end,
    user_start_open_minutes = case when p_patch ? 'user_start_open_minutes' then (p_patch->>'user_start_open_minutes')::int else user_start_open_minutes end,
    org_start_grace_minutes = case when p_patch ? 'org_start_grace_minutes' then (p_patch->>'org_start_grace_minutes')::int else org_start_grace_minutes end,
    user_start_grace_minutes = case when p_patch ? 'user_start_grace_minutes' then (p_patch->>'user_start_grace_minutes')::int else user_start_grace_minutes end,
    org_verify_extra_hours = case when p_patch ? 'org_verify_extra_hours' then (p_patch->>'org_verify_extra_hours')::int else org_verify_extra_hours end,
    user_verify_extra_hours = case when p_patch ? 'user_verify_extra_hours' then (p_patch->>'user_verify_extra_hours')::int else user_verify_extra_hours end,
    prize_hold_hours = case when p_patch ? 'prize_hold_hours' then (p_patch->>'prize_hold_hours')::int else prize_hold_hours end,
    report_window_hours = case when p_patch ? 'report_window_hours' then (p_patch->>'report_window_hours')::int else report_window_hours end
  where id = 1;

  select * into v_s from public.app_settings where id = 1;
  if v_s.user_tournament_create_fee < 0 then raise exception 'User tournament create fee cannot be negative.'; end if;
  if v_s.tournament_promotion_fee <= 0 then raise exception 'Promotion fee must be greater than 0.'; end if;
  if v_s.tournament_promotion_minutes <= 0 or v_s.tournament_promotion_minutes > 1440 then raise exception 'Promotion minutes must be between 1 and 1440.'; end if;
  if v_s.user_tournament_winner_share < 50 or v_s.user_tournament_winner_share > 100 then raise exception 'User tournament winner share must be between 50 and 100.'; end if;
  if v_s.winner_share < 0 or v_s.organiser_share < 0 or v_s.checker_share < 0 or v_s.admin_share < 0
     or v_s.winner_share > 100 or v_s.organiser_share > 100 or v_s.checker_share > 100 or v_s.admin_share > 100 then
    raise exception 'Each prize share must be between 0 and 100.';
  end if;
  v_total := v_s.winner_share + v_s.organiser_share + v_s.checker_share + v_s.admin_share;
  if v_total <> 100 then raise exception 'Prize shares must add up to 100%% (currently %).', v_total; end if;
  if v_s.min_deposit < 1 then raise exception 'Minimum deposit must be at least ₹1.'; end if;
  if v_s.min_withdrawal < 1 then raise exception 'Minimum withdrawal must be at least ₹1.'; end if;
  if v_s.upi_id !~ '^[A-Za-z0-9._\-]{2,}@[A-Za-z]{2,}$' then raise exception 'Enter a valid UPI ID.'; end if;
  if v_s.org_min_start_lead_minutes < 1 or v_s.user_min_start_lead_minutes < 1 then raise exception 'Minimum start lead must be at least 1 minute.'; end if;
  if v_s.org_min_start_lead_minutes > 43200 or v_s.user_min_start_lead_minutes > 43200 then raise exception 'Minimum start lead cannot exceed 30 days.'; end if;
  if v_s.org_join_close_minutes < 0 or v_s.user_join_close_minutes < 0 then raise exception 'Join close minutes cannot be negative.'; end if;
  if v_s.org_join_close_minutes > 43200 or v_s.user_join_close_minutes > 43200 then raise exception 'Join close minutes cannot exceed 30 days.'; end if;
  if v_s.org_room_reveal_minutes < 0 or v_s.user_room_reveal_minutes < 0 then raise exception 'Room reveal minutes cannot be negative.'; end if;
  if v_s.org_room_reveal_minutes > 43200 or v_s.user_room_reveal_minutes > 43200 then raise exception 'Room reveal minutes cannot exceed 30 days.'; end if;
  if v_s.org_room_add_grace_minutes < 0 or v_s.user_room_add_grace_minutes < 0 then raise exception 'Room add grace minutes cannot be negative.'; end if;
  if v_s.org_room_add_grace_minutes > 43200 or v_s.user_room_add_grace_minutes > 43200 then raise exception 'Room add grace minutes cannot exceed 30 days.'; end if;
  if v_s.org_result_deadline_hours < 1 or v_s.user_result_deadline_hours < 1 then raise exception 'Result deadline must be at least 1 hour.'; end if;
  if v_s.org_result_deadline_hours > 720 or v_s.user_result_deadline_hours > 720 then raise exception 'Result deadline cannot exceed 30 days.'; end if;
  if v_s.org_start_open_minutes < 0 or v_s.user_start_open_minutes < 0 then raise exception 'Start open minutes cannot be negative.'; end if;
  if v_s.org_start_open_minutes > 1440 or v_s.user_start_open_minutes > 1440 then raise exception 'Start open minutes cannot exceed 24 hours.'; end if;
  if v_s.org_start_grace_minutes < 0 or v_s.user_start_grace_minutes < 0 then raise exception 'Start grace minutes cannot be negative.'; end if;
  if v_s.org_start_grace_minutes > 1440 or v_s.user_start_grace_minutes > 1440 then raise exception 'Start grace minutes cannot exceed 24 hours.'; end if;
  if v_s.org_verify_extra_hours < 0 or v_s.user_verify_extra_hours < 0 then raise exception 'Verification extra time cannot be negative.'; end if;
  if v_s.org_verify_extra_hours > 720 or v_s.user_verify_extra_hours > 720 then raise exception 'Verification extra time cannot exceed 30 days.'; end if;
  if v_s.prize_hold_hours < 0 then raise exception 'Prize hold hours cannot be negative.'; end if;
  if v_s.prize_hold_hours > 720 then raise exception 'Prize hold hours cannot exceed 30 days.'; end if;
  if v_s.report_window_hours < 1 then raise exception 'Report window must be at least 1 hour.'; end if;
  if v_s.report_window_hours > 720 then raise exception 'Report window cannot exceed 30 days.'; end if;
  if v_s.user_tournament_create_fee > 100000 then raise exception 'User tournament creation fee is too high.'; end if;

  perform public.write_audit('settings_updated', 'settings', '1', p_patch);
end;
$$;

-- 4. Remove stale overload of create_tournament
drop function if exists public.create_tournament(uuid,text,text,text,integer,numeric,timestamptz,text,text,text,text,numeric,numeric,numeric,numeric);

create or replace function public.create_tournament(
  p_game uuid,
  p_title text,
  p_mode text,
  p_team_type text,
  p_total_slots integer,
  p_entry_fee numeric,
  p_start_time timestamptz,
  p_banner text default null,
  p_rules text default '',
  p_custom_rules text default null,
  p_join_password text default null,
  p_split_winner numeric default null,
  p_split_organiser numeric default null,
  p_split_checker numeric default null,
  p_split_admin numeric default null,
  p_is_private boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games;
  v_id uuid := gen_random_uuid();
  v_settings public.app_settings;
  v_profile public.profiles;
  v_has_splits boolean;
  v_fee numeric(12,2);
  v_join_code text;
  v_min_lead int;
  v_is_user boolean;
  v_split_w numeric;
  v_split_o numeric;
  v_split_c numeric;
  v_split_a numeric;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'New tournaments are paused for maintenance.'; end if;

  select * into v_profile from public.profiles where id = v_user;
  v_is_user := not coalesce(v_profile.can_organise, false);

  if v_is_user then
    if not (coalesce(v_settings.enable_user_tournament_create, false) or coalesce(v_profile.can_create_user_tournaments, false)) then
      raise exception 'Creating tournaments is currently disabled for your account.';
    end if;
  end if;

  if coalesce(p_is_private, false) and not coalesce(v_settings.allow_private_tournaments, true) then
    raise exception 'Creating private tournaments is currently disabled by admin.';
  end if;

  select * into v_game from public.games where id = p_game and is_active;
  if not found then raise exception 'Choose a valid game.'; end if;
  if p_mode is null or not (p_mode = any(v_game.modes)) then raise exception 'Choose a valid mode for this game.'; end if;
  if p_team_type is null or not (p_team_type = any(v_game.team_types)) then raise exception 'Choose a valid team type.'; end if;

  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'Tournament name is too short.'; end if;
  if char_length(p_title) > 90 then raise exception 'Tournament name is too long.'; end if;
  if p_total_slots is null or p_total_slots < 2 or p_total_slots > 200 then raise exception 'Slots must be between 2 and 200.'; end if;
  if p_entry_fee is null or p_entry_fee < 0 or p_entry_fee > 10000 then raise exception 'Entry fee must be between 0 and 10,000.'; end if;

  v_min_lead := case when v_is_user then coalesce(v_settings.user_min_start_lead_minutes, 10) else coalesce(v_settings.org_min_start_lead_minutes, 10) end;
  if p_start_time is null or p_start_time < now() + make_interval(mins => v_min_lead) then
    raise exception 'Start time must be at least % minutes from now.', v_min_lead;
  end if;
  if p_start_time > now() + interval '30 days' then raise exception 'Start time is too far away.'; end if;
  if p_rules is null or char_length(p_rules) > 20000 then raise exception 'Rules are too long (max 20,000 characters).'; end if;
  if p_custom_rules is not null and char_length(p_custom_rules) > 20000 then raise exception 'Custom rules are too long.'; end if;
  if p_banner is not null and p_banner !~* '^https?://' then raise exception 'Invalid banner URL.'; end if;

  if p_join_password is not null and trim(p_join_password) <> '' then
    if not coalesce(v_profile.can_set_tournament_password, false) then
      raise exception 'You do not have permission to set a join password. Ask an admin.';
    end if;
    if char_length(trim(p_join_password)) < 3 or char_length(trim(p_join_password)) > 40 then
      raise exception 'Join password must be 3-40 characters.';
    end if;
  else
    p_join_password := null;
  end if;

  v_has_splits := p_split_winner is not null or p_split_organiser is not null
    or p_split_checker is not null or p_split_admin is not null;
  if v_has_splits then
    if not coalesce(v_profile.can_set_custom_splits, false) then
      raise exception 'You do not have permission to set custom prize splits. Ask an admin.';
    end if;
    if v_is_user and not coalesce(v_settings.allow_custom_splits_user_tournaments, false) then
      raise exception 'Custom splits are currently disabled for user-created tournaments.';
    end if;
    if p_split_winner is null or p_split_organiser is null or p_split_checker is null or p_split_admin is null then
      raise exception 'Set all four prize split percentages.';
    end if;
    if p_split_winner < 0 or p_split_organiser < 0 or p_split_checker < 0 or p_split_admin < 0
       or p_split_winner > 100 or p_split_organiser > 100 or p_split_checker > 100 or p_split_admin > 100 then
      raise exception 'Each split percentage must be between 0 and 100.';
    end if;
    if round(p_split_winner + p_split_organiser + p_split_checker + p_split_admin, 2) <> 100 then
      raise exception 'Prize split percentages must total 100.';
    end if;
    if v_is_user then
      if p_split_winner < 50 then
        raise exception 'Winner share must be at least 50%% for user-created tournaments.';
      end if;
      v_split_w := p_split_winner;
      v_split_o := 100 - p_split_winner;
      v_split_c := 0;
      v_split_a := 0;
    else
      v_split_w := p_split_winner;
      v_split_o := p_split_organiser;
      v_split_c := p_split_checker;
      v_split_a := p_split_admin;
    end if;
  elsif v_is_user then
    -- Store the effective default share at creation so later admin changes
    -- do not alter tournaments that already exist.
    v_split_w := greatest(least(coalesce(v_settings.user_tournament_winner_share, 50), 100), 50);
    v_split_o := 100 - v_split_w;
    v_split_c := 0;
    v_split_a := 0;
  else
    v_split_w := coalesce(v_settings.winner_share, 40);
    v_split_o := coalesce(v_settings.organiser_share, 20);
    v_split_c := coalesce(v_settings.checker_share, 20);
    v_split_a := coalesce(v_settings.admin_share, 20);
    if round(v_split_w + v_split_o + v_split_c + v_split_a, 2) <> 100 then
      raise exception 'Default prize split is invalid. Contact admin.';
    end if;
  end if;

  if v_is_user then
    v_fee := coalesce(v_settings.user_tournament_create_fee, 0);
    if v_fee > 0 then
      if not exists (select 1 from public.wallets where user_id = v_user for update) then
        raise exception 'Wallet not found.';
      end if;
      if (select balance from public.wallets where user_id = v_user) < v_fee then
        raise exception 'Insufficient wallet balance to pay the tournament creation fee of ₹%.', v_fee;
      end if;
      update public.wallets set balance = balance - v_fee where user_id = v_user;
      insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
      select v_user, 'tournament_create_fee', -v_fee, balance, 'tournament_create', v_id::text, 'Tournament creation fee', v_user
      from public.wallets where user_id = v_user;
    end if;
  end if;

  v_join_code := lpad(floor(random() * 1000000)::text, 6, '0');
  while exists (select 1 from public.tournaments where join_code = v_join_code) loop
    v_join_code := lpad(floor(random() * 1000000)::text, 6, '0');
  end loop;

  insert into public.tournaments
    (id, organiser_id, game_id, title, mode, team_type, total_slots, entry_fee, start_time,
     banner_url, rules, custom_rules, status, is_private, join_code, is_user_created,
     split_winner_pct, split_organiser_pct, split_checker_pct, split_admin_pct)
  values
    (v_id, v_user, p_game, trim(p_title), p_mode, p_team_type, p_total_slots, p_entry_fee, p_start_time,
     nullif(p_banner,''), coalesce(p_rules,''), nullif(p_custom_rules,''), 'upcoming', coalesce(p_is_private, false),
     v_join_code, v_is_user, v_split_w, v_split_o, v_split_c, v_split_a);

  if p_join_password is not null then
    insert into public.tournament_join_passwords (tournament_id, password)
    values (v_id, trim(p_join_password));
  end if;

  perform public.notify(v_user, 'Tournament created', '"' || trim(p_title) || '" is scheduled. Share it once the room is ready.', 'success', '/organiser/tournaments/' || v_id);
  perform public.write_audit('tournament_created', 'tournament', v_id::text, jsonb_build_object('title', p_title, 'entry_fee', p_entry_fee, 'user_created_paid', v_is_user, 'is_private', coalesce(p_is_private,false)));
  return jsonb_build_object('id', v_id, 'join_code', v_join_code);
end;
$$;

-- 5. Join tournament: correct param name, password table check, ban check, entry_fee kind
drop function if exists public.join_tournament(uuid,text,text,text);

create function public.join_tournament(
  p_tournament uuid,
  p_ign text,
  p_uid text,
  p_join_password text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_game public.games;
  v_profile public.profiles;
  v_settings public.app_settings;
  v_expected text;
  v_slot integer;
  v_join_close int;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  if public.is_banned_now(v_user) then raise exception 'Your account is restricted from joining tournaments. Contact support.'; end if;
  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'Joining is paused for maintenance.'; end if;

  if p_ign is null or char_length(trim(p_ign)) < 2 or char_length(trim(p_ign)) > 24 then
    raise exception 'Enter your in-game name (2-24 characters).';
  end if;
  if p_uid is null or char_length(trim(p_uid)) < 4 or char_length(trim(p_uid)) > 32 then
    raise exception 'Enter your game UID / player ID (4-32 characters).';
  end if;
  if p_uid ~ '[<>;]' then raise exception 'Game UID contains invalid characters.'; end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if not (v_t.status in ('upcoming','full')) then raise exception 'This tournament is not open for joining.'; end if;

  v_join_close := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_settings.user_join_close_minutes, v_settings.join_close_minutes_before_start, 5)
    else coalesce(v_settings.org_join_close_minutes, v_settings.join_close_minutes_before_start, 5) end;
  if now() >= v_t.start_time - make_interval(mins => v_join_close) then
    raise exception 'Joining closes % minutes before start time.', v_join_close;
  end if;
  if v_t.start_time <= now() then raise exception 'This tournament has already started.'; end if;

  select * into v_game from public.games where id = v_t.game_id;
  if not found then raise exception 'Game is unavailable.'; end if;

  if exists (
    select 1 from public.tournament_participants tp
    join public.tournaments t on t.id = tp.tournament_id
    where tp.user_id = v_user and t.game_id = v_t.game_id and t.id <> v_t.id
      and t.status in ('upcoming','full','live','awaiting_verification','disputed')
  ) then
    raise exception 'You already have an active % tournament. Finish or leave it first.', v_game.name;
  end if;

  if exists (select 1 from public.tournament_join_passwords where tournament_id = v_t.id and coalesce(trim(password),'') <> '') then
    if p_join_password is null or trim(p_join_password) = '' then
      raise exception 'A join password is required for this tournament.';
    end if;
    select password into v_expected from public.tournament_join_passwords where tournament_id = v_t.id;
    if v_expected is null or v_expected <> trim(p_join_password) then
      raise exception 'Incorrect tournament password.';
    end if;
  end if;

  if exists (select 1 from public.tournament_participants where tournament_id = v_t.id and user_id = v_user) then
    raise exception 'You have already joined this tournament.';
  end if;
  if v_t.joined_count >= v_t.total_slots then
    raise exception 'This tournament is full.';
  end if;
  if exists (
    select 1 from public.tournament_participants where tournament_id = v_t.id and lower(ign) = lower(trim(p_ign))
  ) then
    raise exception 'That in-game name is already taken in this tournament.';
  end if;

  if v_t.entry_fee > 0 then
    if not exists (select 1 from public.wallets where user_id = v_user for update) then
      raise exception 'Wallet not found. Contact support.';
    end if;
    if (select balance from public.wallets where user_id = v_user) < v_t.entry_fee then
      raise exception 'Insufficient wallet balance. Add money in your wallet first.';
    end if;
    update public.wallets set balance = balance - v_t.entry_fee where user_id = v_user;
    insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
    select v_user, 'entry_fee', -v_t.entry_fee, balance, 'tournament', v_t.id::text, 'Entry fee: ' || v_t.title, v_user
    from public.wallets where user_id = v_user;
  end if;

  v_slot := v_t.joined_count + 1;
  insert into public.tournament_participants(tournament_id, user_id, slot_no, ign, game_uid)
  values (v_t.id, v_user, v_slot, trim(p_ign), trim(p_uid));

  update public.tournaments
  set joined_count = joined_count + 1,
      status = case when joined_count + 1 >= total_slots then 'full' else status end
  where id = v_t.id;

  select * into v_profile from public.profiles where id = v_user;
  perform public.notify(v_t.organiser_id, 'New player joined',
    coalesce(v_profile.username, 'A player') || ' joined "' || v_t.title || '" (' || (v_slot) || '/' || v_t.total_slots || ').',
    'success', '/organiser/tournaments/' || v_t.id);
  perform public.notify(v_user, 'Joined tournament',
    'You are in "' || v_t.title || '" as slot #' || v_slot || '. Room details unlock before start.',
    'success', '/app/tournaments/' || v_t.id);

  perform public.write_audit('tournament_joined', 'tournament', v_t.id::text,
    jsonb_build_object('user', v_user, 'slot', v_slot, 'entry_fee', v_t.entry_fee));
  return jsonb_build_object('slot_no', v_slot);
end;
$$;

-- 6. Room credentials use per-creator timing settings
create or replace function public.submit_credentials(p_tournament uuid, p_room_id text, p_room_pass text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_s public.app_settings;
  v_grace int;
  v_reveal_min int;
  v_reveal_at timestamptz;
  v_player record;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can add room details.'; end if;
  if not (v_t.status in ('upcoming','full','live')) then raise exception 'Room details cannot be changed now.'; end if;

  v_s := public.settings_row();
  v_grace := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_s.user_room_add_grace_minutes, v_s.room_add_grace_minutes_after_start, 15)
    else coalesce(v_s.org_room_add_grace_minutes, v_s.room_add_grace_minutes_after_start, 15) end;
  if now() > v_t.start_time + make_interval(mins => v_grace) then
    raise exception 'Room details can only be added up to % minutes after start time.', v_grace;
  end if;

  if p_room_id is null or trim(p_room_id) = '' or char_length(p_room_id) > 80 then raise exception 'Enter a valid room ID.'; end if;
  if p_room_pass is null or trim(p_room_pass) = '' or char_length(p_room_pass) > 80 then raise exception 'Enter a valid room password.'; end if;

  insert into public.tournament_credentials (tournament_id, room_id, room_pass, updated_by, updated_at)
  values (p_tournament, trim(p_room_id), trim(p_room_pass), v_user, now())
  on conflict (tournament_id) do update
    set room_id = excluded.room_id, room_pass = excluded.room_pass,
        updated_by = excluded.updated_by, updated_at = now();

  v_reveal_min := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_s.user_room_reveal_minutes, v_s.room_reveal_minutes_before_start, 5)
    else coalesce(v_s.org_room_reveal_minutes, v_s.room_reveal_minutes_before_start, 5) end;
  v_reveal_at := v_t.start_time - make_interval(mins => v_reveal_min);

  for v_player in select user_id from public.tournament_participants where tournament_id = p_tournament loop
    perform public.notify(v_player.user_id, 'Room details ready',
      'Room ID and password for "' || v_t.title || '" are added. They unlock before start.',
      'match', '/app/tournaments/' || p_tournament);
  end loop;

  perform public.write_audit('room_credentials_updated','tournament',p_tournament::text,
    jsonb_build_object('reveal_at', v_reveal_at, 'grace_minutes', v_grace));
end;
$$;

create or replace function public.add_tournament_room(p_tournament uuid, p_room_id text, p_room_pass text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.submit_credentials(p_tournament, p_room_id, p_room_pass);
end;
$$;

create or replace function public.get_room_credentials(p_tournament uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_c public.tournament_credentials;
  v_s public.app_settings;
  v_reveal_min int;
  v_reveal timestamptz;
  v_is_player boolean;
  v_privileged boolean;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found.'; end if;

  v_s := public.settings_row();
  v_reveal_min := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_s.user_room_reveal_minutes, v_s.room_reveal_minutes_before_start, 5)
    else coalesce(v_s.org_room_reveal_minutes, v_s.room_reveal_minutes_before_start, 5) end;
  v_reveal := v_t.start_time - make_interval(mins => v_reveal_min);

  select exists(select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = v_user)
  into v_is_player;
  v_privileged := public.is_admin() or v_t.organiser_id = v_user;
  if not v_is_player and not v_privileged then raise exception 'Join this tournament to see room details.'; end if;

  select * into v_c from public.tournament_credentials where tournament_id = p_tournament;
  if not found then
    return jsonb_build_object('room_id', null, 'room_pass', null, 'reveal_at', v_reveal, 'revealed', false);
  end if;

  if not v_privileged and now() < v_reveal then
    return jsonb_build_object('room_id', null, 'room_pass', null, 'reveal_at', v_reveal, 'revealed', false);
  end if;

  return jsonb_build_object(
    'room_id', v_c.room_id,
    'room_pass', v_c.room_pass,
    'reveal_at', v_reveal,
    'revealed', true
  );
end;
$$;

-- 7. Submit result with per-creator deadline, resubmission and verification routing
create or replace function public.submit_result(
  p_tournament uuid,
  p_winner uuid,
  p_video text,
  p_screenshot text,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_s public.app_settings;
  v_deadline int;
  v_checker uuid;
  v_no_checker boolean;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can submit the result.'; end if;
  if not (v_t.status in ('live','awaiting_verification','disputed')) then
    raise exception 'Result cannot be submitted for this tournament.';
  end if;
  if v_t.started_at is null then
    raise exception 'Start the match first, then end it and submit the winner.';
  end if;
  if v_t.ended_at is null then
    raise exception 'End the match first, then submit winner.';
  end if;

  v_s := public.settings_row();
  v_deadline := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_s.user_result_deadline_hours, v_s.result_deadline_hours, 6)
    else coalesce(v_s.org_result_deadline_hours, v_s.result_deadline_hours, 6) end;
  if now() > coalesce(v_t.started_at, v_t.start_time) + make_interval(hours => v_deadline) then
    raise exception 'The result submission window (% hours) has closed.', v_deadline;
  end if;

  if p_winner is null or not exists (
    select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_winner
  ) then raise exception 'Choose the winner from joined players.'; end if;
  if p_video is null or trim(p_video) = '' then raise exception 'Upload the full match screen recording video.'; end if;
  if char_length(trim(p_video)) > 500 then raise exception 'Video reference is too long.'; end if;
  if p_screenshot is null or trim(p_screenshot) = '' then raise exception 'Winner screenshot is required.'; end if;
  if p_note is not null and char_length(p_note) > 2000 then raise exception 'Note is too long.'; end if;

  update public.tournaments
  set winner_id = p_winner,
      proof_video_url = trim(p_video),
      proof_screenshot_url = trim(p_screenshot),
      result_note = nullif(trim(coalesce(p_note,'')), ''),
      result_submitted_at = now(),
      rejection_reason = null,
      verified_by = null,
      verified_at = null,
      status = 'awaiting_verification'
  where id = p_tournament;

  v_no_checker := coalesce(v_t.is_user_created,false)
    and (coalesce(v_s.user_tournaments_admin_verify_no_checker,false) or coalesce(v_t.is_private,false));

  if not v_no_checker then
    for v_checker in
      select id from public.profiles
      where can_check and check_on and not public.is_banned_now(id) and id <> v_user
    loop
      perform public.notify(v_checker, 'New result to verify',
        'A result for "' || v_t.title || '" is waiting for scam-checker approval.',
        'warning', '/checker/review/' || p_tournament);
    end loop;
  end if;

  for v_checker in select id from public.profiles where is_admin loop
    perform public.notify(v_checker, 'Result submitted',
      '"' || v_t.title || '" was submitted and is waiting for ' ||
        case when v_no_checker then 'admin verification.' else 'checker verification.' end,
      'info', '/admin/tournaments');
  end loop;

  perform public.write_audit('result_submitted', 'tournament', p_tournament::text,
    jsonb_build_object('winner', p_winner, 'video', p_video));
end;
$$;

create or replace function public.submit_tournament_result(
  p_tournament uuid,
  p_winner uuid,
  p_screenshot text,
  p_video text,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.submit_result(p_tournament, p_winner, p_video, p_screenshot, p_note);
end;
$$;

-- 8. Start match uses creator-specific open/grace windows
create or replace function public.organiser_start_match(p_tournament uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_s public.app_settings;
  v_open int;
  v_grace int;
  v_player uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can start the match.'; end if;
  if v_t.status not in ('upcoming','full') then raise exception 'This match cannot be started now.'; end if;

  v_s := public.settings_row();
  v_open := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_s.user_start_open_minutes, 10) else coalesce(v_s.org_start_open_minutes, 10) end;
  v_grace := case when coalesce(v_t.is_user_created,false)
    then coalesce(v_s.user_start_grace_minutes, 5) else coalesce(v_s.org_start_grace_minutes, 5) end;

  if now() < v_t.start_time - make_interval(mins => v_open) then
    raise exception 'You can start from % minutes before start time.', v_open;
  end if;
  if now() > v_t.start_time + make_interval(mins => v_grace) then
    raise exception 'Start window (% minutes after start) missed. This match will be cancelled.', v_grace;
  end if;

  update public.tournaments set status='live', started_at=now(), ended_at=null where id=p_tournament;

  for v_player in select user_id from public.tournament_participants where tournament_id = p_tournament loop
    perform public.notify(
      v_player,
      'Match started',
      'Organiser has started "' || v_t.title || '". Join the room now.',
      'match',
      '/app/tournaments/' || v_t.id
    );
  end loop;
  perform public.write_audit('match_started','tournament',p_tournament::text,null);
end;
$$;

-- 9. Verify tournament: private/admin-only rule, valid 'disputed' status, strike for organiser tournaments
create or replace function public.verify_tournament(
  p_tournament uuid,
  p_approve boolean,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_pool numeric(12,2);
  v_s public.app_settings;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status <> 'awaiting_verification' then raise exception 'This result is not awaiting verification.'; end if;
  if v_t.organiser_id = v_user then raise exception 'You cannot verify your own tournament.'; end if;

  v_s := public.settings_row();
  if coalesce(v_t.is_private, false) then
    if not public.is_admin() then raise exception 'Private tournaments are verified by admin only.'; end if;
  elsif coalesce(v_t.is_user_created, false) and coalesce(v_s.user_tournaments_admin_verify_no_checker, false) then
    if not public.is_admin() then raise exception 'Admin verification is required for this user-created tournament.'; end if;
  else
    if not (public.is_checker() or public.is_admin()) then raise exception 'Checker or admin access required.'; end if;
  end if;

  if p_approve then
    if v_t.winner_id is null or v_t.proof_video_url is null or v_t.proof_screenshot_url is null then
      raise exception 'Winner and proof are required before approval.';
    end if;
    v_pool := public.settle_tournament(p_tournament, v_user);
    perform public.write_audit('tournament_approved', 'tournament', p_tournament::text,
      jsonb_build_object('checker', v_user, 'pool', v_pool));
    return jsonb_build_object('pool', v_pool, 'status', 'completed');
  else
    update public.tournaments
    set status = 'disputed',
        verified_by = v_user,
        verified_at = now(),
        rejection_reason = coalesce(nullif(trim(p_reason), ''), 'Rejected by verifier')
    where id = p_tournament;

    if not coalesce(v_t.is_user_created, false) then
      perform public.apply_strike(v_t.organiser_id, 'Result rejected: ' || coalesce(nullif(trim(p_reason), ''), 'invalid proof'));
    end if;

    perform public.notify(v_t.organiser_id, 'Result rejected',
      'Your result for "' || v_t.title || '" was rejected. ' || coalesce(nullif(trim(p_reason), ''), 'Please review and submit again.') ||
      ' Admin will review this dispute.',
      'warning', '/app/tournaments/' || v_t.id);

    perform public.write_audit('tournament_rejected', 'tournament', p_tournament::text,
      jsonb_build_object('checker', v_user, 'reason', p_reason));
    return jsonb_build_object('status', 'disputed');
  end if;
end;
$$;

-- 10. Settle tournament: use stored custom splits, separate creator/user payout model, configurable prize hold
create or replace function public.settle_tournament(p_tournament uuid, p_checker uuid)
returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_t public.tournaments;
  v_s public.app_settings;
  v_pool numeric(12,2);
  v_winner_pct numeric;
  v_org_pct numeric;
  v_chk_pct numeric;
  v_adm_pct numeric;
  v_winner_amt numeric(12,2);
  v_org_amt numeric(12,2);
  v_chk_amt numeric(12,2);
  v_adm_amt numeric(12,2);
  v_admin_user uuid;
  v_player record;
  v_hold int;
  v_lock timestamptz;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status = 'completed' then return coalesce(v_t.payout_total, 0); end if;
  if v_t.winner_id is null then raise exception 'Winner is not set.'; end if;

  v_s := public.settings_row();
  v_pool := round(v_t.entry_fee * v_t.joined_count, 2);

  if coalesce(v_t.is_user_created, false) then
    v_winner_pct := greatest(least(coalesce(v_t.split_winner_pct, v_s.user_tournament_winner_share, 50), 100), 50);
    v_org_pct := 100 - v_winner_pct;
    v_chk_pct := 0;
    v_adm_pct := 0;
    v_winner_amt := round(v_pool * v_winner_pct / 100.0, 2);
    v_org_amt := v_pool - v_winner_amt;
    v_chk_amt := 0;
    v_adm_amt := 0;
  else
    v_winner_pct := coalesce(v_t.split_winner_pct, v_s.winner_share);
    v_org_pct := coalesce(v_t.split_organiser_pct, v_s.organiser_share);
    v_chk_pct := coalesce(v_t.split_checker_pct, v_s.checker_share);
    v_adm_pct := coalesce(v_t.split_admin_pct, v_s.admin_share);
    if round(v_winner_pct + v_org_pct + v_chk_pct + v_adm_pct, 2) <> 100 then
      raise exception 'Stored prize split does not total 100%%.';
    end if;
    v_org_amt := round(v_pool * v_org_pct / 100.0, 2);
    v_chk_amt := round(v_pool * v_chk_pct / 100.0, 2);
    v_adm_amt := round(v_pool * v_adm_pct / 100.0, 2);
    v_winner_amt := v_pool - v_org_amt - v_chk_amt - v_adm_amt;
    if v_winner_amt < 0 then v_winner_amt := 0; end if;
  end if;

  v_admin_user := coalesce(
    v_s.owner_id,
    (select id from public.profiles where is_admin order by created_at asc limit 1),
    p_checker
  );

  insert into public.payouts (tournament_id, user_id, role, percent, amount)
  values
    (v_t.id, v_t.winner_id, 'winner', v_winner_pct, v_winner_amt),
    (v_t.id, v_t.organiser_id, 'organiser', v_org_pct, v_org_amt),
    (v_t.id, p_checker, 'checker', v_chk_pct, v_chk_amt),
    (v_t.id, v_admin_user, 'admin', v_adm_pct, v_adm_amt)
  on conflict (tournament_id, role) do nothing;

  v_hold := coalesce(v_s.prize_hold_hours, 24);
  v_lock := case when v_hold > 0 then now() + make_interval(hours => v_hold) else null end;

  if v_winner_amt > 0 then
    perform public.wallet_credit(v_t.winner_id, v_winner_amt, 'prize', 'tournament', v_t.id::text,
      'Winner prize — ' || v_t.title, v_lock, p_checker);
    update public.tournament_participants set prize = v_winner_amt
      where tournament_id = v_t.id and user_id = v_t.winner_id;
  end if;
  if v_org_amt > 0 then
    perform public.wallet_credit(v_t.organiser_id, v_org_amt, 'organiser_share', 'tournament', v_t.id::text,
      'Organiser share — ' || v_t.title, null, p_checker);
  end if;
  if v_chk_amt > 0 then
    perform public.wallet_credit(p_checker, v_chk_amt, 'checker_share', 'tournament', v_t.id::text,
      'Checker share — ' || v_t.title, null, p_checker);
  end if;
  if v_adm_amt > 0 then
    perform public.wallet_credit(v_admin_user, v_adm_amt, 'admin_share', 'tournament', v_t.id::text,
      'Platform share — ' || v_t.title, null, p_checker);
  end if;

  update public.tournaments
  set status = 'completed',
      verified_by = p_checker,
      verified_at = now(),
      settled_at = now(),
      payout_total = v_pool,
      rejection_reason = null
  where id = v_t.id;

  for v_player in select user_id from public.tournament_participants where tournament_id = v_t.id loop
    if v_player.user_id = v_t.winner_id then
      perform public.notify(
        v_player.user_id,
        'You won ' || to_char(v_winner_amt, 'FM999999990.00') || '!',
        case when v_hold > 0
          then 'Prize for "' || v_t.title || '" is in your wallet. It unlocks for withdrawal in ' || v_hold || ' hours.'
          else 'Prize for "' || v_t.title || '" is in your wallet.' end,
        'success',
        '/app/wallet'
      );
    else
      perform public.notify(
        v_player.user_id,
        'Match completed',
        '"' || v_t.title || '" is completed. Thanks for playing.',
        'match',
        '/app/tournaments/' || v_t.id
      );
    end if;
  end loop;

  perform public.notify(v_t.organiser_id, 'Match verified',
    'Your tournament "' || v_t.title || '" was verified. Your share credited.', 'success', '/organiser');
  return v_pool;
end;
$$;

-- 11. System tick uses all configurable timings
create or replace function public.system_tick()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_s public.app_settings;
  v_t record;
  v_player record;
  v_deadline_hours int;
  v_verify_extra int;
  v_grace int;
  v_reveal int;
begin
  perform public.release_all_locked();
  v_s := public.settings_row();

  -- auto cancel if match was not started within grace window
  for v_t in
    select t.id, t.title, t.organiser_id, t.start_time, t.is_user_created,
           exists(select 1 from public.tournament_credentials c where c.tournament_id=t.id) as has_creds
    from public.tournaments t
    where t.status in ('upcoming','full')
      and t.started_at is null
      and t.start_time < now()
  loop
    v_grace := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_start_grace_minutes, 5) else coalesce(v_s.org_start_grace_minutes, 5) end;
    if now() > v_t.start_time + make_interval(mins => v_grace) then
      perform public.cancel_tournament_internal(
        v_t.id,
        case when not v_t.has_creds
          then 'Auto-cancelled: room ID/password were not added before start time.'
          else 'Auto-cancelled: organiser did not start the match within ' || v_grace || ' minutes of start time.' end,
        null,
        false
      );
      perform public.apply_strike(
        v_t.organiser_id,
        case when not v_t.has_creds
          then 'Room details missing at start time: ' || v_t.title
          else 'Did not start match on time: ' || v_t.title end
      );
    end if;
  end loop;

  -- room unlock notification at configured reveal time
  for v_t in
    select t.id, t.title, t.start_time, t.is_user_created, c.room_id, c.room_pass
    from public.tournaments t
    join public.tournament_credentials c on c.tournament_id = t.id
    where t.status in ('upcoming','full')
      and t.start_time > now()
      and t.start_time - interval '1 day' <= now()
  loop
    v_reveal := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_room_reveal_minutes, 5) else coalesce(v_s.org_room_reveal_minutes, 5) end;
    if now() >= v_t.start_time - make_interval(mins => v_reveal) then
      for v_player in
        select p.user_id, p.slot_no from public.tournament_participants p
        where p.tournament_id = v_t.id
          and not exists (
            select 1 from public.notifications n
            where n.user_id = p.user_id
              and n.link = '/app/tournaments/' || v_t.id
              and n.title = 'Room unlocked'
          )
      loop
        perform public.notify(
          v_player.user_id,
          'Room unlocked',
          'Slot #' || v_player.slot_no || ' | "' || v_t.title || '" | Room ID: ' || v_t.room_id || ' | Password: ' || v_t.room_pass,
          'match',
          '/app/tournaments/' || v_t.id
        );
      end loop;
    end if;
  end loop;

  -- live matches not completed within result deadline
  for v_t in
    select id, title, start_time, started_at, is_user_created from public.tournaments where status = 'live'
  loop
    v_deadline_hours := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_result_deadline_hours, 6) else coalesce(v_s.org_result_deadline_hours, 6) end;
    if coalesce(v_t.started_at, v_t.start_time) + make_interval(hours => v_deadline_hours) < now() then
      perform public.cancel_tournament_internal(
        v_t.id,
        'Auto-cancelled: the match was not completed within ' || v_deadline_hours || ' hours of start time.',
        null,
        false
      );
    end if;
  end loop;

  -- submitted results not verified in time
  for v_t in
    select id, title, start_time, started_at, result_submitted_at, is_user_created
    from public.tournaments where status in ('awaiting_verification','disputed')
  loop
    v_deadline_hours := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_result_deadline_hours, 6) else coalesce(v_s.org_result_deadline_hours, 6) end;
    v_verify_extra := case when coalesce(v_t.is_user_created,false)
      then coalesce(v_s.user_verify_extra_hours, 1) else coalesce(v_s.org_verify_extra_hours, 1) end;
    if greatest(
         coalesce(v_t.started_at, v_t.start_time) + make_interval(hours => v_deadline_hours),
         coalesce(v_t.result_submitted_at, now()) + make_interval(hours => v_verify_extra)
       ) < now() then
      perform public.cancel_tournament_internal(
        v_t.id,
        'Auto-cancelled: the submitted result was not approved within the verification window.',
        null,
        false
      );
    end if;
  end loop;
end;
$$;

-- 12. Report & ban uses configurable report window, and respects lifted bans
create or replace function public.report_and_ban_cheater(
  p_tournament uuid,
  p_player uuid,
  p_reason text,
  p_penalise_organiser boolean default false
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_p public.profiles;
  v_part record;
  v_is_admin boolean;
  v_is_checker boolean;
  v_s public.app_settings;
  v_window int;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Give a reason (at least 3 characters).';
  end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;

  v_is_admin := public.is_admin();
  v_is_checker := public.is_checker();

  if not (
    v_is_admin
    or v_t.organiser_id = v_user
    or (
      v_is_checker
      and not v_t.is_private
      and (v_t.status in ('awaiting_verification', 'disputed') or v_t.checker_id = v_user)
    )
  ) then
    raise exception 'You are not allowed to report in this tournament.';
  end if;

  v_s := public.settings_row();
  v_window := coalesce(v_s.report_window_hours, 10);
  if v_t.ended_at is null then raise exception 'Match has not ended yet.'; end if;
  if now() > v_t.ended_at + make_interval(hours => v_window) then
    raise exception 'The %-hour report window has closed.', v_window;
  end if;

  if p_player is null or p_player = v_user then raise exception 'Choose a different player.'; end if;
  if p_player = v_t.organiser_id then raise exception 'Cannot ban the organiser from this action.'; end if;
  if not exists (
    select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_player
  ) then raise exception 'Player is not part of this tournament.'; end if;

  select * into v_p from public.profiles where id = p_player for update;
  if not found then raise exception 'Player not found.'; end if;
  if v_p.is_admin then raise exception 'Cannot ban an admin account from this action.'; end if;
  if public.is_banned_now(p_player) then raise exception 'This player is already banned.'; end if;

  update public.profiles
  set is_banned = true, banned_until = null, ban_reason = trim(p_reason), points = 0
  where id = p_player;

  insert into public.bans (user_id, banned_by, reason, until)
  values (p_player, v_user, trim(p_reason), null);

  perform public.notify(p_player, 'Account banned',
    'Your account was banned for unfair play (suspected cheating/hacking) in "' || v_t.title || '".',
    'ban', '/app/support');

  if v_t.status not in ('completed','cancelled') and v_t.entry_fee > 0 then
    for v_part in
      select user_id from public.tournament_participants where tournament_id = p_tournament and user_id <> p_player
    loop
      perform public.wallet_credit(v_part.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund: match ended unfair due to suspected cheating/hacking.', null);
      perform public.notify(v_part.user_id, 'Refund issued',
        'Match "' || v_t.title || '" ended unfair due to suspected cheating/hacking. Your entry fee has been refunded.',
        'payment', '/app/wallet');
    end loop;
    update public.tournaments set status = 'cancelled', cancelled_reason = 'Cancelled: cheating reported', settled_at = now() where id = p_tournament;
  end if;

  if p_penalise_organiser and v_t.organiser_id is not null then
    perform public.apply_strike(v_t.organiser_id, 'Reported for unfair match handling: ' || v_t.title);
  end if;

  perform public.write_audit('player_banned_fair_report', 'tournament', p_tournament::text,
    jsonb_build_object('banned_user', p_player, 'reported_by', v_user, 'reason', left(trim(p_reason),500), 'penalise_organiser', p_penalise_organiser));
  perform public.notify(v_t.organiser_id, 'Player banned (report)',
    'A player was banned for unfair play in "' || v_t.title || '". Refunds issued to others where applicable.',
    'warning', '/organiser/tournaments/' || p_tournament::text);
end;
$$;

-- 13. Notification RLS update policy for reliable read state
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 14. Admin cleanup tools
create or replace function public.admin_cleanup_transactions(
  p_older_than_days integer default null,
  p_user uuid default null,
  p_include_locked boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_released integer := 0;
begin
  perform public.assert_admin();
  if p_older_than_days is not null and p_older_than_days < 0 then raise exception 'Days must be 0 or more.'; end if;

  if coalesce(p_include_locked, false) then
    -- Force-release the locked transactions that are in scope, moving the
    -- locked amount into the available balance before deleting the records.
    with moved as (
      update public.wallet_transactions
      set status = 'released'
      where status = 'locked'
        and (p_older_than_days is null or created_at < now() - make_interval(days => p_older_than_days))
        and (p_user is null or user_id = p_user)
      returning user_id, amount
    ), agg as (
      select user_id, sum(amount) as total from moved group by user_id
    )
    update public.wallets w
    set balance = w.balance + agg.total,
        locked = greatest(0, w.locked - agg.total),
        updated_at = now()
    from agg where w.user_id = agg.user_id;
    get diagnostics v_released = row_count;
  end if;

  delete from public.wallet_transactions wt
  where (p_older_than_days is null or wt.created_at < now() - make_interval(days => p_older_than_days))
    and (p_user is null or wt.user_id = p_user)
    and (coalesce(p_include_locked, false) or wt.status <> 'locked');
  get diagnostics v_count = row_count;

  perform public.write_audit('cleanup_transactions', 'settings', '1',
    jsonb_build_object('deleted', v_count, 'older_than_days', p_older_than_days, 'user', p_user, 'include_locked', p_include_locked));
  return jsonb_build_object('deleted', v_count, 'released_locked', v_released);
end;
$$;

create or replace function public.admin_cleanup_tournaments(
  p_statuses text[] default array['completed','cancelled'],
  p_older_than_days integer default null,
  p_delete_transactions boolean default true,
  p_force boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
  v_tournaments int := 0;
  v_txns int := 0;
  v_parts int := 0;
  v_payouts int := 0;
  v_promos int := 0;
  v_active boolean;
begin
  perform public.assert_admin();
  if p_statuses is null or array_length(p_statuses, 1) is null then
    raise exception 'Choose at least one status.';
  end if;
  if not (p_statuses <@ array['upcoming','full','live','awaiting_verification','disputed','completed','cancelled']) then
    raise exception 'Invalid status selected.';
  end if;
  v_active := p_statuses && array['upcoming','full','live','awaiting_verification','disputed'];
  if v_active and not coalesce(p_force, false) then
    raise exception 'Deleting active tournaments requires extra confirmation.';
  end if;
  if p_older_than_days is not null and p_older_than_days < 0 then
    raise exception 'Days must be 0 or more.';
  end if;

  select array_agg(id) into v_ids
  from public.tournaments
  where status::text = any(p_statuses)
    and (p_older_than_days is null or created_at < now() - make_interval(days => p_older_than_days));

  if v_ids is null then
    return jsonb_build_object('tournaments', 0, 'transactions', 0, 'participants', 0, 'payouts', 0, 'promotions', 0);
  end if;

  if coalesce(p_delete_transactions, true) then
    delete from public.wallet_transactions
    where reference_type in ('tournament','tournament_create') and reference_id = any(v_ids::text[]);
    get diagnostics v_txns = row_count;
  end if;

  delete from public.payouts where tournament_id = any(v_ids);
  get diagnostics v_payouts = row_count;
  delete from public.tournament_participants where tournament_id = any(v_ids);
  get diagnostics v_parts = row_count;
  delete from public.tournament_credentials where tournament_id = any(v_ids);
  delete from public.tournament_join_passwords where tournament_id = any(v_ids);
  delete from public.tournament_promotions where tournament_id = any(v_ids);
  get diagnostics v_promos = row_count;
  delete from public.tournaments where id = any(v_ids);
  get diagnostics v_tournaments = row_count;

  perform public.write_audit('cleanup_tournaments', 'settings', '1',
    jsonb_build_object('deleted', v_tournaments, 'statuses', p_statuses, 'older_than_days', p_older_than_days,
      'transactions', v_txns, 'participants', v_parts, 'payouts', v_payouts, 'promotions', v_promos));
  return jsonb_build_object('tournaments', v_tournaments, 'transactions', v_txns,
    'participants', v_parts, 'payouts', v_payouts, 'promotions', v_promos);
end;
$$;

create or replace function public.admin_delete_tournament(
  p_tournament uuid,
  p_delete_transactions boolean default true
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_exists boolean;
begin
  perform public.assert_admin();
  select exists(select 1 from public.tournaments where id = p_tournament) into v_exists;
  if not v_exists then raise exception 'Tournament not found.'; end if;

  if coalesce(p_delete_transactions, true) then
    delete from public.wallet_transactions
    where reference_type in ('tournament','tournament_create') and reference_id = p_tournament::text;
  end if;
  delete from public.payouts where tournament_id = p_tournament;
  delete from public.tournament_participants where tournament_id = p_tournament;
  delete from public.tournament_credentials where tournament_id = p_tournament;
  delete from public.tournament_join_passwords where tournament_id = p_tournament;
  delete from public.tournament_promotions where tournament_id = p_tournament;
  delete from public.tournaments where id = p_tournament;

  perform public.write_audit('tournament_deleted', 'tournament', p_tournament::text,
    jsonb_build_object('delete_transactions', coalesce(p_delete_transactions, true)));
end;
$$;

-- 15. Update live stored legal/welcome texts to remove hardcoded outdated timings
update public.app_settings set
  announcement = replace(coalesce(announcement, ''),
    'Room details unlock 10 minutes before start.',
    'Room details unlock before start as per the platform rules.'),
  terms = replace(replace(replace(coalesce(terms, ''),
    'Room ID and password unlock 5 minutes before the scheduled start.',
    'Room ID and password unlock shortly before the scheduled start (as set by the platform).'),
    'The organiser must submit the winner and full-match recording within 6 hour. A scam checker (not the organiser) verifies the proof. If proof is missing or not approved within 6 hour, the match is cancelled and every entry fee is refunded automatically.',
    'The organiser must submit the winner and full-match recording within the time allowed by the platform. A scam checker (not the organiser) or admin verifies the proof. If proof is missing or not approved in time, the match may be cancelled and entry fees refunded as per the platform rules.'),
    'Winner prizes are held for 24 hours before withdrawal.',
    'Winner prizes are held for the safety period set by the platform before withdrawal.'),
  privacy_policy = replace(coalesce(privacy_policy, ''),
    'If a tournament is cancelled by the organiser, admin or the automatic 1-hour safety rule, entry fees are returned automatically to the wallet.',
    'If a tournament is cancelled by the organiser, admin or the automatic safety rule of the platform, entry fees are returned automatically to the wallet.')
where id = 1;
