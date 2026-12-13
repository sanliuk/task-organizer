import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.50.3';

const BUCKET = 'task-images';
const TASK_BATCH_SIZE = 100;
const MAX_TASKS_PER_RUN = 500;
const PAGE_SIZE = 500;
const STORAGE_PATH_PATTERN = /!\[[^\]]*\]\(storage:([^\s)]+)\)/g;

function storagePaths(description: string | null): string[] {
  if (!description) return [];
  return [...description.matchAll(STORAGE_PATH_PATTERN)].map(match => match[1]);
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const expectedSecret = Deno.env.get('TASK_TRASH_PURGE_SECRET');
  const receivedSecret = request.headers.get('x-task-trash-secret');
  if (!expectedSecret || !receivedSecret || expectedSecret !== receivedSecret) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  let secretKeys: Record<string, string> = {};
  try {
    secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  } catch {
    /* Fall back to the legacy service_role environment value below. */
  }
  const serviceRoleKey = secretKeys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json({ error: 'Supabase service credentials are not configured' }, { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    let purgedTasks = 0;

    // Queue paths before deleting task rows. If Storage is unavailable, the queue
    // survives and the next daily run retries cleanup without losing the paths.
    while (purgedTasks < MAX_TASKS_PER_RUN) {
      const batchSize = Math.min(TASK_BATCH_SIZE, MAX_TASKS_PER_RUN - purgedTasks);
      const { data: expired, error: selectError } = await admin
        .from('tasks')
        .select('id, description')
        .lt('deleted_at', cutoff)
        .order('deleted_at', { ascending: true })
        .limit(batchSize);
      if (selectError) throw selectError;
      if (!expired?.length) break;

      const queueRows = expired.map(task => ({
        task_id: task.id,
        image_paths: [...new Set(storagePaths(task.description))],
      }));
      const { error: queueError } = await admin
        .from('task_trash_purge_queue')
        .upsert(queueRows, { onConflict: 'task_id' });
      if (queueError) throw queueError;

      // Deletes only expired Trash rows. Comments and checklist rows cascade;
      // created_tasks/completed_tasks analytics events are separate and untouched.
      const { error: deleteError } = await admin
        .from('tasks')
        .delete()
        .in('id', expired.map(task => task.id))
        .lt('deleted_at', cutoff);
      if (deleteError) throw deleteError;
      purgedTasks += expired.length;
    }

    const { data: queued, error: queuedError } = await admin
      .from('task_trash_purge_queue')
      .select('task_id, image_paths')
      .order('queued_at', { ascending: true })
      .limit(MAX_TASKS_PER_RUN);
    if (queuedError) throw queuedError;

    const candidates = new Set((queued || []).flatMap(row => row.image_paths || []));
    const stillReferenced = new Set<string>();
    if (candidates.size) {
      // A task can share a stored image with a recurring or otherwise copied task.
      // Scan only descriptions that contain storage references, in bounded pages.
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data: rows, error } = await admin
          .from('tasks')
          .select('description')
          .like('description', '%storage:%')
          .range(offset, offset + PAGE_SIZE - 1);
        if (error) throw error;
        for (const row of rows || []) {
          for (const path of storagePaths(row.description)) {
            if (candidates.has(path)) stillReferenced.add(path);
          }
        }
        if (!rows || rows.length < PAGE_SIZE) break;
      }
    }

    const unusedPaths = [...candidates].filter(path => !stillReferenced.has(path));
    for (let offset = 0; offset < unusedPaths.length; offset += 1000) {
      const { error } = await admin.storage.from(BUCKET).remove(unusedPaths.slice(offset, offset + 1000));
      if (error) throw error;
    }

    // Paths still used elsewhere are intentionally retained. If that task is
    // later trashed, its own queue entry will become responsible for the file.
    const queueIds = (queued || []).map(row => row.task_id);
    if (queueIds.length) {
      const { error } = await admin.from('task_trash_purge_queue').delete().in('task_id', queueIds);
      if (error) throw error;
    }

    return Response.json({ ok: true, cutoff, purgedTasks, removedImages: unusedPaths.length });
  } catch (error) {
    console.error('Expired Trash purge failed:', error);
    return Response.json({ error: 'Expired Trash purge failed; the next run will retry queued image cleanup.' }, { status: 500 });
  }
});
