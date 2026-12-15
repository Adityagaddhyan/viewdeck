import { describe, expect, it } from 'vitest'
import { displayKeys, SHORTCUT_GROUPS } from './shortcuts'
import { actions, getState, setState } from './store'

describe('shortcut list', () => {
  it('has no duplicate key + action rows', () => {
    const rows = SHORTCUT_GROUPS.flatMap((g) => g.items.map((s) => `${s.keys}|${s.action}`))
    expect(new Set(rows).size).toBe(rows.length)
  })
  it('lists the industry-standard tab and query shortcuts', () => {
    const keys = SHORTCUT_GROUPS.flatMap((g) => g.items.map((s) => s.keys))
    for (const k of ['⌘N', '⌘W', '⇧⌘T', '⌘9', '⇧⌘↵', '⌘.', '⌘R', '⌘B', '⌘P', '⌘?']) expect(keys).toContain(k)
  })
  it('shows Ctrl-style names off macOS', () => {
    expect(displayKeys('⇧⌘T', false)).toBe('Ctrl+Shift+T')
    expect(displayKeys('⌘↵', false)).toBe('Ctrl+Enter')
    expect(displayKeys('⇧⌥F', false)).toBe('Shift+Alt+F')
    expect(displayKeys('⌃⇧Tab', false)).toBe('Ctrl+Shift+Tab')
    expect(displayKeys('⇧⌘T', true)).toBe('⇧⌘T')
  })
})

describe('tab shortcuts in the store', () => {
  const reset = (): void => {
    actions.endSession() // also clears the closed-tab memory
    setState({ screen: { name: 'workspace' } })
  }

  it('⌘1…8 select a tab by position and ⌘9 the last one', () => {
    reset()
    for (let i = 0; i < 4; i++) actions.newQueryTab(`select ${i}`)
    const ids = getState().tabs.map((t) => t.id)
    actions.activateTabAt(2)
    expect(getState().activeTabId).toBe(ids[1])
    actions.activateTabAt(9)
    expect(getState().activeTabId).toBe(ids[3])
    actions.activateTabAt(7) // no 7th tab: nothing changes
    expect(getState().activeTabId).toBe(ids[3])
  })

  it('⇧⌘T reopens closed tabs newest first, with their SQL', () => {
    reset()
    actions.newQueryTab('select 1')
    actions.newQueryTab('select 2')
    const [a, b] = getState().tabs
    actions.closeTab(a!.id)
    actions.closeTab(b!.id)
    expect(getState().tabs).toHaveLength(0)
    actions.reopenClosedTab()
    expect(getState().tabs.map((t) => (t.kind === 'query' ? t.sql : ''))).toEqual(['select 2'])
    actions.reopenClosedTab()
    expect(getState().activeTabId).toBe(a!.id)
    actions.reopenClosedTab() // nothing left: no-op
    expect(getState().tabs).toHaveLength(2)
  })

  it('"close others" tabs can be reopened too, and ending the session forgets them', () => {
    reset()
    actions.newQueryTab('keep')
    actions.newQueryTab('gone')
    actions.closeOtherTabs(getState().tabs[0]!.id)
    actions.reopenClosedTab()
    expect(getState().tabs).toHaveLength(2)
    actions.closeTab(getState().tabs[1]!.id)
    actions.endSession()
    actions.reopenClosedTab()
    expect(getState().tabs).toHaveLength(0)
  })
})
