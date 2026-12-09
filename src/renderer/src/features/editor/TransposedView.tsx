/**
 * Transposed ("record") view of a query result: one line per column (sticky
 * first column with name + type) and one column per result row, headed 1, 2, …
 * Made for wide results where the grid wraps every cell. Cells stay on one
 * line (ellipsis, full value in the tooltip); double-click opens ValueViewer.
 * Only the first TRANSPOSE_MAX_ROWS rows are rendered (see resultViews.ts).
 */
import { useMemo, useState } from 'react'
import type { CellValue, QueryField } from '@shared/types/driver'
import { cn } from '@renderer/lib/utils'
import { displayCell } from '../grid/gridColumns'
import { ValueViewer, type ViewerTarget } from '../grid/ValueViewer'
import { moreRowsNote, transposeRows } from './resultViews'

/** Full value for the tooltip (the cell itself shows one truncated line). */
const tooltip = (v: CellValue, title: string | undefined): string | undefined => {
  if (v === null) return undefined
  const raw = String(v)
  // displayCell's title is the (capped) text itself, or a timestamp description worth keeping.
  return title && title !== raw && !title.endsWith('…') ? `${raw}\n${title}` : raw
}

/** Renders `rows` (already filtered by the result filter) transposed. */
export function TransposedView({ fields, rows, emptyText }: { fields: QueryField[]; rows: CellValue[][]; emptyText: string }) {
  const model = useMemo(() => transposeRows(fields, rows), [fields, rows])
  const [viewer, setViewer] = useState<ViewerTarget | null>(null)
  const [cursor, setCursor] = useState<{ line: number; row: number } | null>(null)
  const note = moreRowsNote(model.hiddenRows, 'switch to Grid or JSON to see them all')
  const rowNumbers = Array.from({ length: model.shownRows }, (_, i) => i + 1)

  return (
    <div data-testid="transposed-view" className="relative h-full overflow-auto font-mono text-[12px]">
      <table className="border-separate border-spacing-0">
        <thead>
          <tr className="font-sans text-[11px]">
            <th className="sticky left-0 top-0 z-30 h-7 min-w-[140px] max-w-[260px] border-b border-r bg-card px-1.5 text-left font-medium text-muted-foreground">Column</th>
            {rowNumbers.map((n) => (
              <th key={n} className="sticky top-0 z-20 h-7 min-w-[80px] border-b border-r bg-card px-1.5 text-left font-normal tabular-nums text-muted-foreground">
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.lines.map((line, li) => (
            <tr key={line.fieldIndex} className={cn(li % 2 === 1 && 'bg-black/[0.02] dark:bg-white/[0.02]')}>
              <th data-testid="transposed-field" data-field={line.name} className="sticky left-0 z-10 h-7 min-w-[140px] max-w-[260px] border-b border-r border-border/50 bg-card px-1.5 text-left font-sans font-normal" title={`${line.name} (${line.dataType})`}>
                <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                  <span className="truncate font-medium text-foreground">{line.name}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{line.dataType}</span>
                </div>
              </th>
              {line.cells.map((v, ri) => {
                const { text, muted, title } = displayCell(v, fields[line.fieldIndex], undefined)
                const isCursor = cursor?.line === li && cursor.row === ri
                return (
                  <td
                    key={ri}
                    data-tcell={`${line.fieldIndex}:${ri}`}
                    className={cn('h-7 max-w-[260px] cursor-default border-b border-r border-border/50 px-1.5', muted && 'italic text-muted-foreground/60', isCursor && 'outline outline-1 -outline-offset-1 outline-sky-400')}
                    title={tooltip(v, title)}
                    onClick={() => setCursor({ line: li, row: ri })}
                    onDoubleClick={() => setViewer({ column: line.name, dataType: line.dataType, value: v })}
                  >
                    <div className="truncate whitespace-nowrap">{text}</div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {model.shownRows === 0 && <div className="p-6 text-center font-sans text-muted-foreground">{emptyText}</div>}
      {note && <div className="sticky left-0 px-2 py-1.5 font-sans text-[11px] text-muted-foreground">{note}</div>}
      <ValueViewer target={viewer} onClose={() => setViewer(null)} />
    </div>
  )
}
