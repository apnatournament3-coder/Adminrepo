drop function if exists public.join_tournament(uuid,text,text,text);
create function public.join_tournament(
  p_tournament uuid, p_ign text, p_uid text, p_password text default null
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
  v_cutoff interval;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'Joining is paused for maintenance.'; end if;

  if p_ign is null or char_length(trim(p_ign)) < 2 or char_length(trim(p_ign)) > 30 then
    raise exception 'Enter your in-game name (2-30 characters).';
  end if;
  if p_uid is null or char_length(trim(p_uid)) < 2 or char_length(trim(p_uid)) > 60 then
    raise exception 'Enter your game UID / player ID.';
  end if;
  if p_uid ~ '[<>;]' then raise exception 'Game UID contains invalid characters.'; end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if not (v_t.status in ('upcoming','full')) then raise exception 'This tournament is not open for joining.'; end if;
  v_cutoff := make_interval(mins => coalesce(v_settings.join_close_minutes_before_start, 5));
  if now() >= v_t.start_time - v_cutoff then raise exception 'Joining closes before start time.'; end if;
  if v_t.start_time <= now() then raise exception 'This tournament has already started.'; end if;

  select * into v_game from public.games where id = v_t.game_id;
  if not found then raise exception 'Game is unavailable.'; end if;
  if v_game.requires_uid and p_uid is null then raise exception 'A game UID is required for %.', v_game.name; end if;

  if exists (select 1 from public.bans where user_id = v_user) then
    raise exception 'Your account is banned from joining tournaments.';
  end if;
  if exists (
    select 1 from public.tournament_participants tp
    join public.tournaments t on t.id = tp.tournament_id
    where tp.user_id = v_user and t.game_id = v_t.game_id and t.id <> v_t.id
      and t.status in ('upcoming','full','live','awaiting_verification','disputed')
  ) then
    raise exception 'You already have an active % tournament. Finish or leave it first.', v_game.name;
  end if;

  if v_t.join_password_hash is not null then
    if p_password is null then raise exception 'A join password is required for this tournament.'; end if;
    select password into v_expected from public.tournament_join_passwords where tournament_id = v_t.id;
    if v_expected is null or v_expected <> trim(p_password) then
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
    select v_user, 'entry_debit', -v_t.entry_fee, balance, 'tournament', v_t.id::text, 'Entry fee: ' || v_t.title, v_user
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

  perform public.write_audit('tournament_joined', 'tournament', v_t.id::text,
    jsonb_build_object('user', v_user, 'slot', v_slot, 'entry_fee', v_t.entry_fee));
  return jsonb_build_object('slot_no', v_slot);
end;
$$;
