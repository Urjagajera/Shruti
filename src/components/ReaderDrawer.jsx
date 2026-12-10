import { useMemo, useState } from 'react'
import { X, List, Search, Bookmark, Heading, Heading2, ChevronRight } from 'lucide-react'
import { outlineOf } from '../lib/headings'
import MarksList from './MarksList'

const TABS = [
  { id: 'contents', label: 'Contents', icon: List },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'notes', label: 'Notes', icon: Bookmark },
]

// Side panel in the reader: chapters, search in book, bookmarks & notes.
export default function ReaderDrawer({ tab, onTab, onClose, pages, marks, pageIndex, onJump }) {
  return (
    <aside className="drawer" aria-label="Book panel">
      <div className="drawer-head">
        <div className="seg">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={'seg-btn' + (tab === id ? ' active' : '')} onClick={() => onTab(id)}>
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close panel">
          <X size={20} />
        </button>
      </div>
      <div className="drawer-body">
        {tab === 'contents' && <Contents pages={pages} pageIndex={pageIndex} onJump={onJump} />}
        {tab === 'search' && <SearchBook pages={pages} onJump={onJump} />}
        {tab === 'notes' && <MarksList marks={marks} pages={pages} onOpen={(i, m) => onJump(i, m.kind === 'note' ? { start: m.start, end: m.end } : null)} />}
      </div>
    </aside>
  )
}

function Contents({ pages, pageIndex, onJump }) {
  const nodes = useMemo(() => outlineOf(pages), [pages])
  // the main topic being read is open; others open with a tap
  const [open, setOpen] = useState(() => new Set(nodes.filter((n) => pageIndex >= n.from && pageIndex < n.to).map((n) => n.key)))
  const [showPages, setShowPages] = useState(false)
  const toggle = (key) =>
    setOpen((o) => {
      const s = new Set(o)
      s.has(key) ? s.delete(key) : s.add(key)
      return s
    })
  const jumpTo = (n) => onJump(n.from, n.topic?.start != null ? { start: n.topic.start, end: n.topic.end } : null)
  const isHere = (n) => pageIndex >= n.from && pageIndex < n.to

  return (
    <div className="stack">
      {nodes.length > 0 ? (
        <ul className="toc">
          {nodes.map((n) => (
            <li key={n.key} className={n.children.length ? 'toc-group' : n.kind === 'sub' ? 'toc-sub' : ''}>
              <div className="row" style={{ gap: 2 }}>
                {n.children.length > 0 && (
                  <button className="icon-btn sm" onClick={() => toggle(n.key)} aria-expanded={open.has(n.key)} aria-label={`${open.has(n.key) ? 'Close' : 'Open'} ${n.title}`}>
                    <ChevronRight size={16} style={{ transform: open.has(n.key) ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
                  </button>
                )}
                <button className={'toc-item' + (isHere(n) && !n.children.some(isHere) ? ' active' : '')} onClick={() => jumpTo(n)} style={{ flex: 1 }}>
                  {n.kind === 'main' ? <Heading size={16} /> : <Heading2 size={15} />}
                  <span>{n.title}</span>
                  <small className="muted">p. {n.from + 1}</small>
                </button>
              </div>
              {n.children.length > 0 && open.has(n.key) && (
                <ul className="toc-children">
                  {n.children.map((c) => (
                    <li key={c.key}>
                      <button className={'toc-item' + (isHere(c) ? ' active' : '')} onClick={() => jumpTo(c)}>
                        <Heading2 size={15} />
                        <span>{c.title}</span>
                        <small className="muted">p. {c.from + 1}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">No topics yet. While reading, select a title on the page and tap Subtopic (or Main topic for a part that holds several chapters).</p>
      )}
      <div>
        <button className="btn sm ghost" onClick={() => setShowPages((v) => !v)} aria-expanded={showPages}>
          <ChevronRight size={16} style={{ transform: showPages ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} /> All pages ({pages.length})
        </button>
        {showPages && (
          <ul className="toc">
            {pages.map((p, i) => (
              <li key={p.id}>
                <button className={'toc-item' + (i === pageIndex ? ' active' : '')} onClick={() => onJump(i)}>
                  <span className="toc-num">{i + 1}</span>
                  <span className="toc-snippet">{(p.text || '').slice(0, 60) || 'Empty page'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function SearchBook({ pages, onJump }) {
  const [q, setQ] = useState('')
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (needle.length < 2) return []
    const out = []
    pages.forEach((p, i) => {
      const hay = p.text.toLowerCase()
      let at = hay.indexOf(needle)
      while (at !== -1 && out.length < 200) {
        out.push({ i, start: at, end: at + needle.length, text: p.text })
        at = hay.indexOf(needle, at + needle.length)
      }
    })
    return out
  }, [q, pages])

  return (
    <div className="stack">
      <label className="search-box">
        <Search size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this book" autoFocus />
      </label>
      {q.trim().length >= 2 && (
        <p className="muted small">
          {results.length === 200 ? '200+' : results.length} {results.length === 1 ? 'result' : 'results'}
        </p>
      )}
      <ul className="search-results">
        {results.map((r, n) => {
          const from = Math.max(0, r.start - 45)
          const to = Math.min(r.text.length, r.end + 60)
          return (
            <li key={n}>
              <button className="search-hit" onClick={() => onJump(r.i, { start: r.start, end: r.end })}>
                <small className="muted">Page {r.i + 1}</small>
                <span>
                  {from > 0 && '…'}
                  {r.text.slice(from, r.start)}
                  <mark>{r.text.slice(r.start, r.end)}</mark>
                  {r.text.slice(r.end, to)}
                  {to < r.text.length && '…'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
