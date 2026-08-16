import React, { useState } from 'react';
import { FiDownload, FiX } from 'react-icons/fi';
import Modal from './Modal';
import { Project, Macrotema, Task } from '../types';
import { ExportFormat, ExportScope } from '../exportUtils';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  macrotemi: Macrotema[];
  tasksByMacrotema: Record<string, Task[]>;
  onExport: (scope: ExportScope, format: ExportFormat) => Promise<void>;
}

const ExportModal: React.FC<ExportModalProps> = ({
  isOpen, onClose, projects, macrotemi, tasksByMacrotema, onExport,
}) => {
  const [scope, setScope] = useState<ExportScope>('all');
  const [format, setFormat] = useState<ExportFormat>('markdown');
  const [busy, setBusy] = useState(false);

  const countFor = (target: ExportScope): number => {
    const inScope = macrotemi.filter(m => {
      if (target === 'all') return true;
      if (target === 'unassigned') return !m.project_id;
      return m.project_id === target;
    });
    return inScope.reduce((sum, m) => sum + (tasksByMacrotema[m.id] || []).length, 0);
  };

  const hasUnassigned = macrotemi.some(m => !m.project_id);

  const handleExport = async () => {
    setBusy(true);
    try {
      await onExport(scope, format);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Export Tasks">
      <div className="form-group">
        <label className="form-label" htmlFor="export-scope">What to export</label>
        <select id="export-scope" name="scope"
          className="form-input"
          value={scope}
          onChange={e => setScope(e.target.value as ExportScope)}
        >
          <option value="all">Everything ({countFor('all')} tasks)</option>
          {projects.map(project => (
            <option key={project.id} value={project.id}>
              {project.title} ({countFor(project.id)} tasks)
            </option>
          ))}
          {hasUnassigned && (
            <option value="unassigned">Unassigned ({countFor('unassigned')} tasks)</option>
          )}
        </select>
      </div>

      <div className="form-group">
        {/* "Format" labels two buttons, not a field: a <label> here would have
            nothing to attach to. Span + role="group". */}
        <span className="form-label" id="export-format">Format</span>
        <div className="export-format-selector" role="group" aria-labelledby="export-format">
          <button
            type="button"
            className={`export-format-btn${format === 'markdown' ? ' active' : ''}`}
            onClick={() => setFormat('markdown')}
          >
            <span className="export-format-name">Markdown</span>
            <span className="export-format-hint">Readable — hand it to Claude Code</span>
          </button>
          <button
            type="button"
            className={`export-format-btn${format === 'json' ? ' active' : ''}`}
            onClick={() => setFormat('json')}
          >
            <span className="export-format-name">JSON</span>
            <span className="export-format-hint">Full, restorable backup</span>
          </button>
        </div>
      </div>

      {scope === 'all' && format === 'json' && (
        <div className="export-note">
          Also includes notes, appointments and the completed-task history.
        </div>
      )}

      <div className="form-actions" style={{ display: 'flex', gap: 10 }}>
        <button
          className="btn btn-secondary"
          title="Cancel"
          onClick={onClose}
          disabled={busy}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <FiX size={16} /> Cancel
        </button>
        <button
          className="btn btn-move"
          title="Export"
          onClick={handleExport}
          disabled={busy}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <FiDownload size={16} /> {busy ? 'Exporting...' : 'Export'}
        </button>
      </div>
    </Modal>
  );
};

export default ExportModal;
