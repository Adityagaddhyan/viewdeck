/**
 * Indexes & tables view: unused indexes (never scanned since stats were reset; dropping
 * them speeds up writes and frees space) and per-table health (dead rows, vacuum and
 * analyze age, sequential scans). Loaded on demand (`db:getDbHealth`); nothing here is
 * run automatically: DROP INDEX opens in a query tab for review.
 */
import { useEffect, useState } from 'react'
import { Copy, RefreshCw, SquarePen } from 'lucide-react'
import type { DbHealth } from '@shared/types/activity'
import type { AppError } from '@shared/types/result'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/primitives'
import { ErrorBanner } from '@renderer/components/ErrorBanner'
import { copyText } from '@renderer/lib/clipboard'
import { asAppError, call } from '@renderer/lib/ipc'
import { actions } from '@renderer/lib/store'
import { cn } from '@renderer/lib/utils'
import { relativeTime } from '../grid/valueFormat'
import { deadRatio, dropIndexSql, formatBytes, tableHints } from './activityModel'

const ago = (ms: number | null): string => (ms === null ? 'never' : relativeTime(new Date(ms)))

export function ActivityHealth({ sessionId, active }: { sessionId: string; active: boolean }) {
  const [health, setHealth] = useState<DbHealth | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<AppError | null>(null)
  const load = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      setHealth(await call('db:getDbHealth', { sessionId }))
    } catch (e) {
      setError(asAppError(e))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    if (active && !health && !loading) void load()
  }, [active]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="p-2"><ErrorBanner error={error} onRetry={() => void load()} /></div>
  if (!health) return <div className="flex items-center gap-2 p-4 text-xs text-muted-foreground"><Spinner /> Reading index and table statistics…</div>

  const wasted = health.unusedIndexes.reduce((n, i) => n + i.sizeBytes, 0)
  return (
    <div className="h-full overflow-auto p-2 text-[12px]" data-testid="activity-health">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-xs font-medium">Unused indexes</h3>
        <span className="text-[11px] text-muted-foreground">
          {health.unusedIndexes.length} never scanned since {health.statsResetMs ? new Date(health.statsResetMs).toLocaleDateString() : 'statistics began'} · {formatBytes(wasted)}
        </span>
        <Button size="sm" variant="ghost" className="ml-auto h-6" onClick={() => void load()} disabled={loading}>
          {loading ? <Spinner /> : <RefreshCw />} Refresh
        </Button>
      </div>
      {health.isReplica && (
        <p className="mb-2 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] text-sky-700 dark:text-sky-300">
          This is a read replica: usage counts only cover queries run here. Check the primary before dropping anything.
        </p>
      )}
      {health.unusedIndexes.length === 0 ? (
        <p className="mb-4 text-[11px] text-muted-foreground">Every non-unique index has been used.</p>
      ) : (
        <table className="mb-4 w-full border-collapse" data-testid="unused-indexes">
          <thead className="text-left text-[11px] text-muted-foreground">
            <tr className="border-b">
              <th className="px-2 py-1 font-normal">Index</th>
              <th className="px-2 py-1 font-normal">Table</th>
              <th className="px-2 py-1 text-right font-normal">Size</th>
              <th className="w-full px-2 py-1 font-normal">Definition</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {health.unusedIndexes.map((i) => (
              <tr key={`${i.schema}.${i.index}`} className="border-b border-border/50">
                <td className="whitespace-nowrap px-2 py-1 font-mono">{i.index}</td>
                <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">{i.schema}.{i.table}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono tabular-nums">{formatBytes(i.sizeBytes)}</td>
                <td className="max-w-0 truncate px-2 py-1 font-mono text-[11px] text-muted-foreground" title={i.definition}>{i.definition}</td>
                <td className="whitespace-nowrap px-1">
                  <Button size="icon" variant="ghost" className="size-6" title="Copy DROP INDEX" onClick={() => void copyText(dropIndexSql(i), 'Copied DROP INDEX')}>
                    <Copy />
                  </Button>
                  <Button size="icon" variant="ghost" className="size-6" title="Open DROP INDEX in a query tab (not run)" onClick={() => actions.newQueryTab(dropIndexSql(i))}>
                    <SquarePen />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 className="mb-2 text-xs font-medium">Table health</h3>
      <table className="w-full border-collapse" data-testid="table-health">
        <thead className="text-left text-[11px] text-muted-foreground">
          <tr className="border-b">
            <th className="px-2 py-1 font-normal">Table</th>
            <th className="px-2 py-1 text-right font-normal">Size</th>
            <th className="px-2 py-1 text-right font-normal">Rows</th>
            <th className="px-2 py-1 font-normal">Dead rows</th>
            <th className="px-2 py-1 font-normal">Vacuumed</th>
            <th className="px-2 py-1 font-normal">Analyzed</th>
            <th className="px-2 py-1 text-right font-normal">Seq / idx scans</th>
            <th className="w-full px-2 py-1 font-normal">Notes</th>
          </tr>
        </thead>
        <tbody>
          {health.tables.map((t) => {
            const ratio = deadRatio(t)
            const hints = tableHints(t)
            return (
              <tr key={`${t.schema}.${t.table}`} className={cn('border-b border-border/50', hints.length > 0 && 'bg-amber-500/5')}>
                <td className="whitespace-nowrap px-2 py-1">
                  <button className="font-mono hover:underline" onClick={() => actions.openTable(t.schema, t.table, { info: true })} title="Open the table with its info panel">
                    {t.schema}.{t.table}
                  </button>
                </td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono tabular-nums">{formatBytes(t.sizeBytes)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono tabular-nums">{t.liveRows.toLocaleString()}</td>
                <td className="whitespace-nowrap px-2 py-1">
                  <span className="inline-block h-1.5 w-16 overflow-hidden rounded bg-muted align-middle">
                    <span className={cn('block h-full', ratio >= 0.2 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                  </span>
                  <span className="ml-1.5 font-mono text-[11px] tabular-nums">{t.deadRows.toLocaleString()} ({(ratio * 100).toFixed(0)}%)</span>
                </td>
                <td className="whitespace-nowrap px-2 py-1 text-[11px] text-muted-foreground">{ago(t.lastVacuumMs)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-[11px] text-muted-foreground">{ago(t.lastAnalyzeMs)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-[11px] tabular-nums">{t.seqScans.toLocaleString()} / {t.idxScans.toLocaleString()}</td>
                <td className="px-2 py-1 text-[11px] text-amber-700 dark:text-amber-300">{hints.join(' · ')}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
