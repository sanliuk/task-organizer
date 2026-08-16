import React, { useState, useEffect, useRef } from 'react';
import { fetchAppointments, addAppointment, updateAppointment, deleteAppointment } from '../supabaseApi';
import { supabase } from '../supabaseClient';
import { formatDateOnly } from '../utils';

interface Appointment {
  id: string;
  date: string;
  text: string;
  created_at: string;
  updated_at: string;
  user_id: string;
}

const Calendar: React.FC = () => {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });
  const [input, setInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Get user_id from the Supabase session
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user?.id || null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id || null));
    return () => { listener?.subscription.unsubscribe(); };
  }, []);

  // Load appointments from Supabase
  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    fetchAppointments(userId)
      .then(data => setAppointments(data))
      .catch(() => setError('Failed to load appointments'))
      .finally(() => setLoading(false));
  }, [userId]);

  // Filter appointments by the selected date
  const appointmentsForDate = appointments.filter(apt => apt.date === selectedDate);

  const handleAddAppointment = async () => {
    if (input.trim() && userId && selectedDate) {
      try {
        const newAppointment = await addAppointment(userId, selectedDate, input.trim());
        setAppointments([...appointments, newAppointment].sort((a, b) => {
          if (a.date !== b.date) return a.date.localeCompare(b.date);
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        }));
        setInput('');
        inputRef.current?.focus();
      } catch (e) {
        setError('Failed to add appointment');
      }
    }
  };

  const handleDeleteAppointment = async (id: string) => {
    try {
      await deleteAppointment(id);
      setAppointments(appointments.filter(a => a.id !== id));
    } catch (e) {
      setError('Failed to delete appointment');
    }
  };

  const startEdit = (id: string, text: string) => {
    setEditingId(id);
    setEditValue(text);
  };

  const handleSaveEdit = async () => {
    if (editingId && editValue.trim()) {
      try {
        const updated = await updateAppointment(editingId, editValue.trim());
        setAppointments(appointments.map(a => a.id === editingId ? { ...a, text: updated.text } : a));
        setEditingId(null);
        setEditValue('');
      } catch (e) {
        setError('Failed to save appointment');
      }
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValue('');
  };

  // Group appointments by date
  const appointmentsByDate: Record<string, Appointment[]> = {};
  appointments.forEach(apt => {
    if (!appointmentsByDate[apt.date]) {
      appointmentsByDate[apt.date] = [];
    }
    appointmentsByDate[apt.date].push(apt);
  });

  const sortedDates = Object.keys(appointmentsByDate).sort();

  return (
    <aside className="notebox">
      <h2 className="notebox-title">Calendar</h2>
      
      {/* Date picker */}
      <div className="notebox-input-row" style={{ marginBottom: 18 }}>
        <input name="date" aria-label="Pick a date"
          type="date"
          className="form-input"
          value={selectedDate}
          onChange={e => setSelectedDate(e.target.value)}
          style={{ flex: 1 }}
        />
      </div>

      {/* Input to add an appointment */}
      <div className="notebox-input-row">
        <input name="appointment" aria-label="Add appointment"
          ref={inputRef}
          className="form-input"
          type="text"
          placeholder="Add appointment"
          value={input}
          maxLength={200}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !window.matchMedia('(pointer: coarse)').matches && input.trim()) handleAddAppointment();
          }}
          disabled={!userId || loading}
        />
        <button 
          className="btn btn-move" 
          title="Add appointment" 
          onClick={handleAddAppointment} 
          disabled={!input.trim() || !userId || loading}
        >
          +
        </button>
      </div>

      {error && <div style={{ color: 'var(--danger-text)', padding: '8px 12px', marginBottom: 8 }}>{error}</div>}
      {loading ? (
        <div className="notebox-empty">Loading appointments...</div>
      ) : (
        <>
          {/* Appointments for the selected date */}
          {appointmentsForDate.length > 0 && (
            <div style={{ marginTop: 24 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: 12, color: 'var(--text)' }}>
                {formatDateOnly(new Date(selectedDate))}
              </h3>
              <ul className="notebox-list">
                {appointmentsForDate.map(appointment => (
                  <li key={appointment.id} className="notebox-item">
                    {editingId === appointment.id ? (
                      <div className="notebox-edit-row">
                        <input name="appointment-edit" aria-label="Edit appointment"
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
                        <span className="notebox-text">{appointment.text}</span>
                        <div className="notebox-actions">
                          <button className="btn btn-secondary btn-sm" title="Edit" onClick={() => startEdit(appointment.id, appointment.text)}>✏️</button>
                          <button className="btn btn-danger btn-sm" title="Delete" onClick={() => handleDeleteAppointment(appointment.id)}>🗑️</button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* All upcoming appointments */}
          {sortedDates.length > 0 && (
            <div style={{ marginTop: 32 }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: 12, color: 'var(--text)' }}>
                All Appointments
              </h3>
              {sortedDates.map(date => (
                <div key={date} style={{ marginBottom: 24 }}>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)', paddingLeft: 4 }}>
                    {formatDateOnly(new Date(date))}
                  </h4>
                  <ul className="notebox-list">
                    {appointmentsByDate[date].map(appointment => (
                      <li key={appointment.id} className="notebox-item">
                        {editingId === appointment.id ? (
                          <div className="notebox-edit-row">
                            <input name="appointment-edit" aria-label="Edit appointment"
                              className="form-input"
                              value={editValue}
                              maxLength={200}
                              autoFocus
                              onChange={e => setEditValue(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && editValue.trim()) handleSaveEdit();
                                if (e.key === 'Escape') cancelEdit();
                              }}
                            />
                            <button className="btn btn-move btn-sm" onClick={handleSaveEdit} disabled={!editValue.trim()}>Save</button>
                            <button className="btn btn-secondary btn-sm" onClick={cancelEdit}>Cancel</button>
                          </div>
                        ) : (
                          <div className="notebox-note-row">
                            <span className="notebox-text">{appointment.text}</span>
                            <div className="notebox-actions">
                              <button className="btn btn-secondary btn-sm" title="Edit" onClick={() => startEdit(appointment.id, appointment.text)}>✏️</button>
                              <button className="btn btn-danger btn-sm" title="Delete" onClick={() => handleDeleteAppointment(appointment.id)}>🗑️</button>
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {appointments.length === 0 && (
            <div className="notebox-empty">No appointments yet. Add your first appointment above!</div>
          )}
        </>
      )}
    </aside>
  );
};

export default Calendar;

