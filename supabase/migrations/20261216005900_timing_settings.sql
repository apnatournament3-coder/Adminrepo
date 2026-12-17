alter table public.app_settings
  add column if not exists org_min_start_lead_minutes integer not null default 10,
  add column if not exists user_min_start_lead_minutes integer not null default 10,
  add column if not exists join_close_minutes_before_start integer not null default 5,
  add column if not exists room_reveal_minutes_before_start integer not null default 5,
  add column if not exists room_add_grace_minutes_after_start integer not null default 15,
  add column if not exists result_deadline_hours integer not null default 6;
