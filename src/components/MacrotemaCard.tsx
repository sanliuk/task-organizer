import React from 'react';
import { Macrotema, Task, Priority, Recurrence, ConfirmConfig } from '../types';
import TaskItem from './TaskItem';
import TaskMetaFields from './TaskMetaFields';
import { TaskFields } from '../supabaseApi';
import { isTouchPrimary } from '../utils';
import { FiPlus, FiEdit2, FiTrash2, FiSlash } from 'react-icons/fi';

interface MacrotemaCardProps {
  macrotema: Macrotema;
  numero: number;
  open: boolean;
  onToggleOpen: () => void;
  onEditMacrotema: (macrotema: Macrotema) => void;
  onDeleteMacrotema: (macrotemaId: string) => void;
  onAddTask: (macrotemaId: string, fields: TaskFields) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (taskId: string) => void;
  onCompleteTask: (taskId: string) => void;
  onMove: (task: Task) => void;
  onCommentCountChange: (taskId: string, count: number) => void;
  onSubtaskCountChange: (taskId: string, total: number, done: number) => void;
  onToggleWaiting: (task: Task) => void;
  onToggleTimer: (task: Task) => void;
  requestConfirm: (config: ConfirmConfig) => void;
}

const MacrotemaCard: React.FC<MacrotemaCardProps> = ({
  macrotema,
  numero,
  open,
  onToggleOpen,
  onEditMacrotema,
  onDeleteMacrotema,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onCompleteTask,
  onMove,
  onCommentCountChange,
  onSubtaskCountChange,
  onToggleWaiting,
  onToggleTimer,
  requestConfirm
}) => {
  // Several cards can have the "new task" form open at once: without a per-instance
  // id every label would point at the first field on the page.
  const uid = React.useId();
  const [showAddTask, setShowAddTask] = React.useState(false);
  const [newTaskTitle, setNewTaskTitle] = React.useState('');
  const [newTaskDescription, setNewTaskDescription] = React.useState('');
  const [newTaskPriority, setNewTaskPriority] = React.useState<Priority>('medium');
  const [newTaskDue, setNewTaskDue] = React.useState('');
  const [newTaskRecurrence, setNewTaskRecurrence] = React.useState<Recurrence | ''>('');

  const handleAddTask = () => {
    if (!newTaskTitle.trim()) return;
    onAddTask(macrotema.id, {
      title: newTaskTitle.trim(),
      description: newTaskDescription.trim(),
      priority: newTaskPriority,
      due_date: newTaskDue || null,
      recurrence: newTaskRecurrence || null,
    });
    setNewTaskTitle('');
    setNewTaskDescription('');
    setNewTaskPriority('medium');
    setNewTaskDue('');
    setNewTaskRecurrence('');
    setShowAddTask(false);
  };

  // Enter saves, Shift+Enter breaks the line — but only with a real keyboard: on
  // a phone, the on-screen keyboard's return key stays the newline it looks like.
  const submitOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !isTouchPrimary()) {
      e.preventDefault();
      handleAddTask();
    }
  };

  // Tasks waiting on someone else aren't actionable: they stay visible but at the
  // bottom, so they don't distort how much work you think you actually have.
  const actionable = macrotema.tasks.filter(t => t.status !== 'waiting');
  const waiting = macrotema.tasks.filter(t => t.status === 'waiting');

  const renderTask = (task: Task, idx: number) => (
    <TaskItem
      key={task.id}
      task={task}
      numero={idx + 1}
      onEdit={onEditTask}
      onDelete={onDeleteTask}
      onComplete={onCompleteTask}
      onMove={onMove}
      onCommentCountChange={onCommentCountChange}
      onSubtaskCountChange={onSubtaskCountChange}
      onToggleWaiting={onToggleWaiting}
      onToggleTimer={onToggleTimer}
      requestConfirm={requestConfirm}
    />
  );

  return (
    <div className="macrotema-card">
      <div className="macrotema-header" style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }} onClick={onToggleOpen}>
        <span style={{ fontSize: 22, marginRight: 8 }}>
          {open ? "▼" : "►"}
        </span>
        <h3 className="macrotema-title" style={{ margin: 0 }}>{numero} - {macrotema.title}</h3>
        <div className="macrotema-actions" style={{ display: 'flex', gap: 8, marginLeft: 'auto' }} onClick={e => e.stopPropagation()}>
          <button
            className="btn btn-sm btn-move"
            title="Add Task"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={() => setShowAddTask(!showAddTask)}
          >
            <FiPlus size={18} />
          </button>
          <button
            className="btn btn-sm btn-secondary"
            title="Edit Macro Theme"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={() => onEditMacrotema(macrotema)}
          >
            <FiEdit2 size={16} />
          </button>
          <button
            className="btn btn-sm btn-danger"
            title="Delete Macro Theme"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={() => onDeleteMacrotema(macrotema.id)}
          >
            <FiTrash2 size={16} />
          </button>
        </div>
      </div>
      {open && (
        <>
          {showAddTask && (
            <div className="add-task-form">
              <div className="form-group">
                <label className="form-label" htmlFor={`${uid}-title`}>Task Title</label>
                <input id={`${uid}-title`} name="title"
                  type="text"
                  className="form-input"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Enter task title..."
                  onKeyDown={submitOnEnter}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor={`${uid}-description`}>Description <span className="form-label-hint">(optional)</span></label>
                <textarea id={`${uid}-description`} name="description"
                  className="form-input form-textarea"
                  value={newTaskDescription}
                  onChange={(e) => setNewTaskDescription(e.target.value)}
                  placeholder="Enter task description..."
                  onKeyDown={submitOnEnter}
                />
              </div>
              <TaskMetaFields
                priority={newTaskPriority}
                onPriorityChange={setNewTaskPriority}
                dueDate={newTaskDue}
                onDueDateChange={setNewTaskDue}
                recurrence={newTaskRecurrence}
                onRecurrenceChange={setNewTaskRecurrence}
              />
              <div className="form-actions">
                <button
                  className="btn btn-secondary"
                  title="Cancel"
                  onClick={() => setShowAddTask(false)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  Cancel
                </button>
                <button
                  className="btn btn-move"
                  title="Save"
                  onClick={handleAddTask}
                  disabled={!newTaskTitle.trim()}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  Add Task
                </button>
              </div>
            </div>
          )}
          <div className="task-list">
            {macrotema.tasks.length === 0 ? (
              <p className="empty-state">No tasks in this macro theme</p>
            ) : (
              <>
                {actionable.map(renderTask)}
                {waiting.length > 0 && (
                  <div className="waiting-group">
                    <div className="waiting-group-header">
                      <FiSlash size={14} />
                      <span>Waiting on someone else</span>
                      <span className="waiting-group-count">{waiting.length}</span>
                    </div>
                    {waiting.map(renderTask)}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default MacrotemaCard;
