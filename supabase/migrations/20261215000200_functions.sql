-- ============================================================
-- Apka Tournament — business logic (all money moves server-side)
-- ============================================================

-- ---------------- wallet internals ----------------
create or replace function public.wallet_credit(
  p_user uuid,
  p_amount numeric,
  p_kind text,
  p_ref_type text default null,
  p_ref_id text default null,
  p_note text default null,
  p_locked_until timestamptz default null,
  p_created_by uuid default null
) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_balance numeric(12,2);
  v_locked numeric(12,2);
  v_after numeric(12,2);
begin
  if p_user is null then raise exception 'Missing wallet owner.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Invalid credit amount.'; end if;

  insert into public.wallets(user_id) values (p_user) on conflict (user_id) do nothing;
  select balance, locked into v_balance, v_locked
  from public.wallets where user_id = p_user for update;

  if p_locked_until is not null and p_locked_until > now() then
    v_locked := v_locked + p_amount;
    v_after := v_balance + v_locked;
    update public.wallets set locked = v_locked, updated_at = now() where user_id = p_user;
    insert into public.wallet_transactions
      (user_id, kind, amount, balance_after, status, release_at, reference_type, reference_id, note, created_by)
    values
      (p_user, p_kind, p_amount, v_after, 'locked', p_locked_until, p_ref_type, p_ref_id, p_note, p_created_by);
  else
    v_balance := v_balance + p_amount;
    v_after := v_balance + v_locked;
    update public.wallets set balance = v_balance, updated_at = now() where user_id = p_user;
    insert into public.wallet_transactions
      (user_id, kind, amount, balance_after, status, reference_type, reference_id, note, created_by)
    values
      (p_user, p_kind, p_amount, v_after, 'completed', p_ref_type, p_ref_id, p_note, p_created_by);
  end if;
  return v_after;
end;
$$;

create or replace function public.wallet_debit(
  p_user uuid,
  p_amount numeric,
  p_kind text,
  p_ref_type text default null,
  p_ref_id text default null,
  p_note text default null,
  p_created_by uuid default null
) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_balance numeric(12,2);
  v_locked numeric(12,2);
  v_after numeric(12,2);
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Invalid debit amount.'; end if;
  insert into public.wallets(user_id) values (p_user) on conflict (user_id) do nothing;
  select balance, locked into v_balance, v_locked
  from public.wallets where user_id = p_user for update;

  if v_balance < p_amount then
    raise exception 'Insufficient wallet balance. Add money to continue.';
  end if;

  v_balance := v_balance - p_amount;
  v_after := v_balance + v_locked;
  update public.wallets set balance = v_balance, updated_at = now() where user_id = p_user;
  insert into public.wallet_transactions
    (user_id, kind, amount, balance_after, status, reference_type, reference_id, note, created_by)
  values
    (p_user, p_kind, -p_amount, v_after, 'completed', p_ref_type, p_ref_id, p_note, p_created_by);
  return v_after;
end;
$$;

create or replace function public.release_locked_for(p_user uuid)
returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_sum numeric(12,2) := 0;
begin
  with moved as (
    update public.wallet_transactions
    set status = 'released'
    where user_id = p_user and status = 'locked' and release_at is not null and release_at <= now()
    returning amount
  )
  select coalesce(sum(amount), 0) into v_sum from moved;

  if v_sum > 0 then
    update public.wallets
    set balance = balance + v_sum,
        locked = greatest(0, locked - v_sum),
        updated_at = now()
    where user_id = p_user;
  end if;
  return v_sum;
end;
$$;

create or replace function public.release_all_locked()
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  with moved as (
    update public.wallet_transactions
    set status = 'released'
    where status = 'locked' and release_at is not null and release_at <= now()
    returning user_id, amount
  ), agg as (
    select user_id, sum(amount) as total from moved group by user_id
  )
  update public.wallets w
  set balance = w.balance + agg.total,
      locked = greatest(0, w.locked - agg.total),
      updated_at = now()
  from agg where w.user_id = agg.user_id;
end;
$$;

create or replace function public.get_my_wallet()
returns public.wallets
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_row public.wallets;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.release_locked_for(v_user);
  insert into public.wallets(user_id) values (v_user) on conflict (user_id) do nothing;
  select * into v_row from public.wallets where user_id = v_user;
  return v_row;
end;
$$;

