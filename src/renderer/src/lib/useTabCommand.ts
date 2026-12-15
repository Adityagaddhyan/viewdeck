/**
 * Runs `handle` when a tab command (menu item or shortcut: run, refresh, cancel…)
 * arrives while this tab is active. Each command is handled once (`n` is unique).
 */
import { useEffect, useRef } from 'react'
import { useAppState, type TabCommandId } from './store'

export function useTabCommand(active: boolean, handle: (id: TabCommandId) => void): void {
  const tabCommand = useAppState((s) => s.tabCommand)
  const seen = useRef(tabCommand?.n)
  const handler = useRef(handle)
  handler.current = handle
  useEffect(() => {
    if (!active || !tabCommand || tabCommand.n === seen.current) return
    seen.current = tabCommand.n
    handler.current(tabCommand.id)
  }, [tabCommand, active])
}
