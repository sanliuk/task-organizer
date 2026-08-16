import React from 'react';
import Modal from './Modal';
import TaskMetaFields from './TaskMetaFields';
import MacrotemaPicker from './MacrotemaPicker';
import { Macrotema, Priority, Project, Recurrence } from '../types';
import { TaskFields } from '../supabaseApi';
import { isTouchPrimary } from '../utils';
import { FiCheck, FiX } from 'react-icons/fi';

interface QuickAddProps {
  isOpen: boolean;
  onClose: () => void;
  macrotemi: Macrotema[];
  projects: Project[];
  /** Suggested macro theme: the one you're looking at, or the last one you used. */
  defaultMacrotemaId: string | null;
  onAdd: (macrotemaId: string, fields: TaskFields) => void;
}

/**
 * Quick capture: the same fields as the in-macro-theme form, but reachable from
 * anywhere with a shortcut. Everything is optional except the title and the
 * destination — in a hurry you type a title and hit Enter; when planning you fill
 * in the rest without having to reopen the task afterwards.
 */
const QuickAdd: React.FC<QuickAddProps> = ({ isOpen, onClose, macrotemi, projects, defaultMacrotemaId, onAdd }) => {
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [macrotemaId, setMacrotemaId] = React.useState('');
  const [priority, setPriority] = React.useState<Priority>('medium');
  const [dueDate, setDueDate] = React.useState('');
  const [recurrence, setRecurrence] = React.useState<Recurrence | ''>('');
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    setTitle('');
    setDescription('');
    setPriority('medium');
    setDueDate('');
    setRecurrence('');
    setMacrotemaId(defaultMacrotemaId || macrotemi[0]?.id || '');
    // Focus has to land after the modal mounts, otherwise it's lost.
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [isOpen, defaultMacrotemaId, macrotemi]);

  const submit = () => {
    if (!title.trim() || !macrotemaId) return;
    onAdd(macrotemaId, {
      title: title.trim(),
      description: description.trim(),
      priority,
      due_date: dueDate || null,
      recurrence: recurrence || null,
    });
    onClose();
  };

  // Enter saves from any single-line field: there is no newline to protect there.
  const submitOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  // In the description Enter saves too — same as the form inside a macro theme —
  // and Shift+Enter is the newline. On a phone the roles swap: Enter stays the
  // newline (no comfortable Shift there), so Ctrl/Cmd+Enter remains the way out
  // for anyone typing on a hardware keyboard.
  const submitOnEnterMultiline = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    if ((e.ctrlKey || e.metaKey) || (!e.shiftKey && !isTouchPrimary())) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="New Task">
      <div className="form-group">
        <input id="quickadd-title" name="title" aria-label="Task title"
          ref={inputRef}
          type="text"
          className="form-input quickadd-input"
          value={title}
          placeholder="What do you need to do?"
          onChange={e => setTitle(e.target.value)}
          onKeyDown={submitOnEnter}
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="quickadd-where">Where</label>
        <MacrotemaPicker
          id="quickadd-where"
          macrotemi={macrotemi}
          projects={projects}
          value={macrotemaId}
          onChange={setMacrotemaId}
          onSubmit={submit}
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="quickadd-description">Description <span className="form-label-hint">(optional)</span></label>
        <textarea id="quickadd-description" name="description"
          className="form-input form-textarea"
          value={description}
          placeholder="Enter task description..."
          onChange={e => setDescription(e.target.value)}
          onKeyDown={submitOnEnterMultiline}
        />
      </div>

      <TaskMetaFields
        priority={priority}
        onPriorityChange={setPriority}
        dueDate={dueDate}
        onDueDateChange={setDueDate}
        recurrence={recurrence}
        onRecurrenceChange={setRecurrence}
      />

      <div className="form-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <FiX size={16} /> Cancel
        </button>
        <button
          className="btn btn-move"
          onClick={submit}
          disabled={!title.trim() || !macrotemaId}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <FiCheck size={16} /> Add
        </button>
      </div>
      <p className="quickadd-hint">
        Only title and destination are required · <kbd>Enter</kbd> to save
        {!isTouchPrimary() && <> · <kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line</>}
        {' '}· <kbd>Esc</kbd> to cancel
      </p>
    </Modal>
  );
};

export default QuickAdd;
