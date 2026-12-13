import { Macrotema, Recurrence, SearchResult } from './types';

export const generateId = (): string => {
  return Math.random().toString(36).substr(2, 9);
};

/**
 * Copies text that may still be loading.
 *
 * Safari lets a page write to the clipboard only during the click that asked for it,
 * and awaiting the network ends that window. So where ClipboardItem exists, the
 * pending text is handed over as a promise and the browser waits for it itself.
 */
export async function copyToClipboard(text: string | Promise<string>): Promise<void> {
  const pending = Promise.resolve(text);

  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/plain': pending.then(value => new Blob([value], { type: 'text/plain' })) }),
      ]);
      return;
    } catch {
      // Older engines reject a promise inside ClipboardItem: try the plain way below.
    }
  }

  const value = await pending;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  // Plain http (the Docker image opened on a LAN address) has no Clipboard API at all.
  const previousFocus = document.activeElement as HTMLElement | null;
  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(area);
  previousFocus?.focus();
  if (!copied) throw new Error('Copy command was rejected');
}

// ── Due dates ───────────────────────────────────────────────────────
// due_date is a 'YYYY-MM-DD' string with no time. We compare it as a string
// against the *local* today: going through Date risks landing on the wrong day,
// because new Date('2026-07-14') is midnight UTC, not midnight here.

/** The user's today, as 'YYYY-MM-DD'. */
export const todayISO = (): string => toISODate(new Date());

export const toISODate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/** Parses 'YYYY-MM-DD' as a local date, not UTC. */
export const fromISODate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const daysUntil = (iso: string): number => {
  const MS_PER_DAY = 86400000;
  const today = fromISODate(todayISO()).getTime();
  const due = fromISODate(iso).getTime();
  return Math.round((due - today) / MS_PER_DAY);
};

export const isOverdue = (iso?: string | null): boolean => !!iso && iso < todayISO();
export const isDueToday = (iso?: string | null): boolean => !!iso && iso === todayISO();

/** Short badge text: "3d overdue", "Today", "Tomorrow", "23 Jul". */
export const dueLabel = (iso: string): string => {
  const diff = daysUntil(iso);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return '1d overdue';
  if (diff < 0) return `${-diff}d overdue`;
  if (diff <= 6) return `In ${diff}d`;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(fromISODate(iso));
};

const daysInMonth = (year: number, month: number): number => new Date(year, month + 1, 0).getDate();

/**
 * Adds months (or years, as 12 months) while holding the *intended* day of month.
 *
 * Two traps, both real for an "invoice on the 31st of every month":
 *  1. setMonth overflows: Jan 31 + 1 month = March 3, because Feb 31 doesn't
 *     exist. So we clamp to the last day of the target month → Feb 28.
 *  2. But if the next round started from that 28th, the 31st would be lost
 *     forever and the due date would drift downwards. That's why the day comes
 *     from `anchorDay` (the original 31st) and not from the current date:
 *     March goes back to the 31st.
 */
const addMonthsAnchored = (base: Date, months: number, anchorDay: number): Date => {
  const target = new Date(base.getFullYear(), base.getMonth() + months, 1);
  target.setDate(Math.min(anchorDay, daysInMonth(target.getFullYear(), target.getMonth())));
  return target;
};

/**
 * Next occurrence of a recurring task.
 * `anchorDay` is the day of month the recurrence is anchored to (see above).
 * When missing, we fall back to the day of the current due date.
 */
export const advanceDueDate = (
  recurrence: Recurrence,
  from?: string | null,
  anchorDay?: number | null,
): string => {
  const base = fromISODate(from || todayISO());
  const anchor = anchorDay || base.getDate();
  switch (recurrence) {
    case 'daily': base.setDate(base.getDate() + 1); return toISODate(base);
    case 'weekly': base.setDate(base.getDate() + 7); return toISODate(base);
    case 'monthly': return toISODate(addMonthsAnchored(base, 1, anchor));
    case 'yearly': return toISODate(addMonthsAnchored(base, 12, anchor));
  }
};

/** Day of month to anchor a monthly/yearly recurrence to. */
export const anchorDayOf = (iso?: string | null): number | null =>
  iso ? fromISODate(iso).getDate() : null;

// ── Due-date filter ─────────────────────────────────────────────────
// Combines with the priority filter using AND: "medium + within 7 days"
// only shows tasks that satisfy both.

