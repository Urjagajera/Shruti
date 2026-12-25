import { useEffect, useRef, useState } from 'react'
import { Check, Undo2 } from 'lucide-react'
import { setPageText } from '../db'
import { inOrder } from '../lib/inOrder'
import { readPhoto } from '../lib/readPhoto'
import { compareText } from '../lib/diff'

const paragraphs = (t) => (t || '').trim().split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ')).length
const plain = (t) => (t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// The topic of a page is shown above its text already: leave it out of the new text when
// the saved text left it out too
function withoutTopic(page, text) {
  if (!page.chapterTitle) return text
  const [first, ...rest] = text.split('\n\n')
  const topic = plain(page.chapterTitle)
  return rest.length && plain(first) === topic && !plain(page.text).startsWith(topic) ? rest.join('\n\n') : text
}

// Read saved page photos again and show where the text differs. The book only changes
// where the reader says so, and every change can be undone.
export default function CheckText({ pages, from = 0, to = pages.length - 1, onBusy }) {
  const [range, setRange] = useState({ from: from + 1, to: to + 1 })
  const [phase, setPhase] = useState('choose') // choose | reading | done
  const [status, setStatus] = useState('')
  const [count, setCount] = useState({ done: 0, total: 0, same: 0, failed: 0, noPhoto: 0 })
  const [found, setFound] = useState([]) // [{ page, n, text, hunks, alike, exact, why, state }]
  const stopRef = useRef(false)
  useEffect(() => () => (stopRef.current = true), [])

  const open = found.filter((f) => f.state === 'open')
  useEffect(() => onBusy?.(phase === 'reading' || open.length > 0), [phase, open.length, onBusy])

  const first = Math.min(range.from, range.to)
  const last = Math.max(range.from, range.to)
  const chosen = pages.slice(first - 1, last).map((page, i) => ({ page, n: first + i }))
  const withPhoto = chosen.filter(({ page }) => page.imageBlob)

  async function start() {
    stopRef.current = false
    setFound([])
    setPhase('reading')
    setCount({ done: 0, total: withPhoto.length, same: 0, failed: 0, noPhoto: chosen.length - withPhoto.length })
    await inOrder(withPhoto, {
      prepare: ({ n }) => {
        if (stopRef.current) throw new Error('stopped')
        setStatus(`Reading page ${n}…`)
      },
      read: ({ page, n }) => readPhoto(page.imageBlob, {}, page.imageBlob, ({ label }) => setStatus(`Page ${n}: ${label}`)),
      save: ({ page, n }, r) => {
        const text = withoutTopic(page, r.text)
        const { hunks, alike } = compareText(page.text || '', text)
        const differs = Boolean(text) && (hunks.length > 0 || paragraphs(text) !== paragraphs(page.text))
        setCount((c) => ({ ...c, done: c.done + 1, same: c.same + (differs ? 0 : 1) }))
        if (differs) setFound((list) => [...list, { page, n, text, hunks, alike, exact: r.exact, why: r.why, state: 'open' }])
      },
      onError: (_, err) => {
        if (stopRef.current) return true
        console.error(err)
        setCount((c) => ({ ...c, done: c.done + 1, failed: c.failed + 1 }))
      },
    })
    setPhase('done')
    setStatus('')
  }

  const mark = (id, state) => setFound((list) => list.map((f) => (f.page.id === id ? { ...f, state } : f)))
  async function use(f) {
    await setPageText(f.page.id, f.text)
    mark(f.page.id, 'used')
  }
  async function undo(f) {
    await setPageText(f.page.id, f.page.text || '')
    mark(f.page.id, 'open')
  }
  // "Use all" only covers what the exact reader read and where most of the page agrees
  const sure = open.filter((f) => f.exact && f.alike > 0.6)

  const setPage = (key) => (e) => setRange((r) => ({ ...r, [key]: Math.max(1, Math.min(pages.length, Number(e.target.value) || 1)) }))

  return (
    <div className="stack">
      {phase === 'choose' && (
        <>
          <p>Shruti reads the photos of these pages again and shows you every word that differs from your saved text. Nothing changes until you choose it.</p>
          <div className="pdf-range">
            <span>Pages</span>
            <input type="number" min="1" max={pages.length} value={range.from} onChange={setPage('from')} aria-label="First page" />
            <span>to</span>
            <input type="number" min="1" max={pages.length} value={range.to} onChange={setPage('to')} aria-label="Last page" />
          </div>
          {withPhoto.length < chosen.length && (
            <p className="small muted">
              {withPhoto.length ? `${chosen.length - withPhoto.length} of these pages have no photo on this device and are skipped.` : 'These pages have no photo on this device, so they cannot be checked.'}
            </p>
          )}
          <button className="btn primary" onClick={start} disabled={!withPhoto.length}>
            Check {withPhoto.length} {withPhoto.length === 1 ? 'page' : 'pages'}
          </button>
        </>
      )}

      {phase !== 'choose' && (
        <div className="batch" role="status">
          <div className="row between">
            <strong>{phase === 'reading' ? `${count.done} of ${count.total} checked` : `${count.done} ${count.done === 1 ? 'page' : 'pages'} checked`}</strong>
            {phase === 'reading' && (
              <button className="btn sm" onClick={() => ((stopRef.current = true), setStatus('Stopping after the pages being read…'))}>
                Stop
              </button>
            )}
          </div>
          <progress value={count.done} max={count.total || 1} />
          <span className="small muted">
            {status ||
              [`${count.same} already right`, `${found.length} with differences`, count.failed && `${count.failed} could not be read`].filter(Boolean).join(', ')}
          </span>
        </div>
      )}

      {sure.length > 1 && (
        <div className="row between use-all">
          <span className="small">{sure.length === open.length ? 'Look through the differences, then:' : `${open.length - sure.length} of these need your own look.`}</span>
          <button className="btn primary sm" onClick={async () => { for (const f of sure) await use(f) }}>
            Use new text on {sure.length} pages
          </button>
        </div>
      )}

      {phase === 'done' && !found.length && count.done > count.failed && <p>Your saved text matches the photos.</p>}

      <ul className="check-list">
        {found.map((f) => (
          <li key={f.page.id} className={'check-item ' + f.state}>
            <div className="row between">
              <strong>Page {f.n}</strong>
              {f.state === 'open' ? (
                <div className="row">
                  <button className="btn sm ghost" onClick={() => mark(f.page.id, 'kept')}>
                    Keep mine
                  </button>
                  <button className="btn sm" onClick={() => use(f)}>
                    <Check size={16} /> Use new text
                  </button>
                </div>
              ) : (
                <div className="row small muted">
                  {f.state === 'used' ? 'New text saved' : 'Kept as it was'}
                  <button className="btn sm ghost" onClick={() => (f.state === 'used' ? undo(f) : mark(f.page.id, 'open'))}>
                    <Undo2 size={15} /> Undo
                  </button>
                </div>
              )}
            </div>
            {f.state === 'open' && (
              <>
                {!f.exact && <p className="small muted">Read on this device{f.why ? ` because ${f.why}` : ''}. Check names and unusual words.</p>}
                {f.alike <= 0.6 && <p className="small error">Much of this page is different. Compare it with the photo (✎ on the page) before you use it.</p>}
                {!f.hunks.length && <p className="small muted">The words are the same. Only the paragraph breaks differ.</p>}
                <ul className="hunks">
                  {f.hunks.slice(0, 12).map((h, i) => (
                    <li key={i}>
                      {h.before && <span className="muted">{h.before} </span>}
                      {h.removed && <del>{h.removed}</del>} {h.added && <ins>{h.added}</ins>}
                      {h.after && <span className="muted"> {h.after}</span>}
                    </li>
                  ))}
                  {f.hunks.length > 12 && <li className="muted small">and {f.hunks.length - 12} more</li>}
                </ul>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
