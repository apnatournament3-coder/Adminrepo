-- Allow admins to add or remove strikes (with optional reason for audit).
create or replace function public.admin_adjust_strikes(
  p_user uuid,
  p_delta integer,
  p_reason text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new integer;
begin
  perform public.assert_admin();
  if p_delta is null or p_delta = 0 then
    raise exception 'Strike change cannot be zero.';
  end if;
  if p_delta < -10 or p_delta > 10 then
    raise exception 'Strike change must be between -10 and +10.';
  end if;

  update public.profiles
  set strikes = greatest(0, strikes + p_delta),
      updated_at = now()
  where id = p_user
  returning strikes into v_new;

  if not found then raise exception 'User not found.'; end if;

  perform public.notify(
    p_user,
    case when p_delta > 0 then 'Strike added by admin' else 'Strike removed by admin' end,
    coalesce(nullif(trim(p_reason), ''), 'No reason provided.') || ' Your strikes are now ' || v_new || '.',
    'warning',
    '/app'
  );

  perform public.write_audit(
    'strikes_adjusted',
    'profile',
    p_user::text,
    jsonb_build_object('delta', p_delta, 'new_strikes', v_new, 'reason', coalesce(nullif(trim(p_reason), ''), null))
  );

  return jsonb_build_object('strikes', v_new);
end;
$$;

grant execute on function public.admin_adjust_strikes(uuid, integer, text) to authenticated;
