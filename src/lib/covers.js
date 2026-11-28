import { prepareCover } from './image'

// Real book covers from Open Library (free, no key needed).
// Search: openlibrary.org/search.json   Images: covers.openlibrary.org

const coverUrl = (id, size) => `https://covers.openlibrary.org/b/id/${id}-${size}.jpg?default=false`

export async function searchCovers(title, author = '', limit = 12) {
  const q = new URLSearchParams({ title: title.trim(), limit: String(limit * 2), fields: 'key,title,author_name,cover_i,first_publish_year' })
  if (author.trim()) q.set('author', author.trim())
  const res = await fetch(`https://openlibrary.org/search.json?${q}`)
  if (!res.ok) throw new Error('Cover search is not available right now.')
  const { docs = [] } = await res.json()
  const seen = new Set()
  return docs
    .filter((d) => d.cover_i && !seen.has(d.cover_i) && seen.add(d.cover_i))
    .slice(0, limit)
    .map((d) => ({
      id: d.cover_i,
      title: d.title,
      author: d.author_name?.[0] || '',
      year: d.first_publish_year || null,
      thumb: coverUrl(d.cover_i, 'M'),
      large: coverUrl(d.cover_i, 'L'),
    }))
}

// Download a cover and shrink it like an uploaded photo, ready to save with the book.
export async function downloadCover(result) {
  const res = await fetch(result.large)
  if (!res.ok) throw new Error('Could not download that cover.')
  return prepareCover(await res.blob())
}

// Best cover for a title, or null (used for the sample books).
export async function findCover(title, author) {
  try {
    const [first] = await searchCovers(title, author, 1)
    return first ? await downloadCover(first) : null
  } catch {
    return null
  }
}
