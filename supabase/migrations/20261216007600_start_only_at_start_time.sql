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
  if now() < v_t.start_time then raise exception 'You can start the match only at start time (until 5 minutes after start).'; end if;
  if now() > v_t.start_time + interval '5 minutes' then raise exception 'Start window has expired. This match will be cancelled/refunded.'; end if;
  if not exists (select 1 from public.tournament_credentials c where c.tournament_id=p_tournament and c.room_id is not null and c.room_pass is not null) then
    raise exception 'Add room ID and password before starting the match.';
  end if;
  if coalesce(v_t.joined_count,0) < 1 then raise exception 'No players joined yet.'; end if;
  update public.tournaments set status='live', started_at = coalesce(started_at, now()) where id = p_tournament;
  perform public.write_audit('match_started', 'tournament', p_tournament::text, '{}'::jsonb);
end;
$$;
