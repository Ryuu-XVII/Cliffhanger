create function public.mark_airing_inbox_read(account_id uuid, receipts jsonb)
returns table (anilist_id integer, episode integer)
language sql security invoker set search_path = '' as $$
  update public.airing_notification_inbox as item
  set read_at = coalesce(item.read_at, receipt.read_at)
  from jsonb_to_recordset(receipts) as receipt(anilist_id integer, episode integer, read_at timestamptz)
  where item.user_id = account_id and account_id = (select auth.uid())
    and item.anilist_id = receipt.anilist_id and item.episode = receipt.episode
  returning item.anilist_id, item.episode;
$$;

revoke execute on function public.mark_airing_inbox_read(uuid, jsonb) from public, anon;
grant execute on function public.mark_airing_inbox_read(uuid, jsonb) to authenticated;
