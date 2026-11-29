import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { searchCovers, downloadCover } from '../lib/covers'
import Modal from './Modal'

// Find a real cover on Open Library and use it for the book.
export default function CoverSearch({ title, author, onPick, onClose }) {
  const [q, setQ] = useState({ title, author })
  const [state, setState] = useState({ loading: false, results: null, error: null, picking: null })
  // Open Library images can take several seconds: show a shimmer until each one arrives,
  // and drop any that fail instead of leaving an empty box
  const [loaded, setLoaded] = useState(() => new Set())
  const [broken, setBroken] = useState(() => new Set())

  async function run(t = q.title, a = q.author) {
    if (!t.trim()) return setState((s) => ({ ...s, results: null, error: 'Type the book title first.' }))
    setState({ loading: true, results: null, error: null, picking: null })
    try {
      let results = await searchCovers(t, a)
      // nothing with that author (a typo, another spelling)? try the title alone
      if (!results.length && a?.trim()) results = await searchCovers(t, '')
      setState({ loading: false, results, error: results.length ? null : 'No covers found. Try a shorter title.', picking: null })
    } catch (err) {
      setState({ loading: false, results: null, error: navigator.onLine ? err.message : 'You are offline. Connect to the internet to find covers.', picking: null })
    }
  }

  useEffect(() => {
    if (title.trim()) run(title, author)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function pick(r) {
    setState((s) => ({ ...s, picking: r.id, error: null }))
    try {
      onPick(await downloadCover(r), r)
    } catch (err) {
      setState((s) => ({ ...s, picking: null, error: err.message }))
    }
  }

  return (
    <Modal title="Find a cover" onClose={onClose} wide>
      <form
        className="cover-search-bar"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation() // don't let React bubble this up to the book form
          run()
        }}
      >
        <input value={q.title} onChange={(e) => setQ({ ...q, title: e.target.value })} placeholder="Book title" aria-label="Book title" />
        <input value={q.author} onChange={(e) => setQ({ ...q, author: e.target.value })} placeholder="Author (optional)" aria-label="Author" />
        <button className="btn primary" disabled={state.loading}>
          <Search size={16} /> Search
        </button>
      </form>

      {state.loading && <p className="muted">Searching…</p>}
      {state.error && <p className="error small">{state.error}</p>}

      {state.results?.length > 0 && (
        <>
          <p className="muted small">Tap a cover to use it.</p>
          <ul className="cover-results">
            {state.results.filter((r) => !broken.has(r.id)).map((r) => (
              <li key={r.id}>
                <button type="button" className={'cover-result' + (state.picking === r.id ? ' picking' : '')} onClick={() => pick(r)} disabled={Boolean(state.picking)}>
                  <span className={'cover-result-img' + (loaded.has(r.id) ? ' loaded' : '')}>
                    <img
                      src={r.thumb}
                      alt={`Cover of ${r.title}`}
                      loading="lazy"
                      onLoad={() => setLoaded((s) => new Set(s).add(r.id))}
                      onError={() => setBroken((s) => new Set(s).add(r.id))}
                    />
                    {state.picking === r.id && <span className="cover-result-busy">Saving…</span>}
                  </span>
                  <strong>{r.title}</strong>
                  <small className="muted">
                    {r.author}
                    {r.year ? ` · ${r.year}` : ''}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted small credit">
        Covers from{' '}
        <a href="https://openlibrary.org" target="_blank" rel="noreferrer">
          Open Library
        </a>
        .
      </p>
    </Modal>
  )
}
