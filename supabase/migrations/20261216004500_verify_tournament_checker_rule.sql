create or replace function public.verify_tournament(
  p_tournament uuid, p_approve boolean, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_pool numeric(12,2);
  v_admin uuid;
  v_org public.profiles;
  v_s public.app_settings;
  v_user_created_no_checker boolean := false;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status <> 'awaiting_verification' then raise exception 'This result is not awaiting verification.'; end if;
  if v_t.organiser_id = v_user then raise exception 'You cannot verify your own tournament.'; end if;

  v_s := public.settings_row();
  select * into v_org from public.profiles where id = v_t.organiser_id;
  if coalesce(v_s.user_tournaments_admin_verify_no_checker, false) and not coalesce(v_org.can_organise, false) then
    v_user_created_no_checker := true;
    if not public.is_admin() then raise exception 'Admin verification required for this tournament.'; end if;
  else
    if not (public.is_checker() or public.is_admin()) then raise exception 'Checker or admin access required.'; end if;
  end if;

  if p_approve then
    if v_t.winner_id is null or v_t.proof_video_url is null or v_t.proof_screenshot_url is null then
      raise exception 'Winner and proof are required before approval.';
    end if;
    v_pool := public.settle_tournament(p_tournament, v_user);
    perform public.write_audit('tournament_approved', 'tournament', p_tournament::text,
      jsonb_build_object('checker', v_user, 'pool', v_pool));
    return jsonb_build_object('pool', v_pool, 'status', 'completed');
  else
    update public.tournaments
    set status = 'rejected',
        verified_by = v_user,
        verified_at = now(),
        rejection_reason = coalesce(nullif(trim(p_reason), ''), 'Rejected by verifier')
    where id = p_tournament;

    perform public.notify(v_t.organiser_id, 'Result rejected',
      'Your result for "' || v_t.title || '" was rejected. ' || coalesce(nullif(trim(p_reason), ''), 'Please review and submit again.'), 'warning',
      '/organiser/tournaments/' || v_t.id);

    perform public.write_audit('tournament_rejected', 'tournament', p_tournament::text,
      jsonb_build_object('checker', v_user, 'reason', p_reason));
    return jsonb_build_object('status', 'rejected');
  end if;
end;
$$;
