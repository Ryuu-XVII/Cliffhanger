alter table public.daily_recommendations
  add column input_signature text,
  add column input_revision bigint,
  add column input_show_adult boolean;

grant select (input_signature) on public.daily_recommendations to authenticated;

create table public.recommendation_library_revisions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1
);
alter table public.recommendation_library_revisions enable row level security;
revoke all on public.recommendation_library_revisions from anon, authenticated;

-- Only changes that affect taste or title eligibility trigger a new slate.
create function public.bump_recommendation_library_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  account uuid;
begin
  if tg_op = 'DELETE' then
    if old.data->>'mediaType' = 'MANGA' then return null; end if;
    account := old.user_id;
  else
    if tg_op = 'UPDATE' and row(
      old.data->>'mediaType', old.data->>'status', old.data->'score', old.data->'progress', old.data->'rewatches',
      old.data#>'{snapshot,genres}', old.data#>'{snapshot,format}', old.data#>'{snapshot,totalEpisodes}'
    ) is not distinct from row(
      new.data->>'mediaType', new.data->>'status', new.data->'score', new.data->'progress', new.data->'rewatches',
      new.data#>'{snapshot,genres}', new.data#>'{snapshot,format}', new.data#>'{snapshot,totalEpisodes}'
    ) then return null; end if;
    if new.data->>'mediaType' = 'MANGA'
      and (tg_op = 'INSERT' or old.data->>'mediaType' = 'MANGA') then return null; end if;
    account := new.user_id;
  end if;

  insert into public.recommendation_library_revisions (user_id)
  select id from auth.users where id = account
  on conflict (user_id) do update
    set revision = public.recommendation_library_revisions.revision + 1;
  return null;
end;
$$;
revoke execute on function public.bump_recommendation_library_revision() from public, anon, authenticated;

create trigger recommendation_library_revision
  after insert or update or delete on public.entries
  for each row execute function public.bump_recommendation_library_revision();

drop function public.due_daily_recommendation_accounts(integer);
create function public.due_daily_recommendation_accounts(batch_size integer)
returns table (account_id uuid, local_day date, show_adult boolean, library_revision bigint)
language sql stable security definer set search_path = '' as $$
  select u.id, clock.local_now::date, coalesce(p.settings->>'showAdult' = 'true', false), coalesce(v.revision, 0)
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.recommendation_library_revisions v on v.user_id = u.id
  left join lateral (
    select timezone_offset_minutes
    from public.devices where user_id = u.id order by updated_at desc, token limit 1
  ) d on true
  cross join lateral (
    select (now() at time zone 'UTC') +
      make_interval(mins => greatest(-720, least(840, coalesce(d.timezone_offset_minutes, 0)))) as local_now
  ) clock
  left join public.daily_recommendations r on r.user_id = u.id and r.day = clock.local_now::date
  where u.last_sign_in_at is not null
    and (clock.local_now::time >= time '09:00' or r.day is not null)
    and (r.input_revision is distinct from coalesce(v.revision, 0)
      or r.input_show_adult is distinct from coalesce(p.settings->>'showAdult' = 'true', false))
  order by (r.day is not null), md5(u.id::text || (floor(extract(epoch from now()) / 600))::text)
  limit greatest(0, least(batch_size, 20));
$$;
revoke execute on function public.due_daily_recommendation_accounts(integer) from public, anon, authenticated;
grant execute on function public.due_daily_recommendation_accounts(integer) to service_role;

-- Keep notification delivery and read receipts when today's picks are reranked.
create function public.save_adaptive_daily_picks(
  account_id uuid, local_day date, ranked_picks jsonb, taste_signature text, library_revision bigint, show_adult boolean
) returns boolean
language sql security definer set search_path = '' as $$
  with saved as (
    insert into public.daily_recommendations (user_id, day, picks, input_signature, input_revision, input_show_adult)
    select u.id, local_day, ranked_picks, taste_signature, library_revision, show_adult
    from auth.users u
    left join public.recommendation_library_revisions v on v.user_id = u.id
    left join public.profiles p on p.id = u.id
    where u.id = account_id and library_revision = coalesce(v.revision, 0)
      and show_adult = coalesce(p.settings->>'showAdult' = 'true', false)
    on conflict (user_id, day) do update set
      picks = excluded.picks, input_signature = excluded.input_signature,
      input_revision = excluded.input_revision, input_show_adult = excluded.input_show_adult
    where (daily_recommendations.input_revision is null
      or daily_recommendations.input_revision <= excluded.input_revision)
      and (daily_recommendations.input_signature is distinct from excluded.input_signature
        or daily_recommendations.input_revision is distinct from excluded.input_revision)
    returning 1
  )
  select exists (select 1 from saved);
$$;
revoke execute on function public.save_adaptive_daily_picks(uuid, date, jsonb, text, bigint, boolean) from public, anon, authenticated;
grant execute on function public.save_adaptive_daily_picks(uuid, date, jsonb, text, bigint, boolean) to service_role;
