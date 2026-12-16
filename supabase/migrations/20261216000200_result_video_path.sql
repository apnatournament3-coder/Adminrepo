-- Result proof video is uploaded to the private `proofs` bucket (a storage path),
-- but this function still required an https:// link, so every file upload was rejected.
-- Accept a storage path (and keep legacy https links working).
create or replace function public.submit_result(
  p_tournament uuid,
  p_winner uuid,
  p_video text,
  p_screenshot text,
  p_note text default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$

declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_checker uuid;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);

  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user then raise exception 'Only the organiser can submit the result.'; end if;
  if v_t.status not in ('live','full','upcoming') then raise exception 'Result cannot be submitted for this tournament.'; end if;
  if v_t.started_at is not null and v_t.ended_at is null then raise exception 'End the match first, then submit winner.'; end if;
  if now() < v_t.start_time then raise exception 'The match has not started yet.'; end if;
  if now() > v_t.start_time + interval '6 hours' then raise exception 'The 6 hour result window has closed.'; end if;
  if v_t.winner_id is not null or v_t.result_submitted_at is not null then raise exception 'Result already submitted.'; end if;
  if p_winner is null or not exists (
    select 1 from public.tournament_participants where tournament_id = p_tournament and user_id = p_winner
  ) then raise exception 'Choose the winner from joined players.'; end if;
  if p_video is null or trim(p_video) = '' then raise exception 'Upload the full match screen recording video.'; end if;
  if char_length(trim(p_video)) > 500 then raise exception 'Video reference is too long.'; end if;
  if p_screenshot is null or trim(p_screenshot) = '' then raise exception 'Winner screenshot is required.'; end if;
  if p_note is not null and char_length(p_note) > 2000 then raise exception 'Note is too long.'; end if;

  update public.tournaments
  set winner_id = p_winner,
      proof_video_url = trim(p_video),
      proof_screenshot_url = trim(p_screenshot),
      result_note = p_note,
      result_submitted_at = now(),
      status = 'awaiting_verification'
  where id = p_tournament;

  for v_checker in
    select id from public.profiles
    where can_check and check_on and not public.is_banned_now(id) and id <> v_user
  loop
    perform public.notify(
      v_checker,
      'New result to verify',
      'A result for "' || v_t.title || '" is waiting for scam-checker approval.',
      'warning',
      '/checker/review/' || p_tournament
    );
  end loop;

  for v_checker in select id from public.profiles where is_admin loop
    perform public.notify(
      v_checker,
      'Result submitted',
      '"' || v_t.title || '" was submitted and is waiting for checker verification.',
      'info',
      '/admin/tournaments'
    );
  end loop;

  perform public.write_audit('result_submitted', 'tournament', p_tournament::text,
    jsonb_build_object('winner', p_winner, 'video', p_video));
end;

$$;
