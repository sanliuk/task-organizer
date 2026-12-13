import { Macrotema, Task, Project, Priority } from './types';

export type ExportFormat = 'markdown' | 'json';

// 'all' = everything (includes notes, appointments and completion history)
// 'unassigned' = macro themes with no project
// otherwise, the project id
export type ExportScope = 'all' | 'unassigned' | string;

export interface ExportNote {
  id: string;
  text: string;
  type?: string;
  image?: string;
  pinned?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ExportAppointment {
  id: string;
  date: string;
  text: string;
  created_at?: string;
}

export interface ExportInput {
  scope: ExportScope;
  projects: Project[];
  macrotemi: Macrotema[];
  tasksByMacrotema: Record<string, Task[]>;
  commentsByTask: Record<string, { id: string; text: string; created_at: string }[]>;
  notes?: ExportNote[];
  appointments?: ExportAppointment[];
  completed?: { date: string; taskCreatedAt: string }[];
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const PRIORITY_LABEL: Record<Priority, string> = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' };

const UNASSIGNED_TITLE = 'Unassigned';

function taskDate(task: Task): string {
  return task.created_at || task.createdAt?.toISOString() || '';
}

function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const rank = PRIORITY_RANK[a.priority || 'medium'] - PRIORITY_RANK[b.priority || 'medium'];
    if (rank !== 0) return rank;
    return taskDate(a).localeCompare(taskDate(b));
  });
}

function formatDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

/**
 * due_date is a plain 'YYYY-MM-DD'. Do NOT push it through new Date(): that parses
 * as midnight UTC and would print the day before in any negative-offset timezone.
 */
function formatDueDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function slugify(text: string): string {
  // NFD splits diacritics off their letters; the [^a-z0-9] filter below then drops them.
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'export';
}

/** The macro themes included in the export, plus a readable title for the scope. */
function resolveScope(input: ExportInput): { macrotemi: Macrotema[]; title: string } {
  const { scope, projects, macrotemi } = input;

  if (scope === 'all') {
    return { macrotemi, title: 'All projects' };
  }
  if (scope === 'unassigned') {
    return {
      macrotemi: macrotemi.filter(m => !m.project_id),
      title: UNASSIGNED_TITLE,
    };
  }
  const project = projects.find(p => p.id === scope);
  return {
    macrotemi: macrotemi.filter(m => m.project_id === scope),
    title: project?.title || 'Project',
  };
}

/** Groups the scoped macro themes under their owning project, preserving order. */
function groupByProject(
  input: ExportInput,
  scopedMacrotemi: Macrotema[]
): { project: Project | null; macrotemi: Macrotema[] }[] {
  const groups: { project: Project | null; macrotemi: Macrotema[] }[] = [];

  input.projects.forEach(project => {
    const owned = scopedMacrotemi.filter(m => m.project_id === project.id);
    if (owned.length) groups.push({ project, macrotemi: owned });
  });

  const orphans = scopedMacrotemi.filter(m => !m.project_id);
  if (orphans.length) groups.push({ project: null, macrotemi: orphans });

  return groups;
}

function countTasks(input: ExportInput, macrotemi: Macrotema[]): number {
  return macrotemi.reduce((sum, m) => sum + (input.tasksByMacrotema[m.id] || []).length, 0);
}

export function toMarkdown(input: ExportInput): string {
  const { macrotemi: scoped, title } = resolveScope(input);
  const groups = groupByProject(input, scoped);
  const total = countTasks(input, scoped);
  const lines: string[] = [];

  lines.push(`# Task Organizer — ${title}`);
  lines.push('');
  lines.push(`Exported on ${formatDateTime(new Date().toISOString())} · ${total} open tasks`);
  lines.push('');
  lines.push('Tasks are ordered by priority (HIGH → LOW).');
  lines.push('');

  if (!groups.length) {
    lines.push('_No tasks._');
    lines.push('');
  }

  groups.forEach(({ project, macrotemi }) => {
    lines.push('---');
    lines.push('');
    lines.push(`## ${project ? project.title : UNASSIGNED_TITLE}`);
    lines.push('');

    macrotemi.forEach(macrotema => {
      const tasks = sortTasks(input.tasksByMacrotema[macrotema.id] || []);
      lines.push(`### ${macrotema.title} (${tasks.length} tasks)`);
      lines.push('');

      if (!tasks.length) {
        lines.push('_No tasks._');
        lines.push('');
        return;
      }

      tasks.forEach(task => {
        const priority = PRIORITY_LABEL[task.priority || 'medium'];
        lines.push(`#### [${priority}] ${task.title}`);
        lines.push('');
        if (task.description?.trim()) {
          lines.push(task.description.trim());
          lines.push('');
        }
        const created = formatDate(taskDate(task));
        if (created) {
          lines.push(`_Created on ${created}_`);
          lines.push('');
        }

        // Due date, waiting state and recurrence belong in the export too: without
        // them a Markdown backup would silently lose everything about *when* a task
        // is supposed to happen.
        const meta: string[] = [];
        if (task.due_date) meta.push(`📅 Due ${formatDueDate(task.due_date)}`);
        if (task.status === 'waiting') meta.push('⏸ Waiting on someone else');
        if (task.recurrence) meta.push(`🔁 Repeats ${task.recurrence}`);
        if (meta.length) {
          lines.push(meta.join(' · '));
          lines.push('');
        }

        const comments = input.commentsByTask[task.id] || [];
        if (comments.length) {
          lines.push('Comments:');
          comments.forEach(comment => {
            const when = formatDate(comment.created_at);
            const text = comment.text.replace(/\r?\n/g, ' ').trim();
            lines.push(`- ${when ? `_${when}_ — ` : ''}${text}`);
          });
          lines.push('');
        }
      });
    });
  });

  if (input.scope === 'all') {
    const notes = input.notes || [];
    if (notes.length) {
      lines.push('---');
      lines.push('');
      lines.push('## Notes');
      lines.push('');
      notes.forEach(note => {
        const when = formatDate(note.created_at || '');
        const pin = note.pinned ? '📌 ' : '';
        if (note.type === 'drawing') {
          lines.push(`- ${pin}${when ? `_${when}_ — ` : ''}_(drawing note — the image is only in the JSON export)_`);
        } else {
          lines.push(`- ${pin}${when ? `_${when}_ — ` : ''}${note.text.replace(/\r?\n/g, ' ').trim()}`);
        }
      });
      lines.push('');
    }

    const appointments = input.appointments || [];
    if (appointments.length) {
      lines.push('---');
      lines.push('');
      lines.push('## Appointments');
      lines.push('');
      appointments.forEach(appointment => {
        lines.push(`- **${formatDate(appointment.date)}** — ${appointment.text.replace(/\r?\n/g, ' ').trim()}`);
      });
      lines.push('');
    }
  }

  return lines.join('\n');
}

