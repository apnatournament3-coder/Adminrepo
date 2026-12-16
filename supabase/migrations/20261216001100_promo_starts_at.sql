-- maybe_send_promo_notification referenced tournaments.starts_at (the column is start_time),
-- so any legacy client that still calls it got a SQL error.
create or replace function public.maybe_send_promo_notification(p_kind text default 'promo')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$

declare
  v_user uuid := auth.uid();
  v_settings public.app_settings;
  v_count integer;
  v_tournament public.tournaments;
  v_title text;
  v_body text;
  v_id bigint;
begin
  if v_user is null then return jsonb_build_object('sent', false, 'reason', 'auth'); end if;
  select * into v_settings from public.app_settings where id = 1;
  if not coalesce(v_settings.auto_notify, true) then
    return jsonb_build_object('sent', false, 'reason', 'disabled');
  end if;

  select count(*) into v_count
  from public.notifications
  where user_id = v_user
    and created_at >= date_trunc('day', now())
    and (data->>'auto') = 'true';
  if v_count >= 2 then
    return jsonb_build_object('sent', false, 'reason', 'daily_limit');
  end if;

  select * into v_tournament
  from public.tournaments
  where status in ('upcoming','full','live')
    and start_time > now() - interval '30 minutes'
  order by (status = 'live') desc, start_time asc
  limit 1;

  if not found and p_kind <> 'new_tournament' then
    return jsonb_build_object('sent', false, 'reason', 'no_tournament');
  end if;

  -- caller passes title/body from allowed list by kind index; we keep it simple and safe.
  return jsonb_build_object('sent', false, 'reason', 'use_client_payload');
end;

$$;
