-- F-13 needs the two notification halves to stop talking over each other.
--
-- The device schedules its own alerts for the next seven days; the edge
-- function pushes for episodes that have just aired. Both are individually
-- idempotent, but neither can see the other's records, so a user with a
-- registered device was notified twice for every episode. The device is the
-- only side that knows what it has locally scheduled, so it publishes that
-- horizon here and the function skips anything already covered.
--
-- Unix seconds rather than timestamptz: the airing times this is compared
-- against are unix seconds from AniList, and converting on every comparison
-- inside the function is how timezone bugs get in.
alter table public.devices
  add column if not exists local_schedule_until bigint not null default 0;

comment on column public.devices.local_schedule_until is
  'Unix seconds through which this device has already scheduled airing alerts locally. 0 means it is scheduling nothing and the server owns delivery.';

-- The pull in sync.ts filters entries by updated_at within a user, which the
-- (user_id, anilist_id) primary key cannot serve on its own.
create index if not exists entries_user_updated_idx
  on public.entries (user_id, updated_at);

-- Receipts exist only to stop a repeat send. Anything older than the function's
-- own lookback window can never suppress a future notification, so without a
-- purge the table grows forever - the created_at index was already here in
-- anticipation of one, but nothing ever ran.
create or replace function public.purge_notification_receipts() returns void
language sql security definer set search_path = public as $$
  delete from public.notification_receipts where created_at < now() - interval '7 days';
$$;

revoke execute on function public.purge_notification_receipts() from public;
revoke execute on function public.purge_notification_receipts() from anon;
revoke execute on function public.purge_notification_receipts() from authenticated;