/** Same pattern TaskDescription renders as an image: a pasted data URL or a Storage path. */
const IMAGE_REFERENCE = /!\[[^\]]*\]\((?:data:image\/[^)]+|storage:[^\s)]+)\)/g;

/**
 * One task as plain text, for the copy button: the title, the description under it,
 * then the comments if there are any.
 *
 * Pasted images become a placeholder: a data URL is up to ~1.8 MB of base64, and a
 * `storage:` path means nothing outside the app.
 */
export function taskToPlainText(
  task: Pick<Task, 'title' | 'description'>,
  comments: { text: string }[]
): string {
  const blocks: string[] = [task.title.trim()];

  const description = (task.description || '')
    .replace(/\r\n/g, '\n')
    .replace(IMAGE_REFERENCE, '[image]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (description) blocks.push(description);

  const texts = comments.map(comment => comment.text.replace(/\r\n/g, '\n').trim()).filter(Boolean);
  if (texts.length) {
    // A multi-line comment stays multi-line, indented under its own bullet.
    blocks.push(['Comments:', ...texts.map(text => `- ${text.replace(/\n/g, '\n  ')}`)].join('\n'));
  }

  return blocks.join('\n\n');
}

export function toJson(input: ExportInput): string {
  const { macrotemi: scoped, title } = resolveScope(input);
  const groups = groupByProject(input, scoped);

  const buildMacrotema = (macrotema: Macrotema) => ({
    id: macrotema.id,
    title: macrotema.title,
    tasks: sortTasks(input.tasksByMacrotema[macrotema.id] || []).map(task => ({
      id: task.id,
      title: task.title,
      description: task.description,
      priority: task.priority || 'medium',
      created_at: taskDate(task),
      due_date: task.due_date ?? null,
      status: task.status || 'open',
      recurrence: task.recurrence ?? null,
      comments: (input.commentsByTask[task.id] || []).map(comment => ({
        id: comment.id,
        text: comment.text,
        created_at: comment.created_at,
      })),
    })),
  });

  const payload: Record<string, unknown> = {
    app: "San Liuk's Task Organizer",
    version: 1,
    exportedAt: new Date().toISOString(),
    scope: { type: input.scope, title },
    taskCount: countTasks(input, scoped),
    projects: groups
      .filter(g => g.project)
      .map(g => ({
        id: g.project!.id,
        title: g.project!.title,
        created_at: g.project!.created_at,
        macrotemi: g.macrotemi.map(buildMacrotema),
      })),
    unassignedMacrotemi: (groups.find(g => !g.project)?.macrotemi || []).map(buildMacrotema),
  };

  // Only the full export is a real backup: it also carries notes, calendar and history.
  if (input.scope === 'all') {
    payload.notes = input.notes || [];
    payload.appointments = input.appointments || [];
    payload.completedTasks = input.completed || [];
  }

  return JSON.stringify(payload, null, 2);
}

export function buildExportFile(
  input: ExportInput,
  format: ExportFormat
): { filename: string; content: string; mime: string } {
  const { title } = resolveScope(input);
  const date = new Date().toISOString().slice(0, 10);
  const base = input.scope === 'all' ? 'taskmanager-backup' : `taskmanager-${slugify(title)}`;

  return format === 'markdown'
    ? { filename: `${base}-${date}.md`, content: toMarkdown(input), mime: 'text/markdown;charset=utf-8' }
    : { filename: `${base}-${date}.json`, content: toJson(input), mime: 'application/json;charset=utf-8' };
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
