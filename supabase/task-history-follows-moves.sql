-- Keep a task's creation and tracked-time history with it when it is moved.
-- Run once in Supabase SQL Editor before using single or bulk task moves.

begin;

alter table public.created_tasks
  add column if not exists task_id uuid;

alter table public.time_entries
  add column if not exists task_ref_id uuid;

create index if not exists created_tasks_task_id_idx
  on public.created_tasks (task_id)
  where task_id is not null;

create index if not exists time_entries_task_ref_id_idx
  on public.time_entries (task_ref_id)
  where task_ref_id is not null;

-- Preserve the task identity on existing time rows while the old FK is intact.
update public.time_entries
set task_ref_id = task_id
where task_ref_id is null and task_id is not null;

-- Link existing creation events to tasks still present (active or in Trash).
-- Match exact creation timestamp and source macrotema. Row numbering handles
-- multiple tasks created in the same transaction without linking one event twice.
with unmatched_tasks as (
  select t.id, t.created_at, t.macrotema_id,
         row_number() over (partition by t.created_at, t.macrotema_id order by t.id) as match_no
  from public.tasks t
  where not exists (
    select 1 from public.created_tasks linked where linked.task_id = t.id
  )
), unmatched_events as (
  select c.id, c.created_at, c.macrotema_id,
         row_number() over (partition by c.created_at, c.macrotema_id order by c.id) as match_no
  from public.created_tasks c
  where c.task_id is null
), matches as (
  select e.id as event_id, t.id as task_id
  from unmatched_events e
  join unmatched_tasks t
    on t.created_at = e.created_at
   and t.macrotema_id = e.macrotema_id
   and t.match_no = e.match_no
)
update public.created_tasks c
set task_id = m.task_id
from matches m
where c.id = m.event_id;

create or replace function public.move_tasks_with_history(
  p_task_ids uuid[],
  p_target_macrotema_id uuid
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task_ids uuid[];
  v_macrotema_title text;
  v_project_id uuid;
  v_project_title text;
  v_task_count integer;
  v_moved_count integer;
begin
  if not coalesce(public.is_owner(), false) then
    raise exception 'Not authorized to move tasks';
  end if;

  select coalesce(array_agg(distinct requested.id), '{}'::uuid[])
  into v_task_ids
  from unnest(coalesce(p_task_ids, '{}'::uuid[])) as requested(id)
  where requested.id is not null;

  if cardinality(v_task_ids) = 0 then
    return 0;
  end if;

  select m.title, m.project_id, coalesce(p.title, '')
  into v_macrotema_title, v_project_id, v_project_title
  from public.macrotemi m
  left join public.projects p on p.id = m.project_id
  where m.id = p_target_macrotema_id;
  if not found then
    raise exception 'Destination macro theme not found';
  end if;

  select count(*)::integer
  into v_task_count
  from public.tasks t
  where t.id = any(v_task_ids) and t.deleted_at is null;
  if v_task_count <> cardinality(v_task_ids) then
    raise exception 'One or more selected tasks are no longer active';
  end if;

  update public.created_tasks c
  set macrotema_id = p_target_macrotema_id,
      macrotema_title = v_macrotema_title,
      project_id = v_project_id,
      project_title = v_project_title
  where c.task_id = any(v_task_ids);

  update public.time_entries e
  set macrotema_id = p_target_macrotema_id,
      macrotema_title = v_macrotema_title,
      project_id = v_project_id,
      project_title = v_project_title
  where e.task_ref_id = any(v_task_ids);

  update public.tasks t
  set macrotema_id = p_target_macrotema_id
  where t.id = any(v_task_ids) and t.deleted_at is null;
  get diagnostics v_moved_count = row_count;

  return v_moved_count;
end;
$$;

revoke all on function public.move_tasks_with_history(uuid[], uuid) from public, anon;
grant execute on function public.move_tasks_with_history(uuid[], uuid) to authenticated;

commit;
