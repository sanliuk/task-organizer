-- Schedule automatic permanent deletion of Trash items after 30 days.
--
-- Before running this SQL:
-- 1. Deploy supabase/functions/purge-expired-trash with:
--      supabase functions deploy purge-expired-trash --project-ref <project-ref>
-- 2. In Supabase Dashboard → Vault, create these three secrets:
--      task_trash_project_url       = https://<your-project-ref>.supabase.co
--      task_trash_publishable_key   = the project's publishable (or anon) key
--      task_trash_purge_secret      = the same random secret configured as
--        TASK_TRASH_PURGE_SECRET in Dashboard → Edge Function Secrets
-- The function checks this private secret and uses its server-side secret key.
--
-- The job runs daily at 03:00 UTC. It permanently removes expired task rows,
-- comments, checklists, and unreferenced Storage images. Analytics event rows are
-- intentionally left alone. The image queue retries Storage cleanup on later runs.

create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

create table if not exists public.task_trash_purge_queue (
  task_id uuid primary key,
  image_paths text[] not null default '{}',
  queued_at timestamptz not null default now()
);

alter table public.task_trash_purge_queue enable row level security;
revoke all on public.task_trash_purge_queue from anon, authenticated;
grant all on public.task_trash_purge_queue to service_role;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'task_trash_project_url') then
    raise exception 'Create the task_trash_project_url secret in Supabase Vault first';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'task_trash_publishable_key') then
    raise exception 'Create the task_trash_publishable_key secret in Supabase Vault first';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'task_trash_purge_secret') then
    raise exception 'Create the task_trash_purge_secret secret in Supabase Vault first';
  end if;
end;
$$;

select cron.unschedule(jobid)
from cron.job
where jobname = 'task-trash-purge-daily';

select cron.schedule(
  'task-trash-purge-daily',
  '0 3 * * *',
  $$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'task_trash_project_url')
             || '/functions/v1/purge-expired-trash',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'task_trash_publishable_key'),
        'x-task-trash-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'task_trash_purge_secret')
      ),
      body := jsonb_build_object('scheduled_at', now())
    );
  $$
);
