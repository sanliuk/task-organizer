import React from 'react';
import { Task, Appointment, ConfirmConfig, Priority } from '../types';
import TaskItem from './TaskItem';
import { todayISO, daysUntil, isOverdue, isDueToday, formatDateOnly, fromISODate } from '../utils';
import { FiAlertCircle, FiSun, FiCalendar, FiSlash, FiFlag, FiChevronDown, FiChevronRight } from 'react-icons/fi';

/** A task plus where it lives: the Today view mixes projects together. */
export interface FlatTask extends Task {
  macrotemaTitle: string;
  projectTitle: string | null;
}

interface TodayViewProps {
  tasks: FlatTask[];
  appointments: Appointment[];
  onEditTask: (task: Task) => void;
  onDeleteTask: (taskId: string, macrotemaId: string) => void;
  onCompleteTask: (taskId: string, macrotemaId: string) => void;
  onMove: (task: Task) => void;
  onCommentCountChange: (taskId: string, count: number) => void;
  onSubtaskCountChange: (taskId: string, total: number, done: number) => void;
  onToggleWaiting: (task: Task) => void;
  onToggleTimer: (task: Task) => void;
  requestConfirm: (config: ConfirmConfig) => void;
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** Oldest due date first, then priority: being late outweighs a self-declared urgency. */
const byDueThenPriority = (a: FlatTask, b: FlatTask): number => {
  if (a.due_date && b.due_date && a.due_date !== b.due_date) {
    return a.due_date < b.due_date ? -1 : 1;
  }
  return PRIORITY_RANK[a.priority || 'medium'] - PRIORITY_RANK[b.priority || 'medium'];
};

const Section: React.FC<{
  icon: React.ReactNode;
  title: string;
  count: number;
  tone?: 'danger' | 'accent' | 'muted';
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ icon, title, count, tone, collapsible, defaultOpen = true, children }) => {
  const [open, setOpen] = React.useState(defaultOpen);
  if (count === 0) return null;

  return (
    <section className={`today-section${tone ? ` today-section-${tone}` : ''}`}>
      <header
        className="today-section-header"
        onClick={collapsible ? () => setOpen(!open) : undefined}
        style={{ cursor: collapsible ? 'pointer' : 'default' }}
      >
        {collapsible && (
          <span className="today-section-arrow">
            {open ? <FiChevronDown size={14} /> : <FiChevronRight size={14} />}
          </span>
        )}
        <span className="today-section-icon">{icon}</span>
        <h3 className="today-section-title">{title}</h3>
        <span className="today-section-count">{count}</span>
      </header>
      {open && <div className="today-section-body">{children}</div>}
    </section>
  );
};

const TodayView: React.FC<TodayViewProps> = ({
  tasks, appointments,
  onEditTask, onDeleteTask, onCompleteTask, onMove,
  onCommentCountChange, onSubtaskCountChange, onToggleWaiting, onToggleTimer,
  requestConfirm,
}) => {
  const today = todayISO();

  const open = tasks.filter(t => t.status !== 'waiting');
  const waiting = tasks.filter(t => t.status === 'waiting');

  const overdue = open.filter(t => isOverdue(t.due_date)).sort(byDueThenPriority);
  const dueToday = open.filter(t => isDueToday(t.due_date)).sort(byDueThenPriority);
  const upcoming = open
    .filter(t => t.due_date && daysUntil(t.due_date) > 0 && daysUntil(t.due_date) <= 7)
    .sort(byDueThenPriority);

  // Without this section, urgent-but-undated work would be invisible on the very
  // screen you open first.
  const undatedHigh = open
    .filter(t => !t.due_date && t.priority === 'high')
    .sort(byDueThenPriority);

  const todayAppointments = appointments.filter(a => a.date === today);
  const nothingToShow =
    overdue.length + dueToday.length + upcoming.length + undatedHigh.length +
    waiting.length + todayAppointments.length === 0;

  const renderTask = (task: FlatTask, idx: number) => (
    <TaskItem
      key={task.id}
      task={task}
      numero={idx + 1}
      breadcrumb={task.projectTitle ? `${task.projectTitle} › ${task.macrotemaTitle}` : task.macrotemaTitle}
      onEdit={onEditTask}
      onDelete={(taskId: string) => onDeleteTask(taskId, task.macrotema_id)}
      onComplete={(taskId: string) => onCompleteTask(taskId, task.macrotema_id)}
      onMove={onMove}
      onCommentCountChange={onCommentCountChange}
      onSubtaskCountChange={onSubtaskCountChange}
      onToggleWaiting={onToggleWaiting}
      onToggleTimer={onToggleTimer}
      requestConfirm={requestConfirm}
    />
  );

  return (
    <div className="today-view">
      <header className="today-header">
        <h2 className="today-title">Today</h2>
        <span className="today-date">{formatDateOnly(fromISODate(today))}</span>
      </header>

      {nothingToShow && (
        <div className="today-empty">
          <p className="today-empty-title">Nothing due.</p>
          <p className="today-empty-sub">
            No overdue tasks, nothing due today, no appointments.
            If you want something to work on, pick a macro theme from the sidebar.
          </p>
        </div>
      )}

      {todayAppointments.length > 0 && (
        <section className="today-section today-section-accent">
          <header className="today-section-header">
            <span className="today-section-icon"><FiCalendar size={15} /></span>
            <h3 className="today-section-title">Today's appointments</h3>
            <span className="today-section-count">{todayAppointments.length}</span>
          </header>
          <div className="today-section-body">
            <ul className="today-appointments">
              {todayAppointments.map(a => (
                <li key={a.id} className="today-appointment">{a.text}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <Section icon={<FiAlertCircle size={15} />} title="Overdue" count={overdue.length} tone="danger">
        {overdue.map(renderTask)}
      </Section>

      <Section icon={<FiSun size={15} />} title="Due today" count={dueToday.length} tone="accent">
        {dueToday.map(renderTask)}
      </Section>

      <Section icon={<FiCalendar size={15} />} title="Next 7 days" count={upcoming.length}>
        {upcoming.map(renderTask)}
      </Section>

      <Section
        icon={<FiFlag size={15} />}
        title="High priority, no due date"
        count={undatedHigh.length}
        collapsible
        defaultOpen={overdue.length + dueToday.length === 0}
      >
        {undatedHigh.map(renderTask)}
      </Section>

      <Section
        icon={<FiSlash size={15} />}
        title="Waiting on someone else"
        count={waiting.length}
        tone="muted"
        collapsible
        defaultOpen={false}
      >
        {waiting.map(renderTask)}
      </Section>
    </div>
  );
};

export default TodayView;
