import Dexie from 'dexie'
import { pageHeadings } from './lib/headings'
import { passageMover } from './lib/diff'
import { dbName } from './lib/account'

// Local-first storage. Everything lives in IndexedDB so books work offline;
// rows marked dirty=1 are sent to the online copy by cloud/online.js (if connected).
// one database per signed-in account ('shruti' when login is off)
export const db = new Dexie(dbName)

db.version(1).stores({
  books: 'id, updatedAt, dirty',
  pages: 'id, bookId, [bookId+order], dirty',
  meanings: 'key',
})

db.version(2).stores({
  books: 'id, updatedAt, dirty',
  pages: 'id, bookId, [bookId+order], dirty',
  meanings: 'key',
  marks: 'id, bookId, pageId, dirty', // bookmarks and notes/highlights
  vocab: 'id, word, bookId, dirty', // saved words
  stats: 'day', // reading time per day (this device only)
})

const listeners = new Set()
export function onLocalChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function changed() {
  listeners.forEach((fn) => fn())
}

export const uid = () => crypto.randomUUID()
export const SYNCED_TABLES = ['books', 'pages', 'marks', 'vocab']

export const TEXTURES = [
  { id: 'white', label: 'White' },
  { id: 'cream', label: 'Cream' },
  { id: 'old', label: 'Old paper' },
  { id: 'lined', label: 'Lined' },
  { id: 'night', label: 'Night' },
]

export const FONTS = [
  { id: 'serif', label: 'Classic (serif)' },
  { id: 'sans', label: 'Clean (sans)' },
  { id: 'easy', label: 'Easy to read' },
]

export const COVER_COLORS = ['#7c2d12', '#1e3a8a', '#14532d', '#581c87', '#831843', '#374151', '#a16207', '#0e7490']

const fresh = () => ({ updatedAt: Date.now(), deleted: 0, dirty: 1 })

// ---------- Books ----------

export async function createBook(fields) {
  const now = Date.now()
  const book = {
    id: uid(),
    title: fields.title?.trim() || 'Untitled book',
    author: fields.author?.trim() || '',
    category: fields.category || '', // one category per book ('' = uncategorised)
    coverColor: fields.coverColor || COVER_COLORS[0],
    texture: fields.texture || 'cream',
    font: fields.font || 'serif',
    fontSize: fields.fontSize || 19,
    coverBlob: fields.coverBlob || null, // photo used as the cover (optional)
    createdAt: now,
    ...fresh(),
  }
  await db.books.add(book)
  changed()
  return book
}

export async function updateBook(id, fields) {
  await db.books.update(id, { ...fields, updatedAt: Date.now(), dirty: 1 })
  changed()
}

export const FONT_SIZE_MIN = 14
export const FONT_SIZE_MAX = 36

// Grow/shrink the reading text. Reads the stored size inside the transaction,
// so quick repeated taps each count (no stale value from the screen).
export async function changeFontSize(id, delta) {
  let size
  await db.transaction('rw', db.books, async () => {
    const book = await db.books.get(id)
    if (!book) return
    size = Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, (book.fontSize || 19) + delta))
    await db.books.update(id, { fontSize: size, updatedAt: Date.now(), dirty: 1 })
  })
  changed()
  return size
}

// Set (blob) or remove (null) a book's cover photo
export async function setBookCover(id, blob) {
  await updateBook(id, {
    coverBlob: blob,
    coverBlobRef: null, // new photo: the online copy uploads it on the next sync
  })
}

export async function deleteBook(id) {
  const now = Date.now()
  const gone = { deleted: 1, updatedAt: now, dirty: 1 }
  await db.transaction('rw', db.books, db.pages, db.marks, async () => {
    await db.books.update(id, gone)
    await db.pages.where('bookId').equals(id).modify({ ...gone, imageBlob: null })
    await db.marks.where('bookId').equals(id).modify(gone)
  })
  changed()
}

export async function listBooks() {
  return (await db.books.toArray()).filter((b) => !b.deleted)
}

// ---------- Pages ----------

export async function listPages(bookId) {
  const pages = await db.pages.where('bookId').equals(bookId).toArray()
  return pages.filter((p) => !p.deleted).sort((a, b) => a.order - b.order)
}

export async function addPage(bookId, { text, imageBlob, chapterTitle }) {
  const pages = await listPages(bookId)
  const order = pages.length ? pages[pages.length - 1].order + 1 : 0
  const page = {
    id: uid(),
    bookId,
    order,
    text: text || '',
    chapterTitle: chapterTitle || '',
    imageBlob: imageBlob || null,
    ...fresh(),
  }
  await db.pages.add(page)
  await db.books.update(bookId, { updatedAt: page.updatedAt, dirty: 1 })
  changed()
  return page
}

export async function updatePage(id, fields) {
  await db.pages.update(id, { ...fields, updatedAt: Date.now(), dirty: 1 })
  changed()
}

