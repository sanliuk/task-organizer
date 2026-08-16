import React, { useId } from 'react';
import { Priority, Recurrence } from '../types';
import { RECURRENCE_LABELS, todayISO } from '../utils';

interface TaskMetaFieldsProps {
  priority: Priority;
  onPriorityChange: (p: Priority) => void;
  dueDate: string;
  onDueDateChange: (d: string) => void;
  recurrence: Recurrence | '';
  onRecurrenceChange: (r: Recurrence | '') => void;
}

const QUICK_DUE: { label: string; days: number }[] = [
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In a week', days: 7 },
];

/** Priority + due date + recurrence. Shared between "add task" and "edit task". */
const TaskMetaFields: React.FC<TaskMetaFieldsProps> = ({
  priority,
  onPriorityChange,
  dueDate,
  onDueDateChange,
  recurrence,
  onRecurrenceChange,
}) => {
  // This component sits inside several forms (new task, edit, quick add):
  // `useId` keeps two instances mounted together from sharing the same id.
  const uid = useId();

  const isoInDays = (days: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  return (
    <>
      <div className="form-group">
        {/* "Priority" labels a group of buttons, not a field: a <label> here would
            have nothing to attach to. Span + role="group". */}
        <span className="form-label" id={`${uid}-priority`}>Priority</span>
        <div className="priority-selector" role="group" aria-labelledby={`${uid}-priority`}>
          {(['high', 'medium', 'low'] as Priority[]).map(p => (
            <button
              key={p}
              type="button"
              className={`priority-btn priority-btn-${p}${priority === p ? ' active' : ''}`}
              onClick={() => onPriorityChange(p)}
            >
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor={`${uid}-due`}>Due date <span className="form-label-hint">(optional)</span></label>
        <div className="due-date-row">
          <input
            id={`${uid}-due`}
            name="due_date"
            type="date"
            className="form-input"
            value={dueDate}
            onChange={e => onDueDateChange(e.target.value)}
          />
          {dueDate && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              title="Clear due date"
              onClick={() => onDueDateChange('')}
            >
              None
            </button>
          )}
        </div>
        <div className="due-quick-row">
          {QUICK_DUE.map(q => {
            const target = isoInDays(q.days);
            return (
              <button
                key={q.label}
                type="button"
                className={`due-quick-btn${dueDate === target ? ' active' : ''}`}
                onClick={() => onDueDateChange(target)}
              >
                {q.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor={`${uid}-recurrence`}>Recurrence <span className="form-label-hint">(optional)</span></label>
        <select
          id={`${uid}-recurrence`}
          name="recurrence"
          className="form-input"
          value={recurrence}
          onChange={e => {
            const next = e.target.value as Recurrence | '';
            onRecurrenceChange(next);
            // A recurring task with no due date has no "next round" to start from:
            // if it's missing, offer today rather than leaving it undefined.
            if (next && !dueDate) onDueDateChange(todayISO());
          }}
        >
          <option value="">Does not repeat</option>
          {(Object.keys(RECURRENCE_LABELS) as Recurrence[]).map(r => (
            <option key={r} value={r}>{RECURRENCE_LABELS[r]}</option>
          ))}
        </select>
        {recurrence && (
          <p className="form-hint">
            When you complete it, a new one is created with the next due date.
          </p>
        )}
      </div>
    </>
  );
};

export default TaskMetaFields;
