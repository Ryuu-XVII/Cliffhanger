-- Run this in Supabase SQL Editor before enabling account sync.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  anilist_id integer not null,
  data jsonb not null,
  updated_at bigint not null,
  primary key (user_id, anilist_id)
);
create table if not exists public.custom_lists (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null,
  primary key (user_id, id)
);
create table if not exists public.devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null,
  timezone_offset_minutes integer not null default 0,
  -- Unix seconds through which this device has already scheduled airing alerts
  -- itself. The push pipeline skips anything at or before this, so the device
  -- scheduler and the server cannot both announce the same episode.
  local_schedule_until bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);
create table if not exists public.notification_receipts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  anilist_id integer not null,
  episode integer not null,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.custom_lists enable row level security;
alter table public.devices enable row level security;
alter table public.notification_receipts enable row level security;
drop policy if exists "own profile" on public.profiles;
drop policy if exists "own entries" on public.entries;
drop policy if exists "own lists" on public.custom_lists;
drop policy if exists "own devices" on public.devices;
drop policy if exists "no client receipts" on public.notification_receipts;
create policy "own profile" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own entries" on public.entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own lists" on public.custom_lists for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own devices" on public.devices for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "no client receipts" on public.notification_receipts for all using (false) with check (false);
-- Self-service account deletion (§5, §12, POPIA/GDPR). Takes no argument so
-- there is no id to tamper with: the caller comes from the JWT.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = caller;
end;
$$;
revoke execute on function public.delete_my_account() from public;
revoke execute on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
drop function if exists public.delete_my_account(uuid);

-- Indexes the app's own access patterns need. sync.ts pulls a user's entries
-- filtered by updated_at, which the primary key alone cannot serve.
create index if not exists entries_user_updated_idx on public.entries (user_id, updated_at);

-- Receipts only need to outlive the notification function's lookback window;
-- supabase/cron.sql schedules this daily.
create or replace function public.purge_notification_receipts() returns void
language sql security definer set search_path = public as $$
  delete from public.notification_receipts where created_at < now() - interval '7 days';
$$;
revoke execute on function public.purge_notification_receipts() from public;
revoke execute on function public.purge_notification_receipts() from anon;
revoke execute on function public.purge_notification_receipts() from authenticated;
