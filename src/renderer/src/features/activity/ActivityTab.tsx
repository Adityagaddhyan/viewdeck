/**
 * Activity monitor tab (⇧⌘A, ⌘K "Activity monitor", View menu): what the server is doing
 * right now. Polls `db:getActivity` every few seconds while the tab is visible, and shows
 * a summary strip plus Sessions / Blocking / Unused indexes / Table health views.
 * Cancel and Kill go through `db:signalBackend` after a confirmation (Kill on prod or an
 * unknown environment asks for the database name). Polling uses the connection pool, so it
 * keeps working while the editor's own query is stuck.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, Play, RefreshCw } from 'lucide-react'
import type { ActivitySession, ActivitySnapshot, BackendSignal } from '@shared/types/activity'
import type { AppError } from '@shared/types/result'
import { Button } from '@renderer/components/ui/button'
import { Badge, Select, Spinner } from '@renderer/components/ui/primitives'
import { ConfirmDialog, type ConfirmRequest } from '@renderer/components/ConfirmDialog'
import { ErrorBanner } from '@renderer/components/ErrorBanner'
import { asAppError, call } from '@renderer/lib/ipc'
import { actions, useAppState } from '@renderer/lib/store'
import { useTabCommand } from '@renderer/lib/useTabCommand'
import { cn } from '@renderer/lib/utils'
import { blockingChains, formatBytes, formatDuration, oneLine, summarize } from './activityModel'
import { ActivitySessions } from './ActivitySessions'
import { ActivityBlocking } from './ActivityBlocking'
import { ActivityHealth } from './ActivityHealth'

type View = 'sessions' | 'blocking' | 'health'
const INTERVALS = [1000, 2000, 5000, 10000]

export function ActivityTab({ active }: { active: boolean }) {
  const session = useAppState((s) => s.session)
  const sessionId = session?.id ?? ''
  const [snap, setSnap] = useState<ActivitySnapshot | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const [paused, setPaused] = useState(false)
  const [intervalMs, setIntervalMs] = useState(2000)
  const [view, setView] = useState<View>('sessions')
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const inFlight = useRef(false)

  const load = useCallback(async (): Promise<void> => {
    if (!sessionId || inFlight.current) return
    inFlight.current = true
    try {
      setSnap(await call('db:getActivity', { sessionId }))
      setError(null)
    } catch (e) {
      setError(asAppError(e))
    } finally {
      inFlight.current = false
    }
  }, [sessionId])

  // Poll only while this tab is on screen, not paused, and the last poll succeeded.
  useEffect(() => {
    if (!active || paused || error) return
    void load()
    const t = setInterval(() => void load(), intervalMs)
    return () => clearInterval(t)
  }, [active, paused, error, intervalMs, load])
  useTabCommand(active, (id) => id === 'refresh' && (setError(null), void load()))

  const signal = (s: ActivitySession, kind: BackendSignal): void => {
    const env = session?.environment ?? 'unknown'
    const risky = kind === 'terminate' && (env === 'prod' || env === 'unknown')
    setConfirm({
      title: kind === 'cancel' ? `Cancel the query of session ${s.pid}?` : `Kill session ${s.pid}?`,
      body: (
        <>
          {kind === 'cancel'
            ? 'Stops the running query (like pg_cancel_backend). The connection stays open; an open transaction is not rolled back unless the query fails inside it.'
            : 'Closes the connection (pg_terminate_backend). Its open transaction is rolled back and the application will see a dropped connection.'}
          <pre className="mt-2 max-h-32 overflow-auto rounded border bg-muted/40 p-2 font-mono text-[11px] whitespace-pre-wrap">{oneLine(s.query).slice(0, 600) || '(no query)'}</pre>
          <div className="mt-1 text-[11px]">
            {s.user ?? '?'} · {s.application || 'no application name'} · {s.clientAddr ?? 'local'}
          </div>
        </>
      ),
      confirmLabel: kind === 'cancel' ? 'Cancel query' : 'Kill session',
      destructive: kind === 'terminate',
      typeToConfirm: risky ? (session?.database ?? undefined) : undefined,
      onConfirm: async () => {
        try {
          const { ok } = await call('db:signalBackend', { sessionId, pid: s.pid, signal: kind })
          actions.showToast(ok ? (kind === 'cancel' ? `Cancelled the query of ${s.pid}` : `Killed session ${s.pid}`) : `Session ${s.pid} had already ended`)
        } catch (e) {
          setError(asAppError(e))
        }
        void load()
      }
    })
  }

  const sum = snap ? summarize(snap) : null
  const chains = snap ? blockingChains(snap.sessions) : []
  const srv = snap?.server

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="activity-tab">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b px-2 text-[11px]">
        {(['sessions', 'blocking', 'health'] as View[]).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={cn('rounded px-2 py-0.5', view === v ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {v === 'sessions' ? 'Sessions' : v === 'blocking' ? 'Blocking' : 'Indexes & tables'}
            {v === 'blocking' && sum && sum.blocked > 0 && <Badge tone="red" className="ml-1.5">{sum.blocked}</Badge>}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1.5 text-muted-foreground">
          {view !== 'health' && (
            <>
              <span className="tabular-nums">{paused ? 'Paused' : `Live, every ${intervalMs / 1000}s`}</span>
              <Select aria-label="Refresh interval" className="h-6 w-16" value={intervalMs} onChange={(e) => setIntervalMs(Number(e.target.value))}>
                {INTERVALS.map((i) => (
                  <option key={i} value={i}>
                    {i / 1000}s
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="ghost" className="h-6" onClick={() => setPaused((p) => !p)} title={paused ? 'Resume live updates' : 'Pause live updates'}>
                {paused ? <Play /> : <Pause />} {paused ? 'Resume' : 'Pause'}
              </Button>
              <Button size="icon" variant="ghost" className="size-6" onClick={() => (setError(null), void load())} title="Refresh now (⌘R)">
                <RefreshCw />
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-2">
          <ErrorBanner error={error} onRetry={() => (setError(null), void load())} />
        </div>
      )}

      {view !== 'health' && (
        <div className="flex shrink-0 flex-wrap items-stretch gap-2 border-b px-2 py-2" data-testid="activity-summary">
          {!snap ? (
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner /> Reading server activity…
            </span>
          ) : (
            <>
              <Stat label="Connections" value={`${sum!.total} / ${srv!.maxConnections}`} tone={sum!.total / Math.max(1, srv!.maxConnections) > 0.8 ? 'red' : undefined} />
              <Stat label="Active" value={sum!.active} />
              <Stat label="Idle in transaction" value={sum!.idleInTx} tone={sum!.idleInTx > 0 ? 'amber' : undefined} />
              <Stat label="Waiting on locks" value={sum!.blocked} tone={sum!.blocked > 0 ? 'red' : undefined} onClick={sum!.blocked > 0 ? () => setView('blocking') : undefined} />
              <Stat label="Longest query" value={formatDuration(sum!.longestActive?.queryMs ?? null)} tone={(sum!.longestActive?.queryMs ?? 0) > 30_000 ? 'amber' : undefined} />
              <Stat label="Oldest transaction" value={formatDuration(sum!.oldestTx?.xactMs ?? null)} tone={(sum!.oldestTx?.xactMs ?? 0) > 300_000 ? 'amber' : undefined} />
              <Stat label="Cache hit" value={srv!.cacheHitRatio === null ? '–' : `${(srv!.cacheHitRatio * 100).toFixed(1)}%`} tone={srv!.cacheHitRatio !== null && srv!.cacheHitRatio < 0.95 ? 'amber' : undefined} />
              <Stat label="Database size" value={formatBytes(srv!.dbSizeBytes)} />
              <Stat label="Up for" value={formatDuration(srv!.uptimeMs)} />
              {srv!.isReplica && <Badge tone="blue" className="self-center">read replica</Badge>}
            </>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1">
        {view === 'sessions' && snap && <ActivitySessions snapshot={snap} onSignal={signal} />}
        {view === 'blocking' && snap && <ActivityBlocking rows={chains} onSignal={signal} />}
        {view === 'health' && <ActivityHealth sessionId={sessionId} active={active} />}
      </div>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  )
}

function Stat({ label, value, tone, onClick }: { label: string; value: string | number; tone?: 'amber' | 'red'; onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={cn(
        'flex min-w-24 flex-col rounded-md border px-2.5 py-1 text-left disabled:cursor-default',
        tone === 'red' && 'border-red-500/40 bg-red-500/10',
        tone === 'amber' && 'border-amber-500/40 bg-amber-500/10',
        onClick && 'hover:bg-accent'
      )}
    >
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className={cn('font-mono text-sm tabular-nums', tone === 'red' && 'text-red-600 dark:text-red-400', tone === 'amber' && 'text-amber-700 dark:text-amber-300')}>{value}</span>
    </button>
  )
}
