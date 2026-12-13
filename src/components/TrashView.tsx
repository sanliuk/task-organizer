import React from 'react';
import { Task } from '../types';
import { formatDate, safeDate } from '../utils';
import { FiRotateCcw, FiTrash2 } from 'react-icons/fi';
import { TaskDescription } from './DescriptionEditor';

interface TrashViewProps {
  tasks: Task[];
  macrotemaTitles: Record<string, string>;
  onRestore: (task: Task) => void;
  onDeletePermanently: (task: Task) => void;
  onEmptyTrash: () => void;
}

const TrashView: React.FC<TrashViewProps> = ({ tasks, macrotemaTitles, onRestore, onDeletePermanently, onEmptyTrash }) => (
  <section className="trash-view">
    <header className="trash-header">
      <div>
        <h2 className="trash-title"><FiTrash2 size={20} /> Trash</h2>
        <p className="trash-subtitle">Restore tasks within 30 days. Older tasks and their images are permanently removed.</p>
      </div>
      <div className="trash-header-actions">
        {tasks.length > 0 && (
          <button className="btn btn-danger trash-empty-btn" onClick={onEmptyTrash} title="Permanently delete all tasks in Trash">
            <FiTrash2 size={15} /> Empty Trash
          </button>
        )}
        <span className="trash-count">{tasks.length}</span>
      </div>
    </header>
    {tasks.length === 0 ? (
      <div className="empty-state">Trash is empty</div>
    ) : (
      <div className="trash-list">
        {tasks.map(task => (
          <article className="trash-task" key={task.id}>
            <div className="trash-task-main">
              <h3 className="trash-task-title">{task.title}</h3>
              <div className="trash-task-meta">
                <span>{macrotemaTitles[task.macrotema_id] || 'Unknown macro theme'}</span>
                <span>Deleted {task.deleted_at ? formatDate(safeDate(task.deleted_at) || new Date()) : ''}</span>
                {task.commentCount ? <span>{task.commentCount} comments saved</span> : null}
              </div>
              {task.description && <TaskDescription text={task.description} />}
            </div>
            <div className="trash-task-actions">
              <button className="btn btn-secondary trash-restore-btn" onClick={() => onRestore(task)} title="Restore task">
                <FiRotateCcw size={15} /> Restore
              </button>
              <button className="btn btn-danger trash-delete-btn" onClick={() => onDeletePermanently(task)} title="Permanently delete task">
                <FiTrash2 size={15} /> Delete permanently
              </button>
            </div>
          </article>
        ))}
      </div>
    )}
  </section>
);

export default TrashView;
