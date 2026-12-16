-- Per-notification "seen" state. mark_notifications_read() only marks everything,
-- so tapping a single notification never persisted and it looked unread again later.
create or replace function public.mark_notification_read(p_id bigint)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.notifications
     set read = true
   where id = p_id
     and user_id = auth.uid()
     and read = false;
$$;

revoke execute on function public.mark_notification_read(bigint) from public, anon;
grant execute on function public.mark_notification_read(bigint) to authenticated;
