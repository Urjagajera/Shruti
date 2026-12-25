import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'

// A "⋯" button that opens a short list of actions.
// items: [{ label, icon: Component, onClick, disabled, danger }]
export default function Menu({ label, items }) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    ref.current?.querySelector('[role=menuitem]:not(:disabled)')?.focus({ preventScroll: true })
    const away = (e) => !ref.current?.contains(e.target) && setOpen(false)
    const key = (e) => {
      if (e.key === 'Escape') setOpen(false)
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const all = [...ref.current.querySelectorAll('[role=menuitem]:not(:disabled)')]
      const at = all.indexOf(document.activeElement)
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className={'icon-btn sm' + (open ? ' active' : '')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={(e) => {
          e.stopPropagation()
          // near the bottom of the screen the list opens upwards
          setUp(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < items.length * 46 + 90)
          setOpen(!open)
        }}
      >
        <MoreHorizontal size={19} />
      </button>
      {open && (
        <div className={'menu-list' + (up ? ' up' : '')} role="menu">
          {items.map(({ label: text, icon: Icon, onClick, disabled, danger }) => (
            <button key={text} type="button" role="menuitem" disabled={disabled} className={danger ? 'danger' : ''} onClick={(e) => (e.stopPropagation(), setOpen(false), onClick())}>
              {Icon && <Icon size={17} />} {text}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
