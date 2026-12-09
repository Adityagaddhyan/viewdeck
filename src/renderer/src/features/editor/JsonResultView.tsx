/**
 * JSON view of a query result: the (filtered) rows as a pretty-printed array of
 * `{ column: value }` objects, json/jsonb cells embedded as real JSON. Read-only
 * and selectable. Only the first JSON_MAX_ROWS rows are rendered; Copy copies
 * every row through copyText (main-process clipboard).
 */
import { useMemo } from 'react'
import { Copy } from 'lucide-react'
import type { CellValue, QueryField } from '@shared/types/driver'
import { Button } from '@renderer/components/ui/button'
import { copyText } from '@renderer/lib/clipboard'
import { JSON_MAX_ROWS, moreRowsNote, rowsToJsonText } from './resultViews'

/** Renders `rows` (already filtered by the result filter) as JSON text. */
export function JsonResultView({ fields, rows }: { fields: QueryField[]; rows: CellValue[][] }) {
  const shown = useMemo(() => rowsToJsonText(fields, rows, JSON_MAX_ROWS), [fields, rows])
  const note = moreRowsNote(shown.hiddenRows, `showing the first ${JSON_MAX_ROWS.toLocaleString('en-US')}; Copy copies all`)
  const copyAll = (): void => {
    const all = shown.hiddenRows > 0 ? rowsToJsonText(fields, rows).text : shown.text
    void copyText(all, `Copied ${rows.length.toLocaleString()} ${rows.length === 1 ? 'row' : 'rows'} as JSON`)
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b px-2 text-[11px] text-muted-foreground">
        <span>
          {rows.length.toLocaleString()} {rows.length === 1 ? 'row' : 'rows'}
        </span>
        {note && <span data-testid="json-more-rows">· {note}</span>}
        <Button size="sm" variant="ghost" className="ml-auto h-6" onClick={copyAll}>
          <Copy /> Copy JSON
        </Button>
      </div>
      <pre data-testid="json-view" tabIndex={0} className="min-h-0 flex-1 select-text overflow-auto whitespace-pre p-2 font-mono text-[12px] leading-[1.45] text-foreground outline-none">
        {shown.text}
      </pre>
    </div>
  )
}
