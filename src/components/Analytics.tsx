import React, { useState, useMemo, useId } from 'react';
import { CompletedEvent, CreatedEvent, TimeEntry } from '../analyticsUtils';
import { Macrotema, Project } from '../types';
import { formatDuration } from '../utils';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';

type Period = 'week' | 'month' | 'year';

/** 'all' = every project together, the way the panel has always worked. */
const ALL = 'all';
/** Macro themes that don't belong to a project are a bucket of their own. */
const UNASSIGNED = 'unassigned';

interface ChartPoint {
  label: string;
  created: number;
  completed: number;
}

interface AnalyticsProps {
  /** created_at of the tasks that still exist, with the macro theme they live in. */
  liveTaskCreatedDates: { date: string; macrotemaId: string }[];
  completedEvents: CompletedEvent[]; // completed events (from Supabase)
  timeEntries: TimeEntry[];
  /**
   * Raw creation events from `created_tasks`, INCLUDING tasks later deleted.
   * Used only to derive the discarded count for the footnote — deliberately not
   * folded into any headline number. See the note on allCreatedDates below.
   */
  createdEvents: CreatedEvent[];
  macrotemi: Macrotema[];
  projects: Project[];
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function countInRange(dates: string[], start: Date, end: Date): number {
  return dates.filter(d => {
    const t = new Date(d);
    return t >= start && t <= end;
  }).length;
}

const Analytics: React.FC<AnalyticsProps> = ({
  liveTaskCreatedDates, completedEvents, timeEntries, createdEvents, macrotemi, projects,
}) => {
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);
  const [projectFilter, setProjectFilter] = useState<string>(ALL);
  const uid = useId();

  /**
   * Which project an event belongs to.
   *
   * The macro theme comes first: if it still exists, its CURRENT project wins,
   * so moving a macro theme into another project moves its history with it. That
   * is the same philosophy as "a deleted task counts as never created" — the
   * past follows the structure you have now, not the one you had then.
   *
   * The stored `projectId` is the fallback for when the macro theme has been
   * deleted and there is nothing left to ask. `null` means genuinely
   * unattributed: an event written before the origin columns existed, with no macro theme
   * either. A macro theme with no project resolves to UNASSIGNED, which is a
   * real bucket, not a hole.
   */
  const projectOf = (origin: { macrotemaId: string | null; projectId: string | null }): string | null => {
    const macrotema = macrotemi.find(m => m.id === origin.macrotemaId);
    if (macrotema) return macrotema.project_id || UNASSIGNED;
    if (origin.macrotemaId === null && origin.projectId === null) return null;
    return origin.projectId || UNASSIGNED;
  };

  /**
   * The filter is applied ONCE, here at the source. Everything below keeps
   * reading the same four lists and doesn't know a filter exists, so every
   * formula — including `created − completed = still open` — keeps holding
   * inside the selected project exactly as it does across all of them.
   */
  const inScope = <T extends { macrotemaId: string | null; projectId: string | null }>(rows: T[]): T[] =>
    projectFilter === ALL ? rows : rows.filter(r => projectOf(r) === projectFilter);

  const liveTasks = useMemo(
    () => (projectFilter === ALL
      ? liveTaskCreatedDates
      : liveTaskCreatedDates.filter(t => projectOf({ macrotemaId: t.macrotemaId, projectId: null }) === projectFilter)),
    [liveTaskCreatedDates, macrotemi, projectFilter]
  );
  const completed = useMemo(() => inScope(completedEvents), [completedEvents, macrotemi, projectFilter]);
  const created = useMemo(() => inScope(createdEvents), [createdEvents, macrotemi, projectFilter]);
  const times = useMemo(() => inScope(timeEntries), [timeEntries, macrotemi, projectFilter]);
  const liveTaskCount = liveTasks.length;

