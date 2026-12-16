-- notifications.kind has a CHECK constraint that does not allow 'credit'.
-- report_and_ban_cheater used it for refund notifications, so the whole report RPC
-- failed whenever it tried to refund other players. Use an allowed kind.
create or replace function public.report_and_ban_cheater(
  p_tournament uuid,
  p_player uuid,
  p_reason text,
  p_penalise_organiser boolean default false
) returns void language plpgsql security definer set search_path = public, pg_temp as $$

declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_p record;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Give a reason (at least 3 characters).'; end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;

  if not (public.is_admin() or v_t.organiser_id = v_user or public.is_checker()) then
    raise exception 'You are not allowed to report in this tournament.';
  end if;

  if v_t.ended_at is null then raise exception 'Match has not ended yet.'; end if;
  if now() > v_t.ended_at + interval '10 hours' then raise exception 'The 10-hour report window has closed.'; end if;

  if not exists (select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_player) then
    raise exception 'Player is not part of this tournament.';
  end if;

  if p_player = v_t.organiser_id then raise exception 'Cannot ban the organiser from this action.'; end if;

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
    for v_p in
      select user_id from public.tournament_participants where tournament_id = p_tournament and user_id <> p_player
    loop
      perform public.wallet_credit(v_p.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund: match ended unfair due to suspected cheating/hacking.', null);
      perform public.notify(
        v_p.user_id,
        'Refund issued',
        'Match "' || v_t.title || '" ended unfair due to suspected cheating/hacking. Your entry fee has been refunded.',
        'payment',
        '/app/wallet'
      );
    end loop;
    update public.tournaments set status = 'cancelled' where id = p_tournament;
  end if;

  if p_penalise_organiser then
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

create or replace function public.report_and_ban_cheater(
  p_tournament uuid,
  p_player uuid,
  p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$

declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_p record;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Give a reason (at least 3 characters).'; end if;

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;

  if not (public.is_admin() or v_t.organiser_id = v_user or public.is_checker()) then
    raise exception 'You are not allowed to report in this tournament.';
  end if;

  if v_t.ended_at is null then raise exception 'Match has not ended yet.'; end if;
  if now() > v_t.ended_at + interval '10 hours' then raise exception 'The 10-hour report window has closed.'; end if;

  if not exists (select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_player) then
    raise exception 'Player is not part of this tournament.';
  end if;

  if p_player = v_t.organiser_id then raise exception 'Cannot ban the organiser from this action.'; end if;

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
    for v_p in
      select user_id from public.tournament_participants where tournament_id = p_tournament and user_id <> p_player
    loop
      perform public.wallet_credit(v_p.user_id, v_t.entry_fee, 'refund', 'tournament', v_t.id::text,
        'Refund: match ended unfair due to suspected cheating/hacking.', null);
      perform public.notify(
        v_p.user_id,
        'Refund issued',
        'Match "' || v_t.title || '" ended unfair due to suspected cheating/hacking. Your entry fee has been refunded.',
        'payment',
        '/app/wallet'
      );
    end loop;
    update public.tournaments set status = 'cancelled' where id = p_tournament;
  end if;

  perform public.write_audit('player_banned_fair_report', 'tournament', p_tournament::text,
    jsonb_build_object('banned_user', p_player, 'reported_by', v_user, 'reason', left(trim(p_reason),500)));

  perform public.notify(
    v_t.organiser_id,
    'Player banned',
    'A reported player was banned for unfair play in "' || v_t.title || '". Refunds issued to other players where applicable.',
    'warning',
    '/app/tournaments/' || p_tournament::text
  );
end;

$$;
