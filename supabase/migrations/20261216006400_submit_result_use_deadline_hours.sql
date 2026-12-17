create or replace function public.submit_tournament_result(
  p_tournament uuid, p_winner uuid, p_screenshot text, p_video text, p_note text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_s public.app_settings;
  v_deadline interval;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can submit the result.'; end if;
  if not (v_t.status in ('live','awaiting_verification','disputed')) then raise exception 'This tournament is not in a submittable state.'; end if;
  v_s := public.settings_row();
  v_deadline := make_interval(hours => coalesce(v_s.result_deadline_hours, 6));
  if now() > v_t.start_time + v_deadline then raise exception 'The result submission window has closed.'; end if;
  if p_winner is null then raise exception 'Select a winner.'; end if;
  if not exists (select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_winner) then
    raise exception 'Winner must be a joined player.';
  end if;
  if p_screenshot is null or trim(p_screenshot) = '' then raise exception 'Winner screenshot proof is required.'; end if;
  if p_video is null or trim(p_video) = '' then raise exception 'Full match recording is required.'; end if;

  update public.tournaments
  set winner_id = p_winner,
      proof_screenshot_url = p_screenshot,
      proof_video_url = p_video,
      result_note = nullif(trim(coalesce(p_note,'')), ''),
      status = 'awaiting_verification',
      result_submitted_at = now(),
      rejection_reason = null
  where id = p_tournament;

  perform public.notify(v_t.organiser_id, 'Result submitted',
    'Your result for "' || v_t.title || '" is awaiting scam checker verification.', 'success',
    '/organiser/tournaments/' || p_tournament);
  perform public.write_audit('result_submitted', 'tournament', p_tournament::text,
    jsonb_build_object('winner', p_winner));
end;
$$;
