/**
 * Draggable divider between two panes. The visible line is 1px, but the grab area
 * is 10px (it overlaps both panes), with a grip and a highlight on hover, so it is
 * easy to find and hit. Double-click resets. While dragging, text selection is off
 * and the resize cursor shows everywhere (the pointer often leaves the handle).
 *
 * `axis="y"`: a horizontal divider between stacked panes (drag up/down).
 * `axis="x"`: a vertical divider between side-by-side panes (drag left/right).
 */
import { cn } from '@renderer/lib/utils'

export function ResizeHandle({ axis, onDrag, onReset, label }: { axis: 'x' | 'y'; onDrag: (clientPos: number) => void; onReset?: () => void; label: string }) {
  const start = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    e.preventDefault()
    const cursor = axis === 'y' ? 'row-resize' : 'col-resize'
    const prev = { cursor: document.body.style.cursor, select: document.body.style.userSelect }
    document.body.style.cursor = cursor
    document.body.style.userSelect = 'none'
    const move = (ev: PointerEvent): void => onDrag(axis === 'y' ? ev.clientY : ev.clientX)
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.style.cursor = prev.cursor
      document.body.style.userSelect = prev.select
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div className={cn('relative z-20 shrink-0 bg-border', axis === 'y' ? 'h-px w-full' : 'h-full w-px')}>
      <div
        role="separator"
        aria-orientation={axis === 'y' ? 'horizontal' : 'vertical'}
        aria-label={label}
        title={`${label}: drag to resize, double-click to reset`}
        onPointerDown={start}
        onDoubleClick={onReset}
        className={cn(
          'group absolute flex items-center justify-center',
          axis === 'y' ? 'inset-x-0 -top-[5px] h-[11px] cursor-row-resize' : 'inset-y-0 -left-[5px] w-[11px] cursor-col-resize'
        )}
      >
        <span className={cn('absolute bg-sky-500/0 transition-colors group-hover:bg-sky-500/60 group-active:bg-sky-500', axis === 'y' ? 'inset-x-0 top-[4px] h-[3px]' : 'inset-y-0 left-[4px] w-[3px]')} />
        <span className={cn('relative rounded-full bg-muted-foreground/40 group-hover:bg-sky-500', axis === 'y' ? 'h-1 w-8' : 'h-8 w-1')} />
      </div>
    </div>
  )
}
