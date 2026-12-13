import React from 'react';
import { Task, Comment, ConfirmConfig } from '../types';
import { formatDate, safeDate, dueLabel, isOverdue, isDueToday, formatDuration, isTouchPrimary, copyToClipboard, RECURRENCE_LABELS } from '../utils';
import { fetchComments, addComment, deleteComment } from '../supabaseApi';
import { taskToPlainText } from '../exportUtils';
import Subtasks from './Subtasks';
import { TaskDescription, hasDescriptionImage } from './DescriptionEditor';
import {
  FiEdit2, FiTrash2, FiMessageSquare, FiCornerRightUp, FiCheckCircle,
  FiCalendar, FiPlay, FiSquare, FiSlash, FiRepeat, FiList, FiClock, FiCopy, FiCheck,
} from 'react-icons/fi';

interface TaskItemProps {
  task: Task;
  numero: number;
  onEdit: (task: Task) => void;
  onDelete: (taskId: string) => void;
  onDeleteShortcut?: (taskId: string) => void;
  onComplete: (taskId: string) => void;
  onCompleteSelected?: (taskId: string) => void;
  onMoveShortcut?: (task: Task) => void;
  isSelected?: boolean;
  onSelect?: (taskId: string, extendRange: boolean) => void;
  onMove: (task: Task) => void;
  /** The comment count lives in App: we report it back up on every change. */
  onCommentCountChange: (taskId: string, count: number) => void;
  onSubtaskCountChange: (taskId: string, total: number, done: number) => void;
  onToggleWaiting: (task: Task) => void;
  onToggleTimer: (task: Task) => void;
  requestConfirm: (config: ConfirmConfig) => void;
  /** The Today view shows where a task comes from; inside a macro theme that's redundant. */
  breadcrumb?: string;
}

