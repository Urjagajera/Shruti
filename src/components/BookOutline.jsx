import { useMemo, useState } from 'react'
import { ChevronRight, Play, ArrowUpToLine, ArrowDownToLine, Pencil } from 'lucide-react'
import { outlineOf } from '../lib/headings'

// The book's pages folded under their topics: main topics > subtopics > pages.
// One tap opens or closes a topic. The part being read is open to begin with, and the
// open/closed state is remembered per book on this device.
export default function BookOutline({ bookId, pages, currentPage, renderPage, onRead, onLevel, onRename }) {
  const nodes = useMemo(() => outlineOf(pages), [pages])
  const storeKey = `shruti-outline-${bookId}`
  const [open, setOpen] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) || 'null')
      if (Array.isArray(saved)) return new Set(saved)
    } catch {
      /* no saved state */
    }
    // first time: open the topics that hold the page being read
    const s = new Set()
    for (const n of nodes) {
      if (currentPage >= n.from && currentPage < n.to) {
        s.add(n.key)
        for (const c of n.children) if (currentPage >= c.from && currentPage < c.to) s.add(c.key)
      }
    }
    return s
  })
  const [goTo, setGoTo] = useState('')

  const save = (s) => {
    setOpen(s)
    try {
      localStorage.setItem(storeKey, JSON.stringify([...s]))
    } catch {
      /* private mode: just not remembered */
    }
  }
  const toggle = (key) => {
    const s = new Set(open)
    s.has(key) ? s.delete(key) : s.add(key)
    save(s)
  }
  const allKeys = nodes.flatMap((n) => [n.key, ...n.children.map((c) => c.key)])

  const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, k) => a + k)
  const pagesLabel = (n) => {
    const count = n.to - n.from
    return `${count === 1 ? `page ${n.from + 1}` : `pages ${n.from + 1}–${n.to}`} · ${count} ${count === 1 ? 'page' : 'pages'}`
  }

  function Topic({ node, depth }) {
    const isOpen = open.has(node.key)
    const t = node.topic
    const here = currentPage >= node.from && currentPage < node.to
    return (
      <li className={`topic ${node.kind}${isOpen ? ' open' : ''}${here ? ' here' : ''}`} style={{ '--depth': depth }}>
        <div className="topic-row">
          <button className="topic-toggle" onClick={() => toggle(node.key)} aria-expanded={isOpen}>
            <ChevronRight size={18} className="chev" />
            <span className="topic-text">
              {(node.kind === 'main' || depth === 0) && (
                <span className="topic-kind">{node.kind === 'main' ? 'Main topic' : node.kind === 'sub' ? 'Subtopic' : ''}</span>
              )}
              <strong className="topic-title">{node.title}</strong>
              <small className="muted">
                {pagesLabel(node)}
                {node.children.length > 0 && ` · ${node.children.length} ${node.children.length === 1 ? 'subtopic' : 'subtopics'}`}
              </small>
            </span>
          </button>
          <div className="topic-actions">
            <button className="icon-btn sm" onClick={() => onRead(node.from)} title="Read from here" aria-label={`Read ${node.title}`}>
              <Play size={16} />
            </button>
            {t && (
              <button
                className="btn sm ghost level-btn"
                onClick={() => onLevel(t, node.kind === 'main' ? 'sub' : 'main')}
                title={node.kind === 'main' ? 'Make this a subtopic' : 'Make this a main topic'}
              >
                {node.kind === 'main' ? <ArrowDownToLine size={15} /> : <ArrowUpToLine size={15} />}
                {depth === 0 && <span>{node.kind === 'main' ? 'Make subtopic' : 'Make main topic'}</span>}
              </button>
            )}
            {t && !t.headingId && (
              <button className="icon-btn sm" onClick={() => onRename(t)} title="Rename" aria-label={`Rename ${node.title}`}>
                <Pencil size={15} />
              </button>
            )}
          </div>
        </div>
        {isOpen && (
          <ol className="topic-body">
            {range(node.pagesFrom, node.pagesTo).map((i) => renderPage(i))}
            {node.children.map((c) => (
              <Topic key={c.key} node={c} depth={depth + 1} />
            ))}
          </ol>
        )}
      </li>
    )
  }

  return (
    <div className="outline">
      <div className="outline-bar">
        <form
          className="goto"
          onSubmit={(e) => {
            e.preventDefault()
            const n = Number(goTo)
            if (n >= 1 && n <= pages.length) onRead(n - 1)
          }}
        >
          <label>
            <span>Go to page</span>
            <input type="number" inputMode="numeric" min="1" max={pages.length} value={goTo} onChange={(e) => setGoTo(e.target.value)} placeholder={`1–${pages.length}`} />
          </label>
          <button className="btn sm" disabled={!(Number(goTo) >= 1 && Number(goTo) <= pages.length)}>
            Open
          </button>
        </form>
        <div className="row">
          <button className="btn sm ghost" onClick={() => save(new Set(allKeys))}>
            Open all
          </button>
          <button className="btn sm ghost" onClick={() => save(new Set())}>
            Close all
          </button>
        </div>
      </div>
      <ol className="topic-list">
        {nodes.map((n) => (
          <Topic key={n.key} node={n} depth={0} />
        ))}
      </ol>
    </div>
  )
}
