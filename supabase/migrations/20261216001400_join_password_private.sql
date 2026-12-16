-- tournament passwords were stored on the publicly-readable tournaments row and the
-- 3-argument join_tournament overload skipped the password check entirely, so a join
-- password could be read by anyone and bypassed by calling the shorter overload.
-- Move passwords to a private table, drop the bypass overload, and expose the password
-- only to the organiser/admin through a dedicated RPC.
create table if not exists public.tournament_join_passwords (
  tournament_id uuid primary key references public.tournaments(id) on delete cascade,
  password text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tournament_join_passwords enable row level security;

drop policy if exists join_password_owner_read on public.tournament_join_passwords;
create policy join_password_owner_read on public.tournament_join_passwords
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_join_passwords.tournament_id
        and t.organiser_id = auth.uid()
    )
  );

insert into public.tournament_join_passwords (tournament_id, password)
select id, join_password from public.tournaments
where join_password is not null and trim(join_password) <> ''
on conflict (tournament_id) do nothing;

update public.tournaments set join_password = null where join_password is not null;

-- Remove the overload that accepted a password argument but never checked it.
drop function if exists public.join_tournament(uuid, text, text);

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
     start_time, banner_url, rules, custom_rules,
     split_winner_pct, split_organiser_pct, split_checker_pct, split_admin_pct)
  values
    (v_id, v_user, p_game, trim(p_title), p_mode, p_team_type, p_total_slots, round(p_entry_fee, 2),
     p_start_time, p_banner, coalesce(p_rules, ''), p_custom_rules,
     p_split_winner, p_split_organiser, p_split_checker, p_split_admin);

  if p_join_password is not null then
    insert into public.tournament_join_passwords (tournament_id, password)
    values (v_id, trim(p_join_password));
  end if;

  perform public.write_audit('tournament_created', 'tournament', v_id::text,
    jsonb_build_object('title', p_title, 'entry_fee', p_entry_fee, 'slots', p_total_slots,
      'join_password', p_join_password is not null, 'custom_splits', v_has_splits));

  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.get_tournament_join_password(p_tournament uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_pwd text;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  select organiser_id into v_owner from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found.'; end if;
  if not (public.is_admin() or v_owner = v_user) then
    raise exception 'Only the organiser can view the join password.';
  end if;
  select password into v_pwd from public.tournament_join_passwords where tournament_id = p_tournament;
  return v_pwd;
end;
$$;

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

grant execute on function public.create_tournament(
  uuid, text, text, text, integer, numeric, timestamptz, text, text, text,
  text, numeric, numeric, numeric, numeric
) to authenticated;
grant execute on function public.get_tournament_join_password(uuid) to authenticated;
grant execute on function public.join_tournament(uuid, text, text, text) to authenticated;
