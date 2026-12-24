-- Scheduled work for Cliffhanger. Run this in the SQL editor of the linked
-- project after deploying the edge function.
--
-- CRON_SECRET must never be committed. It lives in Supabase Vault and is read
-- out at job-run time, so this file stays safe to keep in a public repo while
-- the request it builds is still authenticated.
--
-- One-time setup, run once with the real value and do not commit the result:
--
--   select vault.create_secret('<the same value as the function CRON_SECRET>',
--                              'cliffhanger_cron_secret');
--
-- To rotate: select vault.update_secret(
--   (select id from vault.secrets where name = 'cliffhanger_cron_secret'),
--   '<new value>');

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Airing notifications. The function refuses any request without
-- `Authorization: Bearer <CRON_SECRET>`; the previous version of this file sent
-- only a Content-Type header, so every hourly run was rejected with a 401 and
-- no push notification was ever delivered.
select cron.unschedule(jobid) from cron.job where jobname = 'cliffhanger-airing-notifications';
select cron.schedule(
  'cliffhanger-airing-notifications',
  '0 * * * *',
  $$select net.http_post(
    url := 'https://sturyqkojzjlxmnxmvud.supabase.co/functions/v1/airing-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets
        where name = 'cliffhanger_cron_secret'
      )
    ),
    body := '{}'::jsonb
  );$$
);

-- Compile and send each account's local-date list in bounded batches.
select cron.unschedule(jobid) from cron.job where jobname = 'cliffhanger-daily-recommendations';
select cron.schedule(
  'cliffhanger-daily-recommendations',
  '*/10 * * * *',
  $$select net.http_post(
    url := 'https://sturyqkojzjlxmnxmvud.supabase.co/functions/v1/daily-recommendations',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets
        where name = 'cliffhanger_cron_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );$$
);

-- Receipts only need to outlive the function's lookback window. Without this
-- the table grows without bound for the life of the project.
select cron.unschedule(jobid) from cron.job where jobname = 'cliffhanger-purge-receipts';
select cron.schedule(
  'cliffhanger-purge-receipts',
  '17 4 * * *',
  $$select public.purge_notification_receipts();
  delete from public.daily_recommendations where created_at < now() - interval '90 days';
  delete from public.airing_notification_inbox where created_at < now() - interval '90 days';$$
);

-- Verify the jobs are registered and watch their outcomes:
--   select jobname, schedule, active from cron.job;
--   select * from cron.job_run_details order by start_time desc limit 20;
