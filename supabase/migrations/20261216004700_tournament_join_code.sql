alter table public.tournaments
  add column if not exists join_code text;

-- generate for existing rows
update public.tournaments
set join_code = upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))
where join_code is null;

alter table public.tournaments
  alter column join_code set not null;

create unique index if not exists tournaments_join_code_unique on public.tournaments(join_code);
