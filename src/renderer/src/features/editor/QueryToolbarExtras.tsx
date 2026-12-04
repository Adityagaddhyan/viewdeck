/**
 * Query tab toolbar extras:
 * - SchemaPicker: the tab's default schema. Unqualified names resolve there first
 *   (search_path), so `select * from agencies` works without `treasury.`; autocomplete
 *   follows it too. Saved with the tab.
 * - FormatMenu: Format (⇧⌥F) and Minify, for the selection or the whole editor.
 */
import { useMemo, useState, useSyncExternalStore } from 'react'
import { AlignLeft, Check, ChevronDown, Layers } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@renderer/components/ui/dropdown-menu'
import { schemaCache } from './schemaCache'

const subscribe = (fn: () => void): (() => void) => schemaCache.subscribe(fn)
const getIndex = (): typeof schemaCache.index => schemaCache.index

/** Default-schema dropdown. `value` undefined = the connection's own search_path. */
export function SchemaPicker({ value, onChange }: { value: string | undefined; onChange: (schema: string | undefined) => void }) {
  const index = useSyncExternalStore(subscribe, getIndex)
  const [query, setQuery] = useState('')
  const schemas = useMemo(() => {
    const all = [...(index?.schemas ?? [])].sort((a, b) => a.localeCompare(b))
    const q = query.trim().toLowerCase()
    return q ? all.filter((s) => s.toLowerCase().includes(q)) : all
  }, [index, query])
  const fallback = index?.searchPath[0] ?? 'public'
  return (
    <DropdownMenu onOpenChange={(open) => !open && setQuery('')}>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" title="Default schema for this tab: unqualified table names resolve here first" data-testid="schema-picker">
          <Layers /> <span className={value ? '' : 'text-muted-foreground'}>{value ?? `${fallback} (default)`}</span> <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64 p-0">
        <div className="border-b p-1.5">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()} // keep Radix typeahead from eating letters
            placeholder="Filter schemas…"
            aria-label="Filter schemas"
            className="h-6 w-full rounded border bg-background px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {!query && (
            <>
              <DropdownMenuItem onSelect={() => onChange(undefined)}>
                <Check className={value ? 'invisible' : ''} /> Connection default <span className="ml-auto pl-3 text-[10px] text-muted-foreground">{fallback}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {schemas.map((s) => (
            <DropdownMenuItem key={s} onSelect={() => onChange(s)}>
              <Check className={s === value ? '' : 'invisible'} /> <span className="truncate">{s}</span>
            </DropdownMenuItem>
          ))}
          {schemas.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">{index ? 'No matching schema' : 'Loading schemas…'}</div>}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Format / Minify for the selection, else the whole editor. */
export function FormatMenu({ onFormat, onMinify }: { onFormat: () => void; onMinify: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" title="Format or minify the SQL (selection, or everything)">
          <AlignLeft /> Format <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      {/* Don't hand focus back to the button: the edit put it in the editor, so ⌘Z / typing just work. */}
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem onSelect={onFormat}>
          Format SQL <span className="ml-auto pl-4 text-[10px] text-muted-foreground">⇧⌥F</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onMinify}>Minify (one line)</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
