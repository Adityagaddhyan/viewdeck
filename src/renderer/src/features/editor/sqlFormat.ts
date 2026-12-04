/**
 * Format and minify SQL for the editor (toolbar Format menu, ⇧⌥F, right-click Format).
 * Pure, unit-tested.
 *
 * - `formatSql` uses sql-formatter's PostgreSQL dialect (keywords upper-cased, 2-space
 *   indent). It never throws: unparseable SQL comes back as `{ ok: false }` so the
 *   editor can say why and leave the text alone.
 * - `minifySql` is our own tokenizer, because it must never change meaning: string,
 *   quoted-identifier and dollar-quoted bodies are kept byte for byte, comments are
 *   dropped (a `--` comment would swallow the rest of a one-line query), and every
 *   other run of whitespace becomes one space (or none next to punctuation).
 */
import { format } from 'sql-formatter'

export type FormatResult = { ok: true; text: string } | { ok: false; error: string }

/** Pretty-prints SQL. Keeps a trailing newline if the input had one. */
export function formatSql(sql: string): FormatResult {
  if (sql.trim() === '') return { ok: true, text: sql }
  try {
    const text = format(sql, { language: 'postgresql', keywordCase: 'upper', tabWidth: 2, linesBetweenQueries: 1 })
    return { ok: true, text: /\n\s*$/.test(sql) ? `${text}\n` : text }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.split('\n')[0] ?? err.message : String(err) }
  }
}

/** Characters that need no space around them in minified SQL. */
const TIGHT = new Set(['(', ')', ',', ';', '=', '<', '>', '+', '*', '/', '%', '|', '!', '[', ']', ':'])

/** Puts SQL on one line: comments removed, whitespace collapsed, literals untouched. */
export function minifySql(sql: string): string {
  let out = ''
  let pendingSpace = false
  const emit = (chunk: string): void => {
    if (pendingSpace && out !== '') {
      const prev = out[out.length - 1] ?? ''
      const next = chunk[0] ?? ''
      // `::` casts and operators stay tight; keep a space between words, and after `;`.
      if (prev === ';' || (!TIGHT.has(prev) && !TIGHT.has(next))) out += ' '
    }
    pendingSpace = false
    out += chunk
  }
  let i = 0
  while (i < sql.length) {
    const c = sql[i] as string
    const rest = sql.slice(i)
    if (/\s/.test(c)) {
      pendingSpace = true
      i++
    } else if (rest.startsWith('--')) {
      const nl = sql.indexOf('\n', i)
      i = nl === -1 ? sql.length : nl
      pendingSpace = true
    } else if (rest.startsWith('/*')) {
      // Postgres block comments nest.
      let depth = 0
      let j = i
      while (j < sql.length) {
        if (sql.startsWith('/*', j)) {
          depth++
          j += 2
        } else if (sql.startsWith('*/', j)) {
          depth--
          j += 2
          if (depth === 0) break
        } else j++
      }
      i = j
      pendingSpace = true
    } else if (c === "'" || c === '"') {
      // E'…' strings use backslash escapes; '' / "" are doubled-quote escapes everywhere.
      const escaped = c === "'" && /[eE]$/.test(out) && !/[A-Za-z0-9_][eE]$/.test(out)
      let j = i + 1
      while (j < sql.length) {
        if (escaped && sql[j] === '\\') j += 2
        else if (sql[j] === c && sql[j + 1] === c) j += 2
        else if (sql[j] === c) break
        else j++
      }
      emit(sql.slice(i, j + 1))
      i = j + 1
    } else if (c === '$' && /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.test(rest)) {
      const tag = (/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest) as RegExpExecArray)[0]
      const end = sql.indexOf(tag, i + tag.length)
      const j = end === -1 ? sql.length : end + tag.length
      emit(sql.slice(i, j))
      i = j
    } else {
      let j = i + 1
      if (/[A-Za-z0-9_$.]/.test(c)) while (j < sql.length && /[A-Za-z0-9_$.]/.test(sql[j] as string)) j++
      emit(sql.slice(i, j))
      i = j
    }
  }
  return out
}
