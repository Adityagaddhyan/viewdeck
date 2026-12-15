/**
 * Generic confirmation dialog for destructive or risky actions (delete a saved
 * connection, discard staged edits when switching, end a session on prod...). Use it
 * instead of window.confirm, which blocks Electron's renderer and can't be styled.
 * `typeToConfirm` makes the user type a word (e.g. the database name) first.
 */
import { useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/primitives'

export interface ConfirmRequest {
  title: string
  body: React.ReactNode
  confirmLabel: string
  destructive?: boolean
  /** The confirm button stays disabled until this exact text is typed. */
  typeToConfirm?: string
  onConfirm: () => void | Promise<void>
}

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest | null; onClose: () => void }) {
  if (!request) return null
  return <ConfirmBody key={request.title + (request.typeToConfirm ?? '')} request={request} onClose={onClose} />
}

function ConfirmBody({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const ready = !request.typeToConfirm || typed === request.typeToConfirm
  const confirm = (): void => {
    if (ready) void Promise.resolve(request.onConfirm()).finally(onClose)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={request.title}>
        <div className="text-xs text-muted-foreground">{request.body}</div>
        {request.typeToConfirm && (
          <div className="mt-3 space-y-1">
            <p className="text-[11px] text-muted-foreground">
              Type <b className="font-mono text-foreground">{request.typeToConfirm}</b> to confirm.
            </p>
            <Input autoFocus aria-label="Type to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && confirm()} />
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button autoFocus={!request.typeToConfirm} variant={request.destructive ? 'destructive' : 'default'} disabled={!ready} onClick={confirm}>
            {request.confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
