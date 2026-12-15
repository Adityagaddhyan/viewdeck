/**
 * Activity monitor DTOs: what the server is doing right now (sessions, waits, locks)
 * and database health (unused indexes, dead rows / vacuum). Engine-neutral shapes; the
 * Postgres driver fills them from pg_stat_activity / pg_stat_user_* (`activity.ts`).
 * Times are epoch milliseconds, durations are milliseconds measured on the server, so
 * a laptop clock that is off doesn't skew them.
 */

/** One client connection to the server. */
export interface ActivitySession {
  pid: number
  user: string | null
  application: string | null
  clientAddr: string | null
  database: string | null
  /** active, idle, idle in transaction, idle in transaction (aborted), fastpath function call, disabled */
  state: string | null
  waitEventType: string | null
  waitEvent: string | null
  /** How long the current (or last) query has been running, if `state` is active. */
  queryMs: number | null
  /** How long the open transaction has been open (null when none). */
  xactMs: number | null
  /** Since the last state change (e.g. how long it has been idle). */
  stateMs: number | null
  queryStartMs: number | null
  /** Query text (or the last query, when idle). May be "<insufficient privilege>". */
  query: string
  /** pids holding the locks this session is waiting for. */
  blockedBy: number[]
  /** The connection the monitor itself is using. */
  isSelf: boolean
}

/** Server-level numbers for the summary strip. */
export interface ActivityServer {
  database: string
  serverVersion: string
  maxConnections: number
  /** A read replica (hot standby). Index usage there is local to the replica. */
  isReplica: boolean
  dbSizeBytes: number | null
  /** Buffer cache hit ratio for this database, 0–1, null with no reads yet. */
  cacheHitRatio: number | null
  deadlocks: number | null
  uptimeMs: number | null
}

/** Polled every couple of seconds by the Activity tab (`db:getActivity`). */
export interface ActivitySnapshot {
  takenAtMs: number
  server: ActivityServer
  sessions: ActivitySession[]
}

/** An index that has never been scanned since statistics were last reset. */
export interface UnusedIndex {
  schema: string
  table: string
  index: string
  sizeBytes: number
  definition: string
}

/** Per-table maintenance health. */
export interface TableHealth {
  schema: string
  table: string
  liveRows: number
  deadRows: number
  sizeBytes: number
  seqScans: number
  idxScans: number
  lastVacuumMs: number | null
  lastAnalyzeMs: number | null
}

/** Slower, on-demand health report (`db:getDbHealth`). */
export interface DbHealth {
  /** When the usage counters were last reset (null if never). "Unused" means since then. */
  statsResetMs: number | null
  isReplica: boolean
  unusedIndexes: UnusedIndex[]
  tables: TableHealth[]
}

/** `cancel` stops the running query; `terminate` closes the whole connection. */
export type BackendSignal = 'cancel' | 'terminate'
