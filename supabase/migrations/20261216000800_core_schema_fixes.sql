-- 1) notifications.data was referenced by create_auto_notification but never existed,
--    so auto/promo notifications always failed.
alter table public.notifications add column if not exists data jsonb not null default '{}'::jsonb;

-- 2) verify_tournament claims a tournament with checker_id, but the column never existed,
--    so checker/admin approval of any submitted result failed.
alter table public.tournaments add column if not exists checker_id uuid references public.profiles(id);

-- 3) settle_tournament wrote tournament_participants.result_status, which does not exist,
--    so settlement failed even after the earlier column fixes.
create or replace function public.settle_tournament(
  p_tournament uuid,
  p_checker uuid default null
) returns numeric language plpgsql security definer set search_path = public, pg_temp as $$


declare
  v_t public.tournaments;
  v_s public.app_settings;
  v_pool numeric(12,2);
  v_winner_amt numeric(12,2);
  v_org_amt numeric(12,2);
  v_chk_amt numeric(12,2);
  v_adm_amt numeric(12,2);
  v_admin_user uuid;
  v_player record;
  v_winner_pct numeric;
  v_org_pct numeric;
  v_chk_pct numeric;
  v_adm_pct numeric;
begin
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status = 'completed' then return coalesce(v_t.payout_total, 0); end if;
  if v_t.winner_id is null then raise exception 'Winner is not set.'; end if;

  v_s := public.settings_row();
  v_pool := round(v_t.entry_fee * v_t.joined_count, 2);

  if v_t.split_winner_pct is not null and v_t.split_organiser_pct is not null and v_t.split_checker_pct is not null and v_t.split_admin_pct is not null then
    v_winner_pct := v_t.split_winner_pct;
    v_org_pct := v_t.split_organiser_pct;
    v_chk_pct := v_t.split_checker_pct;
    v_adm_pct := v_t.split_admin_pct;
    if round(v_winner_pct + v_org_pct + v_chk_pct + v_adm_pct, 2) <> 100 then
      raise exception 'Tournament split percentages must total 100.';
    end if;
  else
    v_winner_pct := v_s.winner_share;
    v_org_pct := v_s.organiser_share;
    v_chk_pct := v_s.checker_share;
    v_adm_pct := v_s.admin_share;
  end if;

  v_org_amt := round(v_pool * v_org_pct / 100.0, 2);
  v_chk_amt := round(v_pool * v_chk_pct / 100.0, 2);
  v_adm_amt := round(v_pool * v_adm_pct / 100.0, 2);
  v_winner_amt := v_pool - v_org_amt - v_chk_amt - v_adm_amt;

  update public.tournaments
  set status = 'completed',
      settled_at = now(),
      payout_total = v_pool
  where id = p_tournament;

  if v_winner_amt > 0 then
    perform public.wallet_credit(v_t.winner_id, v_winner_amt, 'tournament_win', 'tournament', v_t.id::text,
      'Tournament win — ' || v_t.title, now() + interval '24 hours');
  end if;
  if v_org_amt > 0 then
    perform public.wallet_credit(v_t.organiser_id, v_org_amt, 'tournament_organiser', 'tournament', v_t.id::text,
      'Organiser earning — ' || v_t.title, null, null);
  end if;
  if v_chk_amt > 0 and p_checker is not null then
    perform public.wallet_credit(p_checker, v_chk_amt, 'tournament_checker', 'tournament', v_t.id::text,
      'Checker fee — ' || v_t.title, null, null);
  elsif v_chk_amt > 0 then
    select id into v_admin_user from public.profiles where is_admin order by created_at limit 1;
    if v_admin_user is not null then
      perform public.wallet_credit(v_admin_user, v_chk_amt, 'tournament_checker', 'tournament', v_t.id::text,
        'Checker fee (unassigned) — ' || v_t.title, null, null);
    end if;
  end if;
  if v_adm_amt > 0 then
    select id into v_admin_user from public.profiles where is_admin order by created_at limit 1;
    if v_admin_user is not null then
      perform public.wallet_credit(v_admin_user, v_adm_amt, 'tournament_admin', 'tournament', v_t.id::text,
        'Platform fee — ' || v_t.title, null, null);
    end if;
  end if;

  for v_player in select * from public.tournament_participants where tournament_id = p_tournament and user_id = v_t.winner_id loop
    update public.tournament_participants set prize = v_winner_amt where id = v_player.id;
  end loop;
  update public.tournament_participants set prize = 0
    where tournament_id = p_tournament and user_id <> v_t.winner_id;

  insert into public.payouts (tournament_id, user_id, role, percent, amount)
  values (p_tournament, v_t.winner_id, 'winner', v_winner_pct, v_winner_amt);
  insert into public.payouts (tournament_id, user_id, role, percent, amount)
  values (p_tournament, v_t.organiser_id, 'organiser', v_org_pct, v_org_amt);
  if p_checker is not null then
    insert into public.payouts (tournament_id, user_id, role, percent, amount)
    values (p_tournament, p_checker, 'checker', v_chk_pct, v_chk_amt);
  end if;
  if v_admin_user is not null then
    insert into public.payouts (tournament_id, user_id, role, percent, amount)
    values (p_tournament, v_admin_user, 'admin', v_adm_pct, v_adm_amt);
  end if;

  for v_player in
    select tp.user_id, tp.ign, tp.slot_no
    from public.tournament_participants tp
    where tp.tournament_id = p_tournament
  loop
    perform public.notify(
      v_player.user_id,
      'Tournament results are in',
      case when v_player.user_id = v_t.winner_id
        then 'You won "' || v_t.title || '" and earned ' || v_winner_amt::text || ' (held for 24 hours).'
        else 'Results for "' || v_t.title || '" are confirmed.' end,
      'success',
      '/app/tournaments/' || p_tournament
    );
  end loop;

  perform public.write_audit('tournament_settled', 'tournament', p_tournament::text,
    jsonb_build_object('pool', v_pool, 'winner', v_t.winner_id));

  return v_pool;
end;


$$;
