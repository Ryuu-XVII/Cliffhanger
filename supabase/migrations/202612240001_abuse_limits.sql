-- Row level security keeps accounts out of each other's rows, but nothing limited
-- what an account could put in its own. The scheduled functions read every
-- account in one run, so oversized or malformed rows from one account could stop
-- notifications for all of them.

-- Signed-out clients never touch these tables, and no client needs TRUNCATE,
-- which row level security does not cover.
revoke all on public.profiles, public.entries, public.custom_lists, public.devices,
  public.crash_reports, public.notification_receipts from anon;
revoke all on public.crash_reports, public.notification_receipts from authenticated;
grant insert on public.crash_reports to authenticated;
revoke truncate, references, trigger
  on public.profiles, public.entries, public.custom_lists, public.devices from authenticated;

alter table public.entries add constraint entries_data_bounds
  check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 65536);
alter table public.custom_lists add constraint custom_lists_bounds
  check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 8192 and length(id) <= 128);
alter table public.profiles add constraint profiles_bounds
  check (jsonb_typeof(data) = 'object' and jsonb_typeof(settings) = 'object'
    and octet_length(data::text) <= 32768 and octet_length(settings::text) <= 16384);
alter table public.crash_reports add constraint crash_reports_bounds
  check (length(id) <= 64 and length(message) <= 2000 and coalesce(length(stack), 0) <= 10000
    and length(severity) <= 32 and length(source) <= 64 and octet_length(context::text) <= 16384
    and coalesce(length(app_version), 0) <= 64 and coalesce(length(platform), 0) <= 32);
alter table public.devices add constraint devices_bounds
  check (length(token) <= 256 and token ~ '^Expo(nent)?PushToken\[[^][:space:]]+\]$'
    and platform in ('android', 'ios') and timezone_offset_minutes between -720 and 840
    and local_schedule_until >= 0);

-- "Most recent device" decides an account's timezone and who gets the daily push,
-- so a client may not date itself into the future.
create function public.clamp_device_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := least(coalesce(new.updated_at, now()), now());
  return new;
end;
$$;
create trigger clamp_device_updated_at before insert or update on public.devices
  for each row execute function public.clamp_device_updated_at();

-- These run once per statement on the rows it really inserted, so updating an
-- existing row through an upsert costs nothing and always works at the limit.
create function public.limit_account_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  row_limit constant integer := tg_argv[0]::integer;
  account uuid;
  total bigint;
begin
  for account in select distinct user_id from inserted loop
    execute format('select count(*) from (select 1 from public.%I where user_id = $1 limit $2) as counted', tg_table_name)
      into total using account, row_limit + 1;
    if total > row_limit then
      raise exception 'Account limit reached for %', tg_table_name using errcode = '54000';
    end if;
  end loop;
  return null;
end;
$$;
create trigger limit_entries after insert on public.entries
  referencing new table as inserted for each statement execute function public.limit_account_rows('20000');
create trigger limit_custom_lists after insert on public.custom_lists
  referencing new table as inserted for each statement execute function public.limit_account_rows('500');

-- Devices and crash reports drop the oldest rows instead: a new phone must always
-- be able to register, and a new crash matters more than an old one.
create function public.prune_devices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.devices as device using (
    select user_id, token, row_number() over (partition by user_id order by updated_at desc, token) as position
    from public.devices where user_id in (select user_id from inserted)
  ) as ranked
  where device.user_id = ranked.user_id and device.token = ranked.token and ranked.position > 10;
  return null;
end;
$$;
create trigger prune_devices after insert on public.devices
  referencing new table as inserted for each statement execute function public.prune_devices();

create function public.prune_crash_reports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.crash_reports as report using (
    select id, row_number() over (partition by user_id order by created_at desc, id) as position
    from public.crash_reports where user_id in (select user_id from inserted)
  ) as ranked
  where report.id = ranked.id and ranked.position > 100;
  return null;
end;
$$;
create trigger prune_crash_reports after insert on public.crash_reports
  referencing new table as inserted for each statement execute function public.prune_crash_reports();

revoke execute on function public.clamp_device_updated_at(), public.limit_account_rows(),
  public.prune_devices(), public.prune_crash_reports() from public, anon, authenticated;
