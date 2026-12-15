-- Add in-app update controls
alter table public.app_settings add column if not exists min_app_version text not null default '1.0.0';
alter table public.app_settings add column if not exists update_url text;
alter table public.app_settings add column if not exists force_update boolean not null default false;
