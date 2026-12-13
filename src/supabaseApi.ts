import { supabase } from './supabaseClient';
import { Priority, Recurrence, Subtask, TaskStatus } from './types';
import { anchorDayOf } from './utils';

// Database types
interface DbTask {
  id: string;
  macrotema_id: string;
  title: string;
  description: string;
  /** `not null default 'medium'` in the schema. */
  priority: Priority;
  created_at: string;
  deleted_at?: string | null;
  due_date?: string | null;
  status?: TaskStatus;
  recurrence?: Recurrence | null;
  recurrence_anchor_day?: number | null;
  timer_started_at?: string | null;
  comments?: { count: number }[] | number;
}

interface TaskWithCount extends DbTask {
  commentCount: number;
}

// PROJECT API
export async function fetchProjects() {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

export async function addProject(title: string) {
  const { data, error } = await supabase
    .from('projects')
    .insert([{ title }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateProject(id: string, title: string) {
  const { data, error } = await supabase
    .from('projects')
    .update({ title })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteProject(id: string) {
  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function fetchMacrotemi() {
  const { data, error } = await supabase
    .from('macrotemi')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

export async function addMacrotema(title: string, projectId?: string | null) {
  const row: { title: string; project_id?: string } = { title };
  if (projectId) row.project_id = projectId;
  const { data, error } = await supabase
    .from('macrotemi')
    .insert([row])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateMacrotemaProject(id: string, projectId: string | null) {
  const { data, error } = await supabase
    .from('macrotemi')
    .update({ project_id: projectId })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteMacrotema(id: string) {
  const { error } = await supabase
    .from('macrotemi')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function updateMacrotema(id: string, title: string) {
  const { data, error } = await supabase
    .from('macrotemi')
    .update({ title })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

function getCommentCount(task: DbTask): number {
  if (!task.comments) return 0;
  if (Array.isArray(task.comments)) {
    return task.comments.length > 0 ? Number(task.comments[0]?.count ?? 0) : 0;
  }
  return 0;
}

export async function fetchTasks(macrotemaId: string): Promise<TaskWithCount[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select('*, comments(count)')
    .eq('macrotema_id', macrotemaId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as DbTask[]).map((task) => ({
    ...task,
    commentCount: getCommentCount(task)
  }));
}

// Loads every task for every macro theme in a single query
export async function fetchAllTasks(macrotemaIds: string[]): Promise<Record<string, TaskWithCount[]>> {
  if (!macrotemaIds.length) return {};
  const { data, error } = await supabase
    .from('tasks')
    .select('*, comments(count)')
    .in('macrotema_id', macrotemaIds)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;

  // Group tasks by macrotema_id
  const tasksMap: Record<string, TaskWithCount[]> = {};
  (data as DbTask[]).forEach((task) => {
    const macrotemaId = task.macrotema_id;
    if (!tasksMap[macrotemaId]) {
      tasksMap[macrotemaId] = [];
    }
    tasksMap[macrotemaId].push({
      ...task,
      commentCount: getCommentCount(task)
    });
  });
  return tasksMap;
}

export async function fetchTaskCountsForMacrotema(macrotemaId: string): Promise<{ active: number; trashed: number }> {
  const [activeResult, trashedResult] = await Promise.all([
    supabase.from('tasks').select('id', { count: 'exact', head: true })
      .eq('macrotema_id', macrotemaId).is('deleted_at', null),
    supabase.from('tasks').select('id', { count: 'exact', head: true })
      .eq('macrotema_id', macrotemaId).not('deleted_at', 'is', null),
  ]);
  if (activeResult.error) throw activeResult.error;
  if (trashedResult.error) throw trashedResult.error;
  return { active: activeResult.count || 0, trashed: trashedResult.count || 0 };
}

export async function fetchDeletedTasks(): Promise<TaskWithCount[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select('*, comments(count)')
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false });
  if (error) throw error;
  return (data as DbTask[]).map(task => ({ ...task, commentCount: getCommentCount(task) }));
}

export async function softDeleteTask(id: string) {
  const { error } = await supabase.from('tasks').update({ deleted_at: new Date().toISOString(), timer_started_at: null }).eq('id', id);
  if (error) throw error;
}

export async function restoreTask(id: string) {
  const { data, error } = await supabase.from('tasks').update({ deleted_at: null }).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/** Permanently delete a task only while it is in Trash. */
export async function permanentlyDeleteTrashedTask(id: string) {
  const { data, error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id)
    .not('deleted_at', 'is', null)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Task is no longer in Trash');
}

export interface TaskFields {
  title: string;
  description: string;
  priority: Priority;
  due_date?: string | null;
  recurrence?: Recurrence | null;
  /**
   * Normally omitted: it is derived from the due date. Pass it explicitly only when
   * spawning the next occurrence of a recurring task, where the due date may have been
   * clamped (Feb 28) but the anchor stays the original one (the 31st).
   */
  recurrence_anchor_day?: number | null;
}

/** The anchor only makes sense for monthly/yearly, and only if there is a due date to derive it from. */
function resolveAnchorDay(fields: TaskFields): number | null {
  if (fields.recurrence_anchor_day != null) return fields.recurrence_anchor_day;
  if (fields.recurrence !== 'monthly' && fields.recurrence !== 'yearly') return null;
  return anchorDayOf(fields.due_date);
}

export async function addTask(macrotemaId: string, fields: TaskFields) {
  const { data, error } = await supabase
    .from('tasks')
    .insert([{
      macrotema_id: macrotemaId,
      title: fields.title,
      description: fields.description,
      priority: fields.priority,
      due_date: fields.due_date ?? null,
      recurrence: fields.recurrence ?? null,
      recurrence_anchor_day: resolveAnchorDay(fields),
      status: 'open',
    }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

const TASK_IMAGE_BUCKET = 'task-images';
const IMAGE_REFERENCE = /!\[([^\]]*)\]\((data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+)\)/g;
const STORED_IMAGE_REFERENCE = /!\[([^\]]*)\]\(storage:([^\s)]+)\)/g;

/** Upload pasted, already-compressed images and replace their inline data with paths. */
export async function uploadDescriptionImages(description: string): Promise<{ description: string; uploadedPaths: string[] }> {
  const uploadedPaths: string[] = [];
  const matches = [...description.matchAll(IMAGE_REFERENCE)];
  let nextDescription = description;
  const uploadedByDataUrl = new Map<string, string>();
  try {
    for (const match of matches) {
      let path = uploadedByDataUrl.get(match[2]);
      if (path) {
        nextDescription = nextDescription.replace(match[0], `![${match[1] || 'Reference image'}](storage:${path})`);
        continue;
      }
      const blob = await (await fetch(match[2])).blob();
      path = `${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from(TASK_IMAGE_BUCKET).upload(path, blob, {
        contentType: 'image/jpeg', cacheControl: '31536000', upsert: false,
      });
      if (error) throw error;
      uploadedPaths.push(path);
      uploadedByDataUrl.set(match[2], path);
      nextDescription = nextDescription.replace(match[0], `![${match[1] || 'Reference image'}](storage:${path})`);
    }
    return { description: nextDescription, uploadedPaths };
  } catch (error) {
    if (uploadedPaths.length) await supabase.storage.from(TASK_IMAGE_BUCKET).remove(uploadedPaths);
    throw error;
  }
}

export async function getTaskImageUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(TASK_IMAGE_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

/** Remove image objects when no remaining task description references them. */
export async function cleanupUnusedTaskImages(description: string, removedTaskId: string): Promise<void> {
  const paths = [...description.matchAll(STORED_IMAGE_REFERENCE)].map(match => match[2]);
  if (!paths.length) return;
  const { data, error } = await supabase.from('tasks').select('description').neq('id', removedTaskId);
  if (error) throw error;
  const stillReferenced = new Set((data || []).flatMap(row =>
    [...(row.description || '').matchAll(STORED_IMAGE_REFERENCE)].map(match => match[2])
  ));
  const unused = paths.filter(path => !stillReferenced.has(path));
  if (unused.length) {
    const { error: removeError } = await supabase.storage.from(TASK_IMAGE_BUCKET).remove(unused);
    if (removeError) throw removeError;
  }
}

export async function updateTask(id: string, fields: TaskFields, macrotemaId?: string) {
  const updates: Record<string, unknown> = {
    title: fields.title,
    description: fields.description,
    priority: fields.priority,
    due_date: fields.due_date ?? null,
    recurrence: fields.recurrence ?? null,
    // Editing the due date by hand realigns the anchor to the new day: that is what you expect.
    recurrence_anchor_day: resolveAnchorDay(fields),
  };
  if (macrotemaId) updates.macrotema_id = macrotemaId;
  const { data, error } = await supabase
    .from('tasks')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Move tasks and their analytics history together in one database transaction. */
export async function moveTasksWithHistory(taskIds: string[], macrotemaId: string): Promise<void> {
  const { error } = await supabase.rpc('move_tasks_with_history', {
    p_task_ids: [...new Set(taskIds)],
    p_target_macrotema_id: macrotemaId,
  });
  if (error) throw error;
}

export async function setTaskStatus(id: string, status: TaskStatus) {
  const { data, error } = await supabase
    .from('tasks')
    .update({ status })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setTaskDueDate(id: string, dueDate: string | null) {
  const { data, error } = await supabase
    .from('tasks')
    .update({ due_date: dueDate })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTask(id: string) {
  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// TIMER
// `timer_started_at` lives on the task because it has to survive a reload and follow
// you across devices: the stopwatch is database state, not React state.
export async function startTaskTimer(id: string, startedAt: string) {
  const { data, error } = await supabase
    .from('tasks')
    .update({ timer_started_at: startedAt })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function clearTaskTimer(id: string) {
  const { data, error } = await supabase
    .from('tasks')
    .update({ timer_started_at: null })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// SUBTASK API
export async function fetchSubtasks(taskId: string): Promise<Subtask[]> {
  const { data, error } = await supabase
    .from('subtasks')
    .select('*')
    .eq('task_id', taskId)
    .order('position', { ascending: true });
  if (error) throw error;
  return data as Subtask[];
}

export async function addSubtask(taskId: string, text: string, position: number) {
  const { data, error } = await supabase
    .from('subtasks')
    .insert([{ task_id: taskId, text, position, done: false }])
    .select()
    .single();
  if (error) throw error;
  return data as Subtask;
}

export async function toggleSubtask(id: string, done: boolean) {
  const { data, error } = await supabase
    .from('subtasks')
    .update({ done })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as Subtask;
}

export async function deleteSubtask(id: string) {
  const { error } = await supabase
    .from('subtasks')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

/** Counts (total / done) for the badges, in a single query across all tasks. */
export async function fetchSubtaskCounts(taskIds: string[]): Promise<Record<string, { total: number; done: number }>> {
  const counts: Record<string, { total: number; done: number }> = {};
  if (!taskIds.length) return counts;

  const CHUNK = 100;
  const chunks: string[][] = [];
  for (let i = 0; i < taskIds.length; i += CHUNK) {
    chunks.push(taskIds.slice(i, i + CHUNK));
  }

  const results = await Promise.all(chunks.map(async (chunk) => {
    const { data, error } = await supabase
      .from('subtasks')
      .select('task_id, done')
      .in('task_id', chunk);
    if (error) throw error;
    return data as { task_id: string; done: boolean }[];
  }));

  results.flat().forEach((row) => {
    if (!counts[row.task_id]) counts[row.task_id] = { total: 0, done: 0 };
    counts[row.task_id].total += 1;
    if (row.done) counts[row.task_id].done += 1;
  });
  return counts;
}

export async function fetchComments(taskId: string) {
  const { data, error } = await supabase
    .from('comments')
    .select('*')
    .eq('task_id', taskId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

export async function addComment(taskId: string, text: string) {
  const { data, error } = await supabase
    .from('comments')
    .insert([{ task_id: taskId, text }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteComment(id: string) {
  const { error } = await supabase
    .from('comments')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

// The real comment count for a task, read from Supabase.
// head: true => count only, without downloading the rows.
export async function fetchCommentCount(taskId: string): Promise<number> {
  const { count, error } = await supabase
    .from('comments')
    .select('*', { count: 'exact', head: true })
    .eq('task_id', taskId);
  if (error) throw error;
  return count ?? 0;
}

// Loads the body of every comment for the given tasks, grouped by task_id.
// The export needs this: in memory the app only keeps comment counts, not their text.
export async function fetchCommentsForTasks(taskIds: string[]) {
  const byTask: Record<string, { id: string; text: string; created_at: string }[]> = {};
  if (!taskIds.length) return byTask;

  // The ids end up in the query string: chunk them so the URL doesn't blow up on many tasks.
  const CHUNK = 100;
  const chunks: string[][] = [];
  for (let i = 0; i < taskIds.length; i += CHUNK) {
    chunks.push(taskIds.slice(i, i + CHUNK));
  }

  const results = await Promise.all(chunks.map(async (chunk) => {
    const { data, error } = await supabase
      .from('comments')
      .select('id, task_id, text, created_at')
      .in('task_id', chunk)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data as { id: string; task_id: string; text: string; created_at: string }[];
  }));

  results.flat().forEach((row) => {
    if (!byTask[row.task_id]) byTask[row.task_id] = [];
    byTask[row.task_id].push({ id: row.id, text: row.text, created_at: row.created_at });
  });
  return byTask;
}

export async function fetchCommentCountsForTasks(taskIds: string[]) {
  if (!taskIds.length) return {};
  const { data, error } = await supabase
    .from('comments')
    .select('task_id')
    .in('task_id', taskIds);
  if (error) throw error;
  // Group by task_id
  const counts: Record<string, number> = {};
  data.forEach((row: { task_id: string }) => {
    counts[row.task_id] = (counts[row.task_id] || 0) + 1;
  });
  return counts;
}

// NOTE API
export async function fetchNotes(userId: string) {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('user_id', userId)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function addNote(userId: string, text: string) {
  const { data, error } = await supabase
    .from('notes')
    .insert([{ user_id: userId, text, pinned: false }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function addDrawingNote(userId: string, image: string) {
  const { data, error } = await supabase
    .from('notes')
    .insert([{ user_id: userId, text: '', type: 'drawing', image, pinned: false }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateDrawingNote(id: string, image: string) {
  const { data, error } = await supabase
    .from('notes')
    .update({ image, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateNote(id: string, text: string) {
  const { data, error } = await supabase
    .from('notes')
    .update({ text, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteNote(id: string) {
  const { error } = await supabase
    .from('notes')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function pinNote(id: string, pinned: boolean) {
  const { data, error } = await supabase
    .from('notes')
    .update({ pinned, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// CALENDAR API
export async function fetchAppointments(userId: string) {
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('user_id', userId)
    .order('date', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

export async function addAppointment(userId: string, date: string, text: string) {
  const { data, error } = await supabase
    .from('appointments')
    .insert([{ user_id: userId, date, text }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateAppointment(id: string, text: string) {
  const { data, error } = await supabase
    .from('appointments')
    .update({ text, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAppointment(id: string) {
  const { error } = await supabase
    .from('appointments')
    .delete()
    .eq('id', id);
  if (error) throw error;
}
