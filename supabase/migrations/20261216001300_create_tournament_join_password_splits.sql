-- The 13-argument create_tournament overload accepted p_join_password and the four
-- custom split percentages but never stored them (it only inserted the base columns),
-- so tournament join passwords and custom prize splits silently did nothing.
-- Store them and enforce the admin-granted permissions server-side.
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
  p_split_admin numeric default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games;
  v_id uuid := gen_random_uuid();
  v_settings public.app_settings;
  v_profile public.profiles;
  v_has_splits boolean;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  if not public.is_organiser() then raise exception 'Organiser access is not active on this account.'; end if;

  select * into v_profile from public.profiles where id = v_user;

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

  if p_join_password is not null and trim(p_join_password) <> '' then
    if not coalesce(v_profile.can_set_tournament_password, false) then
      raise exception 'You do not have permission to set a join password. Ask an admin.';
    end if;
    if char_length(trim(p_join_password)) < 3 or char_length(trim(p_join_password)) > 40 then
      raise exception 'Join password must be 3-40 characters.';
    end if;
  else
    p_join_password := null;
  end if;

  v_has_splits := p_split_winner is not null or p_split_organiser is not null
    or p_split_checker is not null or p_split_admin is not null;
  if v_has_splits then
    if not coalesce(v_profile.can_set_custom_splits, false) then
      raise exception 'You do not have permission to set custom prize splits. Ask an admin.';
    end if;
    if p_split_winner is null or p_split_organiser is null or p_split_checker is null or p_split_admin is null then
      raise exception 'Set all four prize split percentages.';
    end if;
    if p_split_winner < 0 or p_split_organiser < 0 or p_split_checker < 0 or p_split_admin < 0
       or p_split_winner > 100 or p_split_organiser > 100 or p_split_checker > 100 or p_split_admin > 100 then
      raise exception 'Each split percentage must be between 0 and 100.';
    end if;
    if round(p_split_winner + p_split_organiser + p_split_checker + p_split_admin, 2) <> 100 then
      raise exception 'Prize split percentages must total 100.';
    end if;
  end if;

  insert into public.tournaments
    (id, organiser_id, game_id, title, mode, team_type, total_slots, entry_fee,
     start_time, banner_url, rules, custom_rules, join_password,
     split_winner_pct, split_organiser_pct, split_checker_pct, split_admin_pct)
  values
    (v_id, v_user, p_game, trim(p_title), p_mode, p_team_type, p_total_slots, round(p_entry_fee, 2),
     p_start_time, p_banner, coalesce(p_rules, ''), p_custom_rules,
     nullif(trim(coalesce(p_join_password, '')), ''),
     p_split_winner, p_split_organiser, p_split_checker, p_split_admin);

  perform public.write_audit('tournament_created', 'tournament', v_id::text,
    jsonb_build_object('title', p_title, 'entry_fee', p_entry_fee, 'slots', p_total_slots,
      'join_password', p_join_password is not null, 'custom_splits', v_has_splits));

  return jsonb_build_object('id', v_id);
end;
$$;

grant execute on function public.create_tournament(
  uuid, text, text, text, integer, numeric, timestamptz, text, text, text,
  text, numeric, numeric, numeric, numeric
) to authenticated;
