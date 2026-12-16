-- Security hardening pass (2026-12-16)
-- 1. Lock down the public_profiles view (SECURITY DEFINER owner view was writable by anon/authenticated).
-- 2. Drop legacy create_tournament overloads, the 3-arg report_and_ban_cheater overload and the dummy promo function.
-- 3. Remove the obsolete tournaments.join_password column (passwords live in tournament_join_passwords).
-- 4. Tighten report_and_ban_cheater permissions and validation, block self/own-organiser joining.
-- 5. Give submitted results a verification grace window before auto-refund.
-- 6. Keep profiles.email in sync with auth.users.email via a trigger instead of client writes.
-- 7. Revoke direct write grants on every public table/sequence and PUBLIC/anon execute on internal functions.

-- ---------------------------------------------------------------- deprecated objects
drop function if exists public.maybe_send_promo_notification(text);
drop function if exists public.report_and_ban_cheater(uuid, uuid, text);
drop function if exists public.create_tournament(uuid, text, text, text, integer, numeric, timestamptz, text, text, text);
drop function if exists public.create_tournament(uuid, text, text, text, integer, numeric, timestamptz, text, text, text, text);

alter table public.tournaments drop column if exists join_password;

-- ---------------------------------------------------------------- report_and_ban_cheater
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

  if v_t.ended_at is null then raise exception 'Match has not ended yet.'; end if;
  if now() > v_t.ended_at + interval '10 hours' then raise exception 'The 10-hour report window has closed.'; end if;

  if p_player is null or p_player = v_user then
    raise exception 'Choose a different player.';
  end if;
  if p_player = v_t.organiser_id then
    raise exception 'Cannot ban the organiser from this action.';
  end if;
  if not exists (
    select 1 from public.tournament_participants
    where tournament_id = p_tournament and user_id = p_player
  ) then
    raise exception 'Player is not part of this tournament.';
  end if;

  select * into v_p from public.profiles where id = p_player for update;
  if not found then raise exception 'Player not found.'; end if;
  if v_p.is_admin then raise exception 'Cannot ban an admin account from this action.'; end if;
  if v_p.is_banned then raise exception 'This player is already banned.'; end if;

  update public.profiles
  set is_banned = true, banned_until = null, points = 0
  where id = p_player;

  perform public.notify(
    p_player,
    'Account banned',
    'Your account was banned for unfair play (suspected cheating/hacking) in "' || v_t.title || '".',
    'ban',
    '/app/support'
  );

  if v_t.status not in ('completed','cancelled') and v_t.entry_fee > 0 then
    for v_part in
      select user_id from public.tournament_participants
      where tournament_id = p_tournament and user_id <> p_player
    loop
      perform public.wallet_credit(v_part.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund: match ended unfair due to suspected cheating/hacking.', null);
      perform public.notify(
        v_part.user_id,
        'Refund issued',
        'Match "' || v_t.title || '" ended unfair due to suspected cheating/hacking. Your entry fee has been refunded.',
        'payment',
        '/app/wallet'
      );
    end loop;
    update public.tournaments set status = 'cancelled', cancelled_reason = 'Cancelled: cheating reported', settled_at = now() where id = p_tournament;
  end if;

  if p_penalise_organiser and v_t.organiser_id is not null then
    perform public.apply_strike(v_t.organiser_id, 'Reported for unfair match handling: ' || v_t.title);
  end if;

  perform public.write_audit('player_banned_fair_report', 'tournament', p_tournament::text,
    jsonb_build_object('banned_user', p_player, 'reported_by', v_user, 'reason', left(trim(p_reason),500), 'penalise_organiser', p_penalise_organiser));

  perform public.notify(
    v_t.organiser_id,
    'Player banned (report)',
    'A player was banned for unfair play in "' || v_t.title || '". Refunds issued to others where applicable.',
    'warning',
    '/organiser/tournaments/' || p_tournament::text
  );
end;
$$;

-- ---------------------------------------------------------------- join_tournament (no self-joining)
create or replace function public.join_tournament(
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
  v_settings public.app_settings;
  v_slot integer;
  v_balance numeric(12,2);
  v_ign text := trim(p_ign);
  v_uid text := trim(p_uid);
  v_pwd text;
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
  if v_t.organiser_id = v_user then
    raise exception 'Organisers cannot join their own tournament.';
  end if;
  if v_t.status <> 'upcoming' then
    raise exception 'Joining is closed for this tournament.';
  end if;
  if now() >= v_t.start_time then raise exception 'This tournament has already started.'; end if;
  if now() >= v_t.start_time - interval '5 minutes' then raise exception 'Joining closes 5 minutes before start time.'; end if;
  if v_t.joined_count >= v_t.total_slots then raise exception 'All slots are full.'; end if;

  select password into v_pwd from public.tournament_join_passwords where tournament_id = p_tournament;
  if v_pwd is not null and v_pwd <> '' then
    if p_join_password is null or trim(p_join_password) <> v_pwd then
      raise exception 'Incorrect tournament password.';
    end if;
  end if;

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

-- ---------------------------------------------------------------- system_tick
create or replace function public.system_tick()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_t record;
  v_player record;
begin
  perform public.release_all_locked();

  -- auto cancel if organiser did not start within 5 minutes after start time (or creds missing)
  for v_t in
    select t.id, t.title, t.organiser_id,
           exists(select 1 from public.tournament_credentials c where c.tournament_id=t.id) as has_creds
    from public.tournaments t
    where t.status in ('upcoming','full')
      and t.started_at is null
      and t.start_time + interval '5 minutes' < now()
  loop
    perform public.cancel_tournament_internal(
      v_t.id,
      case when not v_t.has_creds
        then 'Auto-cancelled: room ID/password were not added before start time.'
        else 'Auto-cancelled: organiser did not start the match within 5 minutes of start time.'
      end,
      null,
      false
    );
    perform public.apply_strike(
      v_t.organiser_id,
      case when not v_t.has_creds
        then 'Room details missing at start time: ' || v_t.title
        else 'Did not start match on time: ' || v_t.title
      end
    );
  end loop;

  -- room unlock notification (5 minutes before start) with room details + slot
  for v_t in
    select t.id, t.title, c.room_id, c.room_pass
    from public.tournaments t
    join public.tournament_credentials c on c.tournament_id = t.id
    where t.status in ('upcoming','full')
      and t.start_time - interval '5 minutes' <= now()
      and t.start_time > now()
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
      perform public.notify(
        v_player.user_id,
        'Room unlocked',
        'Slot #' || v_player.slot_no || ' | "' || v_t.title || '" | Room ID: ' || v_t.room_id || ' | Password: ' || v_t.room_pass,
        'match',
        '/app/tournaments/' || v_t.id
      );
    end loop;
  end loop;

  -- live matches where no result was submitted within 6 hours of start
  for v_t in
    select id, title from public.tournaments
    where status = 'live'
      and coalesce(started_at, start_time) + interval '6 hours' < now()
  loop
    perform public.cancel_tournament_internal(
      v_t.id,
      'Auto-cancelled: the match was not completed within 6 hours of start time.',
      null,
      false
    );
  end loop;

  -- submitted results get at least 1 hour after submission (or the rest of the 6-hour window, whichever is later) to be verified
  for v_t in
    select id, title from public.tournaments
    where status in ('awaiting_verification','disputed')
      and greatest(
        coalesce(started_at, start_time) + interval '6 hours',
        coalesce(result_submitted_at, now()) + interval '1 hour'
      ) < now()
  loop
    perform public.cancel_tournament_internal(
      v_t.id,
      'Auto-cancelled: the submitted result was not approved within the verification window.',
      null,
      false
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------- profile email sync
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
    set email = lower(trim(new.email)), updated_at = now()
    where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_sync on auth.users;
create trigger on_auth_user_email_sync
  after update of email on auth.users
  for each row execute function public.sync_profile_email();

-- ---------------------------------------------------------------- grants
-- public_profiles is a security-definer view: it must be read-only.
revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to authenticated, service_role;

-- Direct writes are never allowed from client roles; every write goes through a SECURITY DEFINER RPC.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

-- anon only needs read access to settings and games (used by public/auth screens).
revoke select on all tables in schema public from anon;
grant select on public.app_settings, public.games to anon;

-- Secrets, throttles, room credentials and join passwords are never read directly by clients.
revoke select on public.app_secrets, public.auth_throttle, public.admin_attempts,
  public.tournament_credentials, public.tournament_join_passwords from authenticated;

-- Internal / trigger functions are not callable by clients.
revoke all on all functions in schema public from public;
revoke all on all functions in schema public from anon;
grant execute on function public.check_signup_available(text, text, text) to anon;
revoke all on function public.handle_new_user() from authenticated, anon, public;
revoke all on function public.update_timestamp() from authenticated, anon, public;
revoke all on function public.rls_auto_enable() from authenticated, anon, public;
revoke all on function public.sync_profile_email() from authenticated, anon, public;

-- Re-assert explicit grants for client-facing RPCs (helpers used by RLS included).
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_checker() to authenticated, service_role;
grant execute on function public.is_organiser() to authenticated, service_role;
grant execute on function public.is_banned_now(uuid) to authenticated, service_role;
grant execute on function public.assert_active(uuid) to authenticated, service_role;
grant execute on function public.assert_admin() to authenticated, service_role;

grant execute on function public.join_tournament(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.report_and_ban_cheater(uuid, uuid, text, boolean) to authenticated, service_role;
grant execute on function public.get_tournament_join_password(uuid) to authenticated, service_role;
grant execute on function public.create_auto_notification(text, text, text, text) to authenticated, service_role;
grant execute on function public.create_tournament(uuid, text, text, text, integer, numeric, timestamptz, text, text, text, text, numeric, numeric, numeric, numeric) to authenticated, service_role;
grant execute on function public.organiser_start_match(uuid) to authenticated, service_role;
grant execute on function public.organiser_end_match(uuid) to authenticated, service_role;
grant execute on function public.organiser_set_checkin(uuid, boolean) to authenticated, service_role;
grant execute on function public.update_profile(text, text) to authenticated, service_role;
grant execute on function public.toggle_my_role(text, boolean) to authenticated, service_role;
grant execute on function public.admin_adjust_points(uuid, integer, text) to authenticated, service_role;
grant execute on function public.admin_adjust_strikes(uuid, integer, text) to authenticated, service_role;
grant execute on function public.admin_set_tournament_password_permission(uuid, boolean) to authenticated, service_role;
grant execute on function public.admin_set_custom_splits_permission(uuid, boolean) to authenticated, service_role;
grant execute on function public.admin_set_tournament_private(uuid, boolean) to authenticated, service_role;
