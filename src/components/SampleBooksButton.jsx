import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Library } from 'lucide-react'
import { listBooks } from '../db'
import { addSampleBooks, SAMPLE_BOOKS } from '../lib/samples'

// Adds a few classic books with real covers, so there is something to read straight away.
// Only the ones not already in the library are added.
export default function SampleBooksButton({ className = 'btn' }) {
  const [status, setStatus] = useState(null)
  const busy = Boolean(status && status.endsWith('…'))
  const missing = useLiveQuery(async () => {
    const have = new Set((await listBooks()).map((b) => b.title.toLowerCase()))
    return SAMPLE_BOOKS.filter((s) => !have.has(s.title.toLowerCase())).length
  }, [])

  async function add() {
    try {
      const n = await addSampleBooks(setStatus)
      setStatus(n ? `Added ${n} ${n === 1 ? 'book' : 'books'}.` : 'All sample books are already in your library.')
    } catch {
      setStatus('Could not add the sample books. Try again.')
    }
  }

  const all = missing === SAMPLE_BOOKS.length
  return (
    <span className="sample-books">
      <button className={className} onClick={add} disabled={busy || missing === 0}>
        <Library size={18} />{' '}
        {busy
          ? 'Adding…'
          : missing === 0
            ? 'All sample books are in your library'
            : `Add ${missing ?? SAMPLE_BOOKS.length} ${all ? 'classic' : 'more classic'} ${missing === 1 ? 'book' : 'books'}`}
      </button>
      {status && <small className="muted">{status}</small>}
    </span>
  )
}
