-- ============================================================
-- Apka Tournament — schema, security policies, storage
-- Run with: supabase db push
-- ============================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

do $$ begin
  create extension if not exists pg_cron;
exception when others then
  raise notice 'pg_cron not available in this environment: %', sqlerrm;
end $$;

-- ---------- enums ----------
do $$ begin create type tournament_status as enum
  ('upcoming','full','live','awaiting_verification','disputed','completed','cancelled');
exception when duplicate_object then null; end $$;

do $$ begin create type payment_status as enum
  ('pending','approved','rejected','paid');
exception when duplicate_object then null; end $$;

do $$ begin create type payout_role as enum
  ('winner','organiser','checker','admin');
exception when duplicate_object then null; end $$;

do $$ begin create type complaint_status as enum
  ('open','in_review','resolved','dismissed');
exception when duplicate_object then null; end $$;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username extensions.citext not null unique check (username::text ~ '^[A-Za-z0-9_]{3,20}$'),
  email extensions.citext not null unique,
  phone text not null unique check (phone ~ '^[0-9]{10,15}$'),
  full_name text,
  avatar_url text,
  points integer not null default 100 check (points >= 0),
  strikes integer not null default 0 check (strikes >= 0),
  can_organise boolean not null default false,
  organise_on boolean not null default false,
  can_check boolean not null default false,
  check_on boolean not null default false,
  is_admin boolean not null default false,
  admin_access boolean not null default false,
  is_banned boolean not null default false,
  banned_until timestamptz,
  ban_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- wallets ----------
create table if not exists public.wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance numeric(12,2) not null default 0 check (balance >= 0),
  locked numeric(12,2) not null default 0 check (locked >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallet_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in (
    'deposit','withdrawal','withdrawal_refund','entry_fee','refund','prize',
    'organiser_share','checker_share','admin_share','admin_adjust','bonus','penalty'
  )),
  amount numeric(12,2) not null,
  balance_after numeric(12,2) not null,
  status text not null default 'completed' check (status in ('completed','locked','released')),
  release_at timestamptz,
  reference_type text,
  reference_id text,
  note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_tx_user on public.wallet_transactions(user_id, created_at desc);

-- ---------- manual deposits / withdrawals ----------
create table if not exists public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  utr text not null unique check (utr ~ '^[A-Za-z0-9]{8,22}$'),
  screenshot_url text,
  status payment_status not null default 'pending',
  admin_note text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_deposits_status on public.deposits(status, created_at desc);
create index if not exists idx_deposits_user on public.deposits(user_id, created_at desc);

create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  upi_id text not null,
  qr_url text,
  phone text not null,
  status payment_status not null default 'pending',
  admin_note text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_withdrawals_status on public.withdrawals(status, created_at desc);
create index if not exists idx_withdrawals_user on public.withdrawals(user_id, created_at desc);

-- ---------- games ----------
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  banner_url text,
  modes text[] not null default '{Battle Royale}',
  team_types text[] not null default '{Solo,Duo,Squad}',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- tournaments ----------
create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references public.profiles(id),
  game_id uuid not null references public.games(id),
  title text not null check (char_length(title) between 3 and 90),
  mode text not null,
  team_type text not null,
  total_slots integer not null check (total_slots between 2 and 200),
  entry_fee numeric(12,2) not null default 0 check (entry_fee >= 0),
  start_time timestamptz not null,
  status tournament_status not null default 'upcoming',
  banner_url text,
  rules text not null default '',
  custom_rules text,
  joined_count integer not null default 0 check (joined_count >= 0),
  winner_id uuid references public.profiles(id),
  proof_video_url text,
  proof_screenshot_url text,
  result_note text,
  result_submitted_at timestamptz,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  rejection_reason text,
  cancelled_reason text,
  cancelled_by uuid references public.profiles(id),
  settled_at timestamptz,
  payout_total numeric(12,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tournaments_status on public.tournaments(status, start_time);
create index if not exists idx_tournaments_org on public.tournaments(organiser_id, created_at desc);
create index if not exists idx_tournaments_game on public.tournaments(game_id);

create table if not exists public.tournament_credentials (
  tournament_id uuid primary key references public.tournaments(id) on delete cascade,
  room_id text not null,
  room_pass text not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.tournament_participants (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot_no integer not null,
  ign text not null check (char_length(ign) between 2 and 24),
  game_uid text not null check (char_length(game_uid) between 4 and 32),
  joined_at timestamptz not null default now(),
  refunded boolean not null default false,
  prize numeric(12,2) not null default 0,
  unique (tournament_id, user_id),
  unique (tournament_id, slot_no)
);
create index if not exists idx_participants_user on public.tournament_participants(user_id, joined_at desc);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  role payout_role not null,
  percent numeric(5,2) not null,
  amount numeric(12,2) not null,
  status text not null default 'credited' check (status in ('pending','credited')),
  created_at timestamptz not null default now(),
  unique (tournament_id, role)
);
create index if not exists idx_payouts_user on public.payouts(user_id, created_at desc);

-- ---------- notifications ----------
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null default 'info' check (kind in ('info','success','warning','payment','match','ban','admin')),
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);

