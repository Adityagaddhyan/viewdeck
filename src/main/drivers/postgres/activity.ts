/**
 * Activity monitor queries for Postgres (pg_stat_activity, pg_stat_database,
 * pg_stat_user_indexes / _tables). All read-only, run on a pool client so they keep
 * working while the editor's console connection is busy with a long query.
 *
 * Shape notes:
 * - Durations are computed on the server with clock_timestamp() (not now(), which is
 *   frozen at transaction start), so a skewed laptop clock doesn't distort them.
 * - int8 / arrays arrive as text (typeParsers keeps them exact), so counts and sizes
 *   are cast to float8 and blocking pids are joined into a string here.
 * - Non-superusers see "<insufficient privilege>" for other roles' query text; that is
 *   passed through as-is.
 */
import type pg from 'pg'
import type { ActivitySession, ActivitySnapshot, BackendSignal, DbHealth, TableHealth, UnusedIndex } from '@shared/types/activity'

const ms = (col: string): string => `(extract(epoch from ${col}) * 1000)::float8`

const SESSIONS_SQL = `
SELECT a.pid, a.usename AS user, a.application_name AS application, host(a.client_addr) AS client_addr,
       a.datname AS database, a.state, a.wait_event_type, a.wait_event,
       CASE WHEN a.state = 'active' THEN ${ms('clock_timestamp() - a.query_start')} END AS query_ms,
       ${ms('clock_timestamp() - a.xact_start')} AS xact_ms,
       ${ms('clock_timestamp() - a.state_change')} AS state_ms,
       ${ms('a.query_start')} AS query_start_ms,
       left(coalesce(a.query, ''), 20000) AS query,
       array_to_string(pg_blocking_pids(a.pid), ',') AS blocked_by,
       a.pid = pg_backend_pid() AS is_self
  FROM pg_stat_activity a
 WHERE a.backend_type = 'client backend'
 ORDER BY (a.state = 'active') DESC, a.query_start NULLS LAST`

const SERVER_SQL = `
SELECT current_database() AS database,
       current_setting('server_version') AS server_version,
       current_setting('max_connections')::int AS max_connections,
       pg_is_in_recovery() AS is_replica,
       pg_database_size(current_database())::float8 AS db_size,
       (SELECT CASE WHEN blks_hit + blks_read = 0 THEN NULL ELSE blks_hit::float8 / (blks_hit + blks_read) END
          FROM pg_stat_database WHERE datname = current_database()) AS cache_hit,
       (SELECT deadlocks::float8 FROM pg_stat_database WHERE datname = current_database()) AS deadlocks,
       ${ms('clock_timestamp() - pg_postmaster_start_time()')} AS uptime_ms,
       ${ms('clock_timestamp()')} AS now_ms`

// Not unique, not a primary key, not backing a constraint: dropping it can't break integrity.
const UNUSED_INDEXES_SQL = `
SELECT s.schemaname AS schema, s.relname AS table, s.indexrelname AS index,
       pg_relation_size(s.indexrelid)::float8 AS size_bytes, pg_get_indexdef(s.indexrelid) AS definition
  FROM pg_stat_user_indexes s
  JOIN pg_index i ON i.indexrelid = s.indexrelid
 WHERE s.idx_scan = 0 AND NOT i.indisunique AND NOT i.indisprimary
   AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = s.indexrelid)
 ORDER BY pg_relation_size(s.indexrelid) DESC
 LIMIT 200`

const TABLES_SQL = `
SELECT schemaname AS schema, relname AS table, n_live_tup::float8 AS live_rows, n_dead_tup::float8 AS dead_rows,
       pg_total_relation_size(relid)::float8 AS size_bytes, coalesce(seq_scan, 0)::float8 AS seq_scans,
       coalesce(idx_scan, 0)::float8 AS idx_scans,
       ${ms('greatest(last_vacuum, last_autovacuum)')} AS last_vacuum_ms,
       ${ms('greatest(last_analyze, last_autoanalyze)')} AS last_analyze_ms
  FROM pg_stat_user_tables
 ORDER BY n_dead_tup DESC, pg_total_relation_size(relid) DESC
 LIMIT 300`

