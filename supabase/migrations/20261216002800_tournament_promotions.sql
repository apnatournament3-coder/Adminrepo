-- Paid tournament promotions (boost to top)
create table if not exists public.tournament_promotions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  promoted_by uuid not null references public.profiles(id) on delete cascade,
  amount numeric(12,2) not null default 10 check (amount > 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_promotions_active on public.tournament_promotions(tournament_id, ends_at desc);

alter table public.tournament_promotions enable row level security;
create policy promos_read_all on public.tournament_promotions for select to authenticated using (true);
create policy promos_no_direct_write on public.tournament_promotions for all to authenticated using (false) with check (false);
