/**
 * Pure logic for the Activity monitor: what counts as a problem, summary numbers,
 * blocking chains, filtering and formatting. Unit-tested; the components stay thin.
 */
import type { ActivitySession, ActivitySnapshot, TableHealth, UnusedIndex } from '@shared/types/activity'
import { sqlIdent } from '../grid/copyFormats'

/** Query running longer than this is highlighted amber; past LONG_DANGER, red. */
export const LONG_WARN_MS = 30_000
export const LONG_DANGER_MS = 5 * 60_000
/** Idle in transaction longer than this holds locks and blocks vacuum: flagged. */
export const IDLE_TX_WARN_MS = 60_000

export type SessionStatus = 'blocked' | 'active' | 'idle-in-tx' | 'idle' | 'other'

/** One label per session, most urgent first. */
export function sessionStatus(s: ActivitySession): SessionStatus {
  if (s.blockedBy.length > 0) return 'blocked'
  if (s.state === 'active') return 'active'
  if (s.state?.startsWith('idle in transaction')) return 'idle-in-tx'
  if (s.state === 'idle') return 'idle'
  return 'other'
}

/** 'danger' / 'warn' / null for highlighting a row. */
export function sessionSeverity(s: ActivitySession): 'danger' | 'warn' | null {
  const st = sessionStatus(s)
  if (st === 'blocked') return 'danger'
  if (st === 'active' && (s.queryMs ?? 0) >= LONG_DANGER_MS) return 'danger'
  if (st === 'active' && (s.queryMs ?? 0) >= LONG_WARN_MS) return 'warn'
  if (st === 'idle-in-tx' && (s.stateMs ?? 0) >= IDLE_TX_WARN_MS) return 'warn'
  return null
}

export interface ActivitySummary {
  total: number
  active: number
  idle: number
  idleInTx: number
  blocked: number
  /** Sessions other sessions are waiting on. */
  blockers: number
  longestActive: ActivitySession | null
  oldestTx: ActivitySession | null
}

/** Counts for the summary strip. The monitor's own connection is left out. */
export function summarize(snap: ActivitySnapshot): ActivitySummary {
  const sessions = snap.sessions.filter((s) => !s.isSelf)
  const blockerPids = new Set(sessions.flatMap((s) => s.blockedBy))
  const by = (st: SessionStatus): number => sessions.filter((s) => sessionStatus(s) === st).length
  const max = (pick: (s: ActivitySession) => number | null, pool: ActivitySession[]): ActivitySession | null =>
    pool.reduce<ActivitySession | null>((best, s) => ((pick(s) ?? -1) > (best ? (pick(best) ?? -1) : -1) ? s : best), null)
  return {
    total: snap.sessions.length,
    active: by('active') + by('blocked'),
    idle: by('idle'),
    idleInTx: by('idle-in-tx'),
    blocked: by('blocked'),
    blockers: sessions.filter((s) => blockerPids.has(s.pid)).length,
    longestActive: max((s) => s.queryMs, sessions.filter((s) => s.state === 'active')),
    oldestTx: max((s) => s.xactMs, sessions.filter((s) => s.xactMs !== null))
  }
}

/** A session in a blocking tree, with how deep it sits (0 = root blocker). */
export interface ChainRow {
  session: ActivitySession
  depth: number
  /** How many sessions wait on this one, directly or not. */
  waiting: number
}

/**
 * Blocking chains as a flattened tree: each root is a session that blocks others but
 * is not itself blocked (the one to look at, or kill), with its waiters below it.
 * Cycles (deadlocks before Postgres resolves them) can't loop forever.
 */