-- ---------- complaints ----------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles(id) on delete cascade,
  against_user uuid references public.profiles(id) on delete set null,
  category text not null default 'other',
  subject text not null check (char_length(subject) between 3 and 120),
  message text not null check (char_length(message) between 10 and 4000),
  attachment_url text,
  status complaint_status not null default 'open',
  admin_reply text,
  handled_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_complaints_status on public.complaints(status, created_at desc);

-- ---------- moderation ----------
create table if not exists public.bans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  banned_by uuid references public.profiles(id),
  reason text not null,
  until timestamptz,
  created_at timestamptz not null default now(),
  lifted_at timestamptz
);

create table if not exists public.wanted_list (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text not null,
  added_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_created on public.audit_logs(created_at desc);

-- ---------- app settings / secrets ----------
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  owner_id uuid references public.profiles(id),
  upi_id text not null default 'apkatournament@upi',
  upi_name text not null default 'Apka Tournament',
  upi_qr_url text,
  winner_share integer not null default 40 check (winner_share between 0 and 100),
  organiser_share integer not null default 20 check (organiser_share between 0 and 100),
  checker_share integer not null default 20 check (checker_share between 0 and 100),
  admin_share integer not null default 20 check (admin_share between 0 and 100),
  maintenance_mode boolean not null default false,
  maintenance_message text,
  min_deposit numeric(12,2) not null default 10,
  min_withdrawal numeric(12,2) not null default 100,
  razorpay_enabled boolean not null default false,
  razorpay_key_id text,
  stripe_enabled boolean not null default false,
  stripe_pk text,
  privacy_policy text,
  terms text,
  support_email text,
  announcement text,
  app_version text not null default '1.0.0',
  updated_at timestamptz not null default now(),
  constraint shares_total check (winner_share + organiser_share + checker_share + admin_share = 100)
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- service-role only
create table if not exists public.app_secrets (
  id integer primary key default 1 check (id = 1),
  admin_password_hash text,
  admin_password_salt text,
  updated_at timestamptz not null default now()
);
create table if not exists public.admin_attempts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null default current_date,
  attempts integer not null default 0,
  primary key (user_id, day)
);
create table if not exists public.auth_throttle (
  key text not null,
  window_start timestamptz not null default now(),
  attempts integer not null default 0,
  primary key (key)
);

-- ---------- public profile view (safe fields) ----------
create or replace view public.public_profiles
with (security_invoker = false)
as
  select id, username, avatar_url, points, can_organise, can_check
  from public.profiles;

-- ============================================================
-- helper functions (security definer)
-- ============================================================
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.is_admin and p.admin_access from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.is_organiser()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.can_organise and p.organise_on from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.is_checker()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.can_check and p.check_on from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.is_banned_now(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select p.is_banned and (p.banned_until is null or p.banned_until > now())
    from public.profiles p where p.id = p_user
  ), false);
$$;

create or replace function public.assert_active(p_user uuid default auth.uid())
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_user is null then raise exception 'Please log in to continue.'; end if;
  if public.is_banned_now(p_user) then
    raise exception 'Your account is restricted. Contact support from the app.';
  end if;
end;
$$;

create or replace function public.assert_admin()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.';
  end if;
end;
$$;

create or replace function public.settings_row()
returns public.app_settings language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v public.app_settings;
begin
  select * into v from public.app_settings where id = 1;
  if not found then
    insert into public.app_settings (id) values (1) on conflict (id) do nothing;
    select * into v from public.app_settings where id = 1;
  end if;
  return v;
end;
$$;