  /**
   * Events written before the origin columns existed carry no macro theme, and nothing can
   * recover it: the task they refer to was deleted when it was completed. They
   * are counted in the "All projects" view and vanish from every other one, so
   * the panel says it out loud rather than looking like it lost data.
   */
  const unattributedCount = useMemo(
    () => completedEvents.filter(e => projectOf(e) === null).length,
    [completedEvents, macrotemi]
  );

  /** Only the projects you can actually land on, plus Unassigned if it's in use. */
  const hasUnassigned = macrotemi.some(m => !m.project_id);

  /**
   * A deleted task counts as NEVER CREATED.
   *
   * People delete tasks for reasons that carry no signal: it was a test, the plan
   * changed, the idea was too vague to keep. Leaving those in "created" inflates
   * the bars and drags every ratio down for reasons that say nothing about the
   * work. So the series is built from the tasks that turned out to be real —
   * the ones still alive, plus the ones completed (with their ORIGINAL created_at,
   * so they stay in the week they were actually created).
   *
   * The consequence is that deleting a task lowers a past bar. That is intended:
   * removing noise retroactively sharpens the history rather than corrupting it.
   *
   * The upshot is that the arithmetic closes:  created − completed = still open.
   */
  const allCreatedDates = useMemo(
    () => [...liveTasks.map(t => t.date), ...completed.map(e => e.taskCreatedAt)],
    [liveTasks, completed]
  );
  const allCompletedDates = useMemo(
    () => completed.map(e => e.date),
    [completed]
  );

  // Heatmap: last 26 weeks of completed tasks (fits in narrow panel)
  const heatmapData = useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const WEEKS = 26;
    // Find today's day-of-week (Mon=0), then go back to the Monday WEEKS ago
    const todayDow = (today.getDay() + 6) % 7; // Mon=0
    const start = new Date(today);
    start.setDate(start.getDate() - todayDow - (WEEKS - 1) * 7);
    start.setHours(0, 0, 0, 0);

