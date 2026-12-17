drop function if exists public.add_tournament_room(uuid,text,text);
create function public.add_tournament_room(p_tournament uuid, p_room_id text, p_room_pass text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_player record;
  v_reveal timestamptz;
  v_s public.app_settings;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can add room details.'; end if;
  if not (v_t.status in ('upcoming','full','live')) then raise exception 'Room details can only be added for active tournaments.'; end if;
  if p_room_id is null or char_length(trim(p_room_id)) < 2 then raise exception 'Enter a valid room ID.'; end if;
  if p_room_pass is null or char_length(trim(p_room_pass)) < 2 then raise exception 'Enter a valid room password.'; end if;
  v_s := public.settings_row();
  if now() > v_t.start_time + make_interval(mins => coalesce(v_s.room_add_grace_minutes_after_start, 15)) then raise exception 'Too late to add room details.'; end if;
  if coalesce(v_t.joined_count,0) < 1 then raise exception 'No players joined yet.'; end if;

  update public.tournaments
  set room_id = trim(p_room_id), room_pass = trim(p_room_pass), room_added_at = now()
  where id = p_tournament;

  v_reveal := v_t.start_time - make_interval(mins => coalesce(v_s.room_reveal_minutes_before_start, 5));
  for v_player in select user_id from public.tournament_participants where tournament_id = p_tournament loop
    perform public.notify(v_player.user_id, 'Room details are ready',
      'Room ID and password for "' || v_t.title || '" are ready. They unlock before start.',
      'match', '/app/tournaments/' || p_tournament);
  end loop;
  perform public.write_audit('room_added', 'tournament', p_tournament::text, jsonb_build_object('reveal_at', v_reveal));
end;
$$;
