/**
 * Sessions view of the activity monitor: one row per connection, blocked and slowest
 * first, with filters (hide idle, this database only, search) and per-row Cancel / Kill.
 * Click a row to see the full query, copy it, or open it in a query tab.
 */
import { Fragment, useState } from 'react'
import { ChevronDown, ChevronRight, Copy, SquarePen } from 'lucide-react'
import type { ActivitySession, ActivitySnapshot, BackendSignal } from '@shared/types/activity'
import { Button } from '@renderer/components/ui/button'
import { Badge, Input } from '@renderer/components/ui/primitives'
import { copyText } from '@renderer/lib/clipboard'
import { actions } from '@renderer/lib/store'
import { cn } from '@renderer/lib/utils'
import { filterSessions, formatDuration, oneLine, sessionSeverity, sessionStatus, type SessionStatus } from './activityModel'

const STATUS: Record<SessionStatus, { label: string; tone: 'red' | 'green' | 'amber' | 'neutral' }> = {
  blocked: { label: 'waiting', tone: 'red' },
  active: { label: 'active', tone: 'green' },
  'idle-in-tx': { label: 'idle in tx', tone: 'amber' },
  idle: { label: 'idle', tone: 'neutral' },
  other: { label: 'other', tone: 'neutral' }
}

export function ActivitySessions({ snapshot, onSignal }: { snapshot: ActivitySnapshot; onSignal: (s: ActivitySession, kind: BackendSignal) => void }) {
  const [hideIdle, setHideIdle] = useState(true)
  const [thisDatabaseOnly, setThisDatabaseOnly] = useState(true)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const rows = filterSessions(snapshot.sessions, { hideIdle, thisDatabaseOnly, database: snapshot.server.database, search })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b px-2 py-1.5 text-[11px] text-muted-foreground">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={hideIdle} onChange={(e) => setHideIdle(e.target.checked)} /> Hide idle
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={thisDatabaseOnly} onChange={(e) => setThisDatabaseOnly(e.target.checked)} /> Only {snapshot.server.database}
        </label>
        <Input aria-label="Search sessions" placeholder="Search query, user, app, pid…" className="h-6 max-w-72" value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="ml-auto tabular-nums">
          {rows.length} of {snapshot.sessions.length} sessions
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-[12px]" data-testid="activity-sessions">
          <thead className="sticky top-0 z-10 bg-card text-left text-[11px] text-muted-foreground">
            <tr className="border-b">
              <th className="w-6" />
              <th className="px-2 py-1 font-normal">PID</th>
              <th className="px-2 py-1 font-normal">State</th>
              <th className="px-2 py-1 font-normal">Running</th>
              <th className="px-2 py-1 font-normal">Tx open</th>
              <th className="px-2 py-1 font-normal">Waiting on</th>
              <th className="px-2 py-1 font-normal">User · app</th>
              <th className="w-full px-2 py-1 font-normal">Query</th>
              <th className="px-2 py-1" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="p-6 text-center text-xs text-muted-foreground">
                  {hideIdle ? 'Nothing running right now. Untick "Hide idle" to see every connection.' : 'No sessions match.'}
                </td>
              </tr>
            )}
            {rows.map((s) => {
              const st = STATUS[sessionStatus(s)]
              const sev = sessionSeverity(s)
              const expanded = open === s.pid
              return (
                <Fragment key={s.pid}>
                  <tr
                    data-pid={s.pid}
                    onClick={() => setOpen(expanded ? null : s.pid)}
                    className={cn('cursor-pointer border-b border-border/50 align-top hover:bg-accent/40', sev === 'danger' && 'bg-red-500/10', sev === 'warn' && 'bg-amber-500/10')}
                  >
                    <td className="px-1 py-1 text-muted-foreground">{expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}</td>
                    <td className="px-2 py-1 font-mono tabular-nums">{s.pid}</td>
                    <td className="whitespace-nowrap px-2 py-1">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {s.isSelf && <Badge tone="blue" className="ml-1">this monitor</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1 font-mono tabular-nums">{s.state === 'active' ? formatDuration(s.queryMs) : <span className="text-muted-foreground">{formatDuration(s.stateMs)} idle</span>}</td>
                    <td className="whitespace-nowrap px-2 py-1 font-mono tabular-nums">{formatDuration(s.xactMs)}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-[11px]">
                      {s.blockedBy.length > 0 ? <span className="text-red-600 dark:text-red-400">lock held by {s.blockedBy.join(', ')}</span> : s.waitEvent ? <span className="text-muted-foreground">{s.waitEventType}: {s.waitEvent}</span> : ''}
                    </td>
                    <td className="max-w-48 truncate whitespace-nowrap px-2 py-1 text-[11px] text-muted-foreground" title={`${s.user ?? ''} · ${s.application ?? ''} · ${s.clientAddr ?? 'local'}`}>
                      {s.user ?? '?'} · {s.application || '–'}
                    </td>
                    <td className="max-w-0 truncate px-2 py-1 font-mono text-[11px]" title={oneLine(s.query)}>
                      {oneLine(s.query) || <span className="text-muted-foreground">–</span>}
                    </td>
                    <td className="whitespace-nowrap px-1 py-0.5" onClick={(e) => e.stopPropagation()}>
                      {!s.isSelf && (
                        <>
                          <Button size="sm" variant="ghost" className="h-6 px-1.5" disabled={s.state !== 'active'} onClick={() => onSignal(s, 'cancel')} title="Cancel the running query (pg_cancel_backend)">
                            Cancel
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-red-600 hover:text-red-700 dark:text-red-400" onClick={() => onSignal(s, 'terminate')} title="Close this connection (pg_terminate_backend)">
                            Kill
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b bg-muted/30">
                      <td />
                      <td colSpan={8} className="px-2 py-2">
                        <div className="mb-1.5 flex flex-wrap gap-x-4 text-[11px] text-muted-foreground">
                          <span>database {s.database ?? '–'}</span>
                          <span>client {s.clientAddr ?? 'local socket'}</span>
                          <span>state {s.state ?? '–'} for {formatDuration(s.stateMs)}</span>
                          {s.queryStartMs !== null && <span>started {new Date(s.queryStartMs).toLocaleTimeString()}</span>}
                        </div>
                        <pre className="max-h-64 overflow-auto rounded border bg-background p-2 font-mono text-[11px] whitespace-pre-wrap">{s.query || '(no query)'}</pre>
                        <div className="mt-1.5 flex gap-1">
                          <Button size="sm" variant="outline" className="h-6" onClick={() => void copyText(s.query, 'Copied query')}>
                            <Copy /> Copy query
                          </Button>
                          <Button size="sm" variant="outline" className="h-6" onClick={() => actions.newQueryTab(s.query)}>
                            <SquarePen /> Open in query tab
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
