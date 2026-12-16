-- Preserve an existing game slug when admin_upsert_game is called without a slug
-- (for example from the quick active/hidden toggle).
create or replace function public.admin_upsert_game(p_game jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_name text;
  v_slug text;
  v_modes text[];
  v_teams text[];
begin
  perform public.assert_admin();
  v_name := nullif(trim(p_game->>'name'), '');
  if v_name is null or char_length(v_name) < 2 then raise exception 'Game name is required.'; end if;
  v_slug := coalesce(nullif(trim(p_game->>'slug'), ''),
    lower(regexp_replace(v_name, '[^A-Za-z0-9]+', '-', 'g')));
  v_modes := coalesce(array(select jsonb_array_elements_text(p_game->'modes')), array['Battle Royale']);
  v_teams := coalesce(array(select jsonb_array_elements_text(p_game->'team_types')), array['Solo','Duo','Squad']);
  if array_length(v_modes, 1) is null then v_modes := array['Battle Royale']; end if;
  if array_length(v_teams, 1) is null then v_teams := array['Solo','Duo','Squad']; end if;

  if p_game ? 'id' and (p_game->>'id') <> '' then
    v_id := (p_game->>'id')::uuid;
    update public.games set
      name = v_name,
      slug = case when p_game ? 'slug' then v_slug else slug end,
      banner_url = coalesce(nullif(p_game->>'banner_url',''), banner_url),
      modes = case when p_game ? 'modes' then v_modes else modes end,
      team_types = case when p_game ? 'team_types' then v_teams else team_types end,
      is_active = coalesce((p_game->>'is_active')::boolean, is_active),
      sort_order = coalesce((p_game->>'sort_order')::int, sort_order)
    where id = v_id;
    if not found then raise exception 'Game not found.'; end if;
  else
    insert into public.games (name, slug, banner_url, modes, team_types, is_active, sort_order)
    values (v_name, v_slug, nullif(p_game->>'banner_url',''), v_modes, v_teams,
      coalesce((p_game->>'is_active')::boolean, true), coalesce((p_game->>'sort_order')::int, 0))
    returning id into v_id;
  end if;

  perform public.write_audit('game_saved', 'game', v_id::text, jsonb_build_object('name', v_name));
  return jsonb_build_object('id', v_id);
end;
$$;
