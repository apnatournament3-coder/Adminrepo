-- Fixed timing rules (admin panel timing removed). All values are fixed.
-- For a 10:00 start:
--  - room details can be added anytime until 9:50 (10 min before)
--  - joined users get room details/notification at 9:50 (10 min before)
--  - creator must start match by 10:00; grace until 10:05 then auto-cancel
--  - if room details missing by 9:50 => auto-cancel
--  - join closes 10 minutes before start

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
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_game public.games;
  v_id uuid := gen_random_uuid();
  v_settings public.app_settings;
  v_profile public.profiles;
  v_has_splits boolean;
  v_fee numeric(12,2);
  v_join_code text;
  v_is_user boolean;
  v_split_w numeric; v_split_o numeric; v_split_c numeric; v_split_a numeric;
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
  -- FIXED: minimum 15 minutes before start
  if p_start_time is null or p_start_time < now() + interval '15 minutes' then
    raise exception 'Start time must be at least 15 minutes from now.';
  end if;
  if p_start_time > now() + interval '30 days' then raise exception 'Start time is too far away.'; end if;
  if p_rules is null or char_length(p_rules) > 20000 then raise exception 'Rules are too long (max 20,000 characters).'; end if;
  if p_custom_rules is not null and char_length(p_custom_rules) > 20000 then raise exception 'Custom rules are too long.'; end if;
  if p_banner is not null and p_banner !~* '^https?://' then raise exception 'Invalid banner URL.'; end if;
  if p_join_password is not null and trim(p_join_password) <> '' then
    if not (coalesce(v_profile.can_set_tournament_password, false) or coalesce(p_is_private,false)) then
      raise exception 'You do not have permission to set a join password. Ask an admin.';
    end if;
    if char_length(trim(p_join_password)) < 3 or char_length(trim(p_join_password)) > 40 then
      raise exception 'Join password must be 3-40 characters.';
    end if;
  else
    p_join_password := null;
  end if;
  v_has_splits := p_split_winner is not null or p_split_organiser is not null or p_split_checker is not null or p_split_admin is not null;
  if v_has_splits then
    if not coalesce(v_profile.can_set_custom_splits, false) then raise exception 'You do not have permission to set custom prize splits. Ask an admin.'; end if;
    if v_is_user and not coalesce(v_settings.allow_custom_splits_user_tournaments, false) then raise exception 'Custom splits are currently disabled for user-created tournaments.'; end if;
    if p_split_winner is null or p_split_organiser is null or p_split_checker is null or p_split_admin is null then raise exception 'Set all four prize split percentages.'; end if;
    if p_split_winner < 0 or p_split_organiser < 0 or p_split_checker < 0 or p_split_admin < 0 or p_split_winner > 100 or p_split_organiser > 100 or p_split_checker > 100 or p_split_admin > 100 then raise exception 'Each split percentage must be between 0 and 100.'; end if;
    if round(p_split_winner + p_split_organiser + p_split_checker + p_split_admin, 2) <> 100 then raise exception 'Prize split percentages must total 100.'; end if;
    if v_is_user then
      if p_split_winner < 50 then raise exception 'Winner share must be at least 50%% for user-created tournaments.'; end if;
      v_split_w := p_split_winner; v_split_o := 100 - p_split_winner; v_split_c := 0; v_split_a := 0;
    else
      v_split_w := p_split_winner; v_split_o := p_split_organiser; v_split_c := p_split_checker; v_split_a := p_split_admin;
    end if;
  elsif v_is_user then
    v_split_w := greatest(50, least(100, coalesce(v_settings.user_tournament_winner_share, 100))); v_split_o := 100 - v_split_w; v_split_c := 0; v_split_a := 0;
  else
    v_split_w := coalesce(v_settings.winner_share, 70); v_split_o := coalesce(v_settings.organiser_share, 20); v_split_c := coalesce(v_settings.checker_share, 5); v_split_a := coalesce(v_settings.admin_share, 5);
  end if;
  if v_is_user then
    v_fee := greatest(0, coalesce(v_settings.user_tournament_create_fee, 0));
    if v_fee > 0 then
      if not exists (select 1 from public.wallets where user_id = v_user for update) then raise exception 'Wallet not found.'; end if;
      if (select balance from public.wallets where user_id = v_user) < v_fee then raise exception 'Insufficient wallet balance to pay the tournament creation fee of ₹%.', v_fee; end if;
      update public.wallets set balance = balance - v_fee where user_id = v_user;
      insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
      select v_user, 'tournament_create_fee', -v_fee, balance, 'tournament_create', v_id::text, 'Tournament creation fee', v_user
      from public.wallets where user_id = v_user;
    end if;
  end if;
  v_join_code := lpad(floor(random() * 1000000)::text, 6, '0');
  while exists (select 1 from public.tournaments where join_code = v_join_code) loop v_join_code := lpad(floor(random() * 1000000)::text, 6, '0'); end loop;
  insert into public.tournaments
    (id, organiser_id, game_id, title, mode, team_type, total_slots, entry_fee, start_time,
     banner_url, rules, custom_rules, status, is_private, join_code, is_user_created,
     split_winner_pct, split_organiser_pct, split_checker_pct, split_admin_pct)
  values
    (v_id, v_user, p_game, trim(p_title), p_mode, p_team_type, p_total_slots, p_entry_fee, p_start_time,
     nullif(p_banner,''), coalesce(p_rules,''), nullif(p_custom_rules,''), 'upcoming', coalesce(p_is_private, false), v_join_code, v_is_user,
     v_split_w, v_split_o, v_split_c, v_split_a);
  if p_join_password is not null then
    insert into public.tournament_join_passwords (tournament_id, password) values (v_id, trim(p_join_password));
  end if;
  perform public.notify(v_user, 'Tournament created', '"' || trim(p_title) || '" is scheduled. Add room ID/password before 10 minutes of start time.', 'success', '/organiser/tournaments/' || v_id);
  perform public.write_audit('tournament_created', 'tournament', v_id::text, jsonb_build_object('title', p_title, 'entry_fee', p_entry_fee, 'user_created_paid', v_is_user, 'is_private', coalesce(p_is_private,false)));
  return jsonb_build_object('id', v_id, 'join_code', v_join_code);
