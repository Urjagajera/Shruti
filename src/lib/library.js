import { chapterCountOf } from './headings'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, listBooks } from '../db'
import { useAllProgress } from './progress'

// Books with page counts, chapter counts and reading progress.
export function useBooks() {
  const progress = useAllProgress()
  const data = useLiveQuery(async () => {
    const books = await listBooks()
    const pages = await db.pages.toArray()
    const counts = {}
    const chapters = {}
    for (const p of pages) {
      if (p.deleted) continue
      counts[p.bookId] = (counts[p.bookId] || 0) + 1
      const n = chapterCountOf([p])
      if (n) chapters[p.bookId] = (chapters[p.bookId] || 0) + n
    }
    return books.map((b) => ({ ...b, pageCount: counts[b.id] || 0, chapterCount: chapters[b.id] || 0 }))
  }, [])
  if (!data) return undefined
  return data.map((b) => {
    const p = progress[b.id]
    const page = Math.min(p?.page || 0, Math.max(0, b.pageCount - 1))
    const lastOpened = p?.at || 0
    const finished = Boolean(p?.finished && b.pageCount)
    return {
      ...b,
      lastPage: page,
      lastOpened,
      // share of pages already behind you (100% only once finished)
      progress: finished ? 1 : b.pageCount && p ? page / b.pageCount : 0,
      // which shelf the book sits on
      shelf: finished ? 'finished' : lastOpened ? 'reading' : 'next',
    }
  })
}

export const SHELVES = [
  { id: 'reading', label: 'Currently reading', empty: 'Books you start reading will appear here.' },
  { id: 'next', label: 'Next up', empty: 'New books wait here until you open them.' },
  { id: 'finished', label: 'Finished', empty: 'Books you read to the last page land here.' },
]
