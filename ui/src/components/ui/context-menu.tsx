import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface ContextMenuEntry {
  id?: string
  label?: string
  icon?: React.ReactNode
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  separator?: boolean
  onClick?: () => void
}

export interface ContextMenuState {
  x: number
  y: number
  title?: string
  items: ContextMenuEntry[]
}

interface Props {
  menu: ContextMenuState | null
  onClose: () => void
}

export function FloatingContextMenu({ menu, onClose }: Props) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 })

  useLayoutEffect(() => {
    if (!menu) return
    const el = ref.current
    const width = el?.offsetWidth || 230
    const height = el?.offsetHeight || 280
    const pad = 8
    const maxLeft = window.innerWidth - width - pad
    const maxTop = window.innerHeight - height - pad
    setPos({
      left: Math.max(pad, Math.min(menu.x, maxLeft)),
      top: Math.max(pad, Math.min(menu.y, maxTop)),
    })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const handleDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const handleScroll = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return
      onClose()
    }
    window.addEventListener('mousedown', handleDown)
    window.addEventListener('keydown', handleKey)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleScroll)
    return () => {
      window.removeEventListener('mousedown', handleDown)
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', handleScroll)
    }
  }, [menu, onClose])

  if (!menu) return null

  return (
    <div
      ref={ref}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[100] min-w-[235px] max-w-[320px] max-h-[86vh] overflow-y-auto rounded-xl border bg-popover text-popover-foreground shadow-2xl p-1.5 text-xs animate-in fade-in-0 zoom-in-95 duration-100"
    >
      {menu.title && (
        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground border-b mb-1 truncate font-mono-code">
          {menu.title}
        </div>
      )}
      {menu.items.map((item, idx) => {
        if (item.separator) {
          return <div key={`sep-${idx}`} className="my-1 h-px bg-border" />
        }
        return (
          <button
            key={item.id || `${item.label}-${idx}`}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return
              onClose()
              item.onClick?.()
            }}
            className={`w-full flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left transition-colors ${
              item.disabled
                ? 'opacity-40 cursor-not-allowed'
                : item.danger
                  ? 'text-destructive hover:bg-destructive/15'
                  : 'hover:bg-accent hover:text-accent-foreground'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <kbd className="text-[10px] font-mono-code text-muted-foreground bg-muted/70 px-1.5 py-0.5 rounded shrink-0">
                {item.shortcut}
              </kbd>
            )}
          </button>
        )
      })}
    </div>
  )
}
