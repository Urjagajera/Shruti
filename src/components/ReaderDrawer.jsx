import { useMemo, useState } from 'react'
import { X, List, Search, Bookmark, Heading, Heading2 } from 'lucide-react'
import { contentsOf } from '../lib/headings'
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
  const chapters = contentsOf(pages)
  const currentChapter = chapters.filter((c) => c.i <= pageIndex && c.level === 'chapter').pop()

  return (
    <div className="stack">
      {chapters.length > 0 ? (
        <ul className="toc">
          {chapters.map((c) => (
            <li key={`${c.i}-${c.id || 'page'}`} className={c.level === 'heading' ? 'toc-sub' : ''}>
              <button
                className={'toc-item' + (currentChapter === c ? ' active' : '')}
                onClick={() => onJump(c.i, c.start != null ? { start: c.start, end: c.end } : null)}
              >
                {c.level === 'heading' ? <Heading2 size={15} /> : <Heading size={16} />}
                <span>{c.title}</span>
                <small className="muted">p. {c.i + 1}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">No chapters yet. While reading, select a chapter's title on the page and tap Chapter (or Heading for a smaller heading).</p>
      )}
      <div>
        <h3>All pages</h3>
        <ul className="toc">
          {pages.map((p, i) => (
            <li key={p.id}>
              <button className={'toc-item' + (i === pageIndex ? ' active' : '')} onClick={() => onJump(i)}>
                <span className="toc-num">{i + 1}</span>
                <span className="toc-snippet">{p.text.slice(0, 60) || 'Empty page'}</span>
              </button>
            </li>
          ))}
        </ul>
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
