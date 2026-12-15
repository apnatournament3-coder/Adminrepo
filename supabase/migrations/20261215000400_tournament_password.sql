alter table public.profiles add column if not exists can_set_tournament_password boolean not null default false;
alter table public.tournaments add column if not exists join_password text;

create or replace function public.admin_set_tournament_password_permission(p_user uuid, p_granted boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.assert_admin();
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found.'; end if;
  update public.profiles set can_set_tournament_password = p_granted where id = p_user;
  perform public.notify(p_user, case when p_granted then 'Tournament password permission granted' else 'Tournament password permission removed' end,
    case when p_granted then 'You can now set a join password when creating tournaments (if shown).' else 'You can no longer set join passwords for tournaments.' end,
    'admin', '/app/settings');
  perform public.write_audit('tournament_password_permission', 'profile', p_user::text, jsonb_build_object('granted', p_granted));
end;
$$;
grant execute on function public.admin_set_tournament_password_permission(uuid, boolean) to authenticated;
