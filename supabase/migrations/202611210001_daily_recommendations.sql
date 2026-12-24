create table public.daily_recommendations (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  picks jsonb not null check (jsonb_typeof(picks) = 'array' and jsonb_array_length(picks) = 5),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  push_status text not null default 'pending'
    check (push_status in ('pending', 'attempted', 'accepted', 'rejected')),
  push_attempts integer not null default 0,
  primary key (user_id, day)
);

alter table public.daily_recommendations enable row level security;
revoke all on public.daily_recommendations from anon, authenticated;
grant select (user_id, day, picks, created_at, read_at), update (read_at)
  on public.daily_recommendations to authenticated;
grant all on public.daily_recommendations to service_role;
create policy "read own daily recommendations" on public.daily_recommendations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "mark own daily recommendations read" on public.daily_recommendations
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists devices_user_recency_idx on public.devices (user_id, updated_at desc, token);
create index daily_recommendations_pending_idx on public.daily_recommendations (day, created_at)
  where push_status = 'pending';

create table public.airing_notification_inbox (
  user_id uuid not null references auth.users(id) on delete cascade,
  anilist_id integer not null,
  episode integer not null,
  title text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (user_id, anilist_id, episode)
);
alter table public.airing_notification_inbox enable row level security;
revoke all on public.airing_notification_inbox from anon, authenticated;
grant select, update (read_at) on public.airing_notification_inbox to authenticated;
grant all on public.airing_notification_inbox to service_role;
create policy "read own episode alerts" on public.airing_notification_inbox
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "mark own episode alerts read" on public.airing_notification_inbox
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create index airing_notification_inbox_user_time_idx
  on public.airing_notification_inbox (user_id, created_at desc);

-- Use the most recently registered device's local clock. Users without a
-- registered device still get an inbox from their signed-in library.
create function public.due_daily_recommendation_accounts(batch_size integer)
returns table (account_id uuid, local_day date, show_adult boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, clock.local_now::date, coalesce(p.settings->>'showAdult' = 'true', false)
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join lateral (
    select timezone_offset_minutes
    from public.devices where user_id = u.id order by updated_at desc, token limit 1
  ) d on true
  cross join lateral (
    select (now() at time zone 'UTC') +
      make_interval(mins => greatest(-720, least(840, coalesce(d.timezone_offset_minutes, 0)))) as local_now
  ) clock
  where u.last_sign_in_at is not null
    and clock.local_now::time >= time '09:00'
    and not exists (
      select 1 from public.daily_recommendations r
      where r.user_id = u.id and r.day = clock.local_now::date
    )
  order by md5(u.id::text || (floor(extract(epoch from now()) / 600))::text)
  limit greatest(0, least(batch_size, 20));
$$;

create function public.claim_daily_recommendation_pushes(batch_size integer)
returns table (account_id uuid, local_day date, push_token text, attempts integer)
language sql set search_path = '' as $$
  with eligible as (
    select r.user_id, r.day, d.token
    from public.daily_recommendations r
    join public.profiles p on p.id = r.user_id
    join lateral (
      select token, timezone_offset_minutes from public.devices
      where user_id = r.user_id order by updated_at desc, token limit 1
    ) d on true
    cross join lateral (
      select (now() at time zone 'UTC') +
        make_interval(mins => greatest(-720, least(840, d.timezone_offset_minutes))) as local_now,
        case when (p.settings#>>'{quietHours,start}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          then (p.settings#>>'{quietHours,start}')::time end as quiet_start,
        case when (p.settings#>>'{quietHours,end}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          then (p.settings#>>'{quietHours,end}')::time end as quiet_end
    ) clock
    where r.push_status = 'pending' and r.push_attempts < 3
      and p.settings->>'dailyRecommendationPush' = 'true'
      and r.day between (now() at time zone 'UTC')::date - 1 and (now() at time zone 'UTC')::date + 1
      and r.day = clock.local_now::date
      and clock.local_now::time >= time '09:00' and clock.local_now::time < time '22:00'
      and not coalesce(
        case when clock.quiet_start < clock.quiet_end
          then clock.local_now::time >= clock.quiet_start and clock.local_now::time < clock.quiet_end
          when clock.quiet_start > clock.quiet_end
          then clock.local_now::time >= clock.quiet_start or clock.local_now::time < clock.quiet_end
        end, false
      )
    order by r.created_at, r.user_id
    limit greatest(0, least(batch_size, 100))
    for update of r skip locked
  )
  update public.daily_recommendations r
  set push_status = 'attempted', push_attempts = r.push_attempts + 1
  from eligible e
  where r.user_id = e.user_id and r.day = e.day
  returning r.user_id, r.day, e.token, r.push_attempts;
$$;

revoke execute on function public.due_daily_recommendation_accounts(integer) from public, anon, authenticated;
revoke execute on function public.claim_daily_recommendation_pushes(integer) from public, anon, authenticated;
grant execute on function public.due_daily_recommendation_accounts(integer) to service_role;
grant execute on function public.claim_daily_recommendation_pushes(integer) to service_role;
