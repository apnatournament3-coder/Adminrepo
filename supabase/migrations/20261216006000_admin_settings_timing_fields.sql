create or replace function public.admin_update_settings(p_patch jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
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
    result_deadline_hours = case when p_patch ? 'result_deadline_hours' then (p_patch->>'result_deadline_hours')::int else result_deadline_hours end
  where id = 1;

  select * into v_s from public.app_settings where id = 1;
  if v_s.user_tournament_create_fee < 0 then raise exception 'User tournament create fee cannot be negative.'; end if;
  if v_s.tournament_promotion_fee <= 0 then raise exception 'Promotion fee must be greater than 0.'; end if;
  if v_s.tournament_promotion_minutes <= 0 or v_s.tournament_promotion_minutes > 1440 then raise exception 'Promotion minutes must be between 1 and 1440.'; end if;
  if v_s.user_tournament_winner_share < 50 or v_s.user_tournament_winner_share > 100 then raise exception 'User tournament winner share must be between 50 and 100.'; end if;
  v_total := v_s.winner_share + v_s.organiser_share + v_s.checker_share + v_s.admin_share;
  if v_total <> 100 then raise exception 'Prize shares must add up to 100%% (currently %).', v_total; end if;
  if v_s.min_deposit < 1 then raise exception 'Minimum deposit must be at least ₹1.'; end if;
  if v_s.min_withdrawal < 1 then raise exception 'Minimum withdrawal must be at least ₹1.'; end if;
  if v_s.upi_id !~ '^[A-Za-z0-9._\-]{2,}@[A-Za-z]{2,}$' then raise exception 'Enter a valid UPI ID.'; end if;

  perform public.write_audit('settings_updated', 'settings', '1', p_patch);
end;
$$;
