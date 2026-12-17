alter table public.app_settings
  add column if not exists user_tournaments_admin_verify_no_checker boolean not null default false;
