create or replace function public.admin_set_custom_splits_permission(p_user uuid, p_granted boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found.'; end if;
  update public.profiles set can_set_custom_splits = p_granted where id = p_user;
  perform public.notify(p_user, case when p_granted then 'Custom splits permission granted' else 'Custom splits permission removed' end,
    'Permission to set custom prize splits on tournaments was updated.', 'admin', '/app/settings');
  perform public.write_audit('custom_splits_permission', 'profile', p_user::text, jsonb_build_object('granted', p_granted));
end;
$$;
grant execute on function public.admin_set_custom_splits_permission(uuid, boolean) to authenticated;
