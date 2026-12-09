/**
 * Pure models for the alternative query-result views (QueryResults' view
 * switcher): **Transposed** (one line per column, one column per result row)
 * and **JSON** (rows as an array of objects). Both cap what they render so a
 * huge result can't freeze the renderer; the caller shows "+N more rows".
 */
import type { CellValue, QueryField } from '@shared/types/driver'
import { rowObjects } from '../grid/copyFormats'

/** How a query result is displayed. `grid` is the default. */
export type ResultViewMode = 'grid' | 'transposed' | 'json'

/** The modes in switcher order, with their labels. */
export const RESULT_VIEW_MODES: ReadonlyArray<{ mode: ResultViewMode; label: string }> = [
  { mode: 'grid', label: 'Grid' },
  { mode: 'transposed', label: 'Transposed' },
  { mode: 'json', label: 'JSON' }
]

/** Result rows rendered as columns in the transposed view (each one is a DOM column per field). */
export const TRANSPOSE_MAX_ROWS = 200
/** Result rows rendered as text in the JSON view (Copy still copies every row). */
export const JSON_MAX_ROWS = 1000

/** One line of the transposed view: a result column and its value in each shown row. */
export interface TransposedLine {
  /** Index of the column in `fields` / row values. */
  fieldIndex: number
  name: string
  dataType: string
  /** Value per shown result row, in row order. */
  cells: CellValue[]
}

/** Column-major model of a result for the transposed view. */
export interface TransposedModel {
  lines: TransposedLine[]
  /** Result rows shown as columns (≤ the cap). */
  shownRows: number
  /** Rows left out by the cap. */
  hiddenRows: number
}

/**
 * Turns row-major rows into one line per field, keeping only the first `max`
 * rows. Missing trailing values (ragged rows) become NULL.
 */
export function transposeRows(fields: QueryField[], rows: CellValue[][], max = TRANSPOSE_MAX_ROWS): TransposedModel {
  const shown = rows.slice(0, Math.max(0, max))
  return {
    lines: fields.map((f, fi) => ({ fieldIndex: fi, name: f.name, dataType: f.dataType, cells: shown.map((r) => r[fi] ?? null) })),
    shownRows: shown.length,
    hiddenRows: rows.length - shown.length
  }
}

/**
 * Rows as a pretty-printed JSON array of `{ column: value }` objects (always an
 * array, even for one row), with json/jsonb cells embedded as real JSON like
 * "Copy as JSON". Pass `max` to render only the first rows.
 */
export function rowsToJsonText(fields: QueryField[], rows: CellValue[][], max = Infinity): { text: string; shownRows: number; hiddenRows: number } {
  const shown = rows.length > max ? rows.slice(0, Math.max(0, max)) : rows
  return { text: JSON.stringify(rowObjects(fields, shown), null, 2), shownRows: shown.length, hiddenRows: rows.length - shown.length }
}

/** The "+N more rows: <hint>" note for a capped view, or null when nothing was left out. */
export function moreRowsNote(hiddenRows: number, hint: string): string | null {
  if (hiddenRows <= 0) return null
  return `+${hiddenRows.toLocaleString('en-US')} more ${hiddenRows === 1 ? 'row' : 'rows'}: ${hint}`
}
