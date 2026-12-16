alter table public.wallet_transactions drop constraint if exists wallet_transactions_kind_check;
alter table public.wallet_transactions add constraint wallet_transactions_kind_check check (kind in (
  'deposit','withdrawal','withdrawal_refund','entry_fee','refund','prize',
  'organiser_share','checker_share','admin_share','admin_adjust','bonus','penalty','tournament_create_fee','tournament_promotion'
));

create or replace function public.promote_tournament(p_tournament uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_fee numeric(12,2) := 10;
  v_now timestamptz := now();
  v_ends timestamptz;
  v_existing record;
begin
  if v_user is null then raise exception 'Please log in.'; end if;
  perform public.assert_active(v_user);
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.organiser_id <> v_user and not public.is_admin() then raise exception 'Only the tournament creator or admin can promote this tournament.'; end if;
  if v_t.status not in ('upcoming','full','live') then raise exception 'Only active tournaments can be promoted.'; end if;

  -- charge fee
  if not exists (select 1 from public.wallets where user_id = v_user for update) then
    raise exception 'Wallet not found.';
  end if;
  if (select balance from public.wallets where user_id = v_user) < v_fee then
    raise exception 'Insufficient balance. Promotion costs ₹10.';
  end if;
  update public.wallets set balance = balance - v_fee where user_id = v_user;
  insert into public.wallet_transactions(user_id, kind, amount, balance_after, reference_type, reference_id, note, created_by)
  select v_user, 'tournament_promotion', -v_fee, balance, 'tournament', p_tournament::text, 'Tournament promotion (30 min)', v_user
  from public.wallets where user_id = v_user;

  -- extend or create
  select * into v_existing from public.tournament_promotions
    where tournament_id = p_tournament and ends_at > v_now
    order by ends_at desc limit 1;
  if found then
    v_ends := greatest(v_existing.ends_at, v_now) + interval '30 minutes';
    update public.tournament_promotions set ends_at = v_ends, amount = amount + v_fee, promoted_by = v_user where id = v_existing.id;
  else
    v_ends := v_now + interval '30 minutes';
    insert into public.tournament_promotions(tournament_id, promoted_by, amount, starts_at, ends_at)
    values (p_tournament, v_user, v_fee, v_now, v_ends);
  end if;

  perform public.write_audit('tournament_promoted', 'tournament', p_tournament::text, jsonb_build_object('amount', v_fee));
  return jsonb_build_object('ends_at', v_ends);
end;
$$;

grant execute on function public.promote_tournament(uuid) to authenticated;
