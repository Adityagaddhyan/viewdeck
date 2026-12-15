import { describe, expect, it } from 'vitest'
import type { ActivitySession, ActivitySnapshot, TableHealth } from '@shared/types/activity'
import { blockingChains, deadRatio, dropIndexSql, filterSessions, formatBytes, formatDuration, sessionSeverity, sessionStatus, summarize, tableHints } from './activityModel'

const s = (over: Partial<ActivitySession>): ActivitySession => ({
  pid: 1, user: 'app', application: 'api', clientAddr: '10.0.0.1', database: 'shop', state: 'idle', waitEventType: null, waitEvent: null,
  queryMs: null, xactMs: null, stateMs: 1000, queryStartMs: null, query: 'select 1', blockedBy: [], isSelf: false, ...over
})
const snap = (sessions: ActivitySession[]): ActivitySnapshot => ({
  takenAtMs: 0,
  server: { database: 'shop', serverVersion: '16', maxConnections: 100, isReplica: false, dbSizeBytes: 1, cacheHitRatio: 0.99, deadlocks: 0, uptimeMs: 1 },
  sessions
})

describe('session status and severity', () => {
  it('ranks blocked over active over idle-in-transaction', () => {
    expect(sessionStatus(s({ state: 'active', blockedBy: [9] }))).toBe('blocked')
    expect(sessionStatus(s({ state: 'active' }))).toBe('active')
    expect(sessionStatus(s({ state: 'idle in transaction (aborted)' }))).toBe('idle-in-tx')
    expect(sessionStatus(s({ state: 'idle' }))).toBe('idle')
  })
  it('flags long queries and long idle transactions', () => {
    expect(sessionSeverity(s({ state: 'active', queryMs: 40_000 }))).toBe('warn')
    expect(sessionSeverity(s({ state: 'active', queryMs: 6 * 60_000 }))).toBe('danger')
    expect(sessionSeverity(s({ state: 'idle in transaction', stateMs: 2 * 60_000 }))).toBe('warn')
    expect(sessionSeverity(s({ state: 'active', queryMs: 200 }))).toBeNull()
    expect(sessionSeverity(s({ blockedBy: [3] }))).toBe('danger')
  })
})

describe('summarize', () => {
  it('counts states, blockers and the longest query, leaving out the monitor itself', () => {
    const sum = summarize(snap([
      s({ pid: 1, state: 'active', queryMs: 5000 }),
      s({ pid: 2, state: 'active', queryMs: 90_000, xactMs: 95_000 }),
      s({ pid: 3, state: 'active', blockedBy: [4], queryMs: 1000 }),
      s({ pid: 4, state: 'idle in transaction', xactMs: 300_000 }),
      s({ pid: 5, state: 'idle' }),
      s({ pid: 6, state: 'active', isSelf: true, queryMs: 999_999 })
    ]))
    expect(sum).toMatchObject({ total: 6, active: 3, idle: 1, idleInTx: 1, blocked: 1, blockers: 1 })
    expect(sum.longestActive?.pid).toBe(2)
    expect(sum.oldestTx?.pid).toBe(4)
  })
})

describe('blockingChains', () => {
  it('puts root blockers first with their waiters indented', () => {
    const rows = blockingChains([
      s({ pid: 10, state: 'idle in transaction' }),
      s({ pid: 11, state: 'active', blockedBy: [10] }),
      s({ pid: 12, state: 'active', blockedBy: [11] }),
      s({ pid: 13, state: 'active', blockedBy: [10] }),
      s({ pid: 20, state: 'active' }),
      s({ pid: 21, state: 'active', blockedBy: [20] })
    ])
    expect(rows.map((r) => [r.session.pid, r.depth])).toEqual([[10, 0], [11, 1], [12, 2], [13, 1], [20, 0], [21, 1]])
    expect(rows[0]!.waiting).toBe(3)
  })
  it('terminates on a lock cycle and is empty when nothing waits', () => {
    const cyc = blockingChains([s({ pid: 1, blockedBy: [2] }), s({ pid: 2, blockedBy: [1] })])
    expect(cyc.length).toBeGreaterThan(0)
    expect(cyc.length).toBeLessThanOrEqual(2)
    expect(blockingChains([s({ pid: 1 }), s({ pid: 2 })])).toEqual([])
  })
})

describe('filterSessions', () => {
  const all = [
    s({ pid: 1, state: 'idle' }),
    s({ pid: 2, state: 'active', queryMs: 100, query: 'select * from orders' }),
    s({ pid: 3, state: 'active', queryMs: 9000, database: 'other' }),
    s({ pid: 4, state: 'active', blockedBy: [2], queryMs: 50 })
  ]
  it('hides idle, keeps this database, and puts blocked then slowest first', () => {
    expect(filterSessions(all, { hideIdle: true, thisDatabaseOnly: true, database: 'shop', search: '' }).map((x) => x.pid)).toEqual([4, 2])
    expect(filterSessions(all, { hideIdle: false, thisDatabaseOnly: false, database: 'shop', search: '' }).map((x) => x.pid)).toEqual([4, 3, 2, 1])
  })
  it('searches query, user, app and pid', () => {
    expect(filterSessions(all, { hideIdle: false, thisDatabaseOnly: false, database: 'shop', search: 'ORDERS' }).map((x) => x.pid)).toEqual([2])
    expect(filterSessions(all, { hideIdle: false, thisDatabaseOnly: false, database: 'shop', search: '3' }).map((x) => x.pid)).toEqual([3])
  })
})

describe('formatting and health', () => {
  it('formats durations and sizes', () => {
    expect([formatDuration(850), formatDuration(12_340), formatDuration(245_000), formatDuration(7_380_000), formatDuration(273_600_000), formatDuration(null)])
      .toEqual(['850 ms', '12.3 s', '4m 05s', '2h 03m', '3d 4h', '–'])
    expect([formatBytes(512), formatBytes(12 * 1024), formatBytes(3.4 * 1024 * 1024), formatBytes(1.2 * 1024 ** 3)]).toEqual(['512 B', '12 kB', '3.4 MB', '1.2 GB'])
  })
  const t = (over: Partial<TableHealth>): TableHealth => ({ schema: 'public', table: 'orders', liveRows: 1000, deadRows: 0, sizeBytes: 1024, seqScans: 0, idxScans: 0, lastVacuumMs: 1, lastAnalyzeMs: 1, ...over })
  it('hints at vacuum, missing indexes and never-analyzed tables', () => {
    expect(deadRatio(t({ liveRows: 3000, deadRows: 1000 }))).toBe(0.25)
    expect(tableHints(t({ liveRows: 3000, deadRows: 1000 }))[0]).toMatch(/VACUUM/)
    expect(tableHints(t({ sizeBytes: 50 * 1024 * 1024, seqScans: 5000, idxScans: 10 }))[0]).toMatch(/missing index/)
    expect(tableHints(t({ lastAnalyzeMs: null }))[0]).toMatch(/Never analyzed/)
    expect(tableHints(t({}))).toEqual([])
  })
  it('builds a quoted, concurrent DROP INDEX with the definition as a comment', () => {
    expect(dropIndexSql({ schema: 'Sales', table: 'orders', index: 'orders_note_idx', sizeBytes: 1, definition: 'CREATE INDEX orders_note_idx ON "Sales".orders (note)' }))
      .toBe('-- Sales.orders: CREATE INDEX orders_note_idx ON "Sales".orders (note)\nDROP INDEX CONCURRENTLY "Sales"."orders_note_idx";')
  })
})
