-- Soft-delete support for the Task Organizer trash.
-- Run once in Supabase Dashboard → SQL Editor. Safe to re-run; existing tasks
-- remain active because deleted_at defaults to NULL. This migration does not
-- delete or rewrite tasks, comments, checklists, or analytics event rows.

alter table public.tasks
  add column if not exists deleted_at timestamptz;

create index if not exists tasks_deleted_at_idx
  on public.tasks (deleted_at)
  where deleted_at is not null;

-- Holds image paths while the scheduled purge removes expired tasks. The queue
-- has no foreign key so it can survive the task row's hard delete.
create table if not exists public.task_trash_purge_queue (
  task_id uuid primary key,
  image_paths text[] not null default '{}',
  queued_at timestamptz not null default now()
);

alter table public.task_trash_purge_queue enable row level security;
revoke all on public.task_trash_purge_queue from anon, authenticated;
grant all on public.task_trash_purge_queue to service_role;
