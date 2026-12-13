import { supabase } from './supabaseClient';

/**
 * Where an event happened, kept on the event itself.
 *
 * It is denormalized for the same reason `time_entries.task_title` is: "Done"
 * deletes the task, so by the time you want to read the number the link would be
 * gone. The titles keep a row readable even after the macro theme or the project
 * has been deleted.
 *
 * Both levels are stored, and the panel filters by project: `macrotemaId` is
 * what lets it use the macro theme's CURRENT project (move a macro theme and its
 * history moves with it), while `projectId` is the fallback for when the macro
 * theme no longer exists.
 *
 * `macrotemaId: null` means "written before the origin columns existed": those events cannot
 * be attributed to anything, ever. The panel says so instead of hiding them.
 * `projectId: null` with a macro theme set is the legitimate "Unassigned" case.
 */
export interface EventOrigin {
  macrotemaId: string | null;
  macrotemaTitle: string;
  projectId: string | null;
  projectTitle: string;
}

/** The four columns every analytics table shares, written and read in one place. */
const originColumns = (origin: EventOrigin) => ({
  macrotema_id: origin.macrotemaId,
  macrotema_title: origin.macrotemaTitle,
  project_id: origin.projectId,
  project_title: origin.projectTitle,
});

const originOfRow = (row: any): EventOrigin => ({
  macrotemaId: row.macrotema_id ?? null,
  macrotemaTitle: row.macrotema_title || '',
  projectId: row.project_id ?? null,
  projectTitle: row.project_title || '',
});

export interface CompletedEvent extends EventOrigin {
  date: string;         // ISO - when Done was clicked
  taskCreatedAt: string; // ISO - original task created_at
}

export interface CreatedEvent extends EventOrigin {
  taskId: string | null;
  date: string;         // ISO - when the task was created
}

export interface TimeEntry extends EventOrigin {
  id: string;
  taskId: string | null;
  taskTitle: string;
  seconds: number;
  startedAt: string;
  endedAt: string;
}

export async function logCompletedEvent(
  userId: string,
  taskCreatedAt: string,
  origin: EventOrigin,
): Promise<void> {
  const { error } = await supabase
    .from('completed_tasks')
    .insert([{
      user_id: userId,
      task_created_at: taskCreatedAt,
      ...originColumns(origin),
    }]);
  if (error) throw error;
}

export async function fetchCompletedEvents(userId: string): Promise<CompletedEvent[]> {
  const { data, error } = await supabase
    .from('completed_tasks')
    .select('*')
    .eq('user_id', userId)
    .order('completed_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((row: any) => ({
    date: row.completed_at,
    taskCreatedAt: row.task_created_at,
    ...originOfRow(row),
  }));
}

// ── Creation events ─────────────────────────────────────────────────
// The "tasks created" series is NOT rebuilt from the tasks that still exist: a
// deleted task would vanish from the past too, and last year's chart would
// change based on what you delete today. We record the event at creation time,
// the same way we already do for completion, and history stays put.

/** Must never break task creation: worst case we lose one point on a chart. */
export async function logCreatedEvent(
  userId: string,
  taskId: string,
  createdAt: string,
  origin: EventOrigin,
): Promise<void> {
  const { error } = await supabase
    .from('created_tasks')
    .insert([{
      user_id: userId,
      task_id: taskId,
      created_at: createdAt,
      ...originColumns(origin),
    }]);
  if (error) throw error;
}

export async function fetchCreatedEvents(userId: string): Promise<CreatedEvent[]> {
  const { data, error } = await supabase
    .from('created_tasks')
    // `*` and not a column list: a missing column here would fail the whole
    // query, and the panel would come up empty instead of just unattributed.
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((row: any) => ({
    date: row.created_at as string,
    taskId: row.task_id ?? null,
    ...originOfRow(row),
  }));
}

// ── Tracked time ────────────────────────────────────────────────────

export async function logTimeEntry(
  userId: string,
  taskId: string,
  taskTitle: string,
  startedAt: string,
  seconds: number,
  origin: EventOrigin,
): Promise<void> {
  const { error } = await supabase
    .from('time_entries')
    .insert([{
      user_id: userId,
      task_id: taskId,
      task_ref_id: taskId,
      task_title: taskTitle,
      started_at: startedAt,
      ended_at: new Date().toISOString(),
      seconds,
      ...originColumns(origin),
    }]);
  if (error) throw error;
}

export async function fetchTimeEntries(userId: string): Promise<TimeEntry[]> {
  const { data, error } = await supabase
    .from('time_entries')
    .select('*')
    .eq('user_id', userId)
    .order('ended_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((row: any) => ({
    id: row.id,
    taskId: row.task_ref_id ?? row.task_id,
    taskTitle: row.task_title || '(deleted task)',
    seconds: row.seconds || 0,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    ...originOfRow(row),
  }));
}
