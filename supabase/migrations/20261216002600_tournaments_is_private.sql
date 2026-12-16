-- Private tournaments (hidden from public lists)
alter table public.tournaments
  add column if not exists is_private boolean not null default false;
