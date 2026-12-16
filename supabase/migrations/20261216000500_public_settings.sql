-- Public (logged-out) privacy policy / terms pages should reflect admin edits.
-- app_settings contains only public-facing values (UPI id, shares, policy text, publishable keys).
drop policy if exists settings_read_anon on public.app_settings;
create policy settings_read_anon on public.app_settings for select to anon using (true);
grant select on public.app_settings to anon;
