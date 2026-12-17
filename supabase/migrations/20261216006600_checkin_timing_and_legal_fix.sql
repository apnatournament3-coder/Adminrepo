-- 066: check-in uses per-type start window settings; fix legal text typo
create or replace function public.organiser_set_checkin(p_participant uuid, p_checked boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_p record;
  v_s public.app_settings;
  v_open int;
  v_grace int;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select p.id, t.organiser_id, t.status, t.start_time, t.is_user_created
    into v_p
  from public.tournament_participants p
  join public.tournaments t on t.id = p.tournament_id
  where p.id = p_participant
  for update;
  if not found then raise exception 'Participant not found.'; end if;
  if v_p.organiser_id <> v_user then raise exception 'Only the organiser can check players.'; end if;
  if v_p.status not in ('upcoming','full') then raise exception 'Check-in is only available before match start.'; end if;

  v_s := public.settings_row();
  v_open := case when coalesce(v_p.is_user_created, false)
    then coalesce(v_s.user_start_open_minutes, 10)
    else coalesce(v_s.org_start_open_minutes, 10) end;
  v_grace := case when coalesce(v_p.is_user_created, false)
    then coalesce(v_s.user_start_grace_minutes, 5)
    else coalesce(v_s.org_start_grace_minutes, 5) end;

  if now() < v_p.start_time - make_interval(mins => v_open) then
    raise exception 'Check-in opens % minutes before start time.', v_open;
  end if;
  if now() > v_p.start_time + make_interval(mins => v_grace) then
    raise exception 'Check-in window is closed.';
  end if;

  update public.tournament_participants
  set checked_in = coalesce(p_checked,false),
      checked_in_at = case when coalesce(p_checked,false) then now() else null end
  where id = p_participant;
end;
$$;

update public.app_settings
set privacy_policy = replace(
      replace(privacy_policy,
        'Use in-app Support or email Grievance requests are acknowledged within 48 hours.',
        'Use in-app Support or email apnatournament3@gmail.com. Grievance requests are acknowledged within 48 hours.'),
      'email Grievance requests',
      'email apnatournament3@gmail.com Grievance requests')
where id = 1 and privacy_policy like '%email Grievance%';

update public.app_settings
set terms = replace(terms,
      '9. Organisers receive a strike for cancellations or rejected proof. Three strikes suspend organiser tools.',
      '9. Organiser-created tournaments receive a strike for cancellations or rejected proof. User-created tournaments do not receive an organiser strike when proof is rejected. Three strikes suspend organiser tools.')
where id = 1 and terms not like '%User-created tournaments do not receive%';