// Save corrected text. The text it replaces is kept in `textBefore` (one step back), and
// topics, notes and highlights inside the text move along with their words.
export async function setPageText(id, text) {
  const page = await db.pages.get(id)
  if (!page || page.text === text) return
  const now = Date.now()
  const move = passageMover(page.text || '', text)
  const headings = pageHeadings(page).map((h) => {
    const at = move(h.start, h.end)
    return at ? { ...h, ...at, title: text.slice(at.start, at.end).replace(/\s+/g, ' ') === h.title.replace(/\s+/g, ' ') ? h.title : text.slice(at.start, at.end) } : h
  })
  await db.transaction('rw', db.pages, db.marks, async () => {
    await db.pages.update(id, { text, textBefore: page.text || '', ...(page.headings ? { headings } : {}), updatedAt: now, dirty: 1 })
    for (const m of await db.marks.where('pageId').equals(id).toArray()) {
      if (m.deleted || m.kind !== 'note' || !m.quote) continue
      const at = move(m.start, m.end)
      if (at) await db.marks.update(m.id, { ...at, quote: text.slice(at.start, at.end), updatedAt: now, dirty: 1 })
    }
  })
  changed()
}

export async function deletePage(id) {
  const now = Date.now()
  await db.pages.update(id, { deleted: 1, imageBlob: null, updatedAt: now, dirty: 1 })
  await db.marks.where('pageId').equals(id).modify({ deleted: 1, updatedAt: now, dirty: 1 })
  changed()
}

// Swap a page with its neighbour (direction -1 = up, +1 = down)
export async function movePage(bookId, pageId, direction) {
  const pages = await listPages(bookId)
  const i = pages.findIndex((p) => p.id === pageId)
  const j = i + direction
  if (i < 0 || j < 0 || j >= pages.length) return
  const now = Date.now()
  await db.transaction('rw', db.pages, async () => {
    await db.pages.update(pages[i].id, { order: pages[j].order, updatedAt: now, dirty: 1 })
    await db.pages.update(pages[j].id, { order: pages[i].order, updatedAt: now, dirty: 1 })
  })
  changed()
}

// ---------- Bookmarks & notes ----------
// kind 'bookmark': whole page. kind 'note': a highlighted passage (start/end are
// character offsets in the page text) with an optional note.

export async function listMarks(bookId) {
  const marks = await db.marks.where('bookId').equals(bookId).toArray()
  return marks.filter((m) => !m.deleted)
}

export async function addMark(fields) {
  const mark = { id: uid(), note: '', quote: '', start: 0, end: 0, createdAt: Date.now(), ...fields, ...fresh() }
  await db.marks.add(mark)
  changed()
  return mark
}

export async function updateMark(id, fields) {
  await db.marks.update(id, { ...fields, updatedAt: Date.now(), dirty: 1 })
  changed()
}

export async function deleteMark(id) {
  await db.marks.update(id, { deleted: 1, updatedAt: Date.now(), dirty: 1 })
  changed()
}

// ---------- Word list ----------

export async function findWord(word) {
  const rows = await db.vocab.where('word').equals(word).toArray()
  return rows.find((r) => !r.deleted) || null
}

export async function saveWord(fields) {
  const existing = await findWord(fields.word)
  if (existing) {
    await db.vocab.update(existing.id, { ...fields, updatedAt: Date.now(), dirty: 1 })
  } else {
    await db.vocab.add({ id: uid(), learned: 0, createdAt: Date.now(), ...fields, ...fresh() })
  }
  changed()
}

export async function updateWord(id, fields) {
  await db.vocab.update(id, { ...fields, updatedAt: Date.now(), dirty: 1 })
  changed()
}

export async function deleteWord(id) {
  await db.vocab.update(id, { deleted: 1, updatedAt: Date.now(), dirty: 1 })
  changed()
}

// ---------- Reading stats (per device) ----------

export const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA') // YYYY-MM-DD

export async function addStats({ seconds = 0, pages = 0, words = 0 }) {
  const day = dayKey()
  await db.transaction('rw', db.stats, async () => {
    const row = (await db.stats.get(day)) || { day, seconds: 0, pages: 0, words: 0 }
    await db.stats.put({ day, seconds: row.seconds + seconds, pages: row.pages + pages, words: row.words + words })
  })
}

// ---------- Housekeeping ----------

export async function hasUnsyncedChanges() {
  for (const t of SYNCED_TABLES) if ((await db.table(t).where('dirty').equals(1).count()) > 0) return true
  return false
}

export async function markAllDirty() {
  for (const t of SYNCED_TABLES) await db.table(t).toCollection().modify({ dirty: 1 })
}

export async function clearLocalData() {
  await Promise.all([...SYNCED_TABLES, 'stats'].map((t) => db.table(t).clear()))
  changed()
}
