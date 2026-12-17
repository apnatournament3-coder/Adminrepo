alter table public.app_settings
  add column if not exists user_tournament_winner_share integer not null default 50;
