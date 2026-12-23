import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { formatShortcut } from '../utils/platform'

export type ContextMenuEntry =
  | {
      kind: 'item'
      id: string
      label: string
      icon?: LucideIcon
      shortcut?: string
      disabled?: boolean
      danger?: boolean
      /** Optional colour dot (used by the floating-topic colour presets). */
      swatch?: string
      onSelect: () => void
    }
  | { kind: 'divider'; id: string }
  | { kind: 'heading'; id: string; label: string }

export interface ContextMenuState {
  x: number
  y: number
  kind: 'node' | 'canvas' | 'floating'
  uid?: string
}

export const MENU_MARGIN = 8

/** Keep a fixed-position menu fully inside the viewport, including on short windows. */
export function clampContextMenu(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = MENU_MARGIN
) {
  const maxLeft = Math.max(margin, viewportWidth - width - margin)
  const maxTop = Math.max(margin, viewportHeight - height - margin)
  return {
    left: Math.round(Math.max(margin, Math.min(x, maxLeft))),
    top: Math.round(Math.max(margin, Math.min(y, maxTop)))
  }
}

interface ContextMenuProps {
  x: number
  y: number
  entries: ContextMenuEntry[]
  label: string
  onClose: () => void
  /** Shortcut hints shown under the menu title. */
  hint?: string
}

export function ContextMenu({ x, y, entries, label, onClose, hint }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })

  // Measure after render, before paint, and clamp so the menu never overflows.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // offsetWidth/Height are layout sizes: unaffected by the entrance scale animation.
    const next = clampContextMenu(x, y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight)
    setPosition((previous) => (previous.left === next.left && previous.top === next.top ? previous : next))
  })

  useEffect(() => {
    setPosition({ left: x, top: y })
  }, [x, y])

  useEffect(() => {
    const inside = (target: EventTarget | null) => target instanceof Node && !!ref.current?.contains(target)
    const outside = (event: Event) => {
      if (!inside(event.target)) onClose()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    // Any wheel gesture dismisses the menu, even when the pointer is over it.
    const wheel = () => onClose()
    const blur = () => onClose()
    const resize = () => onClose()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('mousedown', outside, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('wheel', wheel, { capture: true, passive: true })
    window.addEventListener('blur', blur)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('mousedown', outside, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('wheel', wheel, true)
      window.removeEventListener('blur', blur)
      window.removeEventListener('resize', resize)
    }
  }, [onClose])

  return (
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      aria-label={label}
      data-context-menu={label}
      style={{ left: position.left, top: position.top }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {(label || hint) && (
        <div className="context-menu-head">
          <span>{label}</span>
          {hint && <em>{hint}</em>}
        </div>
      )}
      {entries.map((entry) => {
        if (entry.kind === 'divider') return <i key={entry.id} className="context-menu-sep" role="separator" />
        if (entry.kind === 'heading')
          return (
            <div key={entry.id} className="context-menu-title">
              {entry.label}
            </div>
          )
        const Icon = entry.icon
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-action={entry.id}
            className={(entry.danger ? 'danger ' : '') + 'context-menu-item'}
            disabled={entry.disabled}
            aria-disabled={entry.disabled || undefined}
            onClick={() => {
              if (entry.disabled) return
              onClose()
              entry.onSelect()
            }}
          >
            {entry.swatch ? (
              <i className="context-menu-swatch" style={{ background: entry.swatch }} aria-hidden />
            ) : Icon ? (
              <Icon size={16} aria-hidden />
            ) : (
              <i className="context-menu-bullet" aria-hidden />
            )}
            <span className="context-menu-label">{entry.label}</span>
            {entry.shortcut && <kbd>{formatShortcut(entry.shortcut)}</kbd>}
          </button>
        )
      })}
    </div>
  )
}
