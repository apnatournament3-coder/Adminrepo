alter table public.app_settings
  add column if not exists allow_private_tournaments boolean not null default true;