create or replace function public.notify(
  p_user uuid, p_title text, p_body text, p_kind text default 'info', p_link text default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user is null then return; end if;
  insert into public.notifications(user_id, title, body, kind, link)
  values (p_user, p_title, p_body, coalesce(p_kind, 'info'), p_link);
end;
$$;

create or replace function public.write_audit(
  p_action text, p_target_type text default null, p_target_id text default null, p_details jsonb default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.audit_logs(actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, p_details);
end;
$$;

create or replace function public.update_timestamp()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.update_timestamp();
drop trigger if exists trg_tournaments_updated on public.tournaments;
create trigger trg_tournaments_updated before update on public.tournaments
  for each row execute function public.update_timestamp();
drop trigger if exists trg_settings_updated on public.app_settings;
create trigger trg_settings_updated before update on public.app_settings
  for each row execute function public.update_timestamp();

-- ============================================================
-- new auth user -> profile + wallet
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_username text;
  v_phone text;
  v_full text;
begin
  v_username := nullif(trim(new.raw_user_meta_data->>'username'), '');
  v_phone := nullif(trim(new.raw_user_meta_data->>'phone'), '');
  v_full := nullif(trim(new.raw_user_meta_data->>'full_name'), '');

  if v_username is null or v_phone is null then
    raise exception 'Username and phone number are required.';
  end if;

  insert into public.profiles (id, username, email, phone, full_name)
  values (new.id, v_username, new.email, v_phone, v_full);

  insert into public.wallets (user_id) values (new.id) on conflict (user_id) do nothing;

  perform public.notify(
    new.id,
    'Welcome to Apka Tournament',
    'Your account is ready. Add money to your wallet and join your first tournament.',
    'success',
    '/app/wallet'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- RLS
-- ============================================================
alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.deposits enable row level security;
alter table public.withdrawals enable row level security;
alter table public.games enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_credentials enable row level security;
alter table public.tournament_participants enable row level security;
alter table public.payouts enable row level security;
alter table public.notifications enable row level security;
alter table public.complaints enable row level security;
alter table public.bans enable row level security;
alter table public.wanted_list enable row level security;
alter table public.audit_logs enable row level security;
alter table public.app_settings enable row level security;
alter table public.app_secrets enable row level security;
alter table public.admin_attempts enable row level security;
alter table public.auth_throttle enable row level security;

-- profiles: only self or admin (public view is used for names)
drop policy if exists profiles_read_self on public.profiles;
create policy profiles_read_self on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- wallets / transactions
drop policy if exists wallets_read on public.wallets;
create policy wallets_read on public.wallets for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists tx_read on public.wallet_transactions;
create policy tx_read on public.wallet_transactions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- deposits / withdrawals
drop policy if exists deposits_read on public.deposits;
create policy deposits_read on public.deposits for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists withdrawals_read on public.withdrawals;
create policy withdrawals_read on public.withdrawals for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- games are catalog data
drop policy if exists games_read on public.games;
create policy games_read on public.games for select to authenticated, anon using (true);

-- tournaments are public to signed-in players
drop policy if exists tournaments_read on public.tournaments;
create policy tournaments_read on public.tournaments for select to authenticated using (true);

-- credentials: never readable directly. Use get_room_credentials().
-- (no policies on purpose)

drop policy if exists participants_read on public.tournament_participants;
create policy participants_read on public.tournament_participants for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or public.is_checker()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.organiser_id = auth.uid()
    )
  );

drop policy if exists payouts_read on public.payouts;
create policy payouts_read on public.payouts for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_id and t.organiser_id = auth.uid()
    )
  );

drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists complaints_read on public.complaints;
create policy complaints_read on public.complaints for select to authenticated
  using (from_user = auth.uid() or public.is_admin());

drop policy if exists bans_read on public.bans;
create policy bans_read on public.bans for select to authenticated using (public.is_admin());
drop policy if exists wanted_read on public.wanted_list;
create policy wanted_read on public.wanted_list for select to authenticated using (public.is_admin());
drop policy if exists audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated using (public.is_admin());

drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to authenticated using (true);

-- service-only tables: no policies, explicit revoke
revoke all on public.app_secrets from anon, authenticated;
revoke all on public.admin_attempts from anon, authenticated;
revoke all on public.auth_throttle from anon, authenticated;

grant select on public.public_profiles to authenticated;
grant select on public.app_settings to authenticated;
grant select on public.games to anon, authenticated;

-- ============================================================
-- realtime
-- ============================================================
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.wallets;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.tournaments;
exception when duplicate_object then null; end $$;

-- ============================================================
-- storage buckets + policies
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 4000000, array['image/png','image/jpeg','image/webp']),
  ('banners', 'banners', true, 8000000, array['image/png','image/jpeg','image/webp']),
  ('receipts', 'receipts', false, 8000000, array['image/png','image/jpeg','image/webp','application/pdf']),
  ('proofs', 'proofs', false, 12000000, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects for select using (bucket_id = 'avatars');
drop policy if exists avatars_owner_write on storage.objects;
create policy avatars_owner_write on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_owner_update on storage.objects;
create policy avatars_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_owner_delete on storage.objects;
create policy avatars_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists banners_public_read on storage.objects;
create policy banners_public_read on storage.objects for select using (bucket_id = 'banners');
drop policy if exists banners_write on storage.objects;
create policy banners_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'banners'
    and (public.is_admin() or public.is_organiser())
    and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists banners_delete on storage.objects;
create policy banners_delete on storage.objects for delete to authenticated
  using (bucket_id = 'banners' and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text));

-- receipts: owners upload, admins read
drop policy if exists receipts_insert on storage.objects;
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists receipts_read on storage.objects;
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

-- proofs: organiser uploads, checker/admin reads
drop policy if exists proofs_insert on storage.objects;
create policy proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists proofs_read on storage.objects;
create policy proofs_read on storage.objects for select to authenticated
  using (
    bucket_id = 'proofs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_checker() or public.is_admin()
    )
  );
drop policy if exists proofs_delete on storage.objects;
create policy proofs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============================================================
-- cron
-- ============================================================
do $$ begin
  perform cron.unschedule('apka-system-tick');
exception when others then null; end $$;
do $$ begin
  perform cron.schedule('apka-system-tick', '*/2 * * * *', 'select public.system_tick();');
exception when others then
  raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;
