alter table public.app_settings
  add column if not exists allow_custom_splits_user_tournaments boolean not null default false;