const STATS_RESET_SQL = `SELECT ${ms('stats_reset')} AS reset_ms, pg_is_in_recovery() AS is_replica FROM pg_stat_database WHERE datname = current_database()`

type Row = Record<string, unknown>
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))
const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))

/** pg_stat_activity row → ActivitySession (pure, unit-tested). */
export function toSession(r: Row): ActivitySession {
  const blocked = typeof r['blocked_by'] === 'string' && r['blocked_by'] !== '' ? String(r['blocked_by']).split(',').map(Number) : []
  return {
    pid: Number(r['pid']),
    user: str(r['user']),
    application: str(r['application']),
    clientAddr: str(r['client_addr']),
    database: str(r['database']),
    state: str(r['state']),
    waitEventType: str(r['wait_event_type']),
    waitEvent: str(r['wait_event']),
    queryMs: num(r['query_ms']),
    xactMs: num(r['xact_ms']),
    stateMs: num(r['state_ms']),
    queryStartMs: num(r['query_start_ms']),
    query: String(r['query'] ?? ''),
    blockedBy: blocked.filter((n) => Number.isInteger(n) && n > 0),
    isSelf: r['is_self'] === true
  }
}

export async function loadActivity(c: pg.ClientBase): Promise<ActivitySnapshot> {
  // One client runs one query at a time; issuing both at once only queues them (and pg warns).
  const server = await c.query(SERVER_SQL)
  const sessions = await c.query(SESSIONS_SQL)
  const s = (server.rows[0] ?? {}) as Row
  return {
    takenAtMs: num(s['now_ms']) ?? Date.now(),
    server: {
      database: String(s['database'] ?? ''),
      serverVersion: String(s['server_version'] ?? ''),
      maxConnections: Number(s['max_connections'] ?? 0),
      isReplica: s['is_replica'] === true,
      dbSizeBytes: num(s['db_size']),
      cacheHitRatio: num(s['cache_hit']),
      deadlocks: num(s['deadlocks']),
      uptimeMs: num(s['uptime_ms'])
    },
    sessions: sessions.rows.map((r) => toSession(r as Row))
  }
}

export async function loadDbHealth(c: pg.ClientBase): Promise<DbHealth> {
  const reset = ((await c.query(STATS_RESET_SQL)).rows[0] ?? {}) as Row
  const unused = (await c.query(UNUSED_INDEXES_SQL)).rows as Row[]
  const tables = (await c.query(TABLES_SQL)).rows as Row[]
  return {
    statsResetMs: num(reset['reset_ms']),
    isReplica: reset['is_replica'] === true,
    unusedIndexes: unused.map(
      (r): UnusedIndex => ({ schema: String(r['schema']), table: String(r['table']), index: String(r['index']), sizeBytes: Number(r['size_bytes']), definition: String(r['definition']) })
    ),
    tables: tables.map(
      (r): TableHealth => ({
        schema: String(r['schema']),
        table: String(r['table']),
        liveRows: Number(r['live_rows']),
        deadRows: Number(r['dead_rows']),
        sizeBytes: Number(r['size_bytes']),
        seqScans: Number(r['seq_scans']),
        idxScans: Number(r['idx_scans']),
        lastVacuumMs: num(r['last_vacuum_ms']),
        lastAnalyzeMs: num(r['last_analyze_ms'])
      })
    )
  }
}

/** pg_cancel_backend / pg_terminate_backend. A plain SELECT, so it works in a read-only session. */
export async function signal(c: pg.ClientBase, pid: number, sig: BackendSignal): Promise<boolean> {
  const fn = sig === 'terminate' ? 'pg_terminate_backend' : 'pg_cancel_backend'
  const r = await c.query(`SELECT ${fn}($1::int) AS ok`, [pid])
  return (r.rows[0] as Row | undefined)?.['ok'] === true
}