end;
$$;
-- Join closes 10 minutes before start (fixed)
drop function if exists public.join_tournament(uuid,text,text,text);
create function public.join_tournament(
  p_tournament uuid, p_ign text, p_uid text, p_join_password text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_game public.games;
  v_profile public.profiles;
  v_settings public.app_settings;
  v_expected text;
  v_slot integer;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'Joining is paused for maintenance.'; end if;
  if p_ign is null or char_length(trim(p_ign)) < 2 or char_length(trim(p_ign)) > 30 then raise exception 'Enter your in-game name (2-30 characters).'; end if;
  if p_uid is null or char_length(trim(p_uid)) < 2 or char_length(trim(p_uid)) > 60 then raise exception 'Enter your game UID / player ID.'; end if;
  if p_uid ~ '[<>;]' then raise exception 'Game UID contains invalid characters.'; end if;
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if not (v_t.status in ('upcoming','full')) then raise exception 'This tournament is not open for joining.'; end if;
  if now() >= v_t.start_time - interval '10 minutes' then raise exception 'Joining closes 10 minutes before start time.'; end if;
  if v_t.start_time <= now() then raise exception 'This tournament has already started.'; end if;
  select * into v_game from public.games where id = v_t.game_id;
  if not found then raise exception 'Game is unavailable.'; end if;
  if exists (select 1 from public.bans where user_id = v_user) then raise exception 'Your account is banned from joining tournaments.'; end if;
  if exists (
    select 1 from public.tournament_participants tp
    join public.tournaments t on t.id = tp.tournament_id
    where tp.user_id = v_user and t.game_id = v_t.game_id and t.id <> v_t.id
      and t.status in ('upcoming','full','live','awaiting_verification','disputed')
  ) then raise exception 'You already have an active % tournament. Finish or leave it first.', v_game.name; end if;
  if exists (select 1 from public.tournament_join_passwords where tournament_id = v_t.id and coalesce(trim(password),'') <> '') then
    if p_join_password is null or trim(p_join_password) = '' then raise exception 'A join password is required for this tournament.'; end if;
    select password into v_expected from public.tournament_join_passwords where tournament_id = v_t.id;
    if v_expected is null or v_expected <> trim(p_join_password) then raise exception 'Incorrect tournament password.'; end if;
  end if;
  if exists (select 1 from public.tournament_participants where tournament_id = v_t.id and user_id = v_user) then raise exception 'You have already joined this tournament.'; end if;
  if v_t.joined_count >= v_t.total_slots then raise exception 'This tournament is full.'; end if;
  if exists (select 1 from public.tournament_participants where tournament_id = v_t.id and lower(ign) = lower(trim(p_ign))) then raise exception 'That in-game name is already taken in this tournament.'; end if;
  if v_t.entry_fee > 0 then
    if not exists (select 1 from public.wallets where user_id = v_user for update) then raise exception 'Wallet not found. Contact support.'; end if;
    if (select balance from public.wallets where user_id = v_user) < v_t.entry_fee then raise exception 'Insufficient wallet balance. Add money in your wallet first.'; end if;
    update public.wallets set balance = balance - v_t.entry_fee where user_id = v_user;
    insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
    select v_user, 'entry_fee', -v_t.entry_fee, balance, 'tournament', v_t.id::text, 'Entry fee: ' || v_t.title, v_user
    from public.wallets where user_id = v_user;
  end if;
  v_slot := v_t.joined_count + 1;
  insert into public.tournament_participants(tournament_id, user_id, slot_no, ign, game_uid)
  values (v_t.id, v_user, v_slot, trim(p_ign), trim(p_uid));
  update public.tournaments set joined_count = joined_count + 1, status = case when joined_count + 1 >= total_slots then 'full' else status end where id = v_t.id;
  select * into v_profile from public.profiles where id = v_user;
  perform public.notify(v_t.organiser_id, 'New player joined', coalesce(v_profile.username, 'A player') || ' joined "' || v_t.title || '" (' || (v_slot) || '/' || v_t.total_slots || ').', 'success', '/organiser/tournaments/' || v_t.id);
  perform public.notify(v_user, 'Joined tournament', 'You are in "' || v_t.title || '" as slot #' || v_slot || '. Room details will be visible 10 minutes before start.', 'success', '/app/tournaments/' || v_t.id);
  perform public.write_audit('tournament_joined', 'tournament', v_t.id::text, jsonb_build_object('user', v_user, 'slot', v_slot, 'entry_fee', v_t.entry_fee));
  return jsonb_build_object('slot_no', v_slot);
end;
$$;
-- Room details: can be added anytime, but only until 10 minutes before start (9:50 for 10:00). Must be added by then.
create or replace function public.add_tournament_room(p_tournament uuid, p_room_id text, p_room_pass text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_player record;
  v_reveal timestamptz;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can add room details.'; end if;
  if not (v_t.status in ('upcoming','full','live')) then raise exception 'Room details can only be added for active tournaments.'; end if;
  if p_room_id is null or char_length(trim(p_room_id)) < 2 then raise exception 'Enter a valid room ID.'; end if;
  if p_room_pass is null or char_length(trim(p_room_pass)) < 2 then raise exception 'Enter a valid room password.'; end if;
  -- FIXED: room details must be added before 10 minutes of start
  if now() > v_t.start_time - interval '10 minutes' then raise exception 'Room details must be added at least 10 minutes before start time.'; end if;
  if coalesce(v_t.joined_count,0) < 1 then raise exception 'No players joined yet.'; end if;
  insert into public.tournament_credentials (tournament_id, room_id, room_pass, updated_by, updated_at)
  values (p_tournament, trim(p_room_id), trim(p_room_pass), v_user, now())
  on conflict (tournament_id) do update set room_id = excluded.room_id, room_pass = excluded.room_pass, updated_by = excluded.updated_by, updated_at = now();
  v_reveal := v_t.start_time - interval '10 minutes';
  for v_player in select user_id from public.tournament_participants where tournament_id = p_tournament loop
    perform public.notify(v_player.user_id, 'Room details are ready',
      'Room ID and password for "' || v_t.title || '" will be visible 10 minutes before start. Be ready.',
      'match', '/app/tournaments/' || p_tournament);
  end loop;
  perform public.write_audit('room_added', 'tournament', p_tournament::text, jsonb_build_object('reveal_at', v_reveal));
end;
$$;

-- keep submit_credentials as alias (some code calls it)
create or replace function public.submit_credentials(p_tournament uuid, p_room_id text, p_room_pass text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.add_tournament_room(p_tournament, p_room_id, p_room_pass);
end;
$$;

-- Reveal room details 10 minutes before start
create or replace function public.get_room_credentials(p_tournament uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_c record;
  v_is_participant boolean;
  v_reveal timestamptz;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found.'; end if;
  v_is_participant := exists (select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = v_user);
  if not (v_is_participant or v_t.organiser_id = v_user or public.is_admin()) then
    raise exception 'Only joined players can see room details.';
  end if;
  select room_id, room_pass into v_c from public.tournament_credentials where tournament_id = p_tournament;
  v_reveal := v_t.start_time - interval '10 minutes';
  if now() < v_reveal and v_t.organiser_id <> v_user and not public.is_admin() then
    return jsonb_build_object('locked', true, 'reveal_at', v_reveal);
  end if;
  return jsonb_build_object('locked', false, 'room_id', v_c.room_id, 'room_pass', v_c.room_pass, 'reveal_at', v_reveal);
end;
$$;

-- Start match: allowed from 10 minutes before start until 5 minutes after start.
create or replace function public.organiser_start_match(p_tournament uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can start the match.'; end if;
  if not (v_t.status in ('upcoming','full')) then raise exception 'This match cannot be started now.'; end if;
  if v_t.started_at is not null then raise exception 'Match already started.'; end if;
  if now() < v_t.start_time - interval '10 minutes' then raise exception 'You can start the match only from 10 minutes before start time.'; end if;
  if now() > v_t.start_time + interval '5 minutes' then raise exception 'Start window has expired. This match will be cancelled/refunded.'; end if;
  if not exists (select 1 from public.tournament_credentials c where c.tournament_id=p_tournament and c.room_id is not null and c.room_pass is not null) then
    raise exception 'Add room ID and password before starting the match.';
  end if;
  if coalesce(v_t.joined_count,0) < 1 then raise exception 'No players joined yet.'; end if;
  update public.tournaments set status='live', started_at = coalesce(started_at, now()) where id = p_tournament;
  perform public.write_audit('match_started', 'tournament', p_tournament::text, '{}'::jsonb);
end;
$$;

-- Fixed system tick
create or replace function public.system_tick()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t record;
  v_player record;
begin
  perform public.release_all_locked();

  -- Cancel if room details missing by 10 minutes before start (9:50 for 10:00)
  for v_t in
    select t.id, t.title, t.organiser_id, t.start_time
    from public.tournaments t
    where t.status in ('upcoming','full')
      and t.started_at is null
      and not exists (select 1 from public.tournament_credentials c where c.tournament_id=t.id and c.room_id is not null and c.room_pass is not null)
      and now() >= t.start_time - interval '10 minutes'
  loop
    perform public.cancel_tournament_internal(v_t.id, 'Auto-cancelled: room ID/password were not added 10 minutes before start time.', null, false);
    perform public.apply_strike(v_t.organiser_id, 'Room details missing before deadline: ' || v_t.title);
  end loop;

  -- Cancel if not started within 5 minutes after start (10:05 for 10:00)
  for v_t in
    select t.id, t.title, t.organiser_id, t.start_time
    from public.tournaments t
    where t.status in ('upcoming','full')
      and t.started_at is null
      and now() > t.start_time + interval '5 minutes'
  loop
    perform public.cancel_tournament_internal(v_t.id, 'Auto-cancelled: match was not started within 5 minutes of start time.', null, false);
    perform public.apply_strike(v_t.organiser_id, 'Did not start match on time: ' || v_t.title);
  end loop;

  -- Room unlock notification at 10 minutes before start
  for v_t in
    select t.id, t.title, t.start_time, c.room_id, c.room_pass
    from public.tournaments t
    join public.tournament_credentials c on c.tournament_id = t.id
    where t.status in ('upcoming','full','live')
      and t.room_id is not null
      and now() >= t.start_time - interval '10 minutes'
      and t.start_time > now() - interval '1 hour'
  loop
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
      perform public.notify(v_player.user_id, 'Room unlocked',
        'Slot #' || v_player.slot_no || ' | "' || v_t.title || '" | Room ID: ' || v_t.room_id || ' | Password: ' || v_t.room_pass,
        'match', '/app/tournaments/' || v_t.id);
    end loop;
  end loop;

  -- live matches not completed within fixed 6 hours
  for v_t in
    select id, title, start_time, started_at from public.tournaments where status = 'live'
  loop
    if coalesce(v_t.started_at, v_t.start_time) + interval '6 hours' < now() then
      perform public.cancel_tournament_internal(v_t.id, 'Auto-cancelled: the match was not completed within 6 hours of start time.', null, false);
    end if;
  end loop;

  -- submitted results not verified in fixed window (6h + 1h)
  for v_t in
    select id, title, start_time, started_at, result_submitted_at
    from public.tournaments where status in ('awaiting_verification','disputed')
  loop
    if greatest(
         coalesce(v_t.started_at, v_t.start_time) + interval '6 hours',
         coalesce(v_t.result_submitted_at, now()) + interval '1 hour'
       ) < now() then
      perform public.cancel_tournament_internal(v_t.id, 'Auto-cancelled: the submitted result was not approved within the verification window.', null, false);
    end if;
  end loop;
end;
$$;
