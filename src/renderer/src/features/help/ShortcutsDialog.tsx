/**
 * Keyboard shortcuts cheat sheet: Cmd/Ctrl+? (Shift+/), Help → Keyboard Shortcuts, or ⌘K.
 * Renders `SHORTCUT_GROUPS` (lib/shortcuts.ts) with platform-appropriate key names.
 */
import { Dialog, DialogContent } from '@renderer/components/ui/dialog'
import { actions, useAppState } from '@renderer/lib/store'
import { displayKeys, SHORTCUT_GROUPS } from '@renderer/lib/shortcuts'

export function ShortcutsDialog() {
  const open = useAppState((s) => s.shortcutsOpen)
  if (!open) return null
  return (
    <Dialog open onOpenChange={(o) => !o && actions.setShortcutsOpen(false)}>
      <DialogContent title="Keyboard shortcuts" description="Press ⌘? any time to see this list." className="max-w-3xl">
        <div className="grid max-h-[70vh] grid-cols-2 gap-x-8 gap-y-4 overflow-auto pr-1">
          {SHORTCUT_GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{g.title}</h3>
              <ul className="space-y-1">
                {g.items.map((s) => (
                  <li key={s.keys + s.action} className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="text-foreground/90">{s.action}</span>
                    <kbd className="shrink-0 rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{displayKeys(s.keys)}</kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
