-- Tournaments had an is_private flag that nothing could set, so the "private =
-- admin-verified only, hidden from checker queue" rule was unreachable.
create or replace function public.admin_set_tournament_private(
  p_tournament uuid,
  p_private boolean
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
begin
  perform public.assert_admin();
  select * into v_t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found.'; end if;
  if v_t.status in ('completed','cancelled') then
    raise exception 'This tournament is already closed.';
  end if;

  update public.tournaments set is_private = coalesce(p_private, false) where id = p_tournament;

  perform public.notify(
    v_t.organiser_id,
    case when p_private then 'Tournament marked private' else 'Tournament marked public' end,
    '"' || v_t.title || '" will now be verified ' ||
      case when p_private then 'by an admin only.' else 'by any checker or admin.' end,
    'info',
    '/organiser/tournaments/' || p_tournament::text
  );
  perform public.write_audit('tournament_privacy', 'tournament', p_tournament::text,
    jsonb_build_object('private', coalesce(p_private, false), 'by', v_user));
end;
$$;
