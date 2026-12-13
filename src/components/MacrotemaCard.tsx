import React from 'react';
import { Macrotema, Task, Priority, Recurrence, ConfirmConfig } from '../types';
import TaskItem from './TaskItem';
import TaskMetaFields from './TaskMetaFields';
import { TaskFields } from '../supabaseApi';
import { isTouchPrimary } from '../utils';
import { FiPlus, FiEdit2, FiTrash2, FiSlash, FiCheckCircle, FiX, FiCornerRightUp } from 'react-icons/fi';
import DescriptionEditor from './DescriptionEditor';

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
  onCompleteSelectedTasks: (taskIds: string[]) => void;
  onDeleteSelectedTasks: (taskIds: string[]) => void;
  onMoveSelectedTasks: (taskIds: string[], macrotemaId: string) => void;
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
  onCompleteSelectedTasks,
  onDeleteSelectedTasks,
  onMoveSelectedTasks,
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
  const [selectedTaskIds, setSelectedTaskIds] = React.useState<string[]>([]);
  const selectionAnchorId = React.useRef<string | null>(null);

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
  const orderedTasks = [...actionable, ...waiting];

  const selectTask = (taskId: string, extendRange: boolean) => {
    const anchorId = selectionAnchorId.current;
    if (extendRange && anchorId) {
      const from = orderedTasks.findIndex(task => task.id === anchorId);
      const to = orderedTasks.findIndex(task => task.id === taskId);
      if (from >= 0 && to >= 0) {
        const rangeIds = orderedTasks.slice(Math.min(from, to), Math.max(from, to) + 1).map(task => task.id);
        setSelectedTaskIds(previous => [...new Set([...previous, ...rangeIds])]);
        return;
      }
    }
    selectionAnchorId.current = taskId;
    setSelectedTaskIds(previous => previous.includes(taskId)
      ? previous.filter(id => id !== taskId)
      : [...previous, taskId]);
  };

  const allVisibleSelected = orderedTasks.length > 0 && orderedTasks.every(task => selectedTaskIds.includes(task.id));
  const selectAllVisibleTasks = () => {
    setSelectedTaskIds(allVisibleSelected ? [] : orderedTasks.map(task => task.id));
    selectionAnchorId.current = allVisibleSelected ? null : orderedTasks[0]?.id || null;
  };

  React.useEffect(() => {
    const availableIds = new Set(macrotema.tasks.map(task => task.id));
    setSelectedTaskIds(previous => {
      const next = previous.filter(id => availableIds.has(id));
      return next.length === previous.length ? previous : next;
    });
    if (selectionAnchorId.current && !availableIds.has(selectionAnchorId.current)) selectionAnchorId.current = null;
  }, [macrotema.tasks]);

  React.useEffect(() => {
    if (!selectedTaskIds.length) return;
    const clearSelectionOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName || '')) return;
      event.preventDefault();
      setSelectedTaskIds([]);
      selectionAnchorId.current = null;
    };
    document.addEventListener('keydown', clearSelectionOnEscape);
    return () => document.removeEventListener('keydown', clearSelectionOnEscape);
  }, [selectedTaskIds.length]);

  const renderTask = (task: Task, idx: number) => (
    <TaskItem
      key={task.id}
      task={task}
      numero={idx + 1}
      onEdit={onEditTask}
      onDelete={onDeleteTask}
      onDeleteShortcut={taskId => {
        if (selectedTaskIds.length > 0) onDeleteSelectedTasks(selectedTaskIds);
        else onDeleteTask(taskId);
      }}
      onComplete={onCompleteTask}
      onCompleteSelected={taskId => {
        if (selectedTaskIds.length > 0) onCompleteSelectedTasks(selectedTaskIds);
        else onCompleteTask(taskId);
      }}
      onMoveShortcut={task => {
        if (selectedTaskIds.length > 0) onMoveSelectedTasks(selectedTaskIds, macrotema.id);
        else onMove(task);
      }}
      isSelected={selectedTaskIds.includes(task.id)}
      onSelect={selectTask}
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
      <div
        className="macrotema-header"
        style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
        role="group"
        tabIndex={0}
        aria-label={`${numero} - ${macrotema.title}`}
        aria-keyshortcuts="Delete E"
        onClick={event => {
          event.currentTarget.focus();
          onToggleOpen();
        }}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            onDeleteMacrotema(macrotema.id);
          } else if (event.key.toLowerCase() === 'e' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            onEditMacrotema(macrotema);
          } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onToggleOpen();
          }
        }}
      >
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
            title="Edit Macro Theme (E)"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={() => onEditMacrotema(macrotema)}
          >
            <FiEdit2 size={16} />
          </button>
          <button
            className="btn btn-sm btn-danger"
            title="Delete Macro Theme (Delete)"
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
                <DescriptionEditor id={`${uid}-description`}
                  value={newTaskDescription}
                  onChange={setNewTaskDescription}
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
          <div className="task-list-kind-label">Tasks</div>
          {selectedTaskIds.length > 0 ? (
            <div className="task-selection-toolbar" aria-live="polite">
              <span className="task-selection-count">{selectedTaskIds.length} selected · M to move · Esc to deselect</span>
              <div className="task-selection-actions">
                <button className="btn btn-sm btn-secondary" onClick={selectAllVisibleTasks}>
                  {allVisibleSelected ? 'Deselect all' : `Select all ${orderedTasks.length} visible`}
                </button>
                <button className="btn btn-sm btn-done" onClick={() => onCompleteSelectedTasks(selectedTaskIds)}>
                  <FiCheckCircle size={14} /> Done
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => onMoveSelectedTasks(selectedTaskIds, macrotema.id)} title="Move selected tasks (M)">
                  <FiCornerRightUp size={14} /> {allVisibleSelected ? 'Move all' : 'Move selected'}
                </button>
                <button className="btn btn-sm btn-secondary" onClick={() => onDeleteSelectedTasks(selectedTaskIds)}>
                  <FiTrash2 size={14} /> Move to Trash
                </button>
                <button className="btn btn-sm btn-secondary task-selection-clear" onClick={() => {
                  setSelectedTaskIds([]);
                  selectionAnchorId.current = null;
                }} aria-label="Clear selection" title="Clear selection">
                  <FiX size={14} />
                </button>
              </div>
            </div>
          ) : (
            <p className="task-selection-hint">Click a task or checkbox to toggle selection · Shift-click another for a range · Drag text to highlight it</p>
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