/** Seconds elapsed since the timer started, ticking every second while it runs. */
function useElapsed(startedAt?: string | null): number {
  const [elapsed, setElapsed] = React.useState(0);

  React.useEffect(() => {
    if (!startedAt) {
      setElapsed(0);
      return;
    }
    const start = new Date(startedAt).getTime();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  return elapsed;
}

const TaskItem: React.FC<TaskItemProps> = ({
  task, numero, onEdit, onDelete, onDeleteShortcut, onComplete, onCompleteSelected, onMoveShortcut, isSelected, onSelect, onMove,
  onCommentCountChange, onSubtaskCountChange, onToggleWaiting, onToggleTimer,
  requestConfirm, breadcrumb,
}) => {
  const [showComments, setShowComments] = React.useState(false);
  const [showSubtasks, setShowSubtasks] = React.useState(false);
  const [comments, setComments] = React.useState<Comment[]>([]);
  const [newComment, setNewComment] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copyState, setCopyState] = React.useState<'idle' | 'copied' | 'failed'>('idle');

  const commentCount = task.commentCount ?? 0;
  const subtaskTotal = task.subtaskTotal ?? 0;
  const subtaskDone = task.subtaskDone ?? 0;

  const isWaiting = task.status === 'waiting';
  const isRunning = !!task.timer_started_at;
  const elapsed = useElapsed(task.timer_started_at);
  const extendSelectionOnChange = React.useRef(false);
  const pointerStart = React.useRef<{ x: number; y: number } | null>(null);
  const draggedOnTask = React.useRef(false);

  /*
   * On a phone the description is clamped to two lines and its images are hidden
   * (CSS, `.task-desc-collapsed`), so a task takes a third of the height. "More"
   * appears only when something is actually cut: text past the clamp, or an image.
   * On a wider screen nothing is clamped and the CSS keeps the toggle hidden.
   */
  const descRef = React.useRef<HTMLDivElement>(null);
  const [descExpanded, setDescExpanded] = React.useState(false);
  const [descClipped, setDescClipped] = React.useState(false);
  const descHasImage = hasDescriptionImage(task.description || '');

  React.useLayoutEffect(() => {
    const el = descRef.current;
    // Expanded, the clamp is off: measuring now would hide the "Less" button.
    if (!el || descExpanded) return;
    const measure = () => setDescClipped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [task.description, descExpanded]);

  const showDescToggle = descExpanded || descClipped || descHasImage;

  const loadComments = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchComments(task.id);
      setComments(data);
      onCommentCountChange(task.id, data.length);
    } catch (e) {
      setError('Failed to load comments');
      setComments([]);
    }
    setLoading(false);
  };

  React.useEffect(() => {
    if (showComments) loadComments();
    // eslint-disable-next-line
  }, [showComments, task.id]);

  const handleAddComment = async () => {
    if (newComment.trim()) {
      try {
        const comment = await addComment(task.id, newComment);
        const next = [...comments, comment];
        setComments(next);
        onCommentCountChange(task.id, next.length);
        setNewComment('');
      } catch (e) {
        setError('Failed to add comment');
      }
    }
  };

  const handleDeleteComment = async (id: string) => {
    try {
      await deleteComment(id);
      const next = comments.filter(c => c.id !== id);
      setComments(next);
      onCommentCountChange(task.id, next.length);
    } catch (e) {
      setError('Failed to delete comment');
    }
  };

  const requestDeleteComment = (comment: Comment) => {
    const preview = comment.text.length > 180 ? `${comment.text.slice(0, 180)}…` : comment.text;
    requestConfirm({
      title: 'Delete comment?',
      itemName: preview,
      message: 'Will be permanently deleted. This action cannot be undone.',
      tone: 'danger',
      confirmLabel: 'Delete',
      confirmClass: 'btn-danger',
      onConfirm: () => handleDeleteComment(comment.id),
    });
  };

  React.useEffect(() => {
    if (copyState === 'idle') return;
    const id = window.setTimeout(() => setCopyState('idle'), 2000);
    return () => window.clearTimeout(id);
  }, [copyState]);

  /**
   * Copies title, description and comments. Comments are only loaded when their
   * section is open: if it is, copy what is on screen; otherwise fetch them — the
   * count alone can be stale, so it does not decide whether there are any.
   */
  const handleCopy = async () => {
    const onScreen = showComments && !loading && !error;
    const text = onScreen
      ? taskToPlainText(task, comments)
      : fetchComments(task.id).then(data => taskToPlainText(task, data));
    try {
      await copyToClipboard(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const dueClass = task.due_date
    ? isOverdue(task.due_date) ? 'overdue' : isDueToday(task.due_date) ? 'today' : 'future'
    : '';

  /**
   * Focus a task and press Del to move it to Trash, Enter to complete it, M to
   * move it or E to edit it. In a macro theme, Shift-click selects a range and
   * Enter opens one bulk confirmation; E always edits the focused task alone.
   * The shortcut never completes anything without confirmation.
   *
   * Only when the task itself holds the focus: Del and Enter typed inside the
   * comment box must stay a plain character and a plain newline.
   *
   * `e.repeat` is ignored on purpose. Holding the key down would fire again
   * while the dialog is already open, and the second event would land on the
   * dialog's own Enter handler — confirming a deletion nobody read.
   */
  const shortcutKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.repeat) return;
    if (e.key === 'Delete') {
      e.preventDefault();
      (onDeleteShortcut || onDelete)(task.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      (onCompleteSelected || onComplete)(task.id);
    } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      onMoveShortcut?.(task);
    } else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      onEdit(task);
    }
  };

  const startTaskPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, label, textarea, select, [role="button"]')) {
      pointerStart.current = null;
      return;
    }
    pointerStart.current = { x: e.clientX, y: e.clientY };
    draggedOnTask.current = false;
  };

  const trackTaskPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) draggedOnTask.current = true;
  };

  const selectTaskFromRow = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const wasTextDrag = draggedOnTask.current;
    draggedOnTask.current = false;
    pointerStart.current = null;
    if (!onSelect || wasTextDrag || target.closest('button, a, input, label, textarea, select, [role="button"]')) return;
    if (e.shiftKey) window.getSelection()?.removeAllRanges();
    onSelect(task.id, e.shiftKey);
  };

  return (
    <div
      className={`task-item${isWaiting ? ' task-waiting' : ''}${isRunning ? ' task-running' : ''}${isSelected ? ' task-selected' : ''}${descExpanded ? '' : ' task-desc-collapsed'}`}
      tabIndex={0}
      role="group"
      aria-label={task.title}
      aria-keyshortcuts="Delete Enter M E"
      onKeyDown={shortcutKeys}
      onPointerDown={startTaskPointer}
      onPointerMove={trackTaskPointer}
      onPointerCancel={() => { pointerStart.current = null; draggedOnTask.current = false; }}
      onClick={selectTaskFromRow}
    >
      <div className="task-header">
        <div className="task-heading">
          {onSelect && (
            <label
              className="task-selection-control"
              title={`Select ${task.title}`}
              onMouseDown={event => { extendSelectionOnChange.current = event.shiftKey; }}
            >
              <input
                className="task-selection-checkbox"
                type="checkbox"
                checked={!!isSelected}
                aria-label={`Select task ${task.title}`}
                onClick={event => {
                  event.stopPropagation();
                  if (event.shiftKey) window.getSelection()?.removeAllRanges();
                }}
                onChange={() => {
                  onSelect(task.id, extendSelectionOnChange.current);
                  extendSelectionOnChange.current = false;
                }}
              />
            </label>
          )}
          <h4 className="task-title">{numero} - {task.title}</h4>
          {task.priority && (
            <span className={`priority-badge priority-badge-${task.priority}`}>
              {task.priority}
            </span>
          )}
          {task.due_date && (
            <span className={`due-badge due-badge-${dueClass}`} title={`Due: ${task.due_date}`}>
              <FiCalendar size={11} /> {dueLabel(task.due_date)}
            </span>
          )}
          {isWaiting && (
            <span className="status-badge status-badge-waiting" title="Waiting on someone else">
              <FiSlash size={11} /> Waiting
            </span>
          )}
          {task.recurrence && (
            <span className="recurrence-badge" title={RECURRENCE_LABELS[task.recurrence]}>
              <FiRepeat size={11} />
            </span>
          )}
          {isRunning && (
            <span className="timer-badge" title="Timer running">
              <FiClock size={11} /> {formatDuration(elapsed)}
            </span>
          )}
        </div>
        <div className="task-actions">
          {/*
            The timer is the only transport control here. It is kept in its own group,
            separated by a rule, because the button next to it used to carry a pause
            icon and read as "pause the timer" — it is not: it parks the task on a
            third party and has nothing to do with the stopwatch.
            There is deliberately no pause: Stop already closes the session, and
            starting again opens a new one. Analytics sums the sessions, so Stop +
            Start *is* a pause.
          */}
          <button
            className={`btn btn-sm ${isRunning ? 'btn-danger' : 'btn-secondary'}`}
            title={isRunning ? 'Stop the timer and log the time' : 'Start the timer on this task'}
            onClick={() => onToggleTimer(task)}
          >
            {isRunning ? <FiSquare size={15} /> : <FiPlay size={15} />}
          </button>
          <span className="task-actions-divider" aria-hidden="true" />
          <button
            className={`btn btn-sm ${isWaiting ? 'btn-parked' : 'btn-secondary'}`}
            title={isWaiting ? 'Un-park: move back to the actionable list' : 'Park: waiting on someone else (client, supplier, a reply)'}
            onClick={() => onToggleWaiting(task)}
          >
            <FiSlash size={15} />
          </button>
          <button
            className="btn btn-sm btn-primary"
            title="Move Task to another macro theme"
            onClick={() => onMove(task)}
          >
            <FiCornerRightUp size={15} />
          </button>
          <button
            className="btn btn-sm btn-secondary"
            title="Edit Task — or select it and press E"
            onClick={() => onEdit(task)}
          >
            <FiEdit2 size={15} />
          </button>
          <button
            className="btn btn-sm btn-done"
            title="Mark as Done (completes & removes task) — or select it and press Enter"
            onClick={() => onComplete(task.id)}
          >
            <FiCheckCircle size={15} />
          </button>
          <button
            className="btn btn-sm btn-danger"
            title="Move task to Trash — or select it and press Del"
            onClick={() => onDelete(task.id)}
          >
            <FiTrash2 size={15} />
          </button>
        </div>
      </div>

      {breadcrumb && <p className="task-breadcrumb">{breadcrumb}</p>}
      <TaskDescription ref={descRef} text={task.description || ''} />
      <p className="task-date">
        Created at: {task.created_at ? formatDate(safeDate(task.created_at) || new Date()) : 'N/A'}
        {showDescToggle && (
          <button
            type="button"
            className="task-desc-toggle"
            aria-expanded={descExpanded}
            onClick={() => setDescExpanded(expanded => !expanded)}
          >
            {descExpanded ? 'Less' : 'More'}
          </button>
        )}
      </p>

      <div className="task-footer">
        <button
          className="btn btn-sm btn-secondary task-toggle-btn"
          title={showSubtasks ? 'Hide checklist' : 'Show checklist'}
          onClick={() => setShowSubtasks(!showSubtasks)}
        >
          <FiList size={15} />
          <span>{subtaskTotal > 0 ? `${subtaskDone}/${subtaskTotal}` : '0'}</span>
        </button>
        <button
          className="btn btn-sm btn-secondary task-toggle-btn"
          title={showComments ? 'Hide Comments' : 'Show Comments'}
          onClick={() => setShowComments(!showComments)}
        >
          <FiMessageSquare
            size={15}
            style={{ transform: showComments ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }}
          />
          <span>{commentCount}</span>
        </button>
        {subtaskTotal > 0 && (
          <div className="subtask-progress" title={`${subtaskDone} of ${subtaskTotal} done`}>
            <div
              className="subtask-progress-bar"
              style={{ width: `${Math.round((subtaskDone / subtaskTotal) * 100)}%` }}
            />
          </div>
        )}
        {/*
          In the footer, not in the action bar: the six icons up there are sized to fit
          one row on a 360px phone, and a seventh would wrap it. Copying is about the
          task's text anyway, which is what the footer counters are about too.
        */}
        <div className="task-copy">
          <span className={`task-copy-status${copyState === 'failed' ? ' task-copy-status-failed' : ''}`} role="status">
            {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : ''}
          </span>
          <button
            className="btn btn-sm btn-secondary task-toggle-btn"
            title="Copy title, description and comments"
            aria-label="Copy task with description and comments"
            onClick={handleCopy}
          >
            {copyState === 'copied' ? <FiCheck size={15} /> : <FiCopy size={15} />}
          </button>
        </div>
      </div>

      {showSubtasks && (
        <Subtasks taskId={task.id} onCountChange={onSubtaskCountChange} />
      )}

      {showComments && (
        <div className="comments-section">
          {error && <div style={{ color: 'var(--danger-text)', marginBottom: 8 }}>{error}</div>}
          {loading ? (
            <div>Loading comments...</div>
          ) : comments.length === 0 ? (
            <div>No comments</div>
          ) : (
            comments.map(comment => (
              <div
                key={comment.id}
                className="comment"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                tabIndex={0}
                role="group"
                aria-label="Comment"
                aria-keyshortcuts="Delete"
                onKeyDown={e => {
                  if (e.key !== 'Delete' || e.target !== e.currentTarget || e.repeat) return;
                  e.preventDefault();
                  // Doesn't reach the task: Del on a comment deletes the comment, not its task.
                  e.stopPropagation();
                  requestDeleteComment(comment);
                }}
              >
                <div>
                  <p>{comment.text}</p>
                  <small>{comment.created_at ? formatDate(safeDate(comment.created_at) || new Date()) : 'N/A'}</small>
                </div>
                <button
                  className="btn btn-sm btn-danger"
                  title="Delete Comment — or select it and press Del"
                  style={{ marginLeft: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  onClick={() => requestDeleteComment(comment)}
                >
                  <FiTrash2 size={13} />
                </button>
              </div>
            ))
          )}
          <div className="add-comment">
            <textarea name="comment" aria-label="Add a comment"
              className="form-input form-textarea"
              placeholder="Add a comment..."
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !isTouchPrimary()) {
                  e.preventDefault();
                  handleAddComment();
                }
              }}
            />
            <button
              className="btn btn-sm btn-primary"
              onClick={handleAddComment}
              disabled={!newComment.trim()}
            >
              Add Comment
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskItem;
