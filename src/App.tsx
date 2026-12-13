import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Session } from '@supabase/supabase-js';
import { Macrotema, Task, Priority, Recurrence, Project, Appointment, ConfirmConfig } from './types';
import SearchBar from './components/SearchBar';
import DescriptionEditor from './components/DescriptionEditor';
import MacrotemaCard from './components/MacrotemaCard';
import TrashView from './components/TrashView';
import Modal from './components/Modal';
import { supabase } from './supabaseClient';
import Auth from './components/Auth';
import {
  fetchMacrotemi,
  addMacrotema as addMacrotemaApi,
  updateMacrotema as updateMacrotemaApi,
  deleteMacrotema as deleteMacrotemaApi,
  fetchAllTasks,
  fetchDeletedTasks,
  fetchTaskCountsForMacrotema,
  addTask as addTaskApi,
  updateTask as updateTaskApi,
  deleteTask as deleteTaskApi,
  softDeleteTask as softDeleteTaskApi,
  restoreTask as restoreTaskApi,
  permanentlyDeleteTrashedTask as permanentlyDeleteTrashedTaskApi,
  moveTasksWithHistory as moveTasksWithHistoryApi,
  setTaskStatus as setTaskStatusApi,
  startTaskTimer as startTaskTimerApi,
  clearTaskTimer as clearTaskTimerApi,
  fetchSubtaskCounts,
  fetchSubtasks,
  addSubtask as addSubtaskApi,
  fetchProjects,
  addProject as addProjectApi,
  updateProject as updateProjectApi,
  deleteProject as deleteProjectApi,
  updateMacrotemaProject as updateMacrotemaProjectApi,
  fetchCommentsForTasks,
  fetchCommentCount,
  fetchNotes,
  fetchAppointments,
  uploadDescriptionImages,
  cleanupUnusedTaskImages,
  TaskFields,
} from './supabaseApi';
import { FiLogOut, FiCheck, FiX, FiSun, FiMoon, FiCornerRightUp, FiChevronDown, FiChevronRight, FiEdit2, FiTrash2, FiPlus, FiFolder, FiDownload, FiInbox } from 'react-icons/fi';
import {
  safeDate, advanceDueDate, anchorDayOf, isOverdue, isDueToday, isTouchPrimary,
  matchesDueFilter, DueFilter, DUE_FILTER_LABELS, DUE_FILTER_TITLES,
} from './utils';
import { useModalForm } from './hooks/useModalForm';
import NoteBox from './components/NoteBox';
import Calendar from './components/Calendar';
import Analytics from './components/Analytics';
import MacrotemaPicker from './components/MacrotemaPicker';
import ExportModal from './components/ExportModal';
import TodayView, { FlatTask } from './components/TodayView';
import TaskMetaFields from './components/TaskMetaFields';
import QuickAdd from './components/QuickAdd';
import AppFooter from './components/AppFooter';
import {
  buildExportFile,
  downloadFile,
  ExportFormat,
  ExportScope,
  ExportNote,
  ExportAppointment,
} from './exportUtils';
import {
  logCompletedEvent,
  fetchCompletedEvents,
  CompletedEvent,
  logCreatedEvent,
  fetchCreatedEvents,
  CreatedEvent,
  logTimeEntry,
  fetchTimeEntries,
  TimeEntry,
  EventOrigin,
} from './analyticsUtils';

// REMINDER:
// drop the front-end auth handling and let Supabase own all of it