export type DueFilter = 'overdue' | 'today' | 'week' | 'none';

/** Button text: has to fit on one sidebar row next to the other four. */
export const DUE_FILTER_LABELS: Record<DueFilter, string> = {
  overdue: 'late',
  today: 'today',
  week: '7d',
  none: 'no date',
};

/** Longer text for the tooltip, where there is room. */
export const DUE_FILTER_TITLES: Record<DueFilter, string> = {
  overdue: 'Overdue tasks only',
  today: 'Tasks due today only',
  week: 'Tasks to close within 7 days (overdue and today included)',
  none: 'Tasks with no due date only',
};

export const matchesDueFilter = (dueDate: string | null | undefined, filter: DueFilter | null): boolean => {
  if (!filter) return true;
  if (filter === 'none') return !dueDate;
  if (!dueDate) return false;
  switch (filter) {
    case 'overdue': return isOverdue(dueDate);
    case 'today': return isDueToday(dueDate);
    // "within 7 days" includes overdue and today: that is what you mean when
    // you ask what has to be closed by the end of the week.
    case 'week': return daysUntil(dueDate) <= 7;
  }
};

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
};

// ── Time ────────────────────────────────────────────────────────────

/** 3725 → "1h 02m". Under a minute it shows seconds, so a fresh timer moves right away. */
export const formatDuration = (seconds: number): string => {
  if (seconds < 60) return `${Math.max(0, Math.floor(seconds))}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
};

export const formatDate = (date: Date | null): string => {
  if (!date || isNaN(date.getTime())) return 'N/A';
  return new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
};

export const formatDateOnly = (date: Date | null): string => {
  if (!date || isNaN(date.getTime())) return 'N/A';
  return new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(date);
};

export function safeDate(value: any): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

// ── Input ───────────────────────────────────────────────────────────

/**
 * True on a phone or tablet, where the only pointer is a finger.
 *
 * Used to decide what Enter does inside a textarea: on a physical keyboard it
 * saves (Shift+Enter gives you the newline), but a phone keyboard has no
 * comfortable Shift, and there Enter has to stay the newline it looks like.
 */
export const isTouchPrimary = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export const searchInData = (macrotemi: Macrotema[], searchTerm: string): SearchResult[] => {
  if (!searchTerm.trim()) return [];

  const results: SearchResult[] = [];
  const term = searchTerm.toLowerCase();

  macrotemi.forEach(macrotema => {
    // Search the macro theme title
    if (macrotema.title.toLowerCase().includes(term)) {
      results.push({
        macrotemaId: macrotema.id,
        macrotemaTitle: macrotema.title,
        matchType: 'macrotema',
        matchText: macrotema.title
      });
    }

    // Search the tasks
    macrotema.tasks.forEach(task => {
      if (task.title.toLowerCase().includes(term) ||
          task.description.toLowerCase().includes(term)) {
        results.push({
          macrotemaId: macrotema.id,
          macrotemaTitle: macrotema.title,
          taskId: task.id,
          taskTitle: task.title,
          matchType: 'task',
          matchText: task.title.toLowerCase().includes(term) ? task.title : task.description
        });
      }

      // Search the comments
      task.comments.forEach(comment => {
        if (comment.text.toLowerCase().includes(term)) {
          results.push({
            macrotemaId: macrotema.id,
            macrotemaTitle: macrotema.title,
            taskId: task.id,
            taskTitle: task.title,
            matchType: 'comment',
            matchText: comment.text
          });
        }
      });
    });
  });

  return results;
};

export const saveToLocalStorage = (key: string, data: any): void => {
  try {
    // Dates go to ISO strings so they survive the round trip
    const dataToSave = JSON.stringify(data, (_key, value) => {
      if (value instanceof Date) {
        return value.toISOString();
      }
      return value;
    });
    localStorage.setItem(key, dataToSave);
  } catch (error) {
    // Silent fail for localStorage errors
  }
};

export const loadFromLocalStorage = (key: string): any => {
  try {
    const item = localStorage.getItem(key);
    if (!item) return null;

    // Rebuild Date objects out of the JSON
    const data = JSON.parse(item, (_key, value) => {
      // Is this string an ISO date?
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
        return new Date(value);
      }
      return value;
    });

    return data;
  } catch (error) {
    // Silent fail for localStorage errors
    return null;
  }
};
