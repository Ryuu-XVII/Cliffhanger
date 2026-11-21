-- A single snapshot lets devices detect deletions and avoids PostgREST's row limit.
create or replace function public.get_library_snapshot(account_id uuid)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  snapshot jsonb;
begin
  if auth.uid() is distinct from account_id or account_id is null then
    raise exception 'Cannot read another account library' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(entry.data)
      from public.entries as entry
      where entry.user_id = account_id
    ), '[]'::jsonb),
    'lists', coalesce((
      select jsonb_agg(list.data order by list.id)
      from public.custom_lists as list
      where list.user_id = account_id
    ), '[]'::jsonb)
  ) into snapshot;

  return snapshot;
end;
$$;

revoke execute on function public.get_library_snapshot(uuid) from public, anon;
grant execute on function public.get_library_snapshot(uuid) to authenticated;
