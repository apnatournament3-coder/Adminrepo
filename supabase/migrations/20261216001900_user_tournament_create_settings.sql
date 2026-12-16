-- User-created tournaments (paid create) feature flags/settings
alter table public.app_settings
  add column if not exists enable_user_tournament_create boolean not null default false,
  add column if not exists user_tournament_create_fee numeric(12,2) not null default 0 check (user_tournament_create_fee >= 0);
