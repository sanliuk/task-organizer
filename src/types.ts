export type Priority = 'high' | 'medium' | 'low';

/** 'open' = actionable now. 'waiting' = blocked on someone else (client, supplier, a reply). */
export type TaskStatus = 'open' | 'waiting';

export type Recurrence = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Task {
  id: string;
  macrotema_id: string;
  title: string;
  description: string;
  priority: Priority;
  createdAt: Date;
  created_at?: string;
  deleted_at?: string | null;
  comments: Comment[];
  commentCount?: number;
  /** ISO date (YYYY-MM-DD), no time. null = no due date. */
  due_date?: string | null;
  status?: TaskStatus;
  recurrence?: Recurrence | null;
  /**
   * Intended day of month for monthly/yearly recurrences (1–31).
   * Holds a "the 31st" due date steady across a February: without it, it would drift to the 28th.
   */
  recurrence_anchor_day?: number | null;
  /** Only set while the timer is running. */
  timer_started_at?: string | null;
  subtaskTotal?: number;
  subtaskDone?: number;
}

export interface Subtask {
  id: string;
  task_id: string;
  text: string;
  done: boolean;
  position: number;
  created_at: string;
}

export interface Comment {
  id: string;
  text: string;
  created_at: string;
  task_id: string;
}

export interface Project {
  id: string;
  title: string;
  created_at?: string;
}

export interface Macrotema {
  id: string;
  title: string;
  project_id?: string | null;
  tasks: Task[];
}

export interface Appointment {
  id: string;
  date: string;
  text: string;
  created_at: string;
  updated_at: string;
  user_id: string;
}

export interface ConfirmConfig {
  title: string;
  /** The user's own content (task title, comment text...). Rendered apart, so it isn't confused with the warning. */
  itemName?: string;
  /** Multiple user supplied names, rendered as a complete scrollable list. */
  itemNames?: string[];
  /** The warning itself: what happens if you confirm. */
  message: string;
  tone?: 'danger' | 'warning';
  confirmLabel: string;
  confirmClass: string;
  onConfirm: () => void | Promise<void>;
}

export interface SearchResult {
  macrotemaId: string;
  macrotemaTitle: string;
  taskId?: string;
  taskTitle?: string;
  matchType: 'macrotema' | 'task' | 'comment';
  matchText: string;
}
