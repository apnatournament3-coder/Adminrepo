-- Per-user toggle for paid/user tournament creation feature
alter table public.profiles
  add column if not exists can_create_user_tournaments boolean not null default false;
