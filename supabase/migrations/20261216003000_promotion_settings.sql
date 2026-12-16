alter table public.app_settings
  add column if not exists tournament_promotion_fee numeric(12,2) not null default 10 check (tournament_promotion_fee > 0),
  add column if not exists tournament_promotion_minutes integer not null default 30 check (tournament_promotion_minutes > 0 and tournament_promotion_minutes <= 1440);
