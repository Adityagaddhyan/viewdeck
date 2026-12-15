/**
 * Activity monitor against a real server (env vars as in PostgresDriver.integration.test.ts;
 * skipped without them): sessions with durations, lock blocking chains, cancel and
 * terminate, unused indexes and table health.
 */
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { DriverConnectionConfig } from '@shared/types/driver'
import { PostgresDriver } from './PostgresDriver'

const PORT = Number(process.env['VIEWDECK_PG_TEST_PORT'] ?? 0)
const PASSWORD = process.env['VIEWDECK_PG_TEST_PASSWORD'] ?? ''
const CA_PATH = process.env['VIEWDECK_PG_TEST_CA'] ?? ''
const enabled = PORT > 0 && PASSWORD !== '' && CA_PATH !== ''

const newDriver = (): PostgresDriver =>
  new PostgresDriver({
    resolvePassword: async () => PASSWORD,
    iamPasswordProvider: () => async () => PASSWORD,
    rdsCaBundle: () => readFileSync(CA_PATH, 'utf8')
  })
const config: DriverConnectionConfig = {
  engine: 'postgres',
  host: '127.0.0.1',
  port: PORT,
  database: 'postgres',
  auth: { kind: 'password', user: 'postgres', secretRef: 'x' },
  tls: { mode: 'verify-full', servername: 'db.viewdeck.test', useRdsCaBundle: true },
  readOnly: false,
  statementTimeoutMs: 0
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** The pid of a driver's pinned console connection (the editor's). */
const consolePid = async (d: PostgresDriver): Promise<number> => Number((await d.executeQuery('SELECT pg_backend_pid()')).rows[0]![0])

describe.skipIf(!enabled)('activity monitor (integration)', () => {
  const monitor = newDriver()
  const busy = newDriver()
  const waiter = newDriver()

  beforeAll(async () => {
    await Promise.all([monitor.connect(config), busy.connect(config), waiter.connect(config)])
    await monitor.executeQuery(`
      DROP SCHEMA IF EXISTS vd_act CASCADE; CREATE SCHEMA vd_act;
      CREATE TABLE vd_act.t (id int PRIMARY KEY, email text UNIQUE, note text);
      CREATE INDEX t_note_idx ON vd_act.t (note);
      INSERT INTO vd_act.t SELECT g, 'u' || g || '@x', 'n' || g FROM generate_series(1, 200) g;
      DELETE FROM vd_act.t WHERE id > 150;`)
  })
  afterAll(async () => {
    await monitor.executeQuery('DROP SCHEMA IF EXISTS vd_act CASCADE').catch(() => {})
    await Promise.all([monitor.disconnect(), busy.disconnect(), waiter.disconnect()])
  })

  it('lists sessions with server-side durations and marks its own connection', async () => {
    const pid = await consolePid(busy)
    const running = busy.executeQuery('SELECT pg_sleep(30) /* vd-sleeper */').catch((e: unknown) => e)
    await sleep(600)
    const snap = await monitor.getActivity()
    expect(snap.server.database).toBe('postgres')
    expect(snap.server.maxConnections).toBeGreaterThan(0)
    expect(snap.server.isReplica).toBe(false)
    const s = snap.sessions.find((x) => x.pid === pid)!
    expect(s.state).toBe('active')
    expect(s.query).toContain('vd-sleeper')
    expect(s.queryMs!).toBeGreaterThan(300)
    expect(s.application).toBe('ViewDeck')
    expect(snap.sessions.filter((x) => x.isSelf)).toHaveLength(1)

    // Cancel stops the query (the editor sees "Query cancelled"), the connection stays.
    expect(await monitor.signalBackend(pid, 'cancel')).toBe(true)
    const err = (await running) as { code?: string; message?: string }
    expect(err.message).toMatch(/cancel/i)
    expect(Number((await busy.executeQuery('SELECT 1')).rows[0]![0])).toBe(1)
  })

  it('shows who blocks whom, and terminate releases the lock', async () => {
    const blocker = await consolePid(busy)
    await busy.executeQuery('BEGIN; LOCK TABLE vd_act.t IN ACCESS EXCLUSIVE MODE')
    const waiterPid = await consolePid(waiter)
    const blocked = waiter.executeQuery('SELECT count(*) FROM vd_act.t')
    await sleep(600)
    const s = (await monitor.getActivity()).sessions.find((x) => x.pid === waiterPid)!
    expect(s.blockedBy).toEqual([blocker])
    expect(s.waitEventType).toBe('Lock')
    const idleTx = (await monitor.getActivity()).sessions.find((x) => x.pid === blocker)!
    expect(idleTx.state).toBe('idle in transaction')
    expect(idleTx.xactMs!).toBeGreaterThan(300)

    expect(await monitor.signalBackend(blocker, 'terminate')).toBe(true)
    expect(Number((await blocked).rows[0]![0])).toBe(150) // the lock is gone, the query finished
  })

  it('returns false for a pid that no longer exists', async () => {
    expect(await monitor.signalBackend(2147483000, 'cancel')).toBe(false)
  })

  it('reports unused non-unique indexes and table dead rows', async () => {
    await monitor.executeQuery('ANALYZE vd_act.t')
    const h = await monitor.getDbHealth()
    const idx = h.unusedIndexes.filter((i) => i.schema === 'vd_act').map((i) => i.index)
    expect(idx).toEqual(['t_note_idx']) // the PK and the unique email index are never listed
    expect(h.unusedIndexes.find((i) => i.index === 't_note_idx')!.definition).toMatch(/CREATE INDEX t_note_idx/)
    const t = h.tables.find((x) => x.schema === 'vd_act' && x.table === 't')!
    // Row counts are cumulative statistics, flushed asynchronously: present and plausible, not exact.
    expect(t.liveRows).toBeGreaterThan(0)
    expect(t.deadRows).toBeGreaterThanOrEqual(0)
    expect(t.sizeBytes).toBeGreaterThan(0)
    expect(t.lastAnalyzeMs).not.toBeNull()
  })
})
