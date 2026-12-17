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
  p_split_admin numeric default null,
  p_is_private boolean default false
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_game public.games;
  v_id uuid := gen_random_uuid();
  v_settings public.app_settings;
  v_profile public.profiles;
  v_has_splits boolean;
  v_fee numeric(12,2);
  v_admin uuid;
  v_join_code text;
  v_is_user boolean;
  v_split_w numeric; v_split_o numeric; v_split_c numeric; v_split_a numeric;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  v_settings := public.settings_row();
  if v_settings.maintenance_mode then raise exception 'New tournaments are paused for maintenance.'; end if;
  select * into v_profile from public.profiles where id = v_user;
  v_is_user := not coalesce(v_profile.can_organise, false);
  if v_is_user then
    if not (coalesce(v_settings.enable_user_tournament_create, false) or coalesce(v_profile.can_create_user_tournaments, false)) then
      raise exception 'Creating tournaments is currently disabled for your account.';
    end if;
  end if;
  if coalesce(p_is_private, false) and not coalesce(v_settings.allow_private_tournaments, true) then
    raise exception 'Creating private tournaments is currently disabled by admin.';
  end if;
  select * into v_game from public.games where id = p_game and is_active;
  if not found then raise exception 'Choose a valid game.'; end if;
  if p_mode is null or not (p_mode = any(v_game.modes)) then raise exception 'Choose a valid mode for this game.'; end if;
  if p_team_type is null or not (p_team_type = any(v_game.team_types)) then raise exception 'Choose a valid team type.'; end if;
  if p_title is null or char_length(trim(p_title)) < 3 then raise exception 'Tournament name is too short.'; end if;
  if char_length(p_title) > 90 then raise exception 'Tournament name is too long.'; end if;
  if p_total_slots is null or p_total_slots < 2 or p_total_slots > 200 then raise exception 'Slots must be between 2 and 200.'; end if;
  if p_entry_fee is null or p_entry_fee < 0 or p_entry_fee > 10000 then raise exception 'Entry fee must be between 0 and 10,000.'; end if;
  if p_start_time is null or p_start_time < now() + interval '15 minutes' then
    raise exception 'Start time must be at least 15 minutes from now.';
  end if;
  if p_start_time > now() + interval '30 days' then raise exception 'Start time is too far away.'; end if;
  if p_rules is null or char_length(p_rules) > 20000 then raise exception 'Rules are too long (max 20,000 characters).'; end if;
  if p_custom_rules is not null and char_length(p_custom_rules) > 20000 then raise exception 'Custom rules are too long.'; end if;
  if p_banner is not null and p_banner !~* '^https?://' then raise exception 'Invalid banner URL.'; end if;
  if p_join_password is not null and trim(p_join_password) <> '' then
    if not (coalesce(v_profile.can_set_tournament_password, false) or coalesce(p_is_private,false)) then
      raise exception 'You do not have permission to set a join password. Ask an admin.';
    end if;
    if char_length(trim(p_join_password)) < 3 or char_length(trim(p_join_password)) > 40 then
      raise exception 'Join password must be 3-40 characters.';
    end if;
  else
    p_join_password := null;
  end if;
  v_has_splits := p_split_winner is not null or p_split_organiser is not null or p_split_checker is not null or p_split_admin is not null;
  if v_has_splits then
    if not coalesce(v_profile.can_set_custom_splits, false) then raise exception 'You do not have permission to set custom prize splits. Ask an admin.'; end if;
    if v_is_user and not coalesce(v_settings.allow_custom_splits_user_tournaments, false) then raise exception 'Custom splits are currently disabled for user-created tournaments.'; end if;
    if p_split_winner is null or p_split_organiser is null or p_split_checker is null or p_split_admin is null then raise exception 'Set all four prize split percentages.'; end if;
    if p_split_winner < 0 or p_split_organiser < 0 or p_split_checker < 0 or p_split_admin < 0 or p_split_winner > 100 or p_split_organiser > 100 or p_split_checker > 100 or p_split_admin > 100 then raise exception 'Each split percentage must be between 0 and 100.'; end if;
    if round(p_split_winner + p_split_organiser + p_split_checker + p_split_admin, 2) <> 100 then raise exception 'Prize split percentages must total 100.'; end if;
    if v_is_user then
      if p_split_winner < 50 then raise exception 'Winner share must be at least 50%% for user-created tournaments.'; end if;
      v_split_w := p_split_winner; v_split_o := 100 - p_split_winner; v_split_c := 0; v_split_a := 0;
    else
      v_split_w := p_split_winner; v_split_o := p_split_organiser; v_split_c := p_split_checker; v_split_a := p_split_admin;
    end if;
  elsif v_is_user then
    v_split_w := greatest(50, least(100, coalesce(v_settings.user_tournament_winner_share, 100))); v_split_o := 100 - v_split_w; v_split_c := 0; v_split_a := 0;
  else
    v_split_w := coalesce(v_settings.winner_share, 70); v_split_o := coalesce(v_settings.organiser_share, 20); v_split_c := coalesce(v_settings.checker_share, 5); v_split_a := coalesce(v_settings.admin_share, 5);
  end if;
  if v_is_user then
    v_fee := greatest(0, coalesce(v_settings.user_tournament_create_fee, 0));
    if v_fee > 0 then
      if not exists (select 1 from public.wallets where user_id = v_user for update) then raise exception 'Wallet not found.'; end if;
      if (select balance from public.wallets where user_id = v_user) < v_fee then raise exception 'Insufficient wallet balance to pay the tournament creation fee of ₹%.', v_fee; end if;
      update public.wallets set balance = balance - v_fee where user_id = v_user;
      insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
      select v_user, 'tournament_create_fee', -v_fee, balance, 'tournament_create', v_id::text, 'Tournament creation fee', v_user
      from public.wallets where user_id = v_user;

      select id into v_admin from public.profiles where is_admin = true order by created_at asc limit 1;
      if v_admin is not null then
        insert into public.wallets (user_id, balance) values (v_admin, 0) on conflict (user_id) do nothing;
        update public.wallets set balance = balance + v_fee where user_id = v_admin;
        insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
        select v_admin, 'admin_share', v_fee, balance, 'tournament_create', v_id::text, 'User tournament creation fee received', v_user
        from public.wallets where user_id = v_admin;
      end if;
    end if;
  end if;
  v_join_code := lpad(floor(random() * 1000000)::text, 6, '0');
  while exists (select 1 from public.tournaments where join_code = v_join_code) loop v_join_code := lpad(floor(random() * 1000000)::text, 6, '0'); end loop;
  insert into public.tournaments
    (id, organiser_id, game_id, title, mode, team_type, total_slots, entry_fee, start_time,
     banner_url, rules, custom_rules, status, is_private, join_code, is_user_created,
     split_winner_pct, split_organiser_pct, split_checker_pct, split_admin_pct)
  values
    (v_id, v_user, p_game, trim(p_title), p_mode, p_team_type, p_total_slots, p_entry_fee, p_start_time,
     nullif(p_banner,''), coalesce(p_rules,''), nullif(p_custom_rules,''), 'upcoming', coalesce(p_is_private, false), v_join_code, v_is_user,
     v_split_w, v_split_o, v_split_c, v_split_a);
  if p_join_password is not null then
    insert into public.tournament_join_passwords (tournament_id, password) values (v_id, trim(p_join_password));
  end if;
  perform public.notify(v_user, 'Tournament created', '"' || trim(p_title) || '" is scheduled. Add room ID/password before 10 minutes of start time.', 'success', '/organiser/tournaments/' || v_id);
  perform public.write_audit('tournament_created', 'tournament', v_id::text, jsonb_build_object('title', p_title, 'entry_fee', p_entry_fee, 'user_created_paid', v_is_user, 'is_private', coalesce(p_is_private,false), 'create_fee', coalesce(v_fee,0)));
  return jsonb_build_object('id', v_id, 'join_code', v_join_code);
end;
$$;
