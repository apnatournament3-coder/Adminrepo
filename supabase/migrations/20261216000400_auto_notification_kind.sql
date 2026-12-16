-- notifications.kind only allows info/success/warning/payment/match/ban/admin.
-- create_auto_notification inserted kind 'promo', so auto notifications always failed.
create or replace function public.create_auto_notification(
  p_title text,
  p_body text,
  p_link text default '/app/tournaments',
  p_kind text default 'promo'
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$

declare
  v_user uuid := auth.uid();
  v_settings public.app_settings;
  v_count integer;
  v_has_tournament boolean;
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
    and coalesce((data->>'auto')::boolean, false) = true;
  if v_count >= 2 then
    return jsonb_build_object('sent', false, 'reason', 'daily_limit');
  end if;

  select exists(
    select 1 from public.tournaments
    where status in ('upcoming','full','live')
  ) into v_has_tournament;

  if not v_has_tournament and p_kind <> 'system' then
    return jsonb_build_object('sent', false, 'reason', 'no_tournament');
  end if;

  if p_title is null or length(trim(p_title)) < 3 then
    return jsonb_build_object('sent', false, 'reason', 'bad_title');
  end if;

  insert into public.notifications (user_id, title, body, kind, link, data)
  values (
    v_user,
    left(trim(p_title), 80),
    left(coalesce(trim(p_body), ''), 180),
    'info',
    coalesce(nullif(trim(p_link), ''), '/app/tournaments'),
    jsonb_build_object('auto', true, 'kind', coalesce(p_kind,'promo'))
  );

  return jsonb_build_object('sent', true);
end;

$$;
