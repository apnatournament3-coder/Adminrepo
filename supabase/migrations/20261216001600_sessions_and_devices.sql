-- Session / device management.
-- Users can list their own active devices and sign out individual or all other sessions.
-- Only admins can see IP addresses (their own and any user's). Regular users never see IPs.

create or replace function public.my_sessions()
returns table (
  session_id uuid,
  created_at timestamptz,
  last_active timestamptz,
  device text,
  ip text
)
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_admin boolean;
begin
  if auth.uid() is null then raise exception 'Please log in.'; end if;
  v_admin := public.is_admin();
  return query
    select
      s.id as session_id,
      s.created_at,
      coalesce(s.updated_at, s.created_at) as last_active,
      s.user_agent::text as device,
      case when v_admin then host(s.ip) else null::text end as ip
    from auth.sessions s
    where s.user_id = auth.uid()
    order by coalesce(s.updated_at, s.created_at) desc;
end;
$$;

create or replace function public.revoke_my_session(p_session uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then raise exception 'Please log in.'; end if;
  delete from auth.sessions
  where id = p_session and user_id = auth.uid();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.revoke_other_sessions(p_keep uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then raise exception 'Please log in.'; end if;
  delete from auth.sessions
  where user_id = auth.uid()
    and (p_keep is null or id <> p_keep);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.admin_user_sessions(p_user uuid)
returns table (
  session_id uuid,
  created_at timestamptz,
  last_active timestamptz,
  device text,
  ip text
)
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  perform public.assert_admin();
  return query
    select
      s.id as session_id,
      s.created_at,
      coalesce(s.updated_at, s.created_at) as last_active,
      s.user_agent::text as device,
      host(s.ip) as ip
    from auth.sessions s
    where s.user_id = p_user
    order by coalesce(s.updated_at, s.created_at) desc;
end;
$$;

create or replace function public.admin_revoke_user_sessions(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_count integer;
begin
  perform public.assert_admin();
  delete from auth.sessions where user_id = p_user;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.service_revoke_user_sessions(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_count integer;
begin
  delete from auth.sessions where user_id = p_user;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.my_sessions() from public, anon;
revoke all on function public.revoke_my_session(uuid) from public, anon;
revoke all on function public.revoke_other_sessions(uuid) from public, anon;
revoke all on function public.admin_user_sessions(uuid) from public, anon;
revoke all on function public.admin_revoke_user_sessions(uuid) from public, anon;
revoke all on function public.service_revoke_user_sessions(uuid) from public, anon, authenticated;

grant execute on function public.my_sessions() to authenticated;
grant execute on function public.revoke_my_session(uuid) to authenticated;
grant execute on function public.revoke_other_sessions(uuid) to authenticated;
grant execute on function public.admin_user_sessions(uuid) to authenticated;
grant execute on function public.admin_revoke_user_sessions(uuid) to authenticated;
grant execute on function public.service_revoke_user_sessions(uuid) to service_role;
