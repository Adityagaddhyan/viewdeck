import { describe, expect, it } from 'vitest'
import { formatSql, minifySql } from './sqlFormat'

describe('formatSql', () => {
  it('pretty-prints Postgres SQL with upper-case keywords', () => {
    const r = formatSql("select id, name from treasury.agencies where name ilike '%partner%' limit 10")
    expect(r).toEqual({ ok: true, text: "SELECT\n  id,\n  name\nFROM\n  treasury.agencies\nWHERE\n  name ILIKE '%partner%'\nLIMIT\n  10" })
  })
  it('keeps string literals, casts, json operators and dollar quotes intact', () => {
    const r = formatSql("select meta->>'k', x::int, $$a;b$$ from t where s = 'Select From'")
    expect(r.ok).toBe(true)
    if (r.ok) {
      for (const part of ["meta ->> 'k'", 'x::int', '$$a;b$$', "'Select From'"]) expect(r.text).toContain(part)
    }
  })
  it('separates several statements and keeps a trailing newline', () => {
    const r = formatSql('select 1; select 2;\n')
    expect(r).toEqual({ ok: true, text: 'SELECT\n  1;\n\nSELECT\n  2;\n' })
  })
  it('reports unparseable SQL instead of throwing', () => {
    const r = formatSql("select 'unterminated")
    expect(r.ok).toBe(false)
  })
  it('leaves blank input alone', () => {
    expect(formatSql('  \n')).toEqual({ ok: true, text: '  \n' })
  })
})

describe('minifySql', () => {
  it('puts a formatted query on one line', () => {
    expect(minifySql('SELECT\n  id,\n  name\nFROM\n  t\nWHERE\n  a = 1\n  AND b IN (1, 2)')).toBe('SELECT id,name FROM t WHERE a=1 AND b IN(1,2)')
  })
  it('drops line and nested block comments', () => {
    expect(minifySql('select 1 -- one\n, 2 /* two /* nested */ still */ from t')).toBe('select 1,2 from t')
  })
  it('keeps literals and quoted identifiers byte for byte', () => {
    const sql = `select 'a  --  b',"My  Col",E'it\\'s  here',$fn$ x  y $fn$,'it''s' from t`
    expect(minifySql(sql)).toBe(sql)
  })
  it('keeps casts, json operators and statement separators readable', () => {
    expect(minifySql("select x :: int,\n meta ->> 'k' from t;\n\nselect 2")).toBe("select x::int,meta ->>'k' from t; select 2")
  })
  it('keeps a space between words and numbers', () => {
    expect(minifySql('select\n\n1   as   a')).toBe('select 1 as a')
  })
})
