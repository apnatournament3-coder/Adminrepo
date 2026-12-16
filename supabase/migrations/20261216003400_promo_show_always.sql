alter table public.app_settings
  add column if not exists promo_show_always boolean not null default false;
