alter table public.tournaments add column if not exists started_at timestamptz;
alter table public.tournaments add column if not exists ended_at timestamptz;
alter table public.tournament_participants add column if not exists checked_in boolean not null default false;
alter table public.tournament_participants add column if not exists checked_in_at timestamptz;

create or replace function public.organiser_set_checkin(p_participant uuid, p_checked boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_p record;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select p.id, t.organiser_id, t.status, t.start_time
    into v_p
  from public.tournament_participants p
  join public.tournaments t on t.id = p.tournament_id
  where p.id = p_participant
  for update;
  if not found then raise exception 'Participant not found.'; end if;
  if v_p.organiser_id <> v_user then raise exception 'Only the organiser can check players.'; end if;
  if v_p.status not in ('upcoming','full') then raise exception 'Check-in is only available before match start.'; end if;
  if now() < v_p.start_time - interval '10 minutes' then raise exception 'Check-in opens 10 minutes before start time.'; end if;
  if now() > v_p.start_time + interval '5 minutes' then raise exception 'Check-in window is closed.'; end if;

  update public.tournament_participants
  set checked_in = coalesce(p_checked,false),
      checked_in_at = case when coalesce(p_checked,false) then now() else null end
  where id = p_participant;
end;
$$;

create or replace function public.organiser_start_match(p_tournament uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_player uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can start the match.'; end if;
  if v_t.status not in ('upcoming','full') then raise exception 'This match cannot be started now.'; end if;
  if now() < v_t.start_time - interval '10 minutes' then raise exception 'You can start from 10 minutes before start time.'; end if;
  if now() > v_t.start_time + interval '5 minutes' then raise exception 'Start window missed. This match will be cancelled.'; end if;

  update public.tournaments set status='live', started_at=now() where id=p_tournament;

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

create or replace function public.organiser_end_match(p_tournament uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can end the match.'; end if;
  if v_t.status <> 'live' then raise exception 'Match must be live before ending.'; end if;
  if v_t.started_at is null then raise exception 'Match was not started.'; end if;

  update public.tournaments set ended_at = now() where id = p_tournament;
  perform public.write_audit('match_ended','tournament',p_tournament::text,null);
end;
$$;

grant execute on function public.organiser_set_checkin(uuid, boolean) to authenticated;
grant execute on function public.organiser_start_match(uuid) to authenticated;
grant execute on function public.organiser_end_match(uuid) to authenticated;
