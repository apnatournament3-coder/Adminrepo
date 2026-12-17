-- No prize hold: credit immediately after verification/settlement.
-- Any auto-cancel gives strike+points penalty to creator.
create or replace function public.system_tick()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t record;
  v_player record;
begin
  perform public.release_all_locked();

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

  for v_t in
    select t.id, t.title, t.start_time, c.room_id, c.room_pass
    from public.tournaments t
    join public.tournament_credentials c on c.tournament_id=t.id
    where t.status in ('upcoming','full','live')
      and now() >= t.start_time - interval '10 minutes'
      and t.start_time > now() - interval '1 hour'
  loop
    for v_player in
      select p.user_id, p.slot_no from public.tournament_participants p
      where p.tournament_id = v_t.id
        and not exists (
          select 1 from public.notifications n
          where n.user_id = p.user_id and n.link = '/app/tournaments/' || v_t.id and n.title = 'Room unlocked')
    loop
      perform public.notify(v_player.user_id, 'Room unlocked',
        'Slot #' || v_player.slot_no || ' | "' || v_t.title || '" | Room ID: ' || v_t.room_id || ' | Password: ' || v_t.room_pass,
        'match', '/app/tournaments/' || v_t.id);
    end loop;
  end loop;

  for v_t in
    select id, title, organiser_id, start_time, started_at from public.tournaments where status = 'live'
  loop
    if coalesce(v_t.started_at, v_t.start_time) + interval '6 hours' < now() then
      perform public.cancel_tournament_internal(v_t.id, 'Auto-cancelled: match was not completed within 6 hours of start time.', null, false);
      perform public.apply_strike(v_t.organiser_id, 'Match not completed within 6 hours: ' || v_t.title);
    end if;
  end loop;

  for v_t in
    select id, title, organiser_id, start_time, started_at, result_submitted_at
    from public.tournaments where status in ('awaiting_verification','disputed')
  loop
    if greatest(coalesce(v_t.started_at, v_t.start_time) + interval '6 hours', coalesce(v_t.result_submitted_at, now()) + interval '1 hour') < now() then
      perform public.cancel_tournament_internal(v_t.id, 'Auto-cancelled: result was not approved within the verification window.', null, false);
      perform public.apply_strike(v_t.organiser_id, 'Result not approved in time: ' || v_t.title);
    end if;
  end loop;
end;
$$;
