-- 067: make admin transaction/tournament cleanup safe for live tournaments and locked prizes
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
grant execute on function public.organiser_set_checkin(uuid, boolean) to authenticated, service_role;
