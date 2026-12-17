create or replace function public.get_tournament_by_join_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_t public.tournaments;
begin
  if v_code = '' then raise exception 'Enter a valid tournament code.'; end if;
  select * into v_t from public.tournaments where join_code = v_code limit 1;
  if not found then raise exception 'No tournament found for this code.'; end if;
  -- allow viewing even if private; return minimal info
  return jsonb_build_object('id', v_t.id, 'title', v_t.title, 'join_code', v_t.join_code, 'is_private', v_t.is_private, 'status', v_t.status);
end;
$$;
grant execute on function public.get_tournament_by_join_code(text) to authenticated, anon;
