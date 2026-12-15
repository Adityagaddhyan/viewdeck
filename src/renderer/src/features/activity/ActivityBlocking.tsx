/**
 * Blocking view: lock chains as a tree. Each root is the session holding things up
 * (often "idle in transaction"), with everything waiting on it indented below.
 * Killing the root usually unblocks the whole chain.
 */
import type { ActivitySession, BackendSignal } from '@shared/types/activity'
import { Button } from '@renderer/components/ui/button'
import { Badge } from '@renderer/components/ui/primitives'
import { formatDuration, oneLine, type ChainRow } from './activityModel'

export function ActivityBlocking({ rows, onSignal }: { rows: ChainRow[]; onSignal: (s: ActivitySession, kind: BackendSignal) => void }) {
  if (rows.length === 0) {
    return <div className="p-8 text-center text-xs text-muted-foreground">No session is waiting on a lock right now.</div>
  }
  return (
    <div className="h-full overflow-auto p-2" data-testid="activity-blocking">
      <p className="mb-2 text-[11px] text-muted-foreground">
        Sessions at the left edge are holding locks others wait for. Ending the top one usually frees everything under it.
      </p>
      <ul className="space-y-1">
        {rows.map(({ session: s, depth, waiting }) => (
          <li key={`${s.pid}-${depth}`} className="flex items-start gap-2 rounded border bg-card px-2 py-1.5 text-[12px]" style={{ marginLeft: depth * 24 }}>
            <span className="font-mono tabular-nums">{s.pid}</span>
            {depth === 0 ? <Badge tone="red">blocking {waiting}</Badge> : <Badge tone="amber">waiting</Badge>}
            <span className="whitespace-nowrap text-[11px] text-muted-foreground">
              {s.state ?? '–'} · tx {formatDuration(s.xactMs)} · {s.user ?? '?'} · {s.application || '–'}
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={oneLine(s.query)}>
              {oneLine(s.query)}
            </span>
            {!s.isSelf && (
              <span className="flex shrink-0 gap-1">
                {s.state === 'active' && (
                  <Button size="sm" variant="ghost" className="h-6 px-1.5" onClick={() => onSignal(s, 'cancel')}>
                    Cancel
                  </Button>
                )}
                <Button size="sm" variant={depth === 0 ? 'destructive' : 'ghost'} className="h-6 px-1.5" onClick={() => onSignal(s, 'terminate')}>
                  Kill
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
