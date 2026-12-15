/**
 * The keyboard shortcut list shown in the cheat sheet (Cmd/Ctrl+?, Help menu, ⌘K).
 * Pure data, so it can be unit-tested for duplicates and kept in step with AGENTS.md.
 * `keys` uses Mac glyphs; `displayKeys()` turns them into Ctrl+… elsewhere.
 * Bindings live where the keys are handled: `useGlobalShortcuts` (app-wide),
 * `SqlEditor` (Monaco actions), `TableTab` / `QueryTab` (active tab only), `DataGrid`.
 */

/** One shortcut row. */
export interface Shortcut {
  keys: string
  action: string
}

/** Shortcut groups, in display order. */
export const SHORTCUT_GROUPS: Array<{ title: string; items: Shortcut[] }> = [
  {
    title: 'General',
    items: [
      { keys: '⌘K', action: 'Command palette: tables, queries, connections, actions' },
      { keys: '⌘P', action: 'Command palette (quick open)' },
      { keys: '⌘B', action: 'Show / hide the schema sidebar' },
      { keys: '⇧⌘A', action: 'Activity monitor: running queries, locks, index & table health' },
      { keys: '⌘,', action: 'Settings' },
      { keys: '⌘?', action: 'Keyboard shortcuts' }
    ]
  },
  {
    title: 'Tabs',
    items: [
      { keys: '⌘N', action: 'New query tab (⌘T also works)' },
      { keys: '⌘W', action: 'Close tab' },
      { keys: '⇧⌘T', action: 'Reopen closed tab' },
      { keys: '⌘1 … ⌘8', action: 'Go to tab 1–8' },
      { keys: '⌘9', action: 'Go to last tab' },
      { keys: '⇧⌘] / ⇧⌘[', action: 'Next / previous tab' },
      { keys: '⌃Tab / ⌃⇧Tab', action: 'Next / previous tab' }
    ]
  },
  {
    title: 'Query editor',
    items: [
      { keys: '⌘↵', action: 'Run the statement at the cursor, or the selection' },
      { keys: '⇧⌘↵', action: 'Run all statements' },
      { keys: '⌘.', action: 'Cancel the running query' },
      { keys: '⌘R', action: 'Re-run the last query' },
      { keys: '⌘E / ⇧⌘E', action: 'Explain / Explain analyze (rolled back)' },
      { keys: '⌘/', action: 'Comment / uncomment lines' },
      { keys: '⇧⌥F', action: 'Format SQL' },
      { keys: '⌘F', action: 'Find in the editor, or in results when they have focus' },
      { keys: '⌥⌘F', action: 'Find and replace in the editor' }
    ]
  },
  {
    title: 'Tables and results',
    items: [
      { keys: '⌘F', action: 'Filter rows (table) / find in results (query)' },
      { keys: '⌘R', action: 'Reload the table' },
      { keys: '⌘S', action: 'Review staged changes as SQL' },
      { keys: '↵ / Esc', action: 'Edit cell / cancel edit' },
      { keys: 'Space', action: 'Inspect the cell value (JSON tree)' },
      { keys: '⌘C', action: 'Copy cell, or selected rows as TSV' },
      { keys: '⌘A', action: 'Select all rows' },
      { keys: '⌫', action: 'Stage deletes for the selected rows' },
      { keys: 'Drag a column edge', action: 'Resize the column (double-click resets it)' },
      { keys: 'Drag the divider', action: 'Resize editor and results (double-click resets it)' }
    ]
  }
]

const IS_MAC = typeof navigator === 'undefined' || navigator.platform.toLowerCase().includes('mac')

/** Mac glyphs → `Ctrl+Shift+…` style on Windows / Linux. */
export function displayKeys(keys: string, mac = IS_MAC): string {
  if (mac) return keys
  return keys
    .replace(/⇧⌘/g, 'Ctrl+Shift+')
    .replace(/⌥⌘/g, 'Ctrl+Alt+')
    .replace(/⇧⌥/g, 'Shift+Alt+')
    .replace(/⌘/g, 'Ctrl+')
    .replace(/⌃⇧/g, 'Ctrl+Shift+')
    .replace(/⌃/g, 'Ctrl+')
    .replace(/↵/g, 'Enter')
    .replace(/⌫/g, 'Delete')
}
