import { useState } from 'react'
import { Library } from 'lucide-react'
import { addSampleBooks, SAMPLE_BOOKS } from '../lib/samples'

// Adds a few classic books with real covers, so there is something to read straight away.
export default function SampleBooksButton({ className = 'btn' }) {
  const [status, setStatus] = useState(null)
  const busy = Boolean(status && status.endsWith('…'))

  async function add() {
    try {
      const n = await addSampleBooks(setStatus)
      setStatus(n ? `Added ${n} ${n === 1 ? 'book' : 'books'}.` : 'All sample books are already in your library.')
    } catch {
      setStatus('Could not add the sample books. Try again.')
    }
  }

  return (
    <span className="sample-books">
      <button className={className} onClick={add} disabled={busy}>
        <Library size={18} /> {busy ? 'Adding…' : `Add ${SAMPLE_BOOKS.length} classic books`}
      </button>
      {status && <small className="muted">{status}</small>}
    </span>
  )
}
