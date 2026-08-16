import React, { useState, useEffect, useRef } from 'react';
import { fetchNotes, addNote, addDrawingNote, updateDrawingNote, updateNote, deleteNote, pinNote } from '../supabaseApi';
import { supabase } from '../supabaseClient';
import DrawingCanvas from './DrawingCanvas';

interface Note {
  id: string;
  text: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  user_id: string;
  type?: 'text' | 'drawing';
  image?: string | null;
}

const NoteBox: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [input, setInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [editDrawing, setEditDrawing] = useState<{ id: string; image: string } | null>(null);
  const [viewImage, setViewImage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Ottieni user_id dalla sessione Supabase
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user?.id || null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id || null));
    return () => { listener?.subscription.unsubscribe(); };
  }, []);

  // Load notes from Supabase
  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    fetchNotes(userId)
      .then(data => setNotes(data))
      .catch(() => setError('Failed to load notes'))
      .finally(() => setLoading(false));
  }, [userId]);

  const handleAddNote = async () => {
    if (input.trim() && userId) {
      try {
        const newNote = await addNote(userId, input.trim());
        setNotes([newNote, ...notes]);
        setInput('');
        inputRef.current?.focus();
      } catch (e) {
        setError('Failed to add note');
      }
    }
  };

  const handleSaveDrawing = async (image: string) => {
    if (!userId) return;
    try {
      if (editDrawing) {
        const updated = await updateDrawingNote(editDrawing.id, image);
        setNotes(notes => notes.map(n => n.id === editDrawing.id ? { ...n, image: updated.image } : n));
      } else {
        const newNote = await addDrawingNote(userId, image);
        setNotes(notes => [newNote, ...notes]);
      }
    } catch (e) {
      setError('Failed to save drawing');
    } finally {
      setDrawingOpen(false);
      setEditDrawing(null);
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await deleteNote(id);
      setNotes(notes.filter(n => n.id !== id));
    } catch (e) {
      setError('Failed to delete note');
    }
  };

  const handlePinNote = async (id: string, pinned: boolean) => {
    try {
      const updated = await pinNote(id, pinned);
      setNotes(notes => notes.map(n => n.id === id ? { ...n, pinned: updated.pinned } : n));
    } catch (e) {
      setError('Failed to update note');
    }
  };

  const startEdit = (id: string, text: string) => {
    setEditingId(id);
    setEditValue(text);
  };

  const handleSaveEdit = async () => {
    if (editingId && editValue.trim()) {
      try {
        const updated = await updateNote(editingId, editValue.trim());
        setNotes(notes => notes.map(n => n.id === editingId ? { ...n, text: updated.text } : n));
        setEditingId(null);
        setEditValue('');
      } catch (e) {
        setError('Failed to save note');
      }
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValue('');
  };

  // Sort: pinned first, then by date
  const sortedNotes = [
    ...notes.filter(n => n.pinned).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    ...notes.filter(n => !n.pinned).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  ];

  return (
    <aside className="notebox">
      <h2 className="notebox-title">Notes</h2>
      <div className="notebox-input-row">
        <input name="note" aria-label="Quick note"
          ref={inputRef}
          className="form-input"
          type="text"
          placeholder="Quick note..."
          value={input}
          maxLength={200}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !window.matchMedia('(pointer: coarse)').matches && input.trim()) handleAddNote();
          }}
          disabled={!userId || loading}
        />
        <button className="btn btn-move" title="Add note" onClick={handleAddNote} disabled={!input.trim() || !userId || loading}>+</button>
        <button className="btn btn-secondary" title="New sketch" onClick={() => setDrawingOpen(true)} disabled={!userId || loading}>🎨</button>
      </div>
      {error && <div style={{ color: 'var(--danger-text)', padding: '8px 12px', marginBottom: 8 }}>{error}</div>}
      {loading ? (
        <div className="notebox-empty">Loading notes...</div>
      ) : (
        <ul className="notebox-list">
          {sortedNotes.length === 0 && (
            <li className="notebox-empty">No notes yet. Stay focused and jot down your ideas!</li>
          )}
          {sortedNotes.map(note => (
            <li key={note.id} className={`notebox-item${note.pinned ? ' pinned' : ''}`}>
              {note.type === 'drawing' ? (
                <div className="notebox-note-row">
                  <img
                    className="notebox-drawing"
                    src={note.image || ''}
                    alt="sketch"
                    onClick={() => note.image && setViewImage(note.image)}
                  />
                  <div className="notebox-actions">
                    <button className="btn btn-secondary btn-sm" title={note.pinned ? 'Unpin' : 'Pin'} onClick={() => handlePinNote(note.id, !note.pinned)}>{note.pinned ? '📌' : '📍'}</button>
                    <button className="btn btn-secondary btn-sm" title="Edit" onClick={() => note.image && setEditDrawing({ id: note.id, image: note.image })}>✏️</button>
                    <button className="btn btn-danger btn-sm" title="Delete" onClick={() => handleDeleteNote(note.id)}>🗑️</button>
                  </div>
                </div>
              ) : editingId === note.id ? (
                <div className="notebox-edit-row">
                  <input name="note-edit" aria-label="Edit note"
                    className="form-input"
                    value={editValue}
                    maxLength={200}
                    autoFocus
                    onChange={e => setEditValue(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !window.matchMedia('(pointer: coarse)').matches && editValue.trim()) handleSaveEdit();
                      if (e.key === 'Escape') cancelEdit();
                    }}
                  />
                  <button className="btn btn-move btn-sm" onClick={handleSaveEdit} disabled={!editValue.trim()}>Save</button>
                  <button className="btn btn-secondary btn-sm" onClick={cancelEdit}>Cancel</button>
                </div>
              ) : (
                <div className="notebox-note-row">
                  <span className="notebox-text">{note.text}</span>
                  <div className="notebox-actions">
                    <button className="btn btn-secondary btn-sm" title={note.pinned ? 'Unpin' : 'Pin'} onClick={() => handlePinNote(note.id, !note.pinned)}>{note.pinned ? '📌' : '📍'}</button>
                    <button className="btn btn-secondary btn-sm" title="Edit" onClick={() => startEdit(note.id, note.text)}>✏️</button>
                    <button className="btn btn-danger btn-sm" title="Delete" onClick={() => handleDeleteNote(note.id)}>🗑️</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {(drawingOpen || editDrawing) && (
        <DrawingCanvas
          initialImage={editDrawing?.image}
          onSave={handleSaveDrawing}
          onCancel={() => { setDrawingOpen(false); setEditDrawing(null); }}
        />
      )}
      {viewImage && (
        <div className="drawing-lightbox" onClick={() => setViewImage(null)}>
          <img src={viewImage} alt="sketch" />
        </div>
      )}
    </aside>
  );
};

export default NoteBox; 