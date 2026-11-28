import { useState } from 'react'
import { Bookmark, Highlighter, Pencil, Trash2 } from 'lucide-react'
import { updateMark, deleteMark } from '../db'

// Bookmarks and highlighted notes for a book, in page order.
export default function MarksList({ marks, pages, onOpen }) {
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState('')

  const pageIndex = Object.fromEntries(pages.map((p, i) => [p.id, i]))
  const items = marks
    .filter((m) => pageIndex[m.pageId] != null)
    .sort((a, b) => pageIndex[a.pageId] - pageIndex[b.pageId] || a.start - b.start)

  if (!items.length) {
    return (
      <p className="muted empty-note">
        No bookmarks or notes yet. While reading, tap the bookmark icon to save a page, or select some text to highlight it and add a note.
      </p>
    )
  }

  return (
    <ul className="marks-list">
      {items.map((m) => {
        const idx = pageIndex[m.pageId]
        return (
          <li key={m.id} className={`mark-item ${m.kind}`}>
            <button className="mark-main" onClick={() => onOpen(idx, m)}>
              <span className="mark-kind">
                {m.kind === 'bookmark' ? <Bookmark size={16} /> : <Highlighter size={16} />}
                Page {idx + 1}
              </span>
              {m.kind === 'bookmark' ? (
                <span className="muted small">{pages[idx].text.slice(0, 90) || 'Bookmarked page'}…</span>
              ) : (
                <blockquote>{m.quote}</blockquote>
              )}
            </button>
            {editing === m.id ? (
              <div className="stack tight">
                <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus placeholder="Your note" />
                <div className="row end">
                  <button className="btn sm" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                  <button
                    className="btn sm primary"
                    onClick={async () => {
                      await updateMark(m.id, { note: draft.trim() })
                      setEditing(null)
                    }}
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              m.note && <p className="mark-note">{m.note}</p>
            )}
            <div className="mark-actions">
              {m.kind === 'note' && editing !== m.id && (
                <button
                  className="icon-btn sm"
                  onClick={() => {
                    setDraft(m.note)
                    setEditing(m.id)
                  }}
                  aria-label="Edit note"
                  title="Edit note"
                >
                  <Pencil size={16} />
                </button>
              )}
              <button className="icon-btn sm" onClick={() => deleteMark(m.id)} aria-label="Delete" title="Delete">
                <Trash2 size={16} />
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
