create or replace function public.admin_delete_wallet_txn(p_txn_id bigint)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_tx public.wallet_transactions;
  v_wallet public.wallets;
begin
  perform public.assert_admin();
  select * into v_tx from public.wallet_transactions where id = p_txn_id for update;
  if not found then raise exception 'Transaction not found.'; end if;
  if v_tx.kind not in ('admin_adjust','bonus','penalty','manual_credit','manual_debit','adjustment') then
    raise exception 'Only admin/manual wallet adjustments can be deleted one by one.';
  end if;
  select * into v_wallet from public.wallets where user_id = v_tx.user_id for update;
  if not found then raise exception 'Wallet not found.'; end if;

  if coalesce(v_tx.status,'released') = 'locked' then
    update public.wallets
      set locked = greatest(0, locked - greatest(v_tx.amount,0)),
          balance = greatest(0, balance + least(0, v_tx.amount)),
          updated_at = now()
      where user_id = v_tx.user_id;
  else
    -- reverse the credited amount; clamp at 0 to avoid negative balance
    update public.wallets
      set balance = greatest(0, balance - v_tx.amount),
          updated_at = now()
      where user_id = v_tx.user_id;
  end if;

  delete from public.wallet_transactions where id = p_txn_id;
  perform public.write_audit('admin_delete_wallet_txn', 'wallet_txn', p_txn_id::text,
    jsonb_build_object('user_id', v_tx.user_id, 'amount', v_tx.amount, 'kind', v_tx.kind, 'status', v_tx.status));
end;
$$;

grant execute on function public.admin_delete_wallet_txn(bigint) to authenticated, service_role;
