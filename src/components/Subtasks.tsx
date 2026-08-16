import React from 'react';
import { Subtask } from '../types';
import { fetchSubtasks, addSubtask, toggleSubtask, deleteSubtask } from '../supabaseApi';
import { FiTrash2, FiPlus } from 'react-icons/fi';

interface SubtasksProps {
  taskId: string;
  /** The badge count lives in App: we report it back up on every change. */
  onCountChange: (taskId: string, total: number, done: number) => void;
}

const Subtasks: React.FC<SubtasksProps> = ({ taskId, onCountChange }) => {
  const [items, setItems] = React.useState<Subtask[]>([]);
  const [text, setText] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const report = (list: Subtask[]) => {
    onCountChange(taskId, list.length, list.filter(s => s.done).length);
  };

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSubtasks(taskId)
      .then(data => {
        if (cancelled) return;
        setItems(data);
        report(data);
      })
      .catch(() => !cancelled && setError('Failed to load the checklist'))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line
  }, [taskId]);

  const handleAdd = async () => {
    if (!text.trim()) return;
    try {
      const created = await addSubtask(taskId, text.trim(), items.length);
      const next = [...items, created];
      setItems(next);
      report(next);
      setText('');
    } catch {
      setError('Failed to add subtask');
    }
  };

  const handleToggle = async (sub: Subtask) => {
    // Optimistic: ticking a box has to feel instant, it's the most frequent action.
    const next = items.map(s => (s.id === sub.id ? { ...s, done: !s.done } : s));
    setItems(next);
    report(next);
    try {
      await toggleSubtask(sub.id, !sub.done);
    } catch {
      setItems(items);
      report(items);
      setError('Failed to update subtask');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSubtask(id);
      const next = items.filter(s => s.id !== id);
      setItems(next);
      report(next);
    } catch {
      setError('Failed to delete subtask');
    }
  };

  return (
    <div className="subtasks-section">
      {error && <div className="subtasks-error">{error}</div>}
      {loading ? (
        <div className="subtasks-empty">Loading…</div>
      ) : (
        <ul className="subtasks-list">
          {items.map(sub => (
            <li key={sub.id} className={`subtask-row${sub.done ? ' done' : ''}`}>
              <label className="subtask-label">
                <input name={`subtask-${sub.id}`}
                  type="checkbox"
                  checked={sub.done}
                  onChange={() => handleToggle(sub)}
                />
                <span>{sub.text}</span>
              </label>
              <button
                className="subtask-delete"
                title="Delete subtask"
                onClick={() => handleDelete(sub.id)}
              >
                <FiTrash2 size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="subtask-add-row">
        <input name="subtask" aria-label="Add a step to the checklist"
          className="form-input"
          placeholder="Add a step…"
          value={text}
          maxLength={140}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleAdd();
            }
          }}
        />
        <button
          className="btn btn-sm btn-move"
          title="Add"
          onClick={handleAdd}
          disabled={!text.trim()}
        >
          <FiPlus size={14} />
        </button>
      </div>
    </div>
  );
};

export default Subtasks;
