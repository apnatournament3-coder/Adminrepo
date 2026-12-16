-- Admin can allow/deny paid user tournament creation per user
create or replace function public.admin_set_user_tournament_create(p_user uuid, p_allowed boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_p public.profiles;
begin
  perform public.assert_admin();
  select * into v_p from public.profiles where id = p_user;
  if not found then raise exception 'User not found.'; end if;
  update public.profiles set can_create_user_tournaments = p_allowed where id = p_user;
  perform public.notify(p_user,
    case when p_allowed then 'Tournament create access granted' else 'Tournament create access removed' end,
    case when p_allowed then 'You can now create paid tournaments from the app (if enabled by admin).'
         else 'Your ability to create paid tournaments was removed by admin.' end,
    'admin', '/app/settings');
  perform public.write_audit('user_tournament_create_toggled', 'profile', p_user::text, jsonb_build_object('allowed', p_allowed));
end;
$$;

grant execute on function public.admin_set_user_tournament_create(uuid, boolean) to authenticated;
