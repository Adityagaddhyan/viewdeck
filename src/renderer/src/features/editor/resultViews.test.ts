import { describe, expect, it } from 'vitest'
import type { CellValue, QueryField } from '@shared/types/driver'
import { moreRowsNote, rowsToJsonText, transposeRows } from './resultViews'

const fields: QueryField[] = [
  { name: 'id', dataType: 'int4' },
  { name: 'status', dataType: 'text' },
  { name: 'meta', dataType: 'jsonb' }
]
const rows: CellValue[][] = [
  [1, 'new', '{"k": 1}'],
  [2, null, null],
  [3, 'shipped', 'not json']
]

describe('transposeRows', () => {
  it('makes one line per field with a cell per row', () => {
    const m = transposeRows(fields, rows)
    expect(m.lines.map((l) => [l.name, l.dataType, l.fieldIndex])).toEqual([
      ['id', 'int4', 0],
      ['status', 'text', 1],
      ['meta', 'jsonb', 2]
    ])
    expect(m.lines[0]!.cells).toEqual([1, 2, 3])
    expect(m.lines[1]!.cells).toEqual(['new', null, 'shipped'])
    expect(m.shownRows).toBe(3)
    expect(m.hiddenRows).toBe(0)
  })

  it('caps the rows shown as columns', () => {
    const many = Array.from({ length: 250 }, (_, i) => [i, 'x', null] as CellValue[])
    const m = transposeRows(fields, many, 200)
    expect(m.shownRows).toBe(200)
    expect(m.hiddenRows).toBe(50)
    expect(m.lines[0]!.cells).toHaveLength(200)
    expect(m.lines[0]!.cells[199]).toBe(199)
  })

  it('fills ragged rows with NULL and handles no rows', () => {
    expect(transposeRows(fields, [[1]]).lines[2]!.cells).toEqual([null])
    const empty = transposeRows(fields, [])
    expect(empty.lines).toHaveLength(3)
    expect(empty.lines[0]!.cells).toEqual([])
    expect(empty.shownRows).toBe(0)
  })
})

describe('rowsToJsonText', () => {
  it('is always an array, with json columns embedded as real JSON', () => {
    const { text, shownRows, hiddenRows } = rowsToJsonText(fields, rows.slice(0, 1))
    expect(JSON.parse(text)).toEqual([{ id: 1, status: 'new', meta: { k: 1 } }])
    expect(text).toContain('\n  {\n    "id": 1,')
    expect([shownRows, hiddenRows]).toEqual([1, 0])
  })

  it('keeps NULL and unparseable json text as-is', () => {
    expect(JSON.parse(rowsToJsonText(fields, rows).text)).toEqual([
      { id: 1, status: 'new', meta: { k: 1 } },
      { id: 2, status: null, meta: null },
      { id: 3, status: 'shipped', meta: 'not json' }
    ])
  })

  it('caps the rendered rows', () => {
    const r = rowsToJsonText(fields, rows, 2)
    expect(JSON.parse(r.text)).toHaveLength(2)
    expect([r.shownRows, r.hiddenRows]).toEqual([2, 1])
    expect(rowsToJsonText(fields, []).text).toBe('[]')
  })
})

describe('moreRowsNote', () => {
  it('is null when nothing is hidden, else counts the rest', () => {
    expect(moreRowsNote(0, 'x')).toBeNull()
    expect(moreRowsNote(1, 'see Grid')).toBe('+1 more row: see Grid')
    expect(moreRowsNote(1234, 'see Grid')).toBe('+1,234 more rows: see Grid')
  })
})