-- ---------------- account / profile ----------------
create or replace function public.check_signup_available(
  p_username text, p_email text, p_phone text
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'Username must be 3-20 letters, numbers or underscores.';
  end if;
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    raise exception 'Enter a valid email address.';
  end if;
  if p_phone is null or p_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10 digit Indian mobile number.';
  end if;
  if exists (select 1 from public.profiles where username = p_username::extensions.citext) then
    raise exception 'This username is already taken.';
  end if;
  if exists (select 1 from public.profiles where email = p_email::extensions.citext) then
    raise exception 'This email is already registered.';
  end if;
  if exists (select 1 from public.profiles where phone = p_phone) then
    raise exception 'This mobile number is already registered.';
  end if;
  return true;
end;
$$;

create or replace function public.update_profile(p_full_name text, p_avatar_url text default null)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_name text;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  v_name := nullif(trim(p_full_name), '');
  if v_name is not null and char_length(v_name) < 2 then raise exception 'Name is too short.'; end if;
  if v_name is not null and char_length(v_name) > 50 then raise exception 'Name is too long.'; end if;
  if p_avatar_url is not null and p_avatar_url !~* '^https?://' then raise exception 'Invalid avatar URL.'; end if;
  update public.profiles set full_name = v_name, avatar_url = p_avatar_url where id = v_user;
end;
$$;

create or replace function public.toggle_my_role(p_role text, p_enabled boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_p public.profiles;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_p from public.profiles where id = v_user;
  if p_enabled then perform public.assert_active(v_user); end if;

  if p_role = 'organiser' then
    if p_enabled and not v_p.can_organise then raise exception 'Organiser access has not been granted to your account.'; end if;
    update public.profiles set organise_on = p_enabled where id = v_user;
  elsif p_role = 'checker' then
    if p_enabled and not v_p.can_check then raise exception 'Checker access has not been granted to your account.'; end if;
    update public.profiles set check_on = p_enabled where id = v_user;
  elsif p_role = 'admin' then
    if not v_p.is_admin then raise exception 'Admin access has not been unlocked on this account.'; end if;
    update public.profiles set admin_access = p_enabled where id = v_user;
  else
    raise exception 'Unknown role.';
  end if;
end;
$$;

-- ---------------- moderation helpers ----------------
create or replace function public.apply_strike(p_user uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_strikes integer; v_admin uuid;
begin
  update public.profiles
  set strikes = strikes + 1, points = greatest(0, points - 10)
  where id = p_user
  returning strikes into v_strikes;

  perform public.notify(
    p_user,
    'Organiser strike added',
    p_reason || ' You now have ' || v_strikes || ' strike(s) and 10 points were deducted.',
    'warning',
    '/organiser'
  );

  if v_strikes >= 3 then
    update public.profiles set can_organise = false, organise_on = false where id = p_user;
    perform public.notify(
      p_user,
      'Organiser access suspended',
      'Three strikes reached. Your organiser access was suspended. Contact admin to appeal.',
      'ban',
      '/app/support'
    );
    for v_admin in select id from public.profiles where is_admin loop
      perform public.notify(
        v_admin,
        'Organiser suspended: 3 strikes',
        'An organiser reached 3 strikes and was suspended automatically.',
        'warning',
        '/admin/users'
      );
    end loop;
  end if;

  perform public.write_audit('strike_added', 'profile', p_user::text, jsonb_build_object('reason', p_reason, 'strikes', v_strikes));
end;
$$;

-- ---------------- tournaments ----------------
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
  p_custom_rules text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_game public.games;
  v_id uuid := gen_random_uuid();
  v_settings public.app_settings;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  if not public.is_organiser() then raise exception 'Organiser access is not active on this account.'; end if;

  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'New tournaments are paused for maintenance.'; end if;

  select * into v_game from public.games where id = p_game and is_active;
  if not found then raise exception 'Choose a valid game.'; end if;
  if p_mode is null or not (p_mode = any(v_game.modes)) then raise exception 'Choose a valid mode for this game.'; end if;
  if p_team_type is null or not (p_team_type = any(v_game.team_types)) then raise exception 'Choose a valid team type.'; end if;

  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'Tournament name is too short.'; end if;
  if char_length(p_title) > 90 then raise exception 'Tournament name is too long.'; end if;
  if p_total_slots is null or p_total_slots < 2 or p_total_slots > 200 then raise exception 'Slots must be between 2 and 200.'; end if;
  if p_entry_fee is null or p_entry_fee < 0 or p_entry_fee > 10000 then raise exception 'Entry fee must be between 0 and 10,000.'; end if;
  if p_start_time is null or p_start_time < now() + interval '9 minutes' then
    raise exception 'Start time must be at least 10 minutes from now.';
  end if;
  if p_start_time > now() + interval '30 days' then raise exception 'Start time is too far away.'; end if;
  if p_rules is null or char_length(p_rules) > 20000 then raise exception 'Rules are too long (max 20,000 characters).'; end if;
  if p_custom_rules is not null and char_length(p_custom_rules) > 20000 then raise exception 'Custom rules are too long.'; end if;
  if p_banner is not null and p_banner !~* '^https?://' then raise exception 'Invalid banner URL.'; end if;

  insert into public.tournaments
    (id, organiser_id, game_id, title, mode, team_type, total_slots, entry_fee,
     start_time, banner_url, rules, custom_rules)
  values
    (v_id, v_user, p_game, trim(p_title), p_mode, p_team_type, p_total_slots, round(p_entry_fee, 2),
     p_start_time, p_banner, coalesce(p_rules, ''), p_custom_rules);

  perform public.write_audit('tournament_created', 'tournament', v_id::text,
    jsonb_build_object('title', p_title, 'entry_fee', p_entry_fee, 'slots', p_total_slots));

  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.join_tournament(
  p_tournament uuid, p_ign text, p_uid text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_settings public.app_settings;
  v_slot integer;
  v_balance numeric(12,2);
  v_ign text := trim(p_ign);
  v_uid text := trim(p_uid);
begin
  if v_user is null then raise exception 'Please log in to join.'; end if;
  perform public.assert_active(v_user);
  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'Joining is paused for maintenance. Please try again later.'; end if;

  if v_ign is null or char_length(v_ign) < 2 or char_length(v_ign) > 24 then
    raise exception 'Enter your in-game name (2-24 characters).';
  end if;
  if v_uid is null or char_length(v_uid) < 4 or char_length(v_uid) > 32 then
    raise exception 'Enter a valid game UID.';
  end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status <> 'upcoming' then
    raise exception 'Joining is closed for this tournament.';
  end if;
  if now() >= v_t.start_time then raise exception 'This tournament has already started.'; end if;
  if now() >= v_t.start_time - interval '5 minutes' then raise exception 'Joining closes 5 minutes before start time.'; end if;
  if v_t.joined_count >= v_t.total_slots then raise exception 'All slots are full.'; end if;
  if exists (select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = v_user) then
    raise exception 'You have already joined this tournament.';
  end if;

  if v_t.entry_fee > 0 then
    v_balance := public.wallet_debit(v_user, v_t.entry_fee, 'entry_fee', 'tournament', v_t.id::text,
      'Entry fee — ' || v_t.title, null);
  else
    select balance into v_balance from public.wallets where user_id = v_user;
  end if;

  select g into v_slot
  from generate_series(1, v_t.total_slots) g
  where not exists (
    select 1 from public.tournament_participants p
    where p.tournament_id = v_t.id and p.slot_no = g
  )
  order by random() limit 1;

  if v_slot is null then raise exception 'All slots are full.'; end if;

  insert into public.tournament_participants (tournament_id, user_id, slot_no, ign, game_uid)
  values (v_t.id, v_user, v_slot, v_ign, v_uid);

  update public.tournaments
  set joined_count = joined_count + 1,
      status = case when joined_count + 1 >= total_slots then 'full'::tournament_status else 'upcoming'::tournament_status end
  where id = v_t.id;

  perform public.notify(
    v_t.organiser_id,
    'New player joined',
    coalesce((select username::text from public.profiles where id = v_user), 'A player') ||
      ' joined "' || v_t.title || '" — slot ' || v_slot || '.',
    'match',
    '/organiser/tournaments/' || v_t.id
  );

  return jsonb_build_object(
    'tournament_id', v_t.id,
    'slot_no', v_slot,
    'entry_fee', v_t.entry_fee,
    'wallet_balance', coalesce(v_balance, 0)
  );
end;
$$;

create or replace function public.submit_credentials(
  p_tournament uuid, p_room_id text, p_room_pass text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_player uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can add room details.'; end if;
  if v_t.status not in ('upcoming','full','live') then raise exception 'Room details cannot be changed now.'; end if;
  if now() > v_t.start_time + interval '15 minutes' then raise exception 'Too late to add room details.'; end if;
  if p_room_id is null or trim(p_room_id) = '' or char_length(p_room_id) > 80 then raise exception 'Enter a valid room ID.'; end if;
  if p_room_pass is null or trim(p_room_pass) = '' or char_length(p_room_pass) > 80 then raise exception 'Enter a valid room password.'; end if;

  insert into public.tournament_credentials (tournament_id, room_id, room_pass, updated_by, updated_at)
  values (p_tournament, trim(p_room_id), trim(p_room_pass), v_user, now())
  on conflict (tournament_id) do update
    set room_id = excluded.room_id, room_pass = excluded.room_pass,
        updated_by = excluded.updated_by, updated_at = now();

  for v_player in select user_id from public.tournament_participants where tournament_id = p_tournament loop
    perform public.notify(
      v_player,
      'Room details added',
      'Room ID and password for "' || v_t.title || '" are ready. They unlock 5 minutes before start.',
      'match',
      '/app/tournaments/' || p_tournament
    );
  end loop;

  perform public.write_audit('credentials_submitted', 'tournament', p_tournament::text, null);
end;
$$;

create or replace function public.get_room_credentials(p_tournament uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_c public.tournament_credentials;
  v_reveal timestamptz;
  v_is_player boolean;
  v_privileged boolean;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found.'; end if;

  select exists(select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = v_user)
  into v_is_player;
  v_privileged := public.is_admin() or v_t.organiser_id = v_user;
  if not v_is_player and not v_privileged then raise exception 'Join this tournament to see room details.'; end if;

  v_reveal := v_t.start_time - interval '5 minutes';
  select * into v_c from public.tournament_credentials where tournament_id = p_tournament;

  if not v_privileged and now() < v_reveal then
    return jsonb_build_object('room_id', null, 'room_pass', null, 'reveal_at', v_reveal, 'revealed', false);
  end if;
  if not found then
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

create or replace function public.submit_result(
  p_tournament uuid,
  p_winner uuid,
  p_video text,
  p_screenshot text,
  p_note text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_checker uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can submit the result.'; end if;
  if v_t.status not in ('live','full','upcoming') then raise exception 'Result cannot be submitted for this tournament.'; end if;
  if now() < v_t.start_time then raise exception 'The match has not started yet.'; end if;
  if now() > v_t.start_time + interval '6 hours' then raise exception 'The 6 hour result window has closed.'; end if;
  if v_t.winner_id is not null or v_t.result_submitted_at is not null then raise exception 'Result already submitted.'; end if;
  if p_winner is null or not exists (
    select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_winner
  ) then raise exception 'Choose the winner from joined players.'; end if;
  if p_video is null or p_video !~* '^https?://' then raise exception 'Paste a valid screen recording link (https://...).'; end if;
  if p_screenshot is null or trim(p_screenshot) = '' then raise exception 'Winner screenshot is required.'; end if;
  if p_note is not null and char_length(p_note) > 2000 then raise exception 'Note is too long.'; end if;

  update public.tournaments
  set winner_id = p_winner,
      proof_video_url = trim(p_video),
      proof_screenshot_url = trim(p_screenshot),
      result_note = p_note,
      result_submitted_at = now(),
      status = 'awaiting_verification'
  where id = p_tournament;

  for v_checker in
    select id from public.profiles
    where can_check and check_on and not public.is_banned_now(id) and id <> v_user
  loop
    perform public.notify(
      v_checker,
      'New result to verify',
      'A result for "' || v_t.title || '" is waiting for scam-checker approval.',
      'warning',
      '/checker/review/' || p_tournament
    );
  end loop;

  for v_checker in select id from public.profiles where is_admin loop
    perform public.notify(
      v_checker,
      'Result submitted',
      '"' || v_t.title || '" was submitted and is waiting for checker verification.',
      'info',
      '/admin/tournaments'
    );
  end loop;

  perform public.write_audit('result_submitted', 'tournament', p_tournament::text,
    jsonb_build_object('winner', p_winner, 'video', p_video));
end;
$$;

-- internal settlement (idempotent)
create or replace function public.settle_tournament(p_tournament uuid, p_checker uuid)
returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t public.tournaments;
  v_s public.app_settings;
  v_pool numeric(12,2);
  v_winner_amt numeric(12,2);
  v_org_amt numeric(12,2);
  v_chk_amt numeric(12,2);
  v_adm_amt numeric(12,2);
  v_admin_user uuid;
  v_player record;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status = 'completed' then return coalesce(v_t.payout_total, 0); end if;
  if v_t.winner_id is null then raise exception 'Winner is not set.'; end if;

  v_s := public.settings_row();
  v_pool := round(v_t.entry_fee * v_t.joined_count, 2);
  v_org_amt := round(v_pool * v_s.organiser_share / 100.0, 2);
  v_chk_amt := round(v_pool * v_s.checker_share / 100.0, 2);
  v_adm_amt := round(v_pool * v_s.admin_share / 100.0, 2);
  v_winner_amt := v_pool - v_org_amt - v_chk_amt - v_adm_amt;
  if v_winner_amt < 0 then v_winner_amt := 0; end if;

  v_admin_user := coalesce(
    v_s.owner_id,
    (select id from public.profiles where is_admin order by created_at asc limit 1),
    p_checker
  );

  insert into public.payouts (tournament_id, user_id, role, percent, amount)
  values
    (v_t.id, v_t.winner_id, 'winner', v_s.winner_share, v_winner_amt),
    (v_t.id, v_t.organiser_id, 'organiser', v_s.organiser_share, v_org_amt),
    (v_t.id, p_checker, 'checker', v_s.checker_share, v_chk_amt),
    (v_t.id, v_admin_user, 'admin', v_s.admin_share, v_adm_amt)
  on conflict (tournament_id, role) do nothing;

  -- winner prize is locked for 24h, platform shares are available immediately
  if v_winner_amt > 0 then
    perform public.wallet_credit(v_t.winner_id, v_winner_amt, 'prize', 'tournament', v_t.id::text,
      'Winner prize — ' || v_t.title, now() + interval '24 hours', p_checker);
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
        'Prize for "' || v_t.title || '" is in your wallet. It unlocks for withdrawal in 24 hours.',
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
    'Your tournament "' || v_t.title || '" was verified. Organiser share credited.', 'success', '/organiser');
  perform public.notify(p_checker, 'Verification approved',
    'You approved "' || v_t.title || '". Checker share credited.', 'success', '/checker');

  perform public.write_audit('tournament_settled', 'tournament', v_t.id::text, jsonb_build_object(
    'pool', v_pool, 'winner_amount', v_winner_amt, 'organiser_amount', v_org_amt,
    'checker_amount', v_chk_amt, 'admin_amount', v_adm_amt
  ));
  return v_pool;
end;
$$;

create or replace function public.verify_tournament(
  p_tournament uuid, p_approve boolean, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_pool numeric(12,2);
  v_admin uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status <> 'awaiting_verification' then raise exception 'This result is not awaiting verification.'; end if;
  if v_t.organiser_id = v_user then raise exception 'You cannot verify your own tournament.'; end if;
  if not (public.is_checker() or public.is_admin()) then raise exception 'Checker or admin access required.'; end if;

  if p_approve then
    if v_t.winner_id is null or v_t.proof_video_url is null or v_t.proof_screenshot_url is null then
      raise exception 'Winner and proof are required before approval.';
    end if;
    v_pool := public.settle_tournament(p_tournament, v_user);
    perform public.write_audit('tournament_approved', 'tournament', p_tournament::text,
      jsonb_build_object('pool', v_pool));
    return jsonb_build_object('ok', true, 'pool', v_pool);
  else
    if p_reason is null or char_length(trim(p_reason)) < 3 then
      raise exception 'Give a reason for rejecting the result.';
    end if;
    update public.tournaments
    set status = 'disputed', rejection_reason = trim(p_reason)
    where id = p_tournament;

    perform public.apply_strike(v_t.organiser_id, 'Result rejected: ' || trim(p_reason));
    for v_admin in select id from public.profiles where is_admin loop
      perform public.notify(v_admin, 'Result rejected by checker',
        '"' || v_t.title || '" was rejected: ' || trim(p_reason), 'warning', '/admin/tournaments');
    end loop;
    perform public.notify(v_t.organiser_id, 'Result rejected',
      'Your result for "' || v_t.title || '" was rejected. Reason: ' || trim(p_reason), 'warning',
      '/organiser/tournaments/' || p_tournament);
    perform public.write_audit('tournament_rejected', 'tournament', p_tournament::text,
      jsonb_build_object('reason', p_reason));
    return jsonb_build_object('ok', false);
  end if;
end;
$$;

-- internal cancel+refund (no auth checks)
create or replace function public.cancel_tournament_internal(
  p_tournament uuid, p_reason text, p_by uuid, p_strike boolean default false
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t public.tournaments;
  v_player record;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then return; end if;
  if v_t.status in ('completed','cancelled') then return; end if;

  update public.tournaments
  set status = 'cancelled', cancelled_reason = p_reason, cancelled_by = p_by, settled_at = now()
  where id = p_tournament;

  for v_player in select * from public.tournament_participants where tournament_id = p_tournament loop
    if v_t.entry_fee > 0 and not v_player.refunded then
      perform public.wallet_credit(v_player.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund — ' || v_t.title || ' cancelled', null, p_by);
      update public.tournament_participants set refunded = true where id = v_player.id;
    end if;
    perform public.notify(
      v_player.user_id,
      'Tournament cancelled — refunded',
      '"' || v_t.title || '" was cancelled. ' ||
        case when v_t.entry_fee > 0 then 'Your entry fee was returned to your wallet.' else 'No entry fee was charged.' end,
      'warning',
      '/app/wallet'
    );
  end loop;

  perform public.notify(v_t.organiser_id, 'Tournament cancelled',
    '"' || v_t.title || '" was cancelled. Reason: ' || p_reason, 'warning',
    '/organiser/tournaments/' || p_tournament);

  if p_strike then
    perform public.apply_strike(v_t.organiser_id, 'Tournament cancelled by organiser: ' || p_reason);
  end if;

  perform public.write_audit('tournament_cancelled', 'tournament', p_tournament::text,
    jsonb_build_object('reason', p_reason, 'refunded_count', v_t.joined_count));
end;
$$;

create or replace function public.cancel_tournament(p_tournament uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status in ('completed','cancelled') then raise exception 'This tournament cannot be cancelled.'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then raise exception 'Give a cancellation reason.'; end if;

  if public.is_admin() then
    perform public.cancel_tournament_internal(p_tournament, trim(p_reason), v_user, false);
  elsif v_t.organiser_id = v_user then
    perform public.assert_active(v_user);
    perform public.cancel_tournament_internal(p_tournament, trim(p_reason), v_user, true);
  else
    raise exception 'Only the organiser or admin can cancel this tournament.';
  end if;
end;
$$;

create or replace function public.system_tick()
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t record;
  v_player uuid;
begin
  perform public.release_all_locked();

  -- auto refund anything older than 1 hour past start
  for v_t in
    select id, title, start_time from public.tournaments
    where status in ('upcoming','full','live','awaiting_verification','disputed')
      and start_time + interval '6 hours' < now()
  loop
    perform public.cancel_tournament_internal(
      v_t.id,
      'Auto-cancelled: the match was not completed and approved within 1 hour of start time.',
      null,
      false
    );
  end loop;

  -- room unlock notification (5 minutes before start)
  for v_t in
    select t.id, t.title
    from public.tournaments t
    join public.tournament_credentials c on c.tournament_id = t.id
    where t.status in ('upcoming','full')
      and t.start_time - interval '5 minutes' <= now()
      and t.start_time > now()
  loop
    for v_player in
      select p.user_id from public.tournament_participants p
      where p.tournament_id = v_t.id
        and not exists (
          select 1 from public.notifications n
          where n.user_id = p.user_id
            and n.link = '/app/tournaments/' || v_t.id
            and n.title = 'Room unlocked'
        )
    loop
      perform public.notify(v_player, 'Room unlocked', 'Room ID and password for "' || v_t.title || '" are now available. Open the app to view them.', 'match', '/app/tournaments/' || v_t.id);
    end loop;
  end loop;

  -- move due matches live + reveal credentials
  for v_t in
    update public.tournaments
    set status = 'live'
    where status in ('upcoming','full') and start_time <= now()
    returning id, title, organiser_id
  loop
    for v_player in select user_id from public.tournament_participants where tournament_id = v_t.id loop
      perform public.notify(
        v_player,
        'Match is live',
        'Your match "' || v_t.title || '" has started. Room ID and password are unlocked.',
        'match',
        '/app/tournaments/' || v_t.id
      );
    end loop;
    perform public.notify(v_t.organiser_id, 'Your match is live',
      '"' || v_t.title || '" has started. Submit the result within 6 hours.', 'match',
      '/organiser/tournaments/' || v_t.id);
  end loop;
end;
$$;

-- ---------------- deposits / withdrawals ----------------
create or replace function public.create_deposit(
  p_amount numeric, p_utr text, p_screenshot text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_s public.app_settings;
  v_count integer;
  v_last timestamptz;
  v_id uuid;
  v_admin uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  v_s := public.settings_row();
  if v_s.maintenance_mode then raise exception 'Deposits are paused for maintenance.'; end if;
  if p_amount is null or p_amount < v_s.min_deposit then raise exception 'Minimum deposit is ₹%.', v_s.min_deposit; end if;
  if p_amount > 100000 then raise exception 'Maximum single deposit is ₹100,000.'; end if;
  if p_utr is null or p_utr !~ '^[A-Za-z0-9]{8,22}$' then raise exception 'Enter a valid UTR / reference number.'; end if;
  if p_screenshot is null or trim(p_screenshot) = '' then raise exception 'Payment screenshot is required.'; end if;
  if exists (select 1 from public.deposits where lower(utr) = lower(trim(p_utr))) then
    raise exception 'This UTR has already been submitted.';
  end if;

  select count(*), max(created_at) into v_count, v_last
  from (
    select created_at from public.deposits where user_id = v_user and created_at > now() - interval '24 hours'
    union all
    select created_at from public.withdrawals where user_id = v_user and created_at > now() - interval '24 hours'
  ) x;
  if v_count >= 5 then raise exception 'Request limit reached: maximum 5 deposit/withdrawal requests in 24 hours.'; end if;
  if v_last is not null and v_last > now() - interval '30 minutes' then
    raise exception 'Please wait 30 minutes between payment requests.';
  end if;

  insert into public.deposits (user_id, amount, utr, screenshot_url)
  values (v_user, round(p_amount, 2), upper(trim(p_utr)), trim(p_screenshot))
  returning id into v_id;

  for v_admin in select id from public.profiles where is_admin loop
    perform public.notify(v_admin, 'New deposit request',
      'A player submitted a deposit of ₹' || round(p_amount, 2) || ' for UTR verification.', 'payment', '/admin/payments');
  end loop;

  perform public.write_audit('deposit_requested', 'deposit', v_id::text,
    jsonb_build_object('amount', p_amount, 'utr', upper(trim(p_utr))));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.admin_review_deposit(
  p_id uuid, p_approve boolean, p_note text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_d public.deposits; v_bal numeric(12,2);
begin
  perform public.assert_admin();
  select * into v_d from public.deposits where id = p_id for update;
  if not found then raise exception 'Deposit not found.'; end if;
  if v_d.status <> 'pending' then raise exception 'This deposit was already reviewed.'; end if;
  if v_d.user_id = v_user then raise exception 'You cannot review your own deposit.'; end if;

  if p_approve then
    v_bal := public.wallet_credit(v_d.user_id, v_d.amount, 'deposit', 'deposit', v_d.id::text,
      'Wallet top-up (UTR ' || v_d.utr || ')', null, v_user);
    update public.deposits set status = 'approved', reviewed_by = v_user, reviewed_at = now(),
      admin_note = coalesce(p_note, 'Payment verified') where id = p_id;
    perform public.notify(v_d.user_id, 'Deposit approved',
      '₹' || v_d.amount || ' was added to your wallet. New balance: ₹' || v_bal || '.', 'payment', '/app/wallet');
    perform public.write_audit('deposit_approved', 'deposit', p_id::text,
      jsonb_build_object('amount', v_d.amount, 'user', v_d.user_id));
  else
    update public.deposits set status = 'rejected', reviewed_by = v_user, reviewed_at = now(),
      admin_note = coalesce(p_note, 'Payment could not be verified') where id = p_id;
    perform public.notify(v_d.user_id, 'Deposit rejected',
      'Your deposit of ₹' || v_d.amount || ' was rejected. ' || coalesce(p_note, 'Payment could not be verified.'), 'warning', '/app/wallet');
    perform public.write_audit('deposit_rejected', 'deposit', p_id::text,
      jsonb_build_object('amount', v_d.amount, 'reason', p_note));
  end if;
end;
$$;

create or replace function public.request_withdrawal(
  p_amount numeric, p_upi text, p_phone text, p_qr text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_s public.app_settings;
  v_w public.wallets;
  v_count integer;
  v_last timestamptz;
  v_id uuid;
  v_admin uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  v_s := public.settings_row();
  if p_amount is null or p_amount < v_s.min_withdrawal then raise exception 'Minimum withdrawal is ₹%.', v_s.min_withdrawal; end if;
  if p_amount > 100000 then raise exception 'Maximum withdrawal is ₹100,000.'; end if;
  if p_upi is null or p_upi !~ '^[A-Za-z0-9._\-]{2,}@[A-Za-z]{2,}$' then raise exception 'Enter a valid UPI ID.'; end if;
  if p_phone is null or p_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10 digit mobile number.'; end if;
  if p_qr is null or trim(p_qr) = '' then raise exception 'Upload your UPI QR code image.'; end if;

  select * into v_w from public.wallets where user_id = v_user for update;
  if not found or v_w.balance < p_amount then raise exception 'Insufficient available balance.'; end if;

  select count(*), max(created_at) into v_count, v_last
  from (
    select created_at from public.deposits where user_id = v_user and created_at > now() - interval '24 hours'
    union all
    select created_at from public.withdrawals where user_id = v_user and created_at > now() - interval '24 hours'
  ) x;
  if v_count >= 5 then raise exception 'Request limit reached: maximum 5 deposit/withdrawal requests in 24 hours.'; end if;
  if v_last is not null and v_last > now() - interval '30 minutes' then
    raise exception 'Please wait 30 minutes between payment requests.';
  end if;

  insert into public.withdrawals (user_id, amount, upi_id, qr_url, phone)
  values (v_user, round(p_amount, 2), trim(p_upi), p_qr, trim(p_phone))
  returning id into v_id;

  perform public.wallet_debit(v_user, round(p_amount, 2), 'withdrawal', 'withdrawal', v_id::text,
    'Withdrawal request held for admin payout', null);

  for v_admin in select id from public.profiles where is_admin loop
    perform public.notify(v_admin, 'New withdrawal request',
      'A withdrawal of ₹' || round(p_amount, 2) || ' is waiting for manual payout.', 'payment', '/admin/withdrawals');
  end loop;

  perform public.write_audit('withdrawal_requested', 'withdrawal', v_id::text,
    jsonb_build_object('amount', p_amount, 'upi', p_upi));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.admin_review_withdrawal(
  p_id uuid, p_action text, p_note text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_w public.withdrawals; v_bal numeric(12,2);
begin
  perform public.assert_admin();
  select * into v_w from public.withdrawals where id = p_id for update;
  if not found then raise exception 'Withdrawal not found.'; end if;
  if v_w.status <> 'pending' then raise exception 'This withdrawal was already reviewed.'; end if;
  if v_w.user_id = v_user then raise exception 'You cannot review your own withdrawal.'; end if;

  if p_action = 'paid' then
    update public.withdrawals set status = 'paid', reviewed_by = v_user, reviewed_at = now(),
      admin_note = coalesce(p_note, 'Paid to UPI') where id = p_id;
    perform public.notify(v_w.user_id, 'Withdrawal paid',
      '₹' || v_w.amount || ' was sent to ' || v_w.upi_id || '. Check your UPI app.', 'payment', '/app/wallet');
    perform public.write_audit('withdrawal_paid', 'withdrawal', p_id::text,
      jsonb_build_object('amount', v_w.amount, 'upi', v_w.upi_id));
  elsif p_action = 'reject' then
    v_bal := public.wallet_credit(v_w.user_id, v_w.amount, 'withdrawal_refund', 'withdrawal', v_w.id::text,
      'Withdrawal rejected — amount returned', null, v_user);
    update public.withdrawals set status = 'rejected', reviewed_by = v_user, reviewed_at = now(),
      admin_note = coalesce(p_note, 'Withdrawal rejected') where id = p_id;
    perform public.notify(v_w.user_id, 'Withdrawal rejected',
      '₹' || v_w.amount || ' was returned to your wallet. ' || coalesce(p_note, ''), 'warning', '/app/wallet');
    perform public.write_audit('withdrawal_rejected', 'withdrawal', p_id::text,
      jsonb_build_object('amount', v_w.amount, 'reason', p_note, 'balance', v_bal));
  else
    raise exception 'Unknown withdrawal action.';
  end if;
end;
$$;

-- ---------------- admin management ----------------
create or replace function public.admin_adjust_balance(
  p_user uuid, p_amount numeric, p_note text
) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_bal numeric(12,2);
begin
  perform public.assert_admin();
  if p_user is null then raise exception 'Choose a user.'; end if;
  if p_amount is null or p_amount = 0 then raise exception 'Enter a non-zero amount.'; end if;
  if p_note is null or char_length(trim(p_note)) < 3 then raise exception 'A reason is required.'; end if;
  if abs(p_amount) > 100000 then raise exception 'Single adjustment cannot exceed ₹100,000.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot adjust your own wallet.'; end if;

  if p_amount > 0 then
    v_bal := public.wallet_credit(p_user, p_amount, 'admin_adjust', 'admin', auth.uid()::text,
      trim(p_note), null, auth.uid());
  else
    v_bal := public.wallet_debit(p_user, abs(p_amount), 'admin_adjust', 'admin', auth.uid()::text,
      trim(p_note), auth.uid());
  end if;

  perform public.notify(p_user, 'Wallet updated by admin',
    (case when p_amount > 0 then '₹' || p_amount || ' was added. ' else '₹' || abs(p_amount) || ' was deducted. ' end) ||
    'Reason: ' || trim(p_note) || '. New balance: ₹' || v_bal || '.', 'payment', '/app/wallet');
  perform public.write_audit('balance_adjusted', 'profile', p_user::text,
    jsonb_build_object('amount', p_amount, 'reason', p_note, 'balance', v_bal));
  return v_bal;
end;
$$;

create or replace function public.admin_set_role(
  p_user uuid, p_role text, p_granted boolean
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_p public.profiles; v_s public.app_settings;
begin
  perform public.assert_admin();
  select * into v_p from public.profiles where id = p_user;
  if not found then raise exception 'User not found.'; end if;

  if p_role = 'organiser' then
    update public.profiles set can_organise = p_granted, organise_on = p_granted where id = p_user;
    perform public.notify(p_user, case when p_granted then 'Organiser access granted' else 'Organiser access removed' end,
      case when p_granted then 'You can now create and manage tournaments. Turn it on from Settings → Roles.'
           else 'Your organiser access was removed by admin.' end,
      'admin', '/app/settings');
  elsif p_role = 'checker' then
    update public.profiles set can_check = p_granted, check_on = p_granted where id = p_user;
    perform public.notify(p_user, case when p_granted then 'Scam checker access granted' else 'Checker access removed' end,
      case when p_granted then 'You can now verify match results and recordings.'
           else 'Your checker access was removed by admin.' end,
      'admin', '/app/settings');
  elsif p_role = 'admin' then
    update public.profiles set is_admin = p_granted, admin_access = p_granted where id = p_user;
    if p_granted then
      select * into v_s from public.app_settings where id = 1;
      if v_s.owner_id is null then update public.app_settings set owner_id = p_user where id = 1; end if;
      perform public.notify(p_user, 'Admin access granted',
        'Admin privileges are now active on your account.', 'admin', '/admin');
    end if;
  else
    raise exception 'Unknown role.';
  end if;

  perform public.write_audit('role_changed', 'profile', p_user::text,
    jsonb_build_object('role', p_role, 'granted', p_granted));
end;
$$;

create or replace function public.admin_ban_user(
  p_user uuid, p_duration text, p_reason text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_until timestamptz; v_p public.profiles;
begin
  perform public.assert_admin();
  if p_user = auth.uid() then raise exception 'You cannot ban yourself.'; end if;
  select * into v_p from public.profiles where id = p_user;
  if not found then raise exception 'User not found.'; end if;
  if v_p.is_admin then raise exception 'Remove admin access before banning this account.'; end if;

  if p_duration = 'lift' then
    update public.profiles set is_banned = false, banned_until = null, ban_reason = null where id = p_user;
    update public.bans set lifted_at = now() where user_id = p_user and lifted_at is null;
    perform public.notify(p_user, 'Account restriction lifted', 'Your account is active again.', 'success', '/app');
    perform public.write_audit('ban_lifted', 'profile', p_user::text, null);
    return;
  end if;

  if p_reason is null or char_length(trim(p_reason)) < 3 then raise exception 'A ban reason is required.'; end if;
  v_until := case p_duration
    when '24h' then now() + interval '24 hours'
    when '7d' then now() + interval '7 days'
    when '1m' then now() + interval '1 month'
    when '1y' then now() + interval '1 year'
    when 'permanent' then null
    else null
  end;
  if p_duration not in ('24h','7d','1m','1y','permanent') then raise exception 'Invalid ban duration.'; end if;

  update public.profiles
  set is_banned = true, banned_until = v_until, ban_reason = trim(p_reason),
      organise_on = false, check_on = false
  where id = p_user;

  insert into public.bans (user_id, banned_by, reason, until)
  values (p_user, auth.uid(), trim(p_reason), v_until);

  perform public.notify(p_user, 'Account restricted',
    'Reason: ' || trim(p_reason) || '. ' ||
      case when v_until is null then 'This restriction is permanent.' else 'This restriction ends on ' || to_char(v_until, 'DD Mon YYYY, HH24:MI') || '.' end,
    'ban', '/app/support');
  perform public.write_audit('user_banned', 'profile', p_user::text,
    jsonb_build_object('duration', p_duration, 'reason', p_reason, 'until', v_until));
end;
$$;

create or replace function public.admin_add_wanted(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found.'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then raise exception 'Add a reason.'; end if;
  insert into public.wanted_list (user_id, reason, added_by) values (p_user, trim(p_reason), auth.uid())
  on conflict (user_id) do update set reason = excluded.reason, added_by = excluded.added_by, created_at = now();
  perform public.write_audit('wanted_added', 'profile', p_user::text, jsonb_build_object('reason', p_reason));
end;
$$;

create or replace function public.admin_remove_wanted(p_user uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  delete from public.wanted_list where user_id = p_user;
  perform public.write_audit('wanted_removed', 'profile', p_user::text, null);
end;
$$;

-- ---------------- complaints ----------------
create or replace function public.file_complaint(
  p_against_username text,
  p_category text,
  p_subject text,
  p_message text,
  p_attachment text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_against uuid;
  v_id uuid;
  v_count integer;
  v_admin uuid;
  v_from text;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  if p_subject is null or char_length(trim(p_subject)) < 3 then raise exception 'Add a subject.'; end if;
  if p_message is null or char_length(trim(p_message)) < 10 then raise exception 'Describe the issue in at least 10 characters.'; end if;
  if char_length(p_message) > 4000 then raise exception 'Message is too long.'; end if;

  select count(*) into v_count from public.complaints
  where from_user = v_user and created_at > now() - interval '24 hours';
  if v_count >= 1 then raise exception 'You can send only 1 complaint per day. Please add full details in one complaint.'; end if;

  if p_against_username is not null and trim(p_against_username) <> '' then
    select id into v_against from public.profiles where username = trim(p_against_username)::extensions.citext;
    if not found then raise exception 'That username does not exist.'; end if;
    if v_against = v_user then raise exception 'You cannot report yourself.'; end if;
  end if;

  insert into public.complaints (from_user, against_user, category, subject, message, attachment_url)
  values (v_user, v_against, coalesce(p_category, 'other'), trim(p_subject), trim(p_message), p_attachment)
  returning id into v_id;

  select username::text into v_from from public.profiles where id = v_user;
  for v_admin in select id from public.profiles where is_admin loop
    perform public.notify(v_admin, 'New complaint',
      v_from || ' reported ' || coalesce((select username::text from public.profiles where id = v_against), 'a general issue') ||
      ': ' || trim(p_subject), 'admin', '/admin/complaints');
  end loop;
  perform public.write_audit('complaint_filed', 'complaint', v_id::text,
    jsonb_build_object('against', v_against, 'subject', p_subject));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.admin_resolve_complaint(
  p_id uuid, p_status text, p_reply text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_c public.complaints;
begin
  perform public.assert_admin();
  if p_status not in ('in_review','resolved','dismissed') then raise exception 'Invalid status.'; end if;
  select * into v_c from public.complaints where id = p_id for update;
  if not found then raise exception 'Complaint not found.'; end if;
  update public.complaints
  set status = p_status::complaint_status, admin_reply = p_reply, handled_by = auth.uid(), updated_at = now()
  where id = p_id;
  perform public.notify(v_c.from_user, 'Complaint update',
    'Your complaint "' || v_c.subject || '" is now ' || replace(p_status, '_', ' ') || '. ' || coalesce(p_reply, ''),
    'admin', '/app/support');
  perform public.write_audit('complaint_updated', 'complaint', p_id::text,
    jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.mark_notifications_read()
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.notifications set read = true where user_id = auth.uid() and read = false;
$$;

-- ---------------- platform settings ----------------
create or replace function public.admin_toggle_maintenance(p_enabled boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_t record; v_user uuid := auth.uid();
begin
  perform public.assert_admin();
  update public.app_settings set maintenance_mode = p_enabled where id = 1;

  if p_enabled then
    for v_t in
      select id from public.tournaments
      where status in ('upcoming','full','live','awaiting_verification','disputed')
    loop
      perform public.cancel_tournament_internal(
        v_t.id,
        'Platform is under maintenance. Entry fees have been refunded automatically.',
        v_user,
        false
      );
    end loop;
    perform public.write_audit('maintenance_enabled', 'settings', '1', null);
  else
    perform public.write_audit('maintenance_disabled', 'settings', '1', null);
  end if;
end;
$$;

create or replace function public.admin_update_settings(p_patch jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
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
    maintenance_message = case when p_patch ? 'maintenance_message' then nullif(p_patch->>'maintenance_message','') else maintenance_message end
  where id = 1;

  select * into v_s from public.app_settings where id = 1;
  v_total := v_s.winner_share + v_s.organiser_share + v_s.checker_share + v_s.admin_share;
  if v_total <> 100 then raise exception 'Prize shares must add up to 100%% (currently %).', v_total; end if;
  if v_s.min_deposit < 1 then raise exception 'Minimum deposit must be at least ₹1.'; end if;
  if v_s.min_withdrawal < 1 then raise exception 'Minimum withdrawal must be at least ₹1.'; end if;
  if v_s.upi_id !~ '^[A-Za-z0-9._\-]{2,}@[A-Za-z]{2,}$' then raise exception 'Enter a valid UPI ID.'; end if;

  perform public.write_audit('settings_updated', 'settings', '1', p_patch);
end;
$$;

create or replace function public.admin_upsert_game(p_game jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_name text;
  v_slug text;
  v_modes text[];
  v_teams text[];
begin
  perform public.assert_admin();
  v_name := nullif(trim(p_game->>'name'), '');
  if v_name is null or char_length(v_name) < 2 then raise exception 'Game name is required.'; end if;
  v_slug := coalesce(nullif(trim(p_game->>'slug'), ''),
    lower(regexp_replace(v_name, '[^A-Za-z0-9]+', '-', 'g')));
  v_modes := coalesce(array(select jsonb_array_elements_text(p_game->'modes')), array['Battle Royale']);
  v_teams := coalesce(array(select jsonb_array_elements_text(p_game->'team_types')), array['Solo','Duo','Squad']);
  if array_length(v_modes, 1) is null then v_modes := array['Battle Royale']; end if;
  if array_length(v_teams, 1) is null then v_teams := array['Solo','Duo','Squad']; end if;

  if p_game ? 'id' and (p_game->>'id') <> '' then
    v_id := (p_game->>'id')::uuid;
    update public.games set
      name = v_name, slug = v_slug,
      banner_url = coalesce(nullif(p_game->>'banner_url',''), banner_url),
      modes = case when p_game ? 'modes' then v_modes else modes end,
      team_types = case when p_game ? 'team_types' then v_teams else team_types end,
      is_active = coalesce((p_game->>'is_active')::boolean, is_active),
      sort_order = coalesce((p_game->>'sort_order')::int, sort_order)
    where id = v_id;
    if not found then raise exception 'Game not found.'; end if;
  else
    insert into public.games (name, slug, banner_url, modes, team_types, is_active, sort_order)
    values (v_name, v_slug, nullif(p_game->>'banner_url',''), v_modes, v_teams,
      coalesce((p_game->>'is_active')::boolean, true), coalesce((p_game->>'sort_order')::int, 0))
    returning id into v_id;
  end if;

  perform public.write_audit('game_saved', 'game', v_id::text, jsonb_build_object('name', v_name));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.admin_resolve_dispute(p_tournament uuid, p_action text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_t public.tournaments; v_user uuid := auth.uid();
begin
  perform public.assert_admin();
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status not in ('disputed','awaiting_verification') then raise exception 'This tournament is not in dispute.'; end if;
  if p_action = 'settle' then
    if v_t.winner_id is null or v_t.proof_video_url is null or v_t.proof_screenshot_url is null then
      raise exception 'Winner and proof are missing. Cancel and refund instead.';
    end if;
    perform public.settle_tournament(p_tournament, v_user);
    perform public.notify(v_t.organiser_id, 'Dispute resolved',
      'Admin approved the result for "' || v_t.title || '". Payouts are credited.', 'success', '/organiser');
    perform public.write_audit('dispute_settled', 'tournament', p_tournament::text, null);
  elsif p_action = 'cancel' then
    perform public.cancel_tournament_internal(p_tournament, 'Admin cancelled the match after review. All entries refunded.', v_user, false);
    perform public.write_audit('dispute_cancelled', 'tournament', p_tournament::text, null);
  else
    raise exception 'Invalid dispute action.';
  end if;
end;
$$;

create or replace function public.admin_announce(p_title text, p_body text, p_link text default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_count integer := 0;
begin
  perform public.assert_admin();
  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'Title is required.'; end if;
  if p_body is null or char_length(trim(p_body)) < 3 then raise exception 'Message is required.'; end if;
  insert into public.notifications (user_id, title, body, kind, link)
  select id, trim(p_title), trim(p_body), 'admin', p_link from public.profiles
  where not public.is_banned_now(id);
  get diagnostics v_count = row_count;
  perform public.write_audit('announcement_sent', 'broadcast', null,
    jsonb_build_object('title', p_title, 'recipients', v_count));
  return v_count;
end;
$$;

-- ---------------- admin reads ----------------
create or replace function public.admin_stats()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  perform public.assert_admin();
  select jsonb_build_object(
    'total_wallet', coalesce((select sum(balance + locked) from public.wallets), 0),
    'user_balance', coalesce((select sum(w.balance + w.locked) from public.wallets w
      join public.profiles p on p.id = w.user_id
      where not p.can_organise and not p.can_check and not p.is_admin), 0),
    'organiser_balance', coalesce((select sum(w.balance + w.locked) from public.wallets w
      join public.profiles p on p.id = w.user_id where p.can_organise and not p.is_admin), 0),
    'checker_balance', coalesce((select sum(w.balance + w.locked) from public.wallets w
      join public.profiles p on p.id = w.user_id where p.can_check and not p.can_organise and not p.is_admin), 0),
    'admin_balance', coalesce((select sum(w.balance + w.locked) from public.wallets w
      join public.profiles p on p.id = w.user_id where p.is_admin), 0),
    'held_amount', coalesce((select sum(locked) from public.wallets), 0),
    'collected_fees', coalesce((select -sum(amount) from public.wallet_transactions where kind = 'entry_fee'), 0),
    'deposits_pending', (select count(*) from public.deposits where status = 'pending'),
    'withdrawals_pending', (select count(*) from public.withdrawals where status = 'pending'),
    'withdrawals_locked', coalesce((select sum(amount) from public.withdrawals where status = 'pending'), 0),
    'tournaments_active', (select count(*) from public.tournaments where status in ('upcoming','full','live')),
    'tournaments_verify', (select count(*) from public.tournaments where status = 'awaiting_verification'),
    'complaints_open', (select count(*) from public.complaints where status in ('open','in_review')),
    'users', (select count(*) from public.profiles),
    'organisers', (select count(*) from public.profiles where can_organise),
    'checkers', (select count(*) from public.profiles where can_check),
    'banned', (select count(*) from public.profiles where public.is_banned_now(id))
  ) into v;
  return v;
end;
$$;

create or replace function public.admin_user_detail(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  perform public.assert_admin();
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found.'; end if;
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from public.profiles p where p.id = p_user),
    'wallet', coalesce((select to_jsonb(w) from public.wallets w where w.user_id = p_user),
      jsonb_build_object('user_id', p_user, 'balance', 0, 'locked', 0)),
    'stats', jsonb_build_object(
      'tournaments_joined', (select count(*) from public.tournament_participants where user_id = p_user),
      'tournaments_organised', (select count(*) from public.tournaments where organiser_id = p_user),
      'tournaments_won', (select count(*) from public.tournaments where winner_id = p_user),
      'checks_done', (select count(*) from public.tournaments where verified_by = p_user),
      'deposits_total', coalesce((select sum(amount) from public.deposits where user_id = p_user and status = 'approved'), 0),
      'withdrawals_total', coalesce((select sum(amount) from public.withdrawals where user_id = p_user and status = 'paid'), 0)
    ),
    'transactions', coalesce((
      select jsonb_agg(to_jsonb(t)) from (
        select * from public.wallet_transactions where user_id = p_user order by created_at desc limit 30
      ) t), '[]'::jsonb),
    'tournaments', coalesce((
      select jsonb_agg(to_jsonb(t)) from (
        select * from public.tournaments
        where organiser_id = p_user or exists (
          select 1 from public.tournament_participants tp
          where tp.tournament_id = tournaments.id and tp.user_id = p_user
        )
        order by created_at desc limit 20
      ) t), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;

-- ---------------- execute grants ----------------
-- internal helpers must never be callable through the API
revoke execute on function public.wallet_credit(uuid, numeric, text, text, text, text, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function public.wallet_debit(uuid, numeric, text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.release_locked_for(uuid) from public, anon, authenticated;
revoke execute on function public.release_all_locked() from public, anon, authenticated;
revoke execute on function public.settle_tournament(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.cancel_tournament_internal(uuid, text, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.system_tick() from public, anon, authenticated;
revoke execute on function public.apply_strike(uuid, text) from public, anon, authenticated;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.write_audit(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.settings_row() from public, anon, authenticated;

revoke execute on function public.get_my_wallet() from public, anon;
revoke execute on function public.update_profile(text, text) from public, anon;
revoke execute on function public.toggle_my_role(text, boolean) from public, anon;
revoke execute on function public.join_tournament(uuid, text, text) from public, anon;
revoke execute on function public.create_tournament(uuid, text, text, text, integer, numeric, timestamptz, text, text, text) from public, anon;
revoke execute on function public.submit_credentials(uuid, text, text) from public, anon;
revoke execute on function public.get_room_credentials(uuid) from public, anon;
revoke execute on function public.submit_result(uuid, uuid, text, text, text) from public, anon;
revoke execute on function public.verify_tournament(uuid, boolean, text) from public, anon;
revoke execute on function public.cancel_tournament(uuid, text) from public, anon;
revoke execute on function public.create_deposit(numeric, text, text) from public, anon;
revoke execute on function public.request_withdrawal(numeric, text, text, text) from public, anon;
revoke execute on function public.file_complaint(text, text, text, text, text) from public, anon;
revoke execute on function public.mark_notifications_read() from public, anon;
revoke execute on function public.admin_review_deposit(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_review_withdrawal(uuid, text, text) from public, anon;
revoke execute on function public.admin_adjust_balance(uuid, numeric, text) from public, anon;
revoke execute on function public.admin_set_role(uuid, text, boolean) from public, anon;
revoke execute on function public.admin_ban_user(uuid, text, text) from public, anon;
revoke execute on function public.admin_add_wanted(uuid, text) from public, anon;
revoke execute on function public.admin_remove_wanted(uuid) from public, anon;
revoke execute on function public.admin_resolve_complaint(uuid, text, text) from public, anon;
revoke execute on function public.admin_toggle_maintenance(boolean) from public, anon;
revoke execute on function public.admin_update_settings(jsonb) from public, anon;
revoke execute on function public.admin_upsert_game(jsonb) from public, anon;
revoke execute on function public.admin_resolve_dispute(uuid, text) from public, anon;
revoke execute on function public.admin_announce(text, text, text) from public, anon;
revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.admin_user_detail(uuid) from public, anon;

grant execute on function public.get_my_wallet() to authenticated;
grant execute on function public.update_profile(text, text) to authenticated;
grant execute on function public.toggle_my_role(text, boolean) to authenticated;
grant execute on function public.join_tournament(uuid, text, text) to authenticated;
grant execute on function public.create_tournament(uuid, text, text, text, integer, numeric, timestamptz, text, text, text) to authenticated;
grant execute on function public.submit_credentials(uuid, text, text) to authenticated;
grant execute on function public.get_room_credentials(uuid) to authenticated;
grant execute on function public.submit_result(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.verify_tournament(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_tournament(uuid, text) to authenticated;
grant execute on function public.create_deposit(numeric, text, text) to authenticated;
grant execute on function public.request_withdrawal(numeric, text, text, text) to authenticated;
grant execute on function public.file_complaint(text, text, text, text, text) to authenticated;
grant execute on function public.mark_notifications_read() to authenticated;
grant execute on function public.admin_review_deposit(uuid, boolean, text) to authenticated;
grant execute on function public.admin_review_withdrawal(uuid, text, text) to authenticated;
grant execute on function public.admin_adjust_balance(uuid, numeric, text) to authenticated;
grant execute on function public.admin_set_role(uuid, text, boolean) to authenticated;
grant execute on function public.admin_ban_user(uuid, text, text) to authenticated;
grant execute on function public.admin_add_wanted(uuid, text) to authenticated;
grant execute on function public.admin_remove_wanted(uuid) to authenticated;
grant execute on function public.admin_resolve_complaint(uuid, text, text) to authenticated;
grant execute on function public.admin_toggle_maintenance(boolean) to authenticated;
grant execute on function public.admin_update_settings(jsonb) to authenticated;
grant execute on function public.admin_upsert_game(jsonb) to authenticated;
grant execute on function public.admin_resolve_dispute(uuid, text) to authenticated;
grant execute on function public.admin_announce(text, text, text) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_user_detail(uuid) to authenticated;

-- signup availability is needed before auth
revoke execute on function public.check_signup_available(text, text, text) from public;
grant execute on function public.check_signup_available(text, text, text) to anon, authenticated;