export function blockingChains(sessions: ActivitySession[]): ChainRow[] {
  const byPid = new Map(sessions.map((s) => [s.pid, s]))
  const waitersOf = new Map<number, ActivitySession[]>()
  for (const s of sessions) for (const b of s.blockedBy) waitersOf.set(b, [...(waitersOf.get(b) ?? []), s])
  const count = (pid: number, seen: Set<number>): number => {
    let n = 0
    for (const w of waitersOf.get(pid) ?? []) if (!seen.has(w.pid)) (seen.add(w.pid), (n += 1 + count(w.pid, seen)))
    return n
  }
  const rows: ChainRow[] = []
  const visit = (s: ActivitySession, depth: number, seen: Set<number>): void => {
    rows.push({ session: s, depth, waiting: count(s.pid, new Set([s.pid])) })
    for (const w of waitersOf.get(s.pid) ?? []) if (!seen.has(w.pid)) (seen.add(w.pid), visit(w, depth + 1, seen))
  }
  const roots = [...waitersOf.keys()].map((pid) => byPid.get(pid)).filter((s): s is ActivitySession => !!s && s.blockedBy.length === 0)
  // Every blocker might itself be blocked (a cycle): fall back to any blocker.
  const start = roots.length ? roots : [...waitersOf.keys()].map((pid) => byPid.get(pid)).filter((s): s is ActivitySession => !!s).slice(0, 1)
  for (const r of start.sort((a, b) => count(b.pid, new Set([b.pid])) - count(a.pid, new Set([a.pid])))) visit(r, 0, new Set([r.pid]))
  return rows
}

export interface SessionFilter {
  hideIdle: boolean
  thisDatabaseOnly: boolean
  database: string
  search: string
}

/** Filters and orders sessions: blocked and long-running first. */
export function filterSessions(sessions: ActivitySession[], f: SessionFilter): ActivitySession[] {
  const q = f.search.trim().toLowerCase()
  const rank: Record<SessionStatus, number> = { blocked: 0, active: 1, 'idle-in-tx': 2, other: 3, idle: 4 }
  return sessions
    .filter((s) => !(f.hideIdle && sessionStatus(s) === 'idle'))
    .filter((s) => !f.thisDatabaseOnly || s.database === f.database)
    .filter((s) => !q || [s.query, s.user, s.application, s.clientAddr, String(s.pid)].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) => rank[sessionStatus(a)] - rank[sessionStatus(b)] || (b.queryMs ?? b.stateMs ?? 0) - (a.queryMs ?? a.stateMs ?? 0))
}

/** 850 ms · 12.3 s · 4m 05s · 2h 03m · 3d 4h */
export function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '–'
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)} s`
  const pad = (n: number): string => String(Math.floor(n)).padStart(2, '0')
  if (s < 3600) return `${Math.floor(s / 60)}m ${pad(s % 60)}s`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${pad((s % 3600) / 60)}m`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
}

/** 512 B · 12 kB · 3.4 MB · 1.2 GB */
export function formatBytes(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return '–'
  const units = ['B', 'kB', 'MB', 'GB', 'TB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) (v /= 1024), i++
  return `${i === 0 ? v : v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

/** Dead rows as a share of all rows (0–1). */
export const deadRatio = (t: TableHealth): number => (t.liveRows + t.deadRows === 0 ? 0 : t.deadRows / (t.liveRows + t.deadRows))

/** Short, actionable notes for a table, or none when it looks healthy. */
export function tableHints(t: TableHealth): string[] {
  const hints: string[] = []
  if (t.deadRows >= 1000 && deadRatio(t) >= 0.2) hints.push('Many dead rows: needs VACUUM (autovacuum may be falling behind)')
  if (t.sizeBytes >= 10 * 1024 * 1024 && t.seqScans > 100 && t.seqScans > t.idxScans * 10) hints.push('Mostly sequential scans on a big table: a missing index?')
  if (t.lastAnalyzeMs === null && t.liveRows > 0) hints.push('Never analyzed: the planner is guessing row counts')
  return hints
}

/** Concurrent DROP, so it doesn't lock the table. For the user to review and run. */
export function dropIndexSql(i: UnusedIndex): string {
  return `-- ${i.schema}.${i.table}: ${i.definition}\nDROP INDEX CONCURRENTLY ${sqlIdent(i.schema)}.${sqlIdent(i.index)};`
}

/** Single-line preview of a query for a table cell. */
export const oneLine = (sql: string): string => sql.replace(/\s+/g, ' ').trim()
