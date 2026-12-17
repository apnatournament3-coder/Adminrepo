-- 069: global toggle to disable admin data cleanup/delete tools
alter table public.app_settings
  add column if not exists enable_admin_cleanup boolean not null default false;

update public.app_settings
set enable_admin_cleanup = coalesce(enable_admin_cleanup, false)
where id = 1;

CREATE OR REPLACE FUNCTION public.admin_update_settings(p_patch jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_s public.app_settings;
  v_total integer;
begin
  perform public.assert_admin();
  select * into v_s from public.app_settings where id = 1;

  update public.app_settings set
    upi_id = coalesce(nullif(trim(p_patch->>'upi_id'), ''), upi_id),
    upi_name = coalesce(nullif(trim(p_patch->>'upi_name'), ''), upi_name),
    upi_qr_url = case when p_patch ? 'upi_qr_url' then nullif(p_patch->>'upi_qr_url','') else upi_qr_url end,
    winner_share = case when p_patch ? 'winner_share' then (p_patch->>'winner_share')::int else winner_share end,
    organiser_share = case when p_patch ? 'organiser_share' then (p_patch->>'organiser_share')::int else organiser_share end,
    checker_share = case when p_patch ? 'checker_share' then (p_patch->>'checker_share')::int else checker_share end,
    admin_share = case when p_patch ? 'admin_share' then (p_patch->>'admin_share')::int else admin_share end,
    min_deposit = case when p_patch ? 'min_deposit' then (p_patch->>'min_deposit')::numeric else min_deposit end,
    min_withdrawal = case when p_patch ? 'min_withdrawal' then (p_patch->>'min_withdrawal')::numeric else min_withdrawal end,
    razorpay_enabled = case when p_patch ? 'razorpay_enabled' then (p_patch->>'razorpay_enabled')::boolean else razorpay_enabled end,
    razorpay_key_id = case when p_patch ? 'razorpay_key_id' then nullif(p_patch->>'razorpay_key_id','') else razorpay_key_id end,
    stripe_enabled = case when p_patch ? 'stripe_enabled' then (p_patch->>'stripe_enabled')::boolean else stripe_enabled end,
    stripe_pk = case when p_patch ? 'stripe_pk' then nullif(p_patch->>'stripe_pk','') else stripe_pk end,
    privacy_policy = case when p_patch ? 'privacy_policy' then p_patch->>'privacy_policy' else privacy_policy end,
    terms = case when p_patch ? 'terms' then p_patch->>'terms' else terms end,
    support_email = case when p_patch ? 'support_email' then nullif(p_patch->>'support_email','') else support_email end,
    announcement = case when p_patch ? 'announcement' then nullif(p_patch->>'announcement','') else announcement end,
    app_version = case when p_patch ? 'app_version' then coalesce(nullif(p_patch->>'app_version',''), app_version) else app_version end,
    min_app_version = case when p_patch ? 'min_app_version' then coalesce(nullif(p_patch->>'min_app_version',''), min_app_version) else min_app_version end,
    update_url = case when p_patch ? 'update_url' then nullif(trim(p_patch->>'update_url'), '') else update_url end,
    force_update = case when p_patch ? 'force_update' then (p_patch->>'force_update')::boolean else force_update end,
    auto_notify = case when p_patch ? 'auto_notify' then (p_patch->>'auto_notify')::boolean else auto_notify end,
    logo_tap_admin = case when p_patch ? 'logo_tap_admin' then (p_patch->>'logo_tap_admin')::boolean else logo_tap_admin end,
    maintenance_message = case when p_patch ? 'maintenance_message' then nullif(p_patch->>'maintenance_message','') else maintenance_message end,
    enable_user_tournament_create = case when p_patch ? 'enable_user_tournament_create' then (p_patch->>'enable_user_tournament_create')::boolean else enable_user_tournament_create end,
    user_tournament_create_fee = case when p_patch ? 'user_tournament_create_fee' then (p_patch->>'user_tournament_create_fee')::numeric else user_tournament_create_fee end,
    tournament_promotion_fee = case when p_patch ? 'tournament_promotion_fee' then (p_patch->>'tournament_promotion_fee')::numeric else tournament_promotion_fee end,
    tournament_promotion_minutes = case when p_patch ? 'tournament_promotion_minutes' then (p_patch->>'tournament_promotion_minutes')::int else tournament_promotion_minutes end,
    promo_show_always = case when p_patch ? 'promo_show_always' then (p_patch->>'promo_show_always')::boolean else promo_show_always end,
    allow_private_tournaments = case when p_patch ? 'allow_private_tournaments' then (p_patch->>'allow_private_tournaments')::boolean else allow_private_tournaments end,
    allow_custom_splits_user_tournaments = case when p_patch ? 'allow_custom_splits_user_tournaments' then (p_patch->>'allow_custom_splits_user_tournaments')::boolean else allow_custom_splits_user_tournaments end,
    user_tournaments_admin_verify_no_checker = case when p_patch ? 'user_tournaments_admin_verify_no_checker' then (p_patch->>'user_tournaments_admin_verify_no_checker')::boolean else user_tournaments_admin_verify_no_checker end,
    user_tournament_winner_share = case when p_patch ? 'user_tournament_winner_share' then (p_patch->>'user_tournament_winner_share')::int else user_tournament_winner_share end,
    org_min_start_lead_minutes = case when p_patch ? 'org_min_start_lead_minutes' then (p_patch->>'org_min_start_lead_minutes')::int else org_min_start_lead_minutes end,
    user_min_start_lead_minutes = case when p_patch ? 'user_min_start_lead_minutes' then (p_patch->>'user_min_start_lead_minutes')::int else user_min_start_lead_minutes end,
    join_close_minutes_before_start = case when p_patch ? 'join_close_minutes_before_start' then (p_patch->>'join_close_minutes_before_start')::int else join_close_minutes_before_start end,
    room_reveal_minutes_before_start = case when p_patch ? 'room_reveal_minutes_before_start' then (p_patch->>'room_reveal_minutes_before_start')::int else room_reveal_minutes_before_start end,
    room_add_grace_minutes_after_start = case when p_patch ? 'room_add_grace_minutes_after_start' then (p_patch->>'room_add_grace_minutes_after_start')::int else room_add_grace_minutes_after_start end,
    result_deadline_hours = case when p_patch ? 'result_deadline_hours' then (p_patch->>'result_deadline_hours')::int else result_deadline_hours end,
    org_join_close_minutes = case when p_patch ? 'org_join_close_minutes' then (p_patch->>'org_join_close_minutes')::int else org_join_close_minutes end,
    user_join_close_minutes = case when p_patch ? 'user_join_close_minutes' then (p_patch->>'user_join_close_minutes')::int else user_join_close_minutes end,
    org_room_reveal_minutes = case when p_patch ? 'org_room_reveal_minutes' then (p_patch->>'org_room_reveal_minutes')::int else org_room_reveal_minutes end,
    user_room_reveal_minutes = case when p_patch ? 'user_room_reveal_minutes' then (p_patch->>'user_room_reveal_minutes')::int else user_room_reveal_minutes end,
    org_room_add_grace_minutes = case when p_patch ? 'org_room_add_grace_minutes' then (p_patch->>'org_room_add_grace_minutes')::int else org_room_add_grace_minutes end,
    user_room_add_grace_minutes = case when p_patch ? 'user_room_add_grace_minutes' then (p_patch->>'user_room_add_grace_minutes')::int else user_room_add_grace_minutes end,
    org_result_deadline_hours = case when p_patch ? 'org_result_deadline_hours' then (p_patch->>'org_result_deadline_hours')::int else org_result_deadline_hours end,
    user_result_deadline_hours = case when p_patch ? 'user_result_deadline_hours' then (p_patch->>'user_result_deadline_hours')::int else user_result_deadline_hours end,
    org_start_open_minutes = case when p_patch ? 'org_start_open_minutes' then (p_patch->>'org_start_open_minutes')::int else org_start_open_minutes end,
    user_start_open_minutes = case when p_patch ? 'user_start_open_minutes' then (p_patch->>'user_start_open_minutes')::int else user_start_open_minutes end,
    org_start_grace_minutes = case when p_patch ? 'org_start_grace_minutes' then (p_patch->>'org_start_grace_minutes')::int else org_start_grace_minutes end,
    user_start_grace_minutes = case when p_patch ? 'user_start_grace_minutes' then (p_patch->>'user_start_grace_minutes')::int else user_start_grace_minutes end,
    org_verify_extra_hours = case when p_patch ? 'org_verify_extra_hours' then (p_patch->>'org_verify_extra_hours')::int else org_verify_extra_hours end,
    user_verify_extra_hours = case when p_patch ? 'user_verify_extra_hours' then (p_patch->>'user_verify_extra_hours')::int else user_verify_extra_hours end,
    prize_hold_hours = case when p_patch ? 'prize_hold_hours' then (p_patch->>'prize_hold_hours')::int else prize_hold_hours end,
    report_window_hours = case when p_patch ? 'report_window_hours' then (p_patch->>'report_window_hours')::int else report_window_hours end,
    enable_admin_cleanup = case when p_patch ? 'enable_admin_cleanup' then (p_patch->>'enable_admin_cleanup')::boolean else enable_admin_cleanup end
  where id = 1;

  select * into v_s from public.app_settings where id = 1;
  if v_s.user_tournament_create_fee < 0 then raise exception 'User tournament create fee cannot be negative.'; end if;
  if v_s.tournament_promotion_fee <= 0 then raise exception 'Promotion fee must be greater than 0.'; end if;
  if v_s.tournament_promotion_minutes <= 0 or v_s.tournament_promotion_minutes > 1440 then raise exception 'Promotion minutes must be between 1 and 1440.'; end if;
  if v_s.user_tournament_winner_share < 50 or v_s.user_tournament_winner_share > 100 then raise exception 'User tournament winner share must be between 50 and 100.'; end if;
  if v_s.winner_share < 0 or v_s.organiser_share < 0 or v_s.checker_share < 0 or v_s.admin_share < 0
     or v_s.winner_share > 100 or v_s.organiser_share > 100 or v_s.checker_share > 100 or v_s.admin_share > 100 then
    raise exception 'Each prize share must be between 0 and 100.';
  end if;
  v_total := v_s.winner_share + v_s.organiser_share + v_s.checker_share + v_s.admin_share;
  if v_total <> 100 then raise exception 'Prize shares must add up to 100%% (currently %).', v_total; end if;
  if v_s.min_deposit < 1 then raise exception 'Minimum deposit must be at least ₹1.'; end if;
  if v_s.min_withdrawal < 1 then raise exception 'Minimum withdrawal must be at least ₹1.'; end if;
  if v_s.upi_id !~ '^[A-Za-z0-9._\-]{2,}@[A-Za-z]{2,}$' then raise exception 'Enter a valid UPI ID.'; end if;
  if v_s.org_min_start_lead_minutes < 1 or v_s.user_min_start_lead_minutes < 1 then raise exception 'Minimum start lead must be at least 1 minute.'; end if;
  if v_s.org_min_start_lead_minutes > 43200 or v_s.user_min_start_lead_minutes > 43200 then raise exception 'Minimum start lead cannot exceed 30 days.'; end if;
  if v_s.org_join_close_minutes < 0 or v_s.user_join_close_minutes < 0 then raise exception 'Join close minutes cannot be negative.'; end if;
  if v_s.org_join_close_minutes > 43200 or v_s.user_join_close_minutes > 43200 then raise exception 'Join close minutes cannot exceed 30 days.'; end if;
  if v_s.org_room_reveal_minutes < 0 or v_s.user_room_reveal_minutes < 0 then raise exception 'Room reveal minutes cannot be negative.'; end if;
  if v_s.org_room_reveal_minutes > 43200 or v_s.user_room_reveal_minutes > 43200 then raise exception 'Room reveal minutes cannot exceed 30 days.'; end if;
  if v_s.org_room_add_grace_minutes < 0 or v_s.user_room_add_grace_minutes < 0 then raise exception 'Room add grace minutes cannot be negative.'; end if;
  if v_s.org_room_add_grace_minutes > 43200 or v_s.user_room_add_grace_minutes > 43200 then raise exception 'Room add grace minutes cannot exceed 30 days.'; end if;
  if v_s.org_result_deadline_hours < 1 or v_s.user_result_deadline_hours < 1 then raise exception 'Result deadline must be at least 1 hour.'; end if;
  if v_s.org_result_deadline_hours > 720 or v_s.user_result_deadline_hours > 720 then raise exception 'Result deadline cannot exceed 30 days.'; end if;
  if v_s.org_start_open_minutes < 0 or v_s.user_start_open_minutes < 0 then raise exception 'Start open minutes cannot be negative.'; end if;
  if v_s.org_start_open_minutes > 1440 or v_s.user_start_open_minutes > 1440 then raise exception 'Start open minutes cannot exceed 24 hours.'; end if;
  if v_s.org_start_grace_minutes < 0 or v_s.user_start_grace_minutes < 0 then raise exception 'Start grace minutes cannot be negative.'; end if;
  if v_s.org_start_grace_minutes > 1440 or v_s.user_start_grace_minutes > 1440 then raise exception 'Start grace minutes cannot exceed 24 hours.'; end if;
  if v_s.org_verify_extra_hours < 0 or v_s.user_verify_extra_hours < 0 then raise exception 'Verification extra time cannot be negative.'; end if;
  if v_s.org_verify_extra_hours > 720 or v_s.user_verify_extra_hours > 720 then raise exception 'Verification extra time cannot exceed 30 days.'; end if;
  if v_s.prize_hold_hours < 0 then raise exception 'Prize hold hours cannot be negative.'; end if;
  if v_s.prize_hold_hours > 720 then raise exception 'Prize hold hours cannot exceed 30 days.'; end if;
  if v_s.report_window_hours < 1 then raise exception 'Report window must be at least 1 hour.'; end if;
  if v_s.report_window_hours > 720 then raise exception 'Report window cannot exceed 30 days.'; end if;
  if v_s.user_tournament_create_fee > 100000 then raise exception 'User tournament creation fee is too high.'; end if;

  perform public.write_audit('settings_updated', 'settings', '1', p_patch);
end;
$function$;

create or replace function public.admin_cleanup_transactions(
  p_older_than_days integer default null,
  p_user uuid default null,
  p_include_locked boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
  v_released integer := 0;
begin
  perform public.assert_admin();
  if not coalesce((select enable_admin_cleanup from public.app_settings where id = 1), false) then
    raise exception 'Data cleanup is disabled in admin settings.';
  end if;
  if p_older_than_days is not null and p_older_than_days < 0 then
    raise exception 'Days must be 0 or more.';
  end if;

  if coalesce(p_include_locked, false) then
    -- Move every locked amount in scope into the user's available balance
    -- before its transaction row is deleted, so wallet.locked stays accurate.
    with moved as (
      update public.wallet_transactions
      set status = 'released'
      where status = 'locked'
        and (p_older_than_days is null or created_at < now() - make_interval(days => p_older_than_days))
        and (p_user is null or user_id = p_user)
      returning user_id, amount
    ), agg as (
      select user_id, sum(amount) as total from moved group by user_id
    ), upd as (
      update public.wallets w
      set balance = w.balance + agg.total,
          locked = greatest(0, w.locked - agg.total),
          updated_at = now()
      from agg where w.user_id = agg.user_id
      returning 1
    )
    select count(*) into v_released from moved;
  end if;

  delete from public.wallet_transactions wt
  where (p_older_than_days is null or wt.created_at < now() - make_interval(days => p_older_than_days))
    and (p_user is null or wt.user_id = p_user)
    and (coalesce(p_include_locked, false) or wt.status <> 'locked');
  get diagnostics v_count = row_count;

  perform public.write_audit('cleanup_transactions', 'settings', '1',
    jsonb_build_object('deleted', v_count, 'released_locked', v_released,
      'older_than_days', p_older_than_days, 'user', p_user, 'include_locked', p_include_locked));
  return jsonb_build_object('deleted', v_count, 'released_locked', v_released);
end;
$$;

create or replace function public.admin_cleanup_tournaments(
  p_statuses text[] default array['completed','cancelled'],
  p_older_than_days integer default null,
  p_delete_transactions boolean default true,
  p_force boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin uuid := auth.uid();
  v_ids uuid[];
  v_id uuid;
  v_tournaments int := 0;
  v_txns int := 0;
  v_parts int := 0;
  v_payouts int := 0;
  v_promos int := 0;
  v_released int := 0;
  v_active boolean;
begin
  perform public.assert_admin();
  if not coalesce((select enable_admin_cleanup from public.app_settings where id = 1), false) then
    raise exception 'Data cleanup is disabled in admin settings.';
  end if;
  if p_statuses is null or array_length(p_statuses, 1) is null then
    raise exception 'Choose at least one status.';
  end if;
  if not (p_statuses <@ array['upcoming','full','live','awaiting_verification','disputed','completed','cancelled']) then
    raise exception 'Invalid status selected.';
  end if;
  v_active := p_statuses && array['upcoming','full','live','awaiting_verification','disputed'];
  if v_active and not coalesce(p_force, false) then
    raise exception 'Deleting active tournaments requires extra confirmation.';
  end if;
  if p_older_than_days is not null and p_older_than_days < 0 then
    raise exception 'Days must be 0 or more.';
  end if;

  select array_agg(id) into v_ids
  from public.tournaments
  where status::text = any(p_statuses)
    and (p_older_than_days is null or created_at < now() - make_interval(days => p_older_than_days));

  if v_ids is null then
    return jsonb_build_object('tournaments', 0, 'transactions', 0, 'participants', 0,
      'payouts', 0, 'promotions', 0, 'released_locked', 0);
  end if;

  -- Any active or pending tournament being force-deleted is cancelled and
  -- refunded first so players never lose entry fees when the rows disappear.
  for v_id in
    select id from public.tournaments
    where id = any(v_ids) and status in ('upcoming','full','live','awaiting_verification','disputed')
  loop
    perform public.cancel_tournament_internal(
      v_id,
      'Admin cleanup: tournament refunded before removal.',
      v_admin,
      false
    );
  end loop;

  if coalesce(p_delete_transactions, true) then
    -- Release any still-locked linked prize/hold transactions into available
    -- balance before deleting their ledger rows.
    with moved as (
      update public.wallet_transactions
      set status = 'released'
      where status = 'locked'
        and reference_type in ('tournament','tournament_create')
        and reference_id = any(v_ids::text[])
      returning user_id, amount
    ), agg as (
      select user_id, sum(amount) as total from moved group by user_id
    ), upd as (
      update public.wallets w
      set balance = w.balance + agg.total,
          locked = greatest(0, w.locked - agg.total),
          updated_at = now()
      from agg where w.user_id = agg.user_id
      returning 1
    )
    select count(*) into v_released from moved;

    delete from public.wallet_transactions
    where reference_type in ('tournament','tournament_create') and reference_id = any(v_ids::text[]);
    get diagnostics v_txns = row_count;
  end if;

  delete from public.payouts where tournament_id = any(v_ids);
  get diagnostics v_payouts = row_count;
  delete from public.tournament_participants where tournament_id = any(v_ids);
  get diagnostics v_parts = row_count;
  delete from public.tournament_credentials where tournament_id = any(v_ids);
  delete from public.tournament_join_passwords where tournament_id = any(v_ids);
  delete from public.tournament_promotions where tournament_id = any(v_ids);
  get diagnostics v_promos = row_count;
  delete from public.tournaments where id = any(v_ids);
  get diagnostics v_tournaments = row_count;

  perform public.write_audit('cleanup_tournaments', 'settings', '1',
    jsonb_build_object('deleted', v_tournaments, 'statuses', p_statuses, 'older_than_days', p_older_than_days,
      'transactions', v_txns, 'participants', v_parts, 'payouts', v_payouts, 'promotions', v_promos,
      'released_locked', v_released));
  return jsonb_build_object('tournaments', v_tournaments, 'transactions', v_txns,
    'participants', v_parts, 'payouts', v_payouts, 'promotions', v_promos,
    'released_locked', v_released);
end;
$$;

create or replace function public.admin_delete_tournament(
  p_tournament uuid,
  p_delete_transactions boolean default true
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin uuid := auth.uid();
  v_t public.tournaments;
  v_released int := 0;
begin
  perform public.assert_admin();
  if not coalesce((select enable_admin_cleanup from public.app_settings where id = 1), false) then
    raise exception 'Data cleanup is disabled in admin settings.';
  end if;
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;

  -- Refund active/pending matches before deleting their rows.
  if v_t.status not in ('completed','cancelled') then
    perform public.cancel_tournament_internal(
      p_tournament,
      'Tournament deleted by admin. All entry fees refunded.',
      v_admin,
      false
    );
  end if;

  if coalesce(p_delete_transactions, true) then
    with moved as (
      update public.wallet_transactions
      set status = 'released'
      where status = 'locked'
        and reference_type in ('tournament','tournament_create')
        and reference_id = p_tournament::text
      returning user_id, amount
    ), agg as (
      select user_id, sum(amount) as total from moved group by user_id
    ), upd as (
      update public.wallets w
      set balance = w.balance + agg.total,
          locked = greatest(0, w.locked - agg.total),
          updated_at = now()
      from agg where w.user_id = agg.user_id
      returning 1
    )
    select count(*) into v_released from moved;

    delete from public.wallet_transactions
    where reference_type in ('tournament','tournament_create') and reference_id = p_tournament::text;
  end if;

  delete from public.payouts where tournament_id = p_tournament;
  delete from public.tournament_participants where tournament_id = p_tournament;
  delete from public.tournament_credentials where tournament_id = p_tournament;
  delete from public.tournament_join_passwords where tournament_id = p_tournament;
  delete from public.tournament_promotions where tournament_id = p_tournament;
  delete from public.tournaments where id = p_tournament;

  perform public.write_audit('tournament_deleted', 'tournament', p_tournament::text,
    jsonb_build_object('delete_transactions', coalesce(p_delete_transactions, true),
      'refunded_status', v_t.status, 'released_locked', v_released));
end;
$$;

grant execute on function public.admin_cleanup_transactions(integer, uuid, boolean) to authenticated, service_role;
grant execute on function public.admin_cleanup_tournaments(text[], integer, boolean, boolean) to authenticated, service_role;
grant execute on function public.admin_delete_tournament(uuid, boolean) to authenticated, service_role;
