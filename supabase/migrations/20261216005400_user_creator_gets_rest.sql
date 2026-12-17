drop function if exists public.settle_tournament(uuid, uuid);
create function public.settle_tournament(p_tournament uuid, p_checker uuid)
returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_t public.tournaments;
  v_s public.app_settings;
  v_org public.profiles;
  v_pool numeric(12,2);
  v_winner_amt numeric(12,2);
  v_org_amt numeric(12,2);
  v_chk_amt numeric(12,2);
  v_adm_amt numeric(12,2);
  v_admin_user uuid;
  v_player record;
  v_redirect_chk_to_admin boolean := false;
  v_user_creator boolean := false;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status = 'completed' then return coalesce(v_t.payout_total, 0); end if;
  if v_t.winner_id is null then raise exception 'Winner is not set.'; end if;

  v_s := public.settings_row();
  select * into v_org from public.profiles where id = v_t.organiser_id;
  v_user_creator := not coalesce(v_org.can_organise, false);

  if coalesce(v_s.user_tournaments_admin_verify_no_checker, false) and v_user_creator then
    v_redirect_chk_to_admin := true;
  end if;

  v_pool := round(v_t.entry_fee * v_t.joined_count, 2);
  if v_user_creator then
    -- For paid user creators: winner gets winner_share%, creator gets rest
    v_winner_amt := round(v_pool * v_s.winner_share / 100.0, 2);
    v_org_amt := v_pool - v_winner_amt;
    v_chk_amt := 0;
    v_adm_amt := 0;
  else
    v_org_amt := round(v_pool * v_s.organiser_share / 100.0, 2);
    v_chk_amt := round(v_pool * v_s.checker_share / 100.0, 2);
    v_adm_amt := round(v_pool * v_s.admin_share / 100.0, 2);
    if v_redirect_chk_to_admin then
      v_adm_amt := v_adm_amt + v_chk_amt;
      v_chk_amt := 0;
    end if;
    v_winner_amt := v_pool - v_org_amt - v_chk_amt - v_adm_amt;
  end if;
  if v_winner_amt < 0 then v_winner_amt := 0; end if;

  v_admin_user := coalesce(
    v_s.owner_id,
    (select id from public.profiles where is_admin order by created_at asc limit 1),
    p_checker
  );

  insert into public.payouts (tournament_id, user_id, role, percent, amount)
  values
    (v_t.id, v_t.winner_id, 'winner', v_s.winner_share, v_winner_amt),
    (v_t.id, v_t.organiser_id, 'organiser', case when v_user_creator then 100 - v_s.winner_share else v_s.organiser_share end, v_org_amt),
    (v_t.id, p_checker, 'checker', case when v_redirect_chk_to_admin or v_user_creator then 0 else v_s.checker_share end, v_chk_amt),
    (v_t.id, v_admin_user, 'admin', case when v_user_creator then 0 else v_s.admin_share + case when v_redirect_chk_to_admin then v_s.checker_share else 0 end end, v_adm_amt)
  on conflict (tournament_id, role) do nothing;

  if v_winner_amt > 0 then
    perform public.wallet_credit(v_t.winner_id, v_winner_amt, 'prize', 'tournament', v_t.id::text,
      'Winner prize — ' || v_t.title, now() + interval '24 hours', p_checker);
    update public.tournament_participants set prize = v_winner_amt
      where tournament_id = v_t.id and user_id = v_t.winner_id;
  end if;
  if v_org_amt > 0 then
    perform public.wallet_credit(v_t.organiser_id, v_org_amt, 'organiser_share', 'tournament', v_t.id::text,
      'Creator share — ' || v_t.title, null, p_checker);
  end if;
  if v_chk_amt > 0 then
    perform public.wallet_credit(p_checker, v_chk_amt, 'checker_share', 'tournament', v_t.id::text,
      'Checker share — ' || v_t.title, null, p_checker);
  end if;
  if v_adm_amt > 0 then
    perform public.wallet_credit(v_admin_user, v_adm_amt, 'admin_share', 'tournament', v_t.id::text,
      'Platform share — ' || v_t.title, null, p_checker);
  end if;

  update public.tournaments
  set status = 'completed',
      verified_by = p_checker,
      verified_at = now(),
      settled_at = now(),
      payout_total = v_pool,
      rejection_reason = null
  where id = v_t.id;

  for v_player in select user_id from public.tournament_participants where tournament_id = v_t.id loop
    if v_player.user_id = v_t.winner_id then
      perform public.notify(
        v_player.user_id,
        'You won ' || to_char(v_winner_amt, 'FM999999990.00') || '!',
        'Prize for "' || v_t.title || '" is in your wallet. It unlocks for withdrawal in 24 hours.',
        'success',
        '/app/wallet'
      );
    else
      perform public.notify(
        v_player.user_id,
        'Match completed',
        '"' || v_t.title || '" is completed. Thanks for playing.',
        'match',
        '/app/tournaments/' || v_t.id
      );
    end if;
  end loop;

  perform public.notify(v_t.organiser_id, 'Match verified',
    'Your tournament "' || v_t.title || '" was verified. Your share credited.', 'success', '/organiser');
  if not v_redirect_chk_to_admin and not v_user_creator then
    perform public.notify(p_checker, 'Verification approved',
      'You approved "' || v_t.title || '". Checker share credited to your wallet.', 'success', '/checker');
  elsif v_redirect_chk_to_admin and v_user_creator then
    perform public.notify(p_checker, 'Verification approved',
      'You approved "' || v_t.title || '".', 'success', '/admin');
  elsif not v_user_creator then
    perform public.notify(p_checker, 'Verification approved',
      'You approved "' || v_t.title || '".', 'success', '/checker');
  end if;

  perform public.write_audit('tournament_settled', 'tournament', v_t.id::text, jsonb_build_object(
    'pool', v_pool, 'winner_amount', v_winner_amt, 'organiser_amount', v_org_amt,
    'checker_amount', v_chk_amt, 'admin_amount', v_adm_amt, 'user_creator', v_user_creator
  ));
  return v_pool;
end;
$$;
