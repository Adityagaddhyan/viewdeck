/**
 * App-wide keyboard shortcuts (the industry-standard set: ⌘N, ⌘1…9, ⇧⌘T, ⇧⌘[ ], ⌘B, ⇧⌘A activity monitor,
 * ⌘P, ⌘R, ⇧⌘↵, ⌘., ⌘?). Matched on `KeyboardEvent.code` where Shift changes `key`
 * (`[` → `{`, `/` → `?`), so they work on every keyboard layout.
 *
 * Keys Monaco binds itself (⇧⌘↵ inserts a line, ⌘. opens quick fix) never reach the
 * window while the editor has focus; `SqlEditor` adds actions for those that
 * dispatch the same tab commands.
 */
import { useEffect, useRef } from 'react'
import { actions, getState, type TabCommandId } from './store'

interface Binding {
  code: string
  shift?: boolean
  /** Only in the workspace (a session is open). */
  workspace?: boolean
  run: () => void
}

const tab = (id: TabCommandId) => () => actions.dispatchTabCommand(id)

const BINDINGS: Binding[] = [
  { code: 'KeyN', workspace: true, run: () => actions.newQueryTab() },
  { code: 'KeyT', workspace: true, run: () => actions.newQueryTab() },
  { code: 'KeyT', shift: true, workspace: true, run: () => actions.reopenClosedTab() },
  { code: 'BracketRight', shift: true, workspace: true, run: () => actions.cycleTab(1) },
  { code: 'BracketLeft', shift: true, workspace: true, run: () => actions.cycleTab(-1) },
  { code: 'KeyB', workspace: true, run: () => actions.toggleSidebar() },
  { code: 'KeyA', shift: true, workspace: true, run: () => actions.openActivity() },
  { code: 'KeyP', run: () => actions.setPalette(!getState().paletteOpen) },
  { code: 'KeyR', workspace: true, run: tab('refresh') },
  { code: 'Enter', shift: true, workspace: true, run: tab('runAll') },
  { code: 'Period', workspace: true, run: tab('cancelQuery') },
  { code: 'Slash', shift: true, run: () => actions.setShortcutsOpen(!getState().shortcutsOpen) },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n): Binding => ({ code: `Digit${n}`, workspace: true, run: () => actions.activateTabAt(n) }))
]

/** Installs the global shortcut listener once (App). */
export function useGlobalShortcuts(): void {
  const isMac = useRef(navigator.platform.toLowerCase().includes('mac')).current
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (!mod || e.altKey || e.defaultPrevented) return
      const b = BINDINGS.find((x) => x.code === e.code && !!x.shift === e.shiftKey)
      if (!b || (b.workspace && getState().screen.name !== 'workspace')) return
      e.preventDefault()
      b.run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isMac])
}