const App: React.FC = () => {
  const [macrotemi, setMacrotemi] = useState<Macrotema[]>([]);
  const [tasksByMacrotema, setTasksByMacrotema] = useState<Record<string, Task[]>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<Priority | null>(null);
  const [dueFilter, setDueFilter] = useState<DueFilter | null>(null);
  const [createdFilter, setCreatedFilter] = useState<'week' | 'month' | 'year' | null>(null);
  const [saveStatus, setSaveStatus] = useState<string>('');
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [selectedMacrotemaId, setSelectedMacrotemaId] = useState<string | null>(null);
  const [filteredMacrotemi, setFilteredMacrotemi] = useState<Macrotema[]>(macrotemi);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [movingTasks, setMovingTasks] = useState<Task[]>([]);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveTargetMacrotema, setMoveTargetMacrotema] = useState<string>('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [noteBoxOpen, setNoteBoxOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [ghostPos, setGhostPos] = useState<{ x: number; y: number } | null>(null);
  const [ghostTitle, setGhostTitle] = useState('');
  const [completedEvents, setCompletedEvents] = useState<CompletedEvent[]>([]);
  const [createdEvents, setCreatedEvents] = useState<CreatedEvent[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  /** 'today' = cross-project view; otherwise you're looking at one macro theme. */
  const [view, setView] = useState<'today' | 'macrotema' | 'trash'>('today');
  const [deletedTasks, setDeletedTasks] = useState<Task[]>([]);
  const [trashLoaded, setTrashLoaded] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  /** Last macro theme you dropped a task into: quick capture proposes it as the destination. */
  const [lastMacrotemaId, setLastMacrotemaId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('expanded_projects') || '{}'); } catch { return {}; }
  });
  const [unassignedExpanded, setUnassignedExpanded] = useState(true);
  const [addingToProjectId, setAddingToProjectId] = useState<string | null>(null);
  const [movingMacrotemaId, setMovingMacrotemaId] = useState<string | null>(null);
  const [moveMacroTargetProject, setMoveMacroTargetProject] = useState<string>('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const dataLoadedRef = useRef(false);
  const itemElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dropIndexRef = useRef<number | null>(null);
  const deleteMacrotemaShortcutRef = useRef<(macrotemaId: string) => void>(() => {});
  const editMacrotemaShortcutRef = useRef<(macrotemaId: string) => void>(() => {});

  const macrotemaForm = useModalForm({ title: '' });
  const editMacrotemaForm = useModalForm({ id: '', title: '' });
  const projectForm = useModalForm({ title: '' });
  const editProjectForm = useModalForm({ id: '', title: '' });
  const editTaskForm = useModalForm({ title: '', description: '', priority: 'medium', due_date: '', recurrence: '' });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setChecking(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
    return () => { listener?.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (session && !dataLoadedRef.current) {
      dataLoadedRef.current = true;
      loadAllData();
    }
    if (!session) {
      dataLoadedRef.current = false;
    }
    // eslint-disable-next-line
  }, [session]);

  useEffect(() => {
    document.body.classList.toggle('dark-mode', theme === 'dark');
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('expanded_projects', JSON.stringify(expandedProjects));
  }, [expandedProjects]);

  // On desktop (non-touch), Enter confirms the open delete/done dialog.
  // Auto-repeat is ignored: Enter on a selected task opens this very dialog, and
  // holding the key would confirm it before you had a chance to read it.
  useEffect(() => {
    if (!confirmDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat && !isTouchPrimary()) {
        e.preventDefault();
        const fn = confirmDialog.onConfirm;
        setConfirmDialog(null);
        fn?.();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog]);

  // Press F anywhere outside editable fields to jump straight to task search.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey || e.repeat ||
          target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName || '') || confirmDialog) return;
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog]);


  // Quick capture: Ctrl/Cmd+K anywhere, or "n" when you aren't already typing.
  // The friction of jotting a thought down is what makes you lose thoughts.
  useEffect(() => {
    const isTyping = (el: EventTarget | null): boolean => {
      const node = el as HTMLElement | null;
      if (!node) return false;
      const tag = node.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const quickCombo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const quickLetter = e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target);
      if (!quickCombo && !quickLetter) return;
      // With a confirm dialog open, Enter is already taken: don't stack modals.
      if (confirmDialog) return;
      e.preventDefault();
      setQuickAddOpen(true);
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog]);

  useEffect(() => {
    if (macrotemi.length && !selectedMacrotemaId) {
      setSelectedMacrotemaId(macrotemi[0].id);
    }
  }, [macrotemi, selectedMacrotemaId]);

  // The single place that decides whether a task passes the filters. Priority and due
  // date combine with AND: "medium" + "7d" only shows tasks that satisfy both.
  const taskMatchesFilters = (t: Task): boolean =>
    (!priorityFilter || t.priority === priorityFilter) &&
    matchesDueFilter(t.due_date, dueFilter) &&
    (!createdFilter || (() => {
      const created = safeDate(t.created_at || t.createdAt);
      if (!created) return false;
      const cutoff = new Date();
      if (createdFilter === 'week') cutoff.setDate(cutoff.getDate() - 7);
      else if (createdFilter === 'month') cutoff.setMonth(cutoff.getMonth() - 1);
      else cutoff.setFullYear(cutoff.getFullYear() - 1);
      return createdFilter === 'year' ? created < cutoff : created >= cutoff;
    })());

  const taskMatchesSearch = (t: Task): boolean => !searchTerm ||
    (t.title || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (t.description || '').toLowerCase().includes(searchTerm.toLowerCase());

  // Recompute the filtered macro themes when search, filters or data change
  useEffect(() => {
    const filtered = macrotemi.filter(m => {
      const tasks = tasksByMacrotema[m.id] || [];
      // A macro theme stays in the list if it holds at least one task that passes the filters.
      const hasMatch = (!priorityFilter && !dueFilter && !createdFilter) || tasks.some(taskMatchesFilters);
      if (!hasMatch) return false;
      if (!searchTerm) return true;
      return (
        (m.title || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        tasks.some(t => taskMatchesFilters(t) && taskMatchesSearch(t))
      );
    });
    setFilteredMacrotemi(filtered);

    // If the selected one is no longer in the filtered list, select the first — but only if it exists and only if it really changes
    if (
      filtered.length > 0 &&
      (!selectedMacrotemaId || !filtered.some(m => m.id === selectedMacrotemaId))
    ) {
      setSelectedMacrotemaId(filtered[0].id);
    }
    // If the list is empty, do NOT change selectedMacrotemaId (keep the previous one).
    // This is what prevents an infinite loop.
    // eslint-disable-next-line
  }, [searchTerm, priorityFilter, dueFilter, createdFilter, macrotemi, tasksByMacrotema]);

  // When the macro theme list changes (e.g. after a delete), if the selected one is gone, select the first
  useEffect(() => {
    if (
      filteredMacrotemi.length > 0 &&
      (!selectedMacrotemaId || !filteredMacrotemi.some(m => m.id === selectedMacrotemaId))
    ) {
      setSelectedMacrotemaId(filteredMacrotemi[0].id);
    }
    // eslint-disable-next-line
  }, [filteredMacrotemi]);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar || !sidebarOpen) return;
    let touchStartX = 0;
    let touchEndX = 0;
    function handleTouchStart(e: TouchEvent) {
      touchStartX = e.changedTouches[0].screenX;
      touchEndX = e.changedTouches[0].screenX;
    }
    function handleTouchMove(e: TouchEvent) {
      touchEndX = e.changedTouches[0].screenX;
    }
    function handleTouchEnd() {
      if (touchStartX - touchEndX > 60) {
        setSidebarOpen(false);
      }
    }
    sidebar.addEventListener('touchstart', handleTouchStart);
    sidebar.addEventListener('touchmove', handleTouchMove);
    sidebar.addEventListener('touchend', handleTouchEnd);
    return () => {
      sidebar.removeEventListener('touchstart', handleTouchStart);
      sidebar.removeEventListener('touchmove', handleTouchMove);
      sidebar.removeEventListener('touchend', handleTouchEnd);
    };
  }, [sidebarOpen]);

  // ── Macro theme order (localStorage) ────────────────────────────────
  const getMacrotemaOrder = (): string[] => {
    try { return JSON.parse(localStorage.getItem('macrotema_order') || '[]'); } catch { return []; }
  };
  const saveMacrotemaOrder = (ids: string[]) => {
    localStorage.setItem('macrotema_order', JSON.stringify(ids));
  };
  const applyStoredOrder = (list: typeof macrotemi) => {
    const order = getMacrotemaOrder();
    if (!order.length) return list;
    return [...list].sort((a, b) => {
      const ai = order.indexOf(a.id);
      const bi = order.indexOf(b.id);
      return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
    });
  };

  // ── Drag & drop (scoped to same project group) ─────────────────────
  const handleDragStart = (e: React.PointerEvent, sourceId: string) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    // Find source macrotema's project_id
    const sourceMacro = filteredMacrotemi.find(m => m.id === sourceId);
    const sourceProjectKey = sourceMacro?.project_id || '__unassigned';
    // Build snapshot only from macro themes in the same project group
    const groupSnapshot = filteredMacrotemi.filter(m => (m.project_id || '__unassigned') === sourceProjectKey);
    let active = false;

    const origMids = groupSnapshot
      .filter(m => m.id !== sourceId)
      .map(m => {
        const el = itemElsRef.current[m.id];
        const rect = el ? el.getBoundingClientRect() : { top: 0, height: 40 };
        return { id: m.id, midY: rect.top + rect.height / 2 };
      });

    const calcDrop = (clientY: number): number => {
      for (let i = 0; i < origMids.length; i++) {
        if (clientY < origMids[i].midY) return i;
      }
      return origMids.length;
    };

    const onMove = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) {
        active = true;
        setDraggingId(sourceId);
        setGhostTitle(groupSnapshot.find(m => m.id === sourceId)?.title ?? '');
      }
      if (active) {
        setGhostPos({ x: ev.clientX, y: ev.clientY });
        const idx = calcDrop(ev.clientY);
        dropIndexRef.current = idx;
        setDropIndex(idx);
      }
    };

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      setGhostPos(null);
      setGhostTitle('');
      if (active && dropIndexRef.current !== null) {
        const withoutSrc = groupSnapshot.filter(m => m.id !== sourceId);
        const insertBeforeId = withoutSrc[dropIndexRef.current]?.id ?? null;
        setMacrotemi(prev => {
          const result = prev.filter(m => m.id !== sourceId);
          const src = prev.find(m => m.id === sourceId)!;
          const insertIdx = insertBeforeId
            ? result.findIndex(m => m.id === insertBeforeId)
            : result.length;
          result.splice(Math.max(0, insertIdx), 0, src);
          saveMacrotemaOrder(result.map(m => m.id));
          return result;
        });
      }
      setDraggingId(null);
      setDropIndex(null);
      dropIndexRef.current = null;
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp, { once: true });
  };

  /**
   * 42P01 = missing table, 42703 = missing column: almost always a schema that
   * hasn't been brought up to date. Say that, instead of a generic "error" that
   * sends you looking for lost data.
   */
  const reportLoadError = (err: unknown) => {
    const code = (err as { code?: string })?.code;
    if (code === '42P01' || code === '42703') {
      alert(
        'The database is out of date, so part of the data could not be loaded.\n\n' +
        'Nothing has been deleted. Run the Task Organizer migration SQL scripts ' +
        '(including supabase/task-trash.sql) in Supabase SQL Editor, then reload.'
      );
    } else {
      alert('Failed to load data from Supabase');
    }
  };

  const loadAllData = async () => {
    setLoading(true);
    try {
      // Load projects and macro themes in parallel
      const [projectsData, macrotemiData] = await Promise.all([
        fetchProjects(),
        fetchMacrotemi(),
      ]);
      setProjects(projectsData);
      // Initialize all projects as expanded if not already in localStorage
      setExpandedProjects(prev => {
        const next = { ...prev };
        projectsData.forEach((p: Project) => {
          if (!(p.id in next)) next[p.id] = true;
        });
        return next;
      });
      setMacrotemi(applyStoredOrder(macrotemiData));

      // Load every task for every macro theme in a single optimized query
      const macrotemaIds = macrotemiData.map((m: any) => m.id);
      const tasksMapRaw = await fetchAllTasks(macrotemaIds);

      // A single query for the checklist counts of every task.
      const allTaskIds = Object.values(tasksMapRaw).flat().map((t: any) => t.id);
      const subtaskCounts = await fetchSubtaskCounts(allTaskIds);

      // Reshape into the format the app expects
      const tasksMap: Record<string, Task[]> = {};
      for (const macrotemaId of macrotemaIds) {
        const tasks = tasksMapRaw[macrotemaId] || [];
        tasksMap[macrotemaId] = tasks.map((t: any) => ({
          ...t,
          createdAt: safeDate(t.created_at) || new Date(),
          comments: [],
          commentCount: t.commentCount || 0,
          priority: t.priority || 'medium',
          status: t.status || 'open',
          subtaskTotal: subtaskCounts[t.id]?.total ?? 0,
          subtaskDone: subtaskCounts[t.id]?.done ?? 0,
        }));
      }
      setTasksByMacrotema(tasksMap);

      // Analytics + Today view: events, tracked time, appointments.
      //
      // Settled and not `all`: these four are independent, and with `all` a
      // single failing query threw away the other three results too. One missing
      // column used to empty the whole panel — completions included — which reads
      // as "I lost my history" rather than "the schema is out of date".
      const userId = session?.user?.id;
      if (userId) {
        const [completed, created, times, appts] = await Promise.allSettled([
          fetchCompletedEvents(userId),
          fetchCreatedEvents(userId),
          fetchTimeEntries(userId),
          fetchAppointments(userId),
        ]);
        if (completed.status === 'fulfilled') setCompletedEvents(completed.value);
        if (created.status === 'fulfilled') setCreatedEvents(created.value);
        if (times.status === 'fulfilled') setTimeEntries(times.value);
        if (appts.status === 'fulfilled') setAppointments(appts.value as Appointment[]);

        const failed = [completed, created, times, appts]
          .filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        if (failed.length) reportLoadError(failed[0].reason);
      }
    } catch (err) {
      reportLoadError(err);
    }
    setLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  // Opens a reusable confirmation dialog before destructive actions (delete / done)
  const requestConfirm = (config: ConfirmConfig) => setConfirmDialog(config);

  // Single source of truth for the comment count: TaskItem reports it back here on every add/remove.
  const handleCommentCountChange = (taskId: string, count: number) => {
    setTasksByMacrotema(prev => {
      const macrotemaId = Object.keys(prev).find(id => prev[id].some(t => t.id === taskId));
      if (!macrotemaId) return prev;
      const current = prev[macrotemaId].find(t => t.id === taskId);
      if ((current?.commentCount ?? 0) === count) return prev;
      return {
        ...prev,
        [macrotemaId]: prev[macrotemaId].map(t => (t.id === taskId ? { ...t, commentCount: count } : t)),
      };
    });
  };

  // Before deleting a task we ask Supabase how many comments it really has: memory
  // isn't enough (you might have added them from another tab or another device). We
  // take the chance to realign the badge. If the read fails we return null and the
  // action is cancelled: better to do nothing than to show an unverified number.
  const verifiedCommentCount = async (taskId: string): Promise<number | null> => {
    try {
      const count = await fetchCommentCount(taskId);
      handleCommentCountChange(taskId, count);
      return count;
    } catch {
      setSaveStatus("Couldn't check this task's comments — please try again.");
      setTimeout(() => setSaveStatus(''), 3500);
      return null;
    }
  };

  // "…, together with its 3 comments." — comments cascade away with the task.
  const commentsClause = (count: number): string => {
    if (count === 0) return '';
    if (count === 1) return ', together with its comment';
    return `, together with its ${count} comments`;
  };

  // Group filtered macro themes by project_id (must be before early returns)
  const macrotemiByProject = useMemo(() => {
    const map: Record<string, Macrotema[]> = { __unassigned: [] };
    projects.forEach(p => { map[p.id] = []; });
    filteredMacrotemi.forEach(m => {
      const key = m.project_id || '__unassigned';
      if (!map[key]) map[key] = [];
      map[key].push(m);
    });
    return map;
  }, [filteredMacrotemi, projects]);

  // Every task, flattened and tagged with where it lives: the Today view cuts across
  // projects and macro themes.
  const flatTasks = useMemo<FlatTask[]>(() => {
    const projectById: Record<string, string> = {};
    projects.forEach(p => { projectById[p.id] = p.title; });

    return macrotemi.flatMap(m =>
      (tasksByMacrotema[m.id] || []).map(t => ({
        ...t,
        macrotemaTitle: m.title,
        projectTitle: m.project_id ? projectById[m.project_id] ?? null : null,
      }))
    );
  }, [macrotemi, tasksByMacrotema, projects]);

  // How hot today is: overdue + due today. This is the sidebar badge.
  const todayCount = useMemo(() => flatTasks.filter(t =>
    t.status !== 'waiting' && (isOverdue(t.due_date) || isDueToday(t.due_date))
  ).length, [flatTasks]);

  const overdueCount = useMemo(() => flatTasks.filter(t =>
    t.status !== 'waiting' && isOverdue(t.due_date)
  ).length, [flatTasks]);

  const isSearchActive = !!searchTerm || !!priorityFilter || !!dueFilter || !!createdFilter;

  // Sidebar macro themes are selectable rows rather than buttons. Keep the row
  // focused after a click so Delete/Backspace and E can act on the selected theme.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isDelete = event.key === 'Delete' || event.key === 'Backspace';
      const isEdit = event.key.toLowerCase() === 'e';
      if ((!isDelete && !isEdit) || event.repeat ||
          event.ctrlKey || event.metaKey || event.altKey || view !== 'macrotema' ||
          !selectedMacrotemaId || confirmDialog) return;

      const active = document.activeElement as HTMLElement | null;
      const target = event.target as HTMLElement | null;
      if (!active?.closest('.sidebar-macrotema') ||
          target?.closest('.task-item, .macrotema-header, button, a, input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;

      event.preventDefault();
      (isDelete ? deleteMacrotemaShortcutRef : editMacrotemaShortcutRef).current(selectedMacrotemaId);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [view, selectedMacrotemaId, confirmDialog]);

  if (checking) return null;
  if (!session) return <Auth />;
  // Convenience, not security: it keeps the wrong account out of the UI. What
  // actually protects the data is `public.is_owner()` in supabase/schema.sql.
  if (session && session.user && session.user.email !== import.meta.env.VITE_OWNER_EMAIL) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', color: 'var(--danger-text)', fontSize: '1.3rem', background: 'var(--bg)' }}>
        <div style={{ padding: 32, borderRadius: 'var(--radius-lg)', background: 'var(--surface)', border: '1px solid var(--border)', textAlign: 'center' }}>
          <b>Access Denied</b><br />
          Only the authorized user can access this app.<br />
          If you believe this is a mistake, please contact the administrator.
          <br /><br />
          <button
            className="btn btn-danger"
            onClick={handleLogout}
            style={{ margin: '0 auto' }}
          >
            <FiLogOut size={18} />
            Logout and try again
          </button>
        </div>
      </div>
    );
  }

  // CRUD Projects
  const handleAddProject = async () => {
    if (projectForm.fields.title.trim()) {
      setSaveStatus('Saving...');
      try {
        const newProject = await addProjectApi(projectForm.fields.title);
        setProjects(prev => [...prev, newProject]);
        setExpandedProjects(prev => ({ ...prev, [newProject.id]: true }));
        projectForm.closeModal();
        setSaveStatus('Project added!');
      } catch (err) {
        setSaveStatus('Error while saving');
      }
      setTimeout(() => setSaveStatus(''), 2000);
    }
  };

  const handleEditProject = async () => {
    if (editProjectForm.fields.title.trim()) {
      setSaveStatus('Saving...');
      try {
        const updated = await updateProjectApi(editProjectForm.fields.id, editProjectForm.fields.title);
        setProjects(prev => prev.map(p => p.id === updated.id ? updated : p));
        editProjectForm.closeModal();
        setSaveStatus('Project updated!');
      } catch (err) {
        setSaveStatus('Error while saving');
      }
      setTimeout(() => setSaveStatus(''), 2000);
    }
  };

  const performDeleteProject = async (projectId: string) => {
    setSaveStatus('Deleting...');
    try {
      await deleteProjectApi(projectId);
      setProjects(prev => prev.filter(p => p.id !== projectId));
      setSaveStatus('Project deleted!');
    } catch (err) {
      setSaveStatus('Error while deleting');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const handleDeleteProject = (projectId: string) => {
    const hasChildren = macrotemi.some(m => m.project_id === projectId);
    if (hasChildren) {
      setSaveStatus("Cannot delete project — remove all macrotemi first.");
      setTimeout(() => setSaveStatus(''), 3500);
      return;
    }
    const project = projects.find(p => p.id === projectId);
    requestConfirm({
      title: 'Delete project?',
      itemName: project?.title ?? 'This project',
      message: 'Will be permanently deleted. This action cannot be undone.',
      tone: 'danger',
      confirmLabel: 'Delete',
      confirmClass: 'btn-danger',
      onConfirm: () => performDeleteProject(projectId),
    });
  };

  const toggleProject = (projectId: string) => {
    setExpandedProjects(prev => ({ ...prev, [projectId]: !prev[projectId] }));
  };

  const handleMoveMacrotemaToProject = async () => {
    if (!movingMacrotemaId) return;
    const targetId = moveMacroTargetProject === '__unassigned' ? null : moveMacroTargetProject;
    setSaveStatus('Moving...');
    try {
      await updateMacrotemaProjectApi(movingMacrotemaId, targetId);
      setMacrotemi(prev => prev.map(m => m.id === movingMacrotemaId ? { ...m, project_id: targetId } : m));
      setSaveStatus('Macro theme moved!');
    } catch (err) {
      setSaveStatus('Error while moving');
    }
    setTimeout(() => setSaveStatus(''), 2000);
    setMovingMacrotemaId(null);
    setMoveMacroTargetProject('');
  };

  // CRUD Macro themes
  const handleAddMacrotema = async () => {
    if (macrotemaForm.fields.title.trim()) {
      setSaveStatus('Saving...');
      try {
        const newMacrotema = await addMacrotemaApi(macrotemaForm.fields.title, addingToProjectId);
        const updated = [...macrotemi, newMacrotema];
        setMacrotemi(updated);
        saveMacrotemaOrder(updated.map(m => m.id));
        setTasksByMacrotema({ ...tasksByMacrotema, [newMacrotema.id]: [] });
        macrotemaForm.closeModal();
        setAddingToProjectId(null);
        setSaveStatus('Macro theme added!');
      } catch (err) {
        setSaveStatus('Error while saving');
      }
      setTimeout(() => setSaveStatus(''), 2000);
    }
  };

  const handleEditMacrotema = async () => {
    if (editMacrotemaForm.fields.title.trim()) {
      setSaveStatus('Saving...');
      try {
        const updated = await updateMacrotemaApi(editMacrotemaForm.fields.id, editMacrotemaForm.fields.title);
        setMacrotemi(macrotemi.map(m => m.id === updated.id ? updated : m));
        editMacrotemaForm.closeModal();
        setSaveStatus('Macro theme updated!');
      } catch (err) {
        setSaveStatus('Error while saving');
      }
      setTimeout(() => setSaveStatus(''), 2000);
    }
  };

  const performDeleteMacrotema = async (macrotemaId: string) => {
    setSaveStatus('Deleting...');
    try {
      await deleteMacrotemaApi(macrotemaId);
      setMacrotemi(macrotemi.filter(m => m.id !== macrotemaId));
      const newTasks = { ...tasksByMacrotema };
      delete newTasks[macrotemaId];
      setTasksByMacrotema(newTasks);
      setSaveStatus('Macro theme deleted!');
    } catch (err) {
      setSaveStatus('Error while deleting');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const handleDeleteMacrotema = (macrotemaId: string) => {
    // Include trashed tasks too: deleting their macro theme would cascade away the recoverable rows.
    const checkAndDelete = async () => {
      const taskCounts = await fetchTaskCountsForMacrotema(macrotemaId);
      if (taskCounts.active + taskCounts.trashed > 0) {
        const reasons = [];
        if (taskCounts.active > 0) {
          reasons.push(`${taskCounts.active} active task${taskCounts.active === 1 ? '' : 's'}: move ${taskCounts.active === 1 ? 'it' : 'them'} to another macro theme first`);
        }
        if (taskCounts.trashed > 0) {
          reasons.push(`${taskCounts.trashed} task${taskCounts.trashed === 1 ? '' : 's'} in Trash: permanently delete ${taskCounts.trashed === 1 ? 'it' : 'them'} from Trash first, or restore and move ${taskCounts.trashed === 1 ? 'it' : 'them'} elsewhere`);
        }
        setSaveStatus(`Can't delete this macro theme — ${reasons.join('; ')}.`);
        setTimeout(() => setSaveStatus(''), 3500);
        return;
      }
      const macro = macrotemi.find(m => m.id === macrotemaId);
      requestConfirm({
        title: 'Delete macro theme?',
        itemName: macro?.title ?? 'This macro theme',
        message: 'Will be permanently deleted. This action cannot be undone.',
        tone: 'danger',
        confirmLabel: 'Delete',
        confirmClass: 'btn-danger',
        onConfirm: () => performDeleteMacrotema(macrotemaId),
      });
    };
    checkAndDelete().catch(() => {
      setSaveStatus('Could not verify tasks in this macro theme');
      setTimeout(() => setSaveStatus(''), 3000);
    });
  };
  deleteMacrotemaShortcutRef.current = handleDeleteMacrotema;
  editMacrotemaShortcutRef.current = (macrotemaId: string) => {
    const macro = macrotemi.find(m => m.id === macrotemaId);
    if (macro) editMacrotemaForm.openModal({ id: macro.id, title: macro.title });
  };

  // Patch a single task in memory without touching the other macro themes.
  const patchTask = (taskId: string, patch: Partial<Task>) => {
    setTasksByMacrotema(prev => {
      const macrotemaId = Object.keys(prev).find(id => prev[id].some(t => t.id === taskId));
      if (!macrotemaId) return prev;
      return {
        ...prev,
        [macrotemaId]: prev[macrotemaId].map(t => (t.id === taskId ? { ...t, ...patch } : t)),
      };
    });
  };

  const handleSubtaskCountChange = (taskId: string, total: number, done: number) => {
    patchTask(taskId, { subtaskTotal: total, subtaskDone: done });
  };

  /**
   * Where a statistics event happened. Written onto the event itself because the
   * task is deleted when it's completed: asking "which macro theme was that?"
   * afterwards has no answer. The titles travel with the ids so the row survives
   * the deletion of the macro theme or of the project too.
   *
   * A macro theme with no project leaves projectId null — that's "Unassigned",
   * not missing data.
   */
  const originOf = (macrotemaId: string | null | undefined): EventOrigin => {
    const macrotema = macrotemi.find(m => m.id === macrotemaId);
    const project = projects.find(p => p.id === macrotema?.project_id);
    return {
      macrotemaId: macrotemaId || null,
      macrotemaTitle: macrotema?.title || '',
      projectId: macrotema?.project_id || null,
      projectTitle: project?.title || '',
    };
  };

  // CRUD Task
  const handleAddTask = async (macrotemaId: string, fields: TaskFields) => {
    setSaveStatus('Saving...');
    let uploadedPaths: string[] = [];
    try {
      const prepared = await uploadDescriptionImages(fields.description || '');
      uploadedPaths = prepared.uploadedPaths;
      const newTask = await addTaskApi(macrotemaId, { ...fields, description: prepared.description });
      setTasksByMacrotema(prev => ({
        ...prev,
        [macrotemaId]: [
          ...(prev[macrotemaId] || []),
          { ...newTask, comments: [], commentCount: 0, subtaskTotal: 0, subtaskDone: 0 } as Task,
        ],
      }));

      // The creation event is what keeps the "created" series in Analytics stable.
      // If it fails the task is still saved: at worst we lose one point on a chart.
      const userId = session?.user?.id;
      if (userId) {
        const createdAt = (newTask as Task).created_at || new Date().toISOString();
        const origin = originOf(macrotemaId);
        try {
          await logCreatedEvent(userId, (newTask as Task).id, createdAt, origin);
          setCreatedEvents(prev => [...prev, { date: createdAt, taskId: (newTask as Task).id, ...origin }]);
        } catch {
          /* the task is saved: don't block the user over one row of statistics */
        }
      }
      setSaveStatus('Task added!');
    } catch (err) {
      if (uploadedPaths.length) await supabase.storage.from('task-images').remove(uploadedPaths);
      setSaveStatus('Error while saving');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const handleQuickAdd = (macrotemaId: string, fields: TaskFields) => {
    handleAddTask(macrotemaId, fields);

    // Take you to where the task just landed, so you actually see it.
    // Clearing the filters is deliberate: if one stayed active, the task you just
    // created could end up hidden by that very filter, and it would look like the
    // save had failed.
    setLastMacrotemaId(macrotemaId);
    setSelectedMacrotemaId(macrotemaId);
    setView('macrotema');
    setSearchTerm('');
    setPriorityFilter(null);
    setDueFilter(null);
  };

  /**
   * If the timer is running on this task, log the session before the task disappears:
   * time you already worked must not vanish along with it.
   */
  const flushRunningTimer = async (task: Task | undefined) => {
    if (!task?.timer_started_at) return;
    const userId = session?.user?.id;
    if (!userId) return;
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(task.timer_started_at).getTime()) / 1000));
    if (seconds < 1) return;
    const origin = originOf(task.macrotema_id);
    try {
      await logTimeEntry(userId, task.id, task.title, task.timer_started_at, seconds, origin);
      setTimeEntries(prev => [...prev, {
        id: `local-${task.id}-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        seconds,
        startedAt: task.timer_started_at as string,
        endedAt: new Date().toISOString(),
        ...origin,
      }]);
    } catch {
      /* better to lose the session than to block the completion */
    }
  };

  const performCompleteTask = async (taskId: string, macrotemaId: string) => {
    setSaveStatus('Completing...');
    try {
      const task = (tasksByMacrotema[macrotemaId] || []).find(t => t.id === taskId);
      const taskCreatedAt = task?.created_at || task?.createdAt?.toISOString() || new Date().toISOString();
      const origin = originOf(macrotemaId);
      const userId = session?.user?.id;
      if (!userId) throw new Error('No user');

      await flushRunningTimer(task);

      // Recurrence: the next occurrence is born BEFORE this one disappears, so we can
      // copy its checklist over (reset) while we still have it.
      let nextTask: Task | null = null;
      if (task?.recurrence) {
        // The anchor is handed down from occurrence to occurrence: that is what stops a
        // "the 31st" from sliding to the 28th forever after the first February.
        const anchorDay = task.recurrence_anchor_day ?? anchorDayOf(task.due_date);
        const nextDue = advanceDueDate(task.recurrence, task.due_date, anchorDay);
        // A const of its own: the `let` above loses its non-null narrowing inside callbacks.
        const created = await addTaskApi(macrotemaId, {
          title: task.title,
          description: task.description,
          priority: task.priority || 'medium',
          due_date: nextDue,
          recurrence: task.recurrence,
          recurrence_anchor_day: anchorDay,
        }) as Task;
        nextTask = created;

        try {
          const subs = await fetchSubtasks(taskId);
          for (let i = 0; i < subs.length; i++) {
            await addSubtaskApi(created.id, subs[i].text, i);
          }
        } catch {
          /* the recurrence exists now: a checklist we failed to copy doesn't justify a rollback */
        }

        const nextCreatedAt = created.created_at || new Date().toISOString();
        try {
          await logCreatedEvent(userId, created.id, nextCreatedAt, origin);
          setCreatedEvents(prev => [...prev, { date: nextCreatedAt, taskId: created.id, ...origin }]);
        } catch { /* see handleAddTask */ }
      }

      await deleteTaskApi(taskId);
      if (task?.description) await cleanupUnusedTaskImages(task.description, taskId).catch(() => {});
      await logCompletedEvent(userId, taskCreatedAt, origin);

      const spawned = nextTask;
      setTasksByMacrotema(prev => {
        const remaining = (prev[macrotemaId] || []).filter(t => t.id !== taskId);
        return {
          ...prev,
          [macrotemaId]: spawned
            ? [...remaining, {
                ...spawned,
                comments: [],
                commentCount: 0,
                subtaskTotal: task?.subtaskTotal ?? 0,
                subtaskDone: 0,
              } as Task]
            : remaining,
        };
      });
      setCompletedEvents(prev => [...prev, { date: new Date().toISOString(), taskCreatedAt, ...origin }]);
      setSaveStatus(nextTask ? 'Completed — next occurrence created!' : 'Task completed!');
    } catch (err) {
      setSaveStatus('Error while completing');
    }
    setTimeout(() => setSaveStatus(''), 2500);
  };

  const handleCompleteTask = async (taskId: string, macrotemaId: string) => {
    const task = (tasksByMacrotema[macrotemaId] || []).find(t => t.id === taskId);
    // "Done" deletes the task from the DB (only the stats event survives):
    // the comments go with it too, so we say so.
    const comments = await verifiedCommentCount(taskId);
    if (comments === null) return;
    const recurrenceNote = task?.recurrence
      ? ' Because it recurs, a new one will be created straight away with the next due date.'
      : '';
    requestConfirm({
      title: 'Mark task as done?',
      itemName: task?.title ?? 'This task',
      message: `Will be marked as completed and removed from the list${commentsClause(comments)}.${recurrenceNote}`,
      tone: 'warning',
      confirmLabel: 'Mark as done',
      confirmClass: 'btn-done',
      onConfirm: () => performCompleteTask(taskId, macrotemaId),
    });
  };

  const handleCompleteSelectedTasks = async (taskIds: string[], macrotemaId: string) => {
    const available = tasksByMacrotema[macrotemaId] || [];
    const selected = taskIds.map(id => available.find(task => task.id === id)).filter((task): task is Task => !!task);
    if (selected.length < 2) {
      if (selected[0]) await handleCompleteTask(selected[0].id, macrotemaId);
      return;
    }
    const commentCounts = await Promise.all(selected.map(task => verifiedCommentCount(task.id)));
    if (commentCounts.some(count => count === null)) return;
    const commentsTotal = (commentCounts as number[]).reduce((sum, count) => sum + count, 0);
    const recurringTotal = selected.filter(task => task.recurrence).length;
    const commentsMessage = commentsTotal > 0
      ? ` ${commentsTotal} comment${commentsTotal === 1 ? ' will' : 's will'} also be permanently removed.`
      : '';
    const recurrenceMessage = recurringTotal > 0
      ? ` ${recurringTotal} recurring task${recurringTotal === 1 ? ' will' : 's will'} create the next occurrence.`
      : '';
    requestConfirm({
      title: `Complete ${selected.length} tasks?`,
      itemNames: selected.map(task => task.title),
      message: `The selected tasks will be completed and removed from the active list.${commentsMessage}${recurrenceMessage}`,
      tone: 'warning',
      confirmLabel: `Complete ${selected.length} tasks`,
      confirmClass: 'btn-done',
      onConfirm: async () => {
        for (const task of selected) await performCompleteTask(task.id, macrotemaId);
      },
    });
  };

  const handleToggleWaiting = async (task: Task) => {
    const next = task.status === 'waiting' ? 'open' : 'waiting';
    patchTask(task.id, { status: next });  // optimistic: it's a toggle, it has to answer instantly
    try {
      await setTaskStatusApi(task.id, next);
      setSaveStatus(next === 'waiting' ? 'Waiting on someone else' : 'Back on the to-do list');
    } catch {
      patchTask(task.id, { status: task.status });
      setSaveStatus('Error while saving');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  /**
   * One timer at a time: working solo you aren't on two things at once, and two open
   * timers would produce double-counted hours in the statistics.
   */
  const handleToggleTimer = async (task: Task) => {
    const userId = session?.user?.id;
    if (!userId) return;

    if (task.timer_started_at) {
      const startedAt = task.timer_started_at;
      const seconds = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
      patchTask(task.id, { timer_started_at: null });
      try {
        await clearTaskTimerApi(task.id);
        if (seconds >= 1) {
          const origin = originOf(task.macrotema_id);
          await logTimeEntry(userId, task.id, task.title, startedAt, seconds, origin);
          setTimeEntries(prev => [...prev, {
            id: `local-${task.id}-${Date.now()}`,
            taskId: task.id,
            taskTitle: task.title,
            seconds,
            startedAt,
            endedAt: new Date().toISOString(),
            ...origin,
          }]);
        }
        setSaveStatus('Time logged');
      } catch {
        patchTask(task.id, { timer_started_at: startedAt });
        setSaveStatus('Error while saving');
      }
      setTimeout(() => setSaveStatus(''), 2000);
      return;
    }

    const running = Object.values(tasksByMacrotema).flat().find(t => t.timer_started_at);
    if (running) await handleToggleTimer(running);

    const startedAt = new Date().toISOString();
    patchTask(task.id, { timer_started_at: startedAt });
    try {
      await startTaskTimerApi(task.id, startedAt);
      setSaveStatus('Timer started');
    } catch {
      patchTask(task.id, { timer_started_at: null });
      setSaveStatus('Error while saving');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const handleEditTask = async (task: Pick<Task, 'id'>) => {
    setSaveStatus('Saving...');
    let uploadedPaths: string[] = [];
    let taskUpdated = false;
    try {
      const existing = Object.values(tasksByMacrotema).flat().find(t => t.id === task.id);
      const prepared = await uploadDescriptionImages(editTaskForm.fields.description);
      uploadedPaths = prepared.uploadedPaths;
      const updated = await updateTaskApi(task.id, {
        title: editTaskForm.fields.title,
        description: prepared.description,
        priority: editTaskForm.fields.priority as Priority,
        due_date: editTaskForm.fields.due_date || null,
        recurrence: (editTaskForm.fields.recurrence || null) as Recurrence | null,
      });
      taskUpdated = true;
      // updateTask doesn't touch status/timer/checklist: keep those local fields.
      patchTask(task.id, {
        title: (updated as Task).title,
        description: (updated as Task).description,
        priority: (updated as Task).priority,
        due_date: (updated as Task).due_date,
        recurrence: (updated as Task).recurrence,
      });
      await cleanupUnusedTaskImages(existing?.description || '', task.id).catch(() => {});
      editTaskForm.closeModal();
      setEditingTaskId(null);
      setSaveStatus('Task updated!');
    } catch (err) {
      if (uploadedPaths.length && !taskUpdated) await supabase.storage.from('task-images').remove(uploadedPaths);
      setSaveStatus('Error while saving');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const performDeleteTask = async (taskId: string, macrotemaId: string) => {
    setSaveStatus('Deleting...');
    try {
      const task = (tasksByMacrotema[macrotemaId] || []).find(t => t.id === taskId);
      await flushRunningTimer(task);
      await softDeleteTaskApi(taskId);
      if (task) {
        setDeletedTasks(previous => [{ ...task, deleted_at: new Date().toISOString(), timer_started_at: null }, ...previous.filter(item => item.id !== taskId)]);
      }
      setTasksByMacrotema(prev => ({
        ...prev,
        [macrotemaId]: (prev[macrotemaId] || []).filter(t => t.id !== taskId)
      }));
      setSaveStatus('Task moved to Trash');
    } catch (err) {
      setSaveStatus('Error while deleting');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const handleDeleteTask = async (taskId: string, macrotemaId: string) => {
    const task = (tasksByMacrotema[macrotemaId] || []).find(t => t.id === taskId);
    requestConfirm({
      title: 'Move task to Trash?',
      itemName: task?.title ?? 'This task',
      message: 'The task, its comments, and checklist will be kept in Trash. You can restore it later.',
      tone: 'danger',
      confirmLabel: 'Move to Trash',
      confirmClass: 'btn-secondary',
      onConfirm: () => performDeleteTask(taskId, macrotemaId),
    });
  };

  const handleDeleteSelectedTasks = (taskIds: string[], macrotemaId: string) => {
    const available = tasksByMacrotema[macrotemaId] || [];
    const selected = taskIds.map(id => available.find(task => task.id === id)).filter((task): task is Task => !!task);
    if (selected.length < 2) {
      if (selected[0]) handleDeleteTask(selected[0].id, macrotemaId);
      return;
    }

    requestConfirm({
      title: `Move ${selected.length} tasks to Trash?`,
      itemNames: selected.map(task => task.title),
      message: 'The selected tasks, their comments, and checklists will be kept in Trash. You can restore them within 30 days.',
      tone: 'danger',
      confirmLabel: `Move ${selected.length} to Trash`,
      confirmClass: 'btn-secondary',
      onConfirm: async () => {
        for (const task of selected) await performDeleteTask(task.id, macrotemaId);
      },
    });
  };



  const handleSelectTrash = async () => {
    setLoading(true);
    try {
      const rows = await fetchDeletedTasks();
      const counts = await fetchSubtaskCounts(rows.map(task => task.id));
      setDeletedTasks(rows.map(task => ({
        ...task,
        createdAt: safeDate(task.created_at) || new Date(),
        comments: [],
        commentCount: task.commentCount || 0,
        subtaskTotal: counts[task.id]?.total ?? 0,
        subtaskDone: counts[task.id]?.done ?? 0,
      } as Task)));
      setTrashLoaded(true);
      setView('trash');
      if (window.innerWidth < 900) setSidebarOpen(false);
    } catch (err) {
      reportLoadError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRestoreTask = async (task: Task) => {
    try {
      const restored = await restoreTaskApi(task.id);
      setTasksByMacrotema(previous => ({
        ...previous,
        [task.macrotema_id]: [...(previous[task.macrotema_id] || []), { ...task, ...restored, deleted_at: null }],
      }));
      setDeletedTasks(previous => previous.filter(item => item.id !== task.id));
      setPriorityFilter(null);
      setCreatedFilter(null);
      setDueFilter(null);
      setSearchTerm('');
      setSelectedMacrotemaId(task.macrotema_id);
      setView('macrotema');
      setSaveStatus('Task restored');
      setTimeout(() => setSaveStatus(''), 2000);
    } catch {
      setSaveStatus('Error while restoring task');
    }
  };

  const permanentlyDeleteTrashTask = async (task: Task): Promise<boolean> => {
    await permanentlyDeleteTrashedTaskApi(task.id);
    setDeletedTasks(previous => previous.filter(item => item.id !== task.id));
    if (!task.description) return false;
    try {
      await cleanupUnusedTaskImages(task.description, task.id);
      return false;
    } catch {
      return true;
    }
  };

  const handleDeleteTrashTaskPermanently = (task: Task) => {
    requestConfirm({
      title: 'Delete task permanently?',
      itemName: task.title,
      message: 'This task and its comments and checklist will be permanently deleted. Its creation event remains in analytics, so the discarded count and totals stay coherent. You cannot restore this task.',
      tone: 'danger',
      confirmLabel: 'Delete permanently',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        try {
          const imageCleanupFailed = await permanentlyDeleteTrashTask(task);
          setSaveStatus(imageCleanupFailed
            ? 'Task deleted permanently; image cleanup failed'
            : 'Task deleted permanently');
        } catch {
          setSaveStatus('Error while deleting task permanently');
        }
        setTimeout(() => setSaveStatus(''), 3000);
      },
    });
  };

  const handleEmptyTrash = () => {
    const tasksToDelete = [...deletedTasks];
    if (!tasksToDelete.length) return;

    requestConfirm({
      title: 'Empty Trash permanently?',
      itemNames: tasksToDelete.map(task => task.title),
      message: 'These tasks, their comments, and checklists will be permanently deleted and cannot be restored. Creation events and discarded analytics remain saved, keeping the totals coherent. Images still used by other tasks will not be removed.',
      tone: 'danger',
      confirmLabel: 'Delete permanently',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        let deleted = 0;
        let failed = 0;
        let imageCleanupFailed = 0;
        for (const task of tasksToDelete) {
          try {
            if (await permanentlyDeleteTrashTask(task)) imageCleanupFailed += 1;
            deleted += 1;
          } catch {
            failed += 1;
          }
        }
        const result = [`${deleted} deleted permanently`];
        if (failed) result.push(`${failed} could not be deleted`);
        if (imageCleanupFailed) result.push(`image cleanup failed for ${imageCleanupFailed}`);
        setSaveStatus(result.join('; '));
        setTimeout(() => setSaveStatus(''), 3000);
      },
    });
  };

  const handleSelectMacrotema = (id: string) => {
    setSelectedMacrotemaId(id);
    setLastMacrotemaId(id);
    setView('macrotema');
    if (window.innerWidth < 900) setSidebarOpen(false);
  };

  const handleSidebarMacrotemaClick = (event: React.MouseEvent<HTMLDivElement>, id: string) => {
    event.currentTarget.focus();
    handleSelectMacrotema(id);
  };

  const handleSelectToday = () => {
    setView('today');
    if (window.innerWidth < 900) setSidebarOpen(false);
  };

  const openEditTask = (t: Task) => {
    editTaskForm.openModal({
      title: t.title || '',
      description: t.description || '',
      priority: t.priority || 'medium',
      due_date: t.due_date || '',
      recurrence: t.recurrence || '',
    });
    setEditingTaskId(t.id);
  };

  const handleMoveTask = (task: Task) => {
    setMovingTasks([task]);
    setMoveTargetMacrotema('');
    setShowMoveModal(true);
  };

  const handleMoveSelectedTasks = (taskIds: string[], macrotemaId: string) => {
    const available = tasksByMacrotema[macrotemaId] || [];
    const selected = taskIds.map(id => available.find(task => task.id === id)).filter((task): task is Task => !!task);
    if (!selected.length) return;
    setMovingTasks(selected);
    setMoveTargetMacrotema('');
    setShowMoveModal(true);
  };

  const handleConfirmMoveTask = async () => {
    if (!movingTasks.length || !moveTargetMacrotema) return;
    setSaveStatus('Moving...');
    try {
      const taskIds = new Set(movingTasks.map(task => task.id));
      const destinationOrigin = originOf(moveTargetMacrotema);
      await moveTasksWithHistoryApi([...taskIds], moveTargetMacrotema);
      setTasksByMacrotema((prev) => {
        const newMap = { ...prev };
        for (const task of movingTasks) {
          const oldTasks: Task[] = Array.isArray(newMap[task.macrotema_id]) ? newMap[task.macrotema_id] : [];
          newMap[task.macrotema_id] = oldTasks.filter(item => item.id !== task.id);
        }
        const destTasks: Task[] = Array.isArray(newMap[moveTargetMacrotema]) ? newMap[moveTargetMacrotema] : [];
        newMap[moveTargetMacrotema] = [...destTasks, ...movingTasks.map(task => ({
          ...task,
          macrotema_id: moveTargetMacrotema,
        }))];
        return newMap;
      });
      setCreatedEvents(previous => previous.map(event => event.taskId && taskIds.has(event.taskId)
        ? { ...event, ...destinationOrigin }
        : event));
      setTimeEntries(previous => previous.map(event => event.taskId && taskIds.has(event.taskId)
        ? { ...event, ...destinationOrigin }
        : event));
      setSaveStatus(movingTasks.length === 1 ? 'Task moved!' : `${movingTasks.length} tasks moved!`);
      setShowMoveModal(false);
      setMovingTasks([]);
      setMoveTargetMacrotema('');
    } catch (err) {
      setSaveStatus('Error while moving tasks');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const handleExport = async (scope: ExportScope, format: ExportFormat) => {
    setSaveStatus('Exporting...');
    try {
      const scopedMacrotemi = macrotemi.filter(m => {
        if (scope === 'all') return true;
        if (scope === 'unassigned') return !m.project_id;
        return m.project_id === scope;
      });
      const taskIds = scopedMacrotemi.flatMap(m => (tasksByMacrotema[m.id] || []).map(t => t.id));

      // In memory we only keep comment counts: the text has to be re-read for the export.
      const commentsByTask = await fetchCommentsForTasks(taskIds);

      // Notes, calendar and history only make sense in the full export.
      const userId = session?.user?.id;
      const includeExtras = scope === 'all' && !!userId;
      const [notes, appointments] = includeExtras
        ? await Promise.all([fetchNotes(userId as string), fetchAppointments(userId as string)])
        : [[], []];

      const file = buildExportFile({
        scope,
        projects,
        macrotemi,
        tasksByMacrotema,
        commentsByTask,
        notes: notes as ExportNote[],
        appointments: appointments as ExportAppointment[],
        completed: includeExtras ? completedEvents : [],
      }, format);

      downloadFile(file.filename, file.content, file.mime);
      setSaveStatus('Exported!');
    } catch (err) {
      setSaveStatus('Error while exporting');
    }
    setTimeout(() => setSaveStatus(''), 2000);
  };

  const totalTasks = Object.values(tasksByMacrotema).reduce((sum, arr) => sum + arr.length, 0);

  // The creation dates of the tasks that still exist. Together with the completed
  // events' original created_at, this is the "created" series: a deleted task counts
  // as never created, so created − completed = still open.
  // The macro theme travels with each date: it's what lets Analytics narrow the
  // whole panel down to one macro theme.
  const liveTaskCreatedDates = Object.entries(tasksByMacrotema)
    .flatMap(([macrotemaId, tasks]) => tasks.map(t => ({
      date: t.created_at || t.createdAt?.toISOString() || '',
      macrotemaId,
    })))
    .filter(d => d.date);

  // Live-reordered list shown in sidebar while dragging (plain variable, no hook)
  let displayList = filteredMacrotemi;
  if (draggingId && dropIndex !== null) {
    const src = filteredMacrotemi.find(m => m.id === draggingId);
    if (src) {
      const without = filteredMacrotemi.filter(m => m.id !== draggingId);
      const result = [...without];
      result.splice(Math.min(dropIndex, result.length), 0, src);
      displayList = result;
    }
  }
  return (
    <div className="App">
      <header className="header">
        <div className="header-flex">
          <button
            className="sidebar-toggle"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open macro themes menu"
          >
            ☰
          </button>
          <h1 className="header-title">
            San Liuk's
            <span className="header-subtitle">Task Organizer</span>
          </h1>
          <span className="task-counter" title="Total tasks">
            {totalTasks} task
          </span>
          <button
            className="quickadd-btn"
            title="New task (Ctrl+K or N)"
            onClick={() => setQuickAddOpen(true)}
          >
            <FiPlus size={18} />
          </button>
          <button
            className="export-btn"
            title="Export tasks"
            onClick={() => setExportOpen(true)}
          >
            <FiDownload size={18} />
          </button>
          <button
            className="theme-toggle"
            title="Toggle dark/light mode"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <FiSun size={22} /> : <FiMoon size={22} />}
          </button>
          <button
            className="logout-btn"
            title="Logout"
            onClick={handleLogout}
          >
            <FiLogOut size={18} />
          </button>
        </div>
        {saveStatus && (
          <div className={
            'save-status' +
            (saveStatus.toLowerCase().includes('error') ? ' error' : '') +
            (saveStatus.toLowerCase().includes('deleting') || saveStatus.toLowerCase().includes('saving') ? ' info' : '')
          }>
            {saveStatus}
          </div>
        )}
      </header>
      <div className="main-layout">
        <aside ref={sidebarRef} className={`sidebar${sidebarOpen ? ' open' : ''}`}>
          <button
            className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu" style={{ display: 'none' }}>×</button>
          <button
            className={`sidebar-today${view === 'today' ? ' selected' : ''}`}
            onClick={handleSelectToday}
            title="What you need to do right now, across every project"
          >
            <FiInbox size={15} />
            <span className="sidebar-today-label">Today</span>
            {todayCount > 0 && (
              <span className={`sidebar-today-count${overdueCount > 0 ? ' danger' : ''}`}>{todayCount}</span>
            )}
          </button>
          <button className={`sidebar-trash-btn${view === 'trash' ? ' selected' : ''}`} onClick={handleSelectTrash}>
            <FiTrash2 size={15} />
            <span>Trash</span>
            {trashLoaded && <span className="sidebar-trash-count">{deletedTasks.length}</span>}
          </button>
          <SearchBar
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            inputRef={searchInputRef}
          />
          <div className="sidebar-filter-label">Priority</div>
          <div className="priority-filter">
            <button
              className={`priority-filter-btn priority-filter-btn-all${priorityFilter === null ? ' active' : ''}`}
              onClick={() => setPriorityFilter(null)}
              title="Show all priorities"
            >
              all
            </button>
            {(['high', 'medium', 'low'] as Priority[]).map(p => (
              <button
                key={p}
                className={`priority-filter-btn priority-filter-btn-${p}${priorityFilter === p ? ' active' : ''}`}
                onClick={() => setPriorityFilter(priorityFilter === p ? null : p)}
                title={`Filter by ${p} priority`}
              >
                {p}
              </button>
            ))}
          </div>
          <div className="sidebar-filter-label">Creation date</div>
          <div className="priority-filter created-filter" aria-label="Filter by creation date">
            <button className={`priority-filter-btn priority-filter-btn-all${createdFilter === null ? ' active' : ''}`} onClick={() => setCreatedFilter(null)} title="Any creation date">all</button>
            {([{ id: 'week', label: '7d', title: 'Created in the last week' }, { id: 'month', label: '1m', title: 'Created in the last month' }, { id: 'year', label: '>1y', title: 'Created more than a year ago' }] as const).map(f => (
              <button key={f.id} className={`priority-filter-btn${createdFilter === f.id ? ' active' : ''}`} onClick={() => setCreatedFilter(createdFilter === f.id ? null : f.id)} title={f.title}>{f.label}</button>
            ))}
          </div>
          {/* Due-date filter — combines with the priority one using AND */}
          <div className="sidebar-filter-label">Due date</div>
          <div className="priority-filter due-filter">
            <button
              className={`priority-filter-btn priority-filter-btn-all${dueFilter === null ? ' active' : ''}`}
              onClick={() => setDueFilter(null)}
              title="Any due date"
            >
              all
            </button>
            {(['overdue', 'today', 'week', 'none'] as DueFilter[]).map(f => (
              <button
                key={f}
                className={`priority-filter-btn due-filter-btn-${f}${dueFilter === f ? ' active' : ''}`}
                onClick={() => setDueFilter(dueFilter === f ? null : f)}
                title={DUE_FILTER_TITLES[f]}
              >
                {DUE_FILTER_LABELS[f]}
              </button>
            ))}
          </div>
          {isSearchActive && (
            <button
              className="sidebar-reset-filters"
              onClick={() => {
                setSearchTerm('');
                setPriorityFilter(null);
                setCreatedFilter(null);
                setDueFilter(null);
              }}
            >
              <FiX size={13} />
              <span>Reset filters</span>
            </button>
          )}
          {filteredMacrotemi.length === 0 ? (
            <div className="empty-state" style={{ padding: 16 }}>No macro theme found</div>
          ) : isSearchActive ? (
            /* Search/filter active: flat list (same as before, ignore grouping) */
            displayList.map(m => {
              const allTasks = tasksByMacrotema[m.id] || [];
              const taskCount = allTasks.filter(t => taskMatchesFilters(t) && taskMatchesSearch(t)).length;
              return (
                <div
                  key={m.id}
                  ref={(el: HTMLDivElement | null) => { itemElsRef.current[m.id] = el; }}
                  className={`sidebar-macrotema${selectedMacrotemaId === m.id ? ' selected' : ''}${draggingId === m.id ? ' dragging' : ''}`}
                  tabIndex={-1}
                  onClick={event => handleSidebarMacrotemaClick(event, m.id)}
                  style={{ userSelect: 'none' }}
                  title={taskCount > 0 ? `${m.title} (${taskCount})` : m.title}
                >
                  <span className="sidebar-macrotema-label">
                    {m.title}{taskCount > 0 && <span style={{ opacity: 0.7, fontWeight: 400, whiteSpace: 'nowrap' }}> ({taskCount})</span>}
                  </span>
                </div>
              );
            })
          ) : (
            /* Normal mode: tree view Projects > Macro themes */
            <>
              <div className="sidebar-tree-label">Projects</div>
              {projects.map(project => {
                const projectMacrotemi = macrotemiByProject[project.id] || [];
                const isExpanded = expandedProjects[project.id] !== false;
                const totalProjectTasks = projectMacrotemi.reduce((sum, m) => sum + (tasksByMacrotema[m.id] || []).length, 0);
                return (
                  <div key={project.id} className="sidebar-project-group">
                    <div className="sidebar-project-header" onClick={() => toggleProject(project.id)}>
                      <span className="project-arrow">
                        {isExpanded ? <FiChevronDown size={14} /> : <FiChevronRight size={14} />}
                      </span>
                      <span className="project-title-text">{project.title}</span>
                      {totalProjectTasks > 0 && <span className="project-task-count">({totalProjectTasks})</span>}
                      <span className="project-actions" onClick={e => e.stopPropagation()}>
                        <button
                          className="project-action-btn"
                          title="Add macro theme to this project"
                          onClick={() => { setAddingToProjectId(project.id); macrotemaForm.openModal(); }}
                        ><FiPlus size={13} /></button>
                        <button
                          className="project-action-btn"
                          title="Edit project"
                          onClick={() => editProjectForm.openModal({ id: project.id, title: project.title })}
                        ><FiEdit2 size={13} /></button>
                        <button
                          className="project-action-btn project-action-btn-danger"
                          title="Delete project"
                          onClick={() => handleDeleteProject(project.id)}
                        ><FiTrash2 size={13} /></button>
                      </span>
                    </div>
                    {isExpanded && (
                      <div className="sidebar-project-children">
                        <div className="sidebar-child-label">Macro themes</div>
                        {projectMacrotemi.length === 0 ? (
                          <div style={{ padding: '6px 12px', fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>No macro themes</div>
                        ) : projectMacrotemi.map(m => {
                          const allTasks = tasksByMacrotema[m.id] || [];
                          const taskCount = allTasks.length;
                          return (
                            <div
                              key={m.id}
                              ref={(el: HTMLDivElement | null) => { itemElsRef.current[m.id] = el; }}
                              className={`sidebar-macrotema${selectedMacrotemaId === m.id ? ' selected' : ''}${draggingId === m.id ? ' dragging' : ''}`}
                              tabIndex={-1}
                              onClick={event => handleSidebarMacrotemaClick(event, m.id)}
                              style={{ userSelect: 'none' }}
                              title={taskCount > 0 ? `${m.title} (${taskCount})` : m.title}
                            >
                              <span
                                className="drag-handle"
                                title="Drag to reorder"
                                onPointerDown={e => { e.stopPropagation(); handleDragStart(e, m.id); }}
                                onClick={e => e.stopPropagation()}
                              >⠿</span>
                              <span className="sidebar-macrotema-label">
                                {m.title}{taskCount > 0 && <span style={{ opacity: 0.7, fontWeight: 400, whiteSpace: 'nowrap' }}> ({taskCount})</span>}
                              </span>
                              <button
                                className="macro-move-btn"
                                title="Move to another project"
                                onClick={e => { e.stopPropagation(); setMovingMacrotemaId(m.id); setMoveMacroTargetProject(''); }}
                              ><FiFolder size={13} /></button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {/* Unassigned section */}
              {(macrotemiByProject['__unassigned'] || []).length > 0 && (
                <div className="sidebar-project-group">
                  <div className="sidebar-project-header unassigned" onClick={() => setUnassignedExpanded(!unassignedExpanded)}>
                    <span className="project-arrow">
                      {unassignedExpanded ? <FiChevronDown size={14} /> : <FiChevronRight size={14} />}
                    </span>
                    <span className="project-title-text">Unassigned</span>
                    {(macrotemiByProject['__unassigned'] || []).length > 0 && (
                      <span className="project-task-count">
                        ({(macrotemiByProject['__unassigned'] || []).reduce((sum, m) => sum + (tasksByMacrotema[m.id] || []).length, 0)})
                      </span>
                    )}
                  </div>
                  {unassignedExpanded && (
                    <div className="sidebar-project-children">
                      <div className="sidebar-child-label">Macro themes</div>
                      {(macrotemiByProject['__unassigned'] || []).map(m => {
                        const allTasks = tasksByMacrotema[m.id] || [];
                        const taskCount = allTasks.length;
                        return (
                          <div
                            key={m.id}
                            ref={(el: HTMLDivElement | null) => { itemElsRef.current[m.id] = el; }}
                            className={`sidebar-macrotema${selectedMacrotemaId === m.id ? ' selected' : ''}${draggingId === m.id ? ' dragging' : ''}`}
                            tabIndex={-1}
                            onClick={event => handleSidebarMacrotemaClick(event, m.id)}
                            style={{ userSelect: 'none' }}
                            title={taskCount > 0 ? `${m.title} (${taskCount})` : m.title}
                          >
                            <span
                              className="drag-handle"
                              title="Drag to reorder"
                              onPointerDown={e => { e.stopPropagation(); handleDragStart(e, m.id); }}
                              onClick={e => e.stopPropagation()}
                            >⠿</span>
                            <span className="sidebar-macrotema-label">
                              {m.title}{taskCount > 0 && <span style={{ opacity: 0.7, fontWeight: 400, whiteSpace: 'nowrap' }}> ({taskCount})</span>}
                            </span>
                            <button
                              className="macro-move-btn"
                              title="Move to a project"
                              onClick={e => { e.stopPropagation(); setMovingMacrotemaId(m.id); setMoveMacroTargetProject(''); }}
                            ><FiFolder size={13} /></button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          <button
            className="add-project-btn"
            title="Add New Project"
            onClick={() => projectForm.openModal()}
          >
            + New Project
          </button>
        </aside>
        {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
        <section className="tasks-section-and-notebox" style={{ display: 'flex', alignItems: 'flex-start', width: '100%' }}>
          <section className="tasks-section" style={{ flex: 1, minWidth: 0 }}>
            {loading ? (
              <div className="loading-container">
                <div className="loading-spinner"></div>
                <span>Loading data...</span>
              </div>
            ) : view === 'trash' ? (
              <TrashView
                tasks={deletedTasks}
                macrotemaTitles={Object.fromEntries(macrotemi.map(macro => [macro.id, macro.title]))}
                onRestore={handleRestoreTask}
                onDeletePermanently={handleDeleteTrashTaskPermanently}
                onEmptyTrash={handleEmptyTrash}
              />
            ) : view === 'today' ? (
              <TodayView
                tasks={flatTasks}
                appointments={appointments}
                onEditTask={openEditTask}
                onDeleteTask={handleDeleteTask}
                onCompleteTask={handleCompleteTask}
                onMove={handleMoveTask}
                onCommentCountChange={handleCommentCountChange}
                onSubtaskCountChange={handleSubtaskCountChange}
                onToggleWaiting={handleToggleWaiting}
                onToggleTimer={handleToggleTimer}
                requestConfirm={requestConfirm}
              />
            ) : filteredMacrotemi.length === 0 ? (
                <div className="empty-state">No macro theme found</div>
              ) : !selectedMacrotemaId || !filteredMacrotemi.some(m => m.id === selectedMacrotemaId) ? (
                <div className="empty-state">Select a macro theme</div>
              ) : (
                (() => {
                  const selectedMacrotema = macrotemi.find(m => m.id === selectedMacrotemaId);
                  const macrotemaForCard = selectedMacrotema
                    ? { ...selectedMacrotema, tasks: (tasksByMacrotema[selectedMacrotemaId] || []).filter(t =>
                      taskMatchesFilters(t) && taskMatchesSearch(t)
                    ) }
                    : null;
                  return macrotemaForCard && (
                    <MacrotemaCard
                      macrotema={macrotemaForCard}
                      numero={macrotemi.findIndex(m => m.id === selectedMacrotemaId) + 1}
                      open={true}
                      onToggleOpen={() => {}}
                      onEditMacrotema={m => {
                        editMacrotemaForm.openModal({ id: m.id, title: m.title });
                      }}
                      onDeleteMacrotema={handleDeleteMacrotema}
                      onAddTask={handleAddTask}
                      onEditTask={openEditTask}
                      onDeleteTask={(taskId: string) => handleDeleteTask(taskId, selectedMacrotemaId)}
                      onCompleteTask={(taskId: string) => handleCompleteTask(taskId, selectedMacrotemaId)}
                      onCompleteSelectedTasks={(taskIds: string[]) => handleCompleteSelectedTasks(taskIds, selectedMacrotemaId)}
                      onDeleteSelectedTasks={(taskIds: string[]) => handleDeleteSelectedTasks(taskIds, selectedMacrotemaId)}
                      onMoveSelectedTasks={handleMoveSelectedTasks}
                      onMove={handleMoveTask}
                      onCommentCountChange={handleCommentCountChange}
                      onSubtaskCountChange={handleSubtaskCountChange}
                      onToggleWaiting={handleToggleWaiting}
                      onToggleTimer={handleToggleTimer}
                      requestConfirm={requestConfirm}
                    />
                  );
                })()
              )}
          </section>
          {/* NoteBox is a slide-in panel now, no longer a fixed column */}
        </section>
        {/* Floating button: open NoteBox */}
        <button
          className="notebox-fab"
          title="Open Notes"
          onClick={() => setNoteBoxOpen(true)}
        >
          📝
        </button>
        {/* Floating button: open Calendar */}
        <button
          className="notebox-fab calendar-fab"
          title="Open Calendar"
          onClick={() => setCalendarOpen(true)}
        >
          📅
        </button>
        {/* Floating button: open Analytics */}
        <button
          className="notebox-fab analytics-fab"
          title="Open Analytics"
          onClick={() => setAnalyticsOpen(true)}
        >
          📊
        </button>
        {/* NoteBox slide-in overlay + panel */}
        {noteBoxOpen && (
          <>
            <div className="notebox-overlay" onClick={() => setNoteBoxOpen(false)} />
            <div className="notebox-slidein">
              <button className="notebox-close" title="Close Notes" onClick={() => setNoteBoxOpen(false)}>×</button>
              <NoteBox />
            </div>
          </>
        )}
        {/* Calendar slide-in overlay + panel */}
        {calendarOpen && (
          <>
            <div className="notebox-overlay" onClick={() => setCalendarOpen(false)} />
            <div className="notebox-slidein">
              <button className="notebox-close" title="Close Calendar" onClick={() => setCalendarOpen(false)}>×</button>
              <Calendar />
            </div>
          </>
        )}
        {/* Analytics slide-in overlay + panel */}
        {analyticsOpen && (
          <>
            <div className="notebox-overlay" onClick={() => setAnalyticsOpen(false)} />
            <div className="notebox-slidein analytics-slidein">
              <button className="notebox-close" title="Close Analytics" onClick={() => setAnalyticsOpen(false)}>×</button>
              <Analytics
                liveTaskCreatedDates={liveTaskCreatedDates}
                completedEvents={completedEvents}
                timeEntries={timeEntries}
                createdEvents={createdEvents}
                macrotemi={macrotemi}
                projects={projects}
              />
            </div>
          </>
        )}
      </div>
      <AppFooter />
      {/* Modal for exporting tasks */}
      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        projects={projects}
        macrotemi={macrotemi}
        tasksByMacrotema={tasksByMacrotema}
        onExport={handleExport}
      />
      {/* Modal for adding macro theme */}
      <Modal
        isOpen={macrotemaForm.open}
        onClose={macrotemaForm.closeModal}
        title="Add New Macro Theme"
      >
        <div className="form-group">
          <label className="form-label" htmlFor="macrotema-title">Macro Theme Title</label>
          <input id="macrotema-title" name="title"
            type="text"
            className="form-input"
            value={macrotemaForm.fields.title}
            onChange={e => macrotemaForm.setFields({ ...macrotemaForm.fields, title: e.target.value })}
            placeholder="Enter macro theme title..."
            maxLength={30}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                e.preventDefault();
                handleAddMacrotema();
              }
            }}
          />
          {macrotemaForm.fields.title.length === 30 && (
            <div className="form-hint" style={{ color: 'var(--sand-text)', marginTop: 4 }}>
              Whoa! It's just a title, not your life story 😅 Try to keep it short and sweet!
            </div>
          )}
        </div>
        <div className="form-actions" style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-secondary"
            title="Cancel"
            onClick={macrotemaForm.closeModal}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiX size={16} /> Cancel
          </button>
          <button
            className="btn btn-move"
            title="Save"
            onClick={handleAddMacrotema}
            disabled={!macrotemaForm.fields.title.trim() || macrotemaForm.fields.title.length > 30}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiCheck size={16} /> Save
          </button>
        </div>
      </Modal>
      {/* Modal for editing macro theme */}
      <Modal
        isOpen={editMacrotemaForm.open}
        onClose={editMacrotemaForm.closeModal}
        title="Edit Macro Theme"
      >
        <div className="form-group">
          <label className="form-label" htmlFor="edit-macrotema-title">Macro Theme Title</label>
          <input id="edit-macrotema-title" name="title"
            type="text"
            className="form-input"
            value={editMacrotemaForm.fields.title}
            onChange={e => editMacrotemaForm.setFields({ ...editMacrotemaForm.fields, title: e.target.value })}
            placeholder="Enter new title..."
            maxLength={30}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                e.preventDefault();
                handleEditMacrotema();
              }
            }}
          />
          {editMacrotemaForm.fields.title.length === 30 && (
            <div className="form-hint" style={{ color: 'var(--sand-text)', marginTop: 4 }}>
              Whoa! It's just a title, not your life story 😅 Try to keep it short and sweet!
            </div>
          )}
        </div>
        <div className="form-actions" style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-secondary"
            title="Cancel"
            onClick={editMacrotemaForm.closeModal}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiX size={16} /> Cancel
          </button>
          <button
            className="btn btn-move"
            title="Save"
            onClick={handleEditMacrotema}
            disabled={!editMacrotemaForm.fields.title.trim() || editMacrotemaForm.fields.title.length > 30}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiCheck size={16} /> Save
          </button>
        </div>
      </Modal>
      {/* Modal for editing task */}
      <Modal
        isOpen={editTaskForm.open}
        onClose={() => {
          editTaskForm.closeModal();
          setEditingTaskId(null);
        }}
        title="Edit Task"
      >
        <div className="form-group">
          <label className="form-label" htmlFor="edit-task-title">Task Title</label>
          <input id="edit-task-title" name="title"
            type="text"
            className="form-input"
            value={editTaskForm.fields.title}
            onChange={e => editTaskForm.setFields({ ...editTaskForm.fields, title: e.target.value })}
            placeholder="Enter new title..."
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                e.preventDefault();
                if (editingTaskId && editTaskForm.fields.title.trim() && editTaskForm.fields.description.trim()) {
                  handleEditTask({ id: editingTaskId as string });
                }
              }
            }}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="edit-task-description">Description <span className="form-label-hint">(optional)</span></label>
          <DescriptionEditor id="edit-task-description"
            value={editTaskForm.fields.description}
            onChange={description => editTaskForm.setFields({ ...editTaskForm.fields, description })}
            placeholder="Enter new description..."
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                e.preventDefault();
                if (editingTaskId && editTaskForm.fields.title.trim()) {
                  handleEditTask({ id: editingTaskId as string });
                }
              }
            }}
          />
        </div>
        <TaskMetaFields
          priority={editTaskForm.fields.priority as Priority}
          onPriorityChange={p => editTaskForm.setFields({ ...editTaskForm.fields, priority: p })}
          dueDate={editTaskForm.fields.due_date}
          onDueDateChange={d => editTaskForm.setFields({ ...editTaskForm.fields, due_date: d })}
          recurrence={editTaskForm.fields.recurrence as Recurrence | ''}
          onRecurrenceChange={r => editTaskForm.setFields({ ...editTaskForm.fields, recurrence: r })}
        />
        <div className="form-actions" style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-secondary"
            title="Cancel"
            onClick={() => { editTaskForm.closeModal(); setEditingTaskId(null); }}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiX size={16} /> Cancel
          </button>
          <button
            className="btn btn-move"
            title="Save"
            onClick={() => {
              if (!editingTaskId) return;
              handleEditTask({ id: editingTaskId as string });
            }}
            disabled={!editTaskForm.fields.title.trim()}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiCheck size={16} /> Save
          </button>
        </div>
      </Modal>
      {/* Quick capture (Ctrl/Cmd+K, or "n") */}
      <QuickAdd
        isOpen={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        macrotemi={macrotemi}
        projects={projects}
        defaultMacrotemaId={lastMacrotemaId || selectedMacrotemaId}
        onAdd={handleQuickAdd}
      />
      {/* Drag ghost */}
      {ghostPos && (
        <div
          className="drag-ghost"
          style={{ left: ghostPos.x - 28, top: ghostPos.y - 18 }}
        >
          <span style={{ opacity: 0.6, marginRight: 6 }}>⠿</span>
          {ghostTitle}
        </div>
      )}
      {/* Modal for moving task */}
      <Modal
        isOpen={showMoveModal}
        onClose={() => { setShowMoveModal(false); setMovingTasks([]); }}
        title={movingTasks.length > 1 ? `Move ${movingTasks.length} tasks` : 'Move Task'}
      >
        <div className="move-modal-body">
          <div className="move-selected-summary">
            {movingTasks.length === 1 ? (
              <strong>{movingTasks[0]?.title}</strong>
            ) : (
              <ul>{movingTasks.map(task => <li key={task.id}>{task.title}</li>)}</ul>
            )}
          </div>
          <label className="form-label" htmlFor="move-task-target">Pick the destination macro theme:</label>
          {/* All selected tasks share a source macro theme, which is excluded as a destination. */}
          <MacrotemaPicker
            id="move-task-target"
            macrotemi={macrotemi.filter(m => m.id !== movingTasks[0]?.macrotema_id)}
            projects={projects}
            value={moveTargetMacrotema}
            onChange={setMoveTargetMacrotema}
            onSubmit={handleConfirmMoveTask}
            placeholder="Search a macro theme..."
            autoFocus
          />
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button className="btn btn-secondary" onClick={() => { setShowMoveModal(false); setMovingTasks([]); }}>Cancel</button>
            <button className="btn btn-primary" disabled={!moveTargetMacrotema} onClick={handleConfirmMoveTask} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <FiCornerRightUp size={18} /> {movingTasks.length > 1 ? `Move ${movingTasks.length} tasks` : 'Move'}
            </button>
          </div>
        </div>
      </Modal>
      {/* Modal for adding project */}
      <Modal
        isOpen={projectForm.open}
        onClose={projectForm.closeModal}
        title="Add New Project"
      >
        <div className="form-group">
          <label className="form-label" htmlFor="project-title">Project Title</label>
          <input id="project-title" name="title"
            type="text"
            className="form-input"
            value={projectForm.fields.title}
            onChange={e => projectForm.setFields({ ...projectForm.fields, title: e.target.value })}
            placeholder="Enter project title..."
            maxLength={40}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                e.preventDefault();
                handleAddProject();
              }
            }}
          />
        </div>
        <div className="form-actions" style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-secondary" onClick={projectForm.closeModal} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <FiX size={16} /> Cancel
          </button>
          <button
            className="btn btn-move"
            onClick={handleAddProject}
            disabled={!projectForm.fields.title.trim()}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiCheck size={16} /> Save
          </button>
        </div>
      </Modal>
      {/* Modal for editing project */}
      <Modal
        isOpen={editProjectForm.open}
        onClose={editProjectForm.closeModal}
        title="Edit Project"
      >
        <div className="form-group">
          <label className="form-label" htmlFor="edit-project-title">Project Title</label>
          <input id="edit-project-title" name="title"
            type="text"
            className="form-input"
            value={editProjectForm.fields.title}
            onChange={e => editProjectForm.setFields({ ...editProjectForm.fields, title: e.target.value })}
            placeholder="Enter new title..."
            maxLength={40}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
                e.preventDefault();
                handleEditProject();
              }
            }}
          />
        </div>
        <div className="form-actions" style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-secondary" onClick={editProjectForm.closeModal} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <FiX size={16} /> Cancel
          </button>
          <button
            className="btn btn-move"
            onClick={handleEditProject}
            disabled={!editProjectForm.fields.title.trim()}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiCheck size={16} /> Save
          </button>
        </div>
      </Modal>
      {/* Modal for moving a macro theme to a project */}
      <Modal
        isOpen={!!movingMacrotemaId}
        onClose={() => { setMovingMacrotemaId(null); setMoveMacroTargetProject(''); }}
        title="Move Macro Theme to Project"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label className="form-label" htmlFor="move-macro-target">Pick the destination project:</label>
          <select id="move-macro-target" name="project"
            className="form-input"
            value={moveMacroTargetProject}
            onChange={e => setMoveMacroTargetProject(e.target.value)}
          >
            <option value="" disabled>Select project...</option>
            {projects
              .filter(p => {
                const currentMacro = macrotemi.find(m => m.id === movingMacrotemaId);
                return p.id !== currentMacro?.project_id;
              })
              .map(p => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            {/* Allow moving back to Unassigned if currently in a project */}
            {macrotemi.find(m => m.id === movingMacrotemaId)?.project_id && (
              <option value="__unassigned">Unassigned</option>
            )}
          </select>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button className="btn btn-secondary" onClick={() => { setMovingMacrotemaId(null); setMoveMacroTargetProject(''); }}>Cancel</button>
            <button className="btn btn-primary" disabled={!moveMacroTargetProject} onClick={handleMoveMacrotemaToProject} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <FiFolder size={18} /> Move
            </button>
          </div>
        </div>
      </Modal>
      {/* Confirmation dialog for delete / done actions */}
      <Modal
        isOpen={!!confirmDialog}
        onClose={() => setConfirmDialog(null)}
        title={confirmDialog?.title || ''}
      >
        <div className={`confirm-body${confirmDialog?.tone === 'warning' ? ' warning' : ''}`}>
          {confirmDialog?.itemNames?.length ? (
            <div className="confirm-item confirm-item-list">
              <ul>
                {confirmDialog.itemNames.map((name, index) => <li key={`${index}-${name}`}>{name}</li>)}
              </ul>
            </div>
          ) : confirmDialog?.itemName ? (
            <div className="confirm-item">{confirmDialog.itemName}</div>
          ) : null}
          <p className="confirm-warning">{confirmDialog?.message}</p>
        </div>
        <div className="form-actions" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            className="btn btn-secondary"
            title="Cancel"
            onClick={() => setConfirmDialog(null)}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiX size={16} /> Cancel
          </button>
          <button
            className={`btn ${confirmDialog?.confirmClass || 'btn-danger'}`}
            title={confirmDialog?.confirmLabel || 'Confirm'}
            onClick={() => {
              const fn = confirmDialog?.onConfirm;
              setConfirmDialog(null);
              fn?.();
            }}
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FiCheck size={16} /> {confirmDialog?.confirmLabel}
          </button>
        </div>
        {!window.matchMedia('(pointer: coarse)').matches && (
          <p style={{ margin: '14px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)', textAlign: 'right' }}>
            Press <kbd>Enter</kbd> to confirm · <kbd>Esc</kbd> to cancel
          </p>
        )}
      </Modal>
    </div>
  );
};

export default App;
