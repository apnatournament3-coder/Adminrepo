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
  if v_tx.kind not in ('admin_adjust','bonus','penalty','manual_credit','manual_debit') then
    -- allow deleting only admin/manual style entries to avoid breaking match accounting
    raise exception 'Only admin/manual wallet adjustments can be deleted one by one.';
  end if;
  select * into v_wallet from public.wallets where user_id = v_tx.user_id for update;
  if not found then raise exception 'Wallet not found.'; end if;

  -- reverse effect: subtract the amount that was added (amount can be + or -)
  if coalesce(v_tx.status,'') = 'locked' then
    -- locked txn: release by removing from locked
    update public.wallets
      set locked = greatest(0, locked - greatest(v_tx.amount,0)),
          balance = balance + greatest(0, -v_tx.amount)
      where user_id = v_tx.user_id;
  else
    update public.wallets
      set balance = balance - v_tx.amount
      where user_id = v_tx.user_id;
  end if;

  delete from public.wallet_transactions where id = p_txn_id;
  perform public.write_audit('admin_delete_wallet_txn', 'wallet_txn', p_txn_id::text, jsonb_build_object('user_id', v_tx.user_id, 'amount', v_tx.amount, 'kind', v_tx.kind));
end;
$$;