    const cells: { date: Date; count: number; dateStr: string }[] = [];
    const totalDays = WEEKS * 7;
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      if (d > today) break;
      const dayStart = new Date(d); dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(d); dayEnd.setHours(23, 59, 59, 999);
      const count = countInRange(allCompletedDates, dayStart, dayEnd);
      cells.push({ date: d, count, dateStr: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) });
    }
    return cells;
  }, [allCompletedDates]);

  const heatmapMax = Math.max(1, ...heatmapData.map(c => c.count));

  // Streak: consecutive days with completions (current + best)
  const streakData = useMemo(() => {
    if (!allCompletedDates.length) return { current: 0, best: 0 };
    // Build set of unique days with completions
    const daySet = new Set<string>();
    allCompletedDates.forEach(d => {
      const dt = new Date(d);
      daySet.add(`${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`);
    });

    // Current streak: count back from today
    let current = 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    for (let i = 0; i < 365; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      if (daySet.has(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`)) {
        current++;
      } else {
        // Allow skipping today if no completions yet today
        if (i === 0) continue;
        break;
      }
    }

    // Best streak: sort all unique days and find longest consecutive run
    const sortedDays = Array.from(daySet).map(s => {
      const [y, m, d] = s.split('-').map(Number);
      return new Date(y, m, d);
    }).sort((a, b) => a.getTime() - b.getTime());

    let best = 0, run = 1;
    for (let i = 1; i < sortedDays.length; i++) {
      const diff = (sortedDays[i].getTime() - sortedDays[i - 1].getTime()) / 86400000;
      if (diff === 1) { run++; } else { best = Math.max(best, run); run = 1; }
    }
    best = Math.max(best, run);
    if (sortedDays.length === 0) best = 0;

    return { current, best };
  }, [allCompletedDates]);

  // Avg completion time (creation → done)
  const avgCompletionTime = useMemo(() => {
    if (!completed.length) return null;
    const durations = completed
      .map(e => {
        const created = new Date(e.taskCreatedAt).getTime();
        const done = new Date(e.date).getTime();
        return done - created;
      })
      .filter(d => d > 0);
    if (!durations.length) return null;
    const avgMs = durations.reduce((a, b) => a + b, 0) / durations.length;
    const hours = avgMs / 3600000;
    if (hours < 24) return `${Math.round(hours)}h`;
    const days = hours / 24;
    if (days < 30) return `${Math.round(days * 10) / 10}d`;
    return `${Math.round(days / 30 * 10) / 10}mo`;
  }, [completed]);

  // Velocity: avg completed per week over last 4 weeks
  const velocity = useMemo(() => {
    const weeks: number[] = [];
    const now = new Date();
    for (let w = 0; w < 4; w++) {
      const monday = getMonday(now);
      monday.setDate(monday.getDate() - w * 7);
      const sunday = new Date(monday);
      sunday.setDate(sunday.getDate() + 6);
      sunday.setHours(23, 59, 59, 999);
      weeks.push(countInRange(allCompletedDates, monday, sunday));
    }
    const avg = weeks.reduce((a, b) => a + b, 0) / weeks.length;
    const thisWeek = weeks[0];
    const lastWeek = weeks[1];
    const trend = thisWeek - lastWeek;
    return { avg: Math.round(avg * 10) / 10, thisWeek, trend, weeks: weeks.reverse() };
  }, [allCompletedDates]);

  const { periodLabel, chartData, rangeStart, rangeEnd } = useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    if (period === 'week') {
      // Rolling 7 days ending today (shifted by offset * 7)
      const end = new Date(today);
      end.setDate(end.getDate() + offset * 7);
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);

      const label = `${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`;

      const data: ChartPoint[] = [];
      for (let i = 0; i < 7; i++) {
        const dayStart = new Date(start);
        dayStart.setDate(dayStart.getDate() + i);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setHours(23, 59, 59, 999);
        data.push({
          label: DAY_NAMES[(dayStart.getDay() + 6) % 7], // convert Sun=0 to Mon=0
          created: countInRange(allCreatedDates, dayStart, dayEnd),
          completed: countInRange(allCompletedDates, dayStart, dayEnd),
        });
      }
      return { periodLabel: label, chartData: data, rangeStart: start, rangeEnd: end };

    } else if (period === 'month') {
      // Rolling 30 days ending today (shifted by offset * 30)
      const end = new Date(today);
      end.setDate(end.getDate() + offset * 30);
      const start = new Date(end);
      start.setDate(start.getDate() - 29);
      start.setHours(0, 0, 0, 0);

      const label = `${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`;

      // Group into ~7-day chunks (4-5 weeks)
      const data: ChartPoint[] = [];
      let cursor = new Date(start);
      let weekNum = 1;
      while (cursor <= end) {
        const wStart = new Date(cursor);
        wStart.setHours(0, 0, 0, 0);
        const wEnd = new Date(wStart);
        wEnd.setDate(wEnd.getDate() + 6);
        if (wEnd > end) wEnd.setTime(end.getTime());
        wEnd.setHours(23, 59, 59, 999);
        data.push({
          label: `W${weekNum}`,
          created: countInRange(allCreatedDates, wStart, wEnd),
          completed: countInRange(allCompletedDates, wStart, wEnd),
        });
        cursor = new Date(wStart);
        cursor.setDate(cursor.getDate() + 7);
        weekNum++;
      }
      return { periodLabel: label, chartData: data, rangeStart: start, rangeEnd: end };

    } else {
      // Rolling 12 months ending this month (shifted by offset * 12)
      const endMonth = new Date(today.getFullYear(), today.getMonth() + offset * 12, 1);
      const startMonth = new Date(endMonth.getFullYear(), endMonth.getMonth() - 11, 1);
      const realEnd = new Date(endMonth.getFullYear(), endMonth.getMonth() + 1, 0, 23, 59, 59, 999);
      // If this is the current window, cap at today
      if (offset === 0) realEnd.setTime(today.getTime());

      const label = `${MONTH_NAMES[startMonth.getMonth()]} ${startMonth.getFullYear()} – ${MONTH_NAMES[endMonth.getMonth()]} ${endMonth.getFullYear()}`;

      const data: ChartPoint[] = [];
      for (let i = 0; i < 12; i++) {
        const mStart = new Date(startMonth.getFullYear(), startMonth.getMonth() + i, 1);
        const mEnd = new Date(mStart.getFullYear(), mStart.getMonth() + 1, 0, 23, 59, 59, 999);
        data.push({
          label: MONTH_NAMES[mStart.getMonth()],
          created: countInRange(allCreatedDates, mStart, mEnd),
          completed: countInRange(allCompletedDates, mStart, mEnd),
        });
      }
      return { periodLabel: label, chartData: data, rangeStart: startMonth, rangeEnd: realEnd };
    }
  }, [period, offset, allCreatedDates, allCompletedDates]);

  const totalCreated = chartData.reduce((s, d) => s + d.created, 0);
  const totalCompleted = chartData.reduce((s, d) => s + d.completed, 0);

  /**
   * NET, not a rate.
   *
   * This used to be `completed / created` *within the window*, which divides two
   * different cohorts: the tasks you closed this week were mostly created weeks
   * ago. It produced nonsense — 500% on a week where you closed 10 and created 2,
   * and 0% on a week where you closed 10 and created none (division by zero).
   *
   * What a time window can honestly answer is: did the backlog grow or shrink?
   * Oriented as done − created, so the sign reads the way you want it to:
   * positive means you closed more than you opened. Good is positive.
   */
  const net = totalCompleted - totalCreated;

  const allCompletedCount = completed.length;

  // Deleted tasks are excluded, so this closes exactly: created − completed = open.
  const allCreatedCount = liveTaskCount + allCompletedCount;

  /**
   * PROGRESS = done / created. How much of the work that turned out to be real is
   * finished. It stays well under 100% while you carry a backlog, and that is
   * correct — open tasks are pending, not failed.
   */
  const allProgress = allCreatedCount > 0
    ? Math.round((allCompletedCount / allCreatedCount) * 100)
    : 0;

  /**
   * Tasks created and then thrown away. Kept OUT of every number above, on
   * purpose: a deletion is too ambiguous to be a metric (a test, a change of
   * plan, an idea too vague to keep), and folding it into a rate would force you
   * to interpret it every time you glanced at the panel.
   *
   * It is shown once, on its own, clearly outside the equation — it is the only
   * thing `created_tasks` still tells us, and it costs nothing to surface.
   *
   * ⚠️ THE COHORT HAS TO MATCH. The count is a subtraction, so its three terms
   * must describe the same set of tasks. Unfiltered they do: every creation
   * event, every live task, every completion, all of history.
   *
   * Filtered by project they did not, and the number silently came out as zero:
   * only events written after the origin columns existed can be attributed, but
   * the live tasks of a project include the ones you opened months before that.
   * Subtracting all the live ones from a handful of attributed events goes
   * negative, and the Math.max flattened it to nothing.
   *
   * So when a project is selected we cut all three terms at `attributionStart` —
   * the first creation event that carries an origin — and count only the tasks
   * born after it. The completion term is cut by the ORIGINAL created_at, not by
   * when it was closed: a task opened before the cut and completed after it has
   * an attributed completion but no matching creation event, and would eat one
   * discard that never happened.
   */
  // Compared as timestamps, not as strings: these dates come from different
  // sources (Postgres gives "+00:00", toISOString() gives "Z") and would not
  // sort against each other as text.
  const attributionStart = useMemo(() => {
    const attributed = createdEvents
      .filter(e => projectOf(e) !== null)
      .map(e => new Date(e.date).getTime())
      .filter(t => !isNaN(t));
    return attributed.length ? Math.min(...attributed) : null;
  }, [createdEvents, macrotemi]);

  const discardedCount = useMemo(() => {
    if (projectFilter === ALL) return Math.max(0, created.length - allCreatedCount);
    if (attributionStart === null) return 0;
    const bornAfterCut = (iso: string) => new Date(iso).getTime() >= attributionStart;
    const liveSince = liveTasks.filter(t => bornAfterCut(t.date)).length;
    const completedSince = completed.filter(e => bornAfterCut(e.taskCreatedAt)).length;
    return Math.max(0, created.length - liveSince - completedSince);
  }, [projectFilter, created, allCreatedCount, attributionStart, liveTasks, completed]);

  // Time tracked in the visible window, and what it went into.
  const timeStats = useMemo(() => {
    const inRange = times.filter(e => {
      const t = new Date(e.endedAt);
      return t >= rangeStart && t <= rangeEnd;
    });
    const total = inRange.reduce((s, e) => s + e.seconds, 0);

    const byTask: Record<string, number> = {};
    inRange.forEach(e => {
      byTask[e.taskTitle] = (byTask[e.taskTitle] || 0) + e.seconds;
    });
    const top = Object.entries(byTask)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return { total, top, sessions: inRange.length };
  }, [times, rangeStart, rangeEnd]);

  const W = 360, H = 150;
  const PL = 26, PB = 22, PR = 6, PT = 10;
  const chartW = W - PL - PR;
  const chartH = H - PB - PT;
  const maxVal = Math.max(1, ...chartData.map(d => Math.max(d.created, d.completed)));
  const n = chartData.length;
  const groupW = chartW / n;
  const barW = Math.min(14, Math.max(4, (groupW - 6) / 2));

  // Sign and meaning now agree: net > 0 is "closed more than opened", and it is
  // the teal one. Negative — backlog grew — is coral.
  // The three steps are the three colours of the site: teal / sand / coral.
  // The `-text` variants are the ones that hold contrast in light mode.
  const netColor = net > 0 ? 'var(--accent-text)' : net === 0 ? 'var(--sand-text)' : 'var(--danger-text)';
  const pctColor = (p: number) => (p >= 70 ? 'var(--accent-text)' : p >= 40 ? 'var(--sand-text)' : 'var(--danger-text)');

  return (
    <div className="analytics-panel">
      <div className="analytics-scope">
        <label className="form-label" htmlFor={`${uid}-scope`}>Project</label>
        <select
          id={`${uid}-scope`}
          name="analytics_project"
          className="form-input"
          value={projectFilter}
          onChange={e => setProjectFilter(e.target.value)}
        >
          <option value={ALL}>All projects</option>
          {projects.map(p => (
            <option key={p.id} value={p.id}>{p.title}</option>
          ))}
          {hasUnassigned && <option value={UNASSIGNED}>Unassigned</option>}
        </select>
        {/* Said once, where it matters: the numbers below aren't hiding anything. */}
        {projectFilter !== ALL && unattributedCount > 0 && (
          <p
            className="analytics-scope-note"
            title="Completions recorded before tasks started carrying where they happened. The task they belonged to is gone, so they cannot be attributed to any project."
          >
            {unattributedCount} earlier completion{unattributedCount === 1 ? '' : 's'} carry no
            project — only "All projects" counts them.
          </p>
        )}
      </div>

      <div className="analytics-tabs">
        {(['week', 'month', 'year'] as Period[]).map(p => (
          <button
            key={p}
            className={`analytics-tab${period === p ? ' active' : ''}`}
            onClick={() => { setPeriod(p); setOffset(0); }}
          >
            {p.charAt(0).toUpperCase() + p.slice(1)}
          </button>
        ))}
      </div>

      <div className="analytics-nav">
        <button className="analytics-nav-btn" onClick={() => setOffset(o => o - 1)}>
          <FiChevronLeft size={15} />
        </button>
        <span className="analytics-period-label">{periodLabel}</span>
        <button className="analytics-nav-btn" onClick={() => setOffset(o => o + 1)} disabled={offset >= 0}>
          <FiChevronRight size={15} />
        </button>
      </div>

      <div className="analytics-stats">
        <div className="analytics-stat">
          <div className="stat-dot" style={{ background: 'var(--accent-2)' }} />
          <span className="stat-value">{totalCreated}</span>
          <span className="stat-label">Created</span>
        </div>
        <div className="analytics-stat">
          <div className="stat-dot" style={{ background: 'var(--accent)' }} />
          <span className="stat-value">{totalCompleted}</span>
          <span className="stat-label">Done</span>
        </div>
        <div
          className="analytics-stat"
          title="Completed minus created in this window. Positive means you closed more than you opened, so the backlog shrank."
        >
          <div className="stat-dot" style={{ background: netColor }} />
          <span className="stat-value">{net > 0 ? `+${net}` : net}</span>
          <span className="stat-label">Net</span>
        </div>
      </div>

      <div className="analytics-chart-wrap">
        {totalCreated === 0 && totalCompleted === 0 ? (
          <div className="analytics-empty">No data for this period</div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" className="analytics-chart">
            {[0, 0.25, 0.5, 0.75, 1].map(pct => {
              const y = PT + (1 - pct) * chartH;
              return (
                <g key={pct}>
                  <line x1={PL} y1={y} x2={W - PR} y2={y} stroke="var(--border)" strokeWidth={0.5} strokeDasharray={pct > 0 ? '3,3' : '0'} />
                  {pct > 0 && (
                    <text x={PL - 3} y={y + 3.5} textAnchor="end" fontSize={7.5} fill="var(--text-secondary)" fontFamily="monospace">
                      {Math.round(pct * maxVal)}
                    </text>
                  )}
                </g>
              );
            })}

            {chartData.map((pt, i) => {
              const gx = PL + i * groupW + (groupW - barW * 2 - 3) / 2;
              const cH = (pt.created / maxVal) * chartH;
              const dH = (pt.completed / maxVal) * chartH;
              return (
                <g key={i}>
                  {pt.created > 0 && (
                    <>
                      <rect x={gx} y={PT + chartH - cH} width={barW} height={cH} fill="var(--accent-2)" opacity={0.9} rx={2} />
                      <text x={gx + barW / 2} y={PT + chartH - cH - 2} textAnchor="middle" fontSize={7} fill="var(--accent-2-text)" fontFamily="monospace">{pt.created}</text>
                    </>
                  )}
                  {pt.completed > 0 && (
                    <>
                      <rect x={gx + barW + 3} y={PT + chartH - dH} width={barW} height={dH} fill="var(--accent)" opacity={0.9} rx={2} />
                      <text x={gx + barW + 3 + barW / 2} y={PT + chartH - dH - 2} textAnchor="middle" fontSize={7} fill="var(--accent-text)" fontFamily="monospace">{pt.completed}</text>
                    </>
                  )}
                  <text x={gx + barW + 1.5} y={H - 5} textAnchor="middle" fontSize={n > 8 ? 7 : 8.5} fill="var(--text-secondary)">
                    {pt.label}
                  </text>
                </g>
              );
            })}

            <line x1={PL} y1={PT + chartH} x2={W - PR} y2={PT + chartH} stroke="var(--border)" strokeWidth={1} />
          </svg>
        )}

        <div className="analytics-legend">
          <span><span className="legend-dot" style={{ background: 'var(--accent-2)' }} />Created</span>
          <span><span className="legend-dot" style={{ background: 'var(--accent)' }} />Completed</span>
        </div>
      </div>

      <div className="analytics-alltime">
        <span className="analytics-alltime-label">All Time</span>
        <div className="analytics-alltime-row">
          <span>Created <b style={{ color: 'var(--accent-2-text)' }}>{allCreatedCount}</b></span>
          <span>Completed <b style={{ color: 'var(--accent-text)' }}>{allCompletedCount}</b></span>
        </div>

        <div className="analytics-rates">
          <div className="analytics-rate" title="done / created — how much of the work that turned out to be real is finished. Open tasks sit in the denominator, so a healthy backlog keeps this under 100%. That is pending work, not failure.">
            <span className="analytics-rate-value" style={{ color: pctColor(allProgress) }}>{allProgress}%</span>
            <span className="analytics-rate-name">Progress</span>
            <span className="analytics-rate-formula">done / created</span>
          </div>
        </div>

        {/* The arithmetic closes, because deleted tasks are not in it. */}
        <div className="analytics-balance" title="Deleted tasks are excluded: they count as never created.">
          <span className="analytics-balance-term">{liveTaskCount}<small>open</small></span>
          <span className="analytics-balance-op">+</span>
          <span className="analytics-balance-term done">{allCompletedCount}<small>done</small></span>
          <span className="analytics-balance-op">=</span>
          <span className="analytics-balance-term total">{allCreatedCount}<small>created</small></span>
        </div>

        {/*
          Outside the equation on purpose, and greyed. A deletion is too ambiguous to
          be a metric — it can mean "it was a test", "the plan changed", "the idea was
          too vague". Folding it into a rate would force an interpretation every time.
          Here it is a fact you can glance at and ignore.
        */}
        {discardedCount > 0 && (
          <p
            className="analytics-discarded"
            title={projectFilter === ALL
              ? 'Tasks you created and then deleted. Not counted as created anywhere above.'
              : 'Tasks you created and then deleted in this project. Only tasks born after events started recording where they happened can be counted here.'}
          >
            {discardedCount} discarded — created, then deleted. Not counted above.
            {projectFilter !== ALL && attributionStart !== null && (
              <> Since {new Date(attributionStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.</>
            )}
          </p>
        )}
      </div>

      <div className="analytics-velocity">
        <span className="analytics-alltime-label">Weekly Velocity</span>
        <div className="velocity-row">
          <div className="velocity-stat">
            <span className="velocity-number">{velocity.avg}</span>
            <span className="velocity-label">avg/week</span>
          </div>
          <div className="velocity-stat">
            <span className="velocity-number">{velocity.thisWeek}</span>
            <span className="velocity-label">this week</span>
          </div>
          <div className="velocity-stat">
            <span className={`velocity-trend ${velocity.trend > 0 ? 'up' : velocity.trend < 0 ? 'down' : ''}`}>
              {velocity.trend > 0 ? `+${velocity.trend}` : velocity.trend}
            </span>
            <span className="velocity-label">vs last</span>
          </div>
        </div>
        <div className="velocity-bars">
          {velocity.weeks.map((count, i) => (
            <div key={i} className="velocity-bar-col">
              <div className="velocity-bar" style={{
                height: `${Math.max(4, (count / Math.max(1, ...velocity.weeks)) * 36)}px`,
              }} />
              <span className="velocity-bar-label">W{i + 1}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Streak + Avg Completion Time */}
      <div className="analytics-insights">
        <div className="insight-card">
          <span className="insight-icon">🔥</span>
          <span className="insight-value">{streakData.current}</span>
          <span className="insight-label">Day Streak</span>
        </div>
        <div className="insight-card">
          <span className="insight-icon">🏆</span>
          <span className="insight-value">{streakData.best}</span>
          <span className="insight-label">Best Streak</span>
        </div>
        <div
          className="insight-card"
          title="Calendar time between creation and completion — not the effort spent. For that, see 'Tracked time'."
        >
          <span className="insight-icon">📆</span>
          <span className="insight-value">{avgCompletionTime || '—'}</span>
          <span className="insight-label">Lead Time</span>
        </div>
      </div>

      {/* Time actually clocked within the visible window */}
      <div className="analytics-time">
        <span className="analytics-alltime-label">Tracked time — {periodLabel}</span>
        <div className="analytics-time-total">
          <span className="analytics-time-value">{timeStats.total > 0 ? formatDuration(timeStats.total) : '—'}</span>
          <span className="analytics-time-sub">
            {timeStats.sessions === 0
              ? 'no timed sessions'
              : `${timeStats.sessions} session${timeStats.sessions === 1 ? '' : 's'}`}
          </span>
        </div>
        {timeStats.top.length > 0 && (
          <ul className="analytics-time-list">
            {timeStats.top.map(([title, seconds]) => (
              <li key={title} className="analytics-time-row">
                <span className="analytics-time-bar" style={{ width: `${(seconds / timeStats.top[0][1]) * 100}%` }} />
                <span className="analytics-time-name" title={title}>{title}</span>
                <span className="analytics-time-amount">{formatDuration(seconds)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Heatmap — last 26 weeks */}
      <div className="analytics-heatmap">
        <span className="analytics-alltime-label">Completion Heatmap — Last 6 Months</span>
        {(() => {
          // Group cells into weeks (columns of 7 days, Mon=top)
          const weeks: typeof heatmapData[number][][] = [];
          for (let i = 0; i < heatmapData.length; i += 7) {
            weeks.push(heatmapData.slice(i, i + 7));
          }

          // Month labels
          const monthLabels: { label: string; weekIndex: number }[] = [];
          let lastMonth = -1;
          weeks.forEach((week, wi) => {
            const m = week[0].date.getMonth();
            if (m !== lastMonth) {
              monthLabels.push({ label: MONTH_NAMES[m], weekIndex: wi });
              lastMonth = m;
            }
          });

          return (
            <>
              {/*
                Months and grid live in the same container and share the same
                columns (CSS grid, `--heatmap-weeks`): a label spans the columns
                of its own month, so it stays aligned on its own whatever the
                width. Title and legend stay outside, fixed.
              */}
              <div className="heatmap-scroll" style={{ '--heatmap-weeks': weeks.length } as React.CSSProperties}>
                {/* Month labels */}
                <div className="heatmap-months">
                  {monthLabels.map((ml, i) => {
                    const nextStart = i < monthLabels.length - 1 ? monthLabels[i + 1].weekIndex : weeks.length;
                    const span = nextStart - ml.weekIndex;
                    return (
                      <span key={i} className="heatmap-month-label" style={{ gridColumn: `span ${span}` }}>
                        {span >= 2 ? ml.label : ''}
                      </span>
                    );
                  })}
                </div>
                <div className="heatmap-grid">
                  {weeks.map((week, wi) => (
                    <div key={wi} className="heatmap-week">
                      {week.map((cell, di) => {
                        const level = cell.count === 0 ? 0 : Math.min(4, Math.ceil((cell.count / heatmapMax) * 4));
                        return (
                          <div
                            key={di}
                            className={`heatmap-cell level-${level}`}
                            title={`${cell.dateStr}: ${cell.count} completed`}
                          />
                        );
                      })}
                      {/* Pad incomplete last week */}
                      {week.length < 7 && Array.from({ length: 7 - week.length }).map((_, pi) => (
                        <div key={`pad-${pi}`} className="heatmap-cell" style={{ visibility: 'hidden' }} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <div className="heatmap-legend">
                <span>Less</span>
                <div className="heatmap-cell level-0" />
                <div className="heatmap-cell level-1" />
                <div className="heatmap-cell level-2" />
                <div className="heatmap-cell level-3" />
                <div className="heatmap-cell level-4" />
                <span>More</span>
              </div>
            </>
          );
        })()}
      </div>

    </div>
  );
};

export default Analytics;
