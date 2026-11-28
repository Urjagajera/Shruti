import { useSyncExternalStore } from 'react'
import { db, onLocalChange } from '../db'
import { supabase, IMAGE_BUCKET } from './supabase'

// Two-way sync between IndexedDB and Supabase. Last write (by updatedAt) wins.

let userId = null
let running = false
let runAgain = false
let debounce = null
let interval = null
let unsubscribe = null

let status = { state: 'idle', lastSynced: null, error: null }
const statusListeners = new Set()
function setStatus(patch) {
  status = { ...status, ...patch }
  statusListeners.forEach((fn) => fn())
}
export function useSyncStatus() {
  return useSyncExternalStore(
    (fn) => {
      statusListeners.add(fn)
      return () => statusListeners.delete(fn)
    },
    () => status,
  )
}

const onOnline = () => syncNow()

export function startSync(id) {
  stopSync()
  userId = id
  window.addEventListener('online', onOnline)
  interval = setInterval(syncNow, 60_000)
  unsubscribe = onLocalChange(() => {
    clearTimeout(debounce)
    debounce = setTimeout(syncNow, 3000)
  })
  syncNow()
}

export function stopSync() {
  userId = null
  window.removeEventListener('online', onOnline)
  clearInterval(interval)
  clearTimeout(debounce)
  unsubscribe?.()
  unsubscribe = null
}

export async function syncNow() {
  if (!userId || !supabase) return
  if (!navigator.onLine) return setStatus({ state: 'offline' })
  if (running) {
    runAgain = true
    return
  }
  running = true
  setStatus({ state: 'syncing', error: null })
  try {
    await push()
    await pull()
    setStatus({ state: 'idle', lastSynced: Date.now() })
  } catch (err) {
    console.error('Sync failed', err)
    setStatus({ state: 'error', error: err.message || String(err) })
  } finally {
    running = false
    if (runAgain) {
      runAgain = false
      syncNow()
    }
  }
}

const iso = (ms) => new Date(ms).toISOString()
const ms = (s) => new Date(s).getTime()

// How each local table maps to its Supabase table. Books first: other rows point at them.
const TABLES = [
  {
    name: 'books',
    toRow: (b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      cover_color: b.coverColor,
      texture: b.texture,
      font: b.font,
      font_size: b.fontSize,
      cover_path: b.coverPath || null,
      category: b.category || '',
      created_at: iso(b.createdAt),
    }),
    fromRow: (r, local) => ({
      id: r.id,
      title: r.title,
      author: r.author,
      coverColor: r.cover_color,
      texture: r.texture,
      font: r.font,
      fontSize: r.font_size,
      coverPath: r.cover_path || null,
      category: r.category || '',
      // keep the cover photo we already have if it is the same file
      coverBlob: local && local.coverPath === r.cover_path && r.cover_path ? local.coverBlob : null,
      oldCoverPath: null,
      createdAt: ms(r.created_at),
    }),
  },
  {
    name: 'pages',
    toRow: (p) => ({
      id: p.id,
      book_id: p.bookId,
      position: p.order,
      text: p.text,
      chapter_title: p.chapterTitle || '',
      image_path: p.imagePath,
    }),
    fromRow: (r, local) => ({
      id: r.id,
      bookId: r.book_id,
      order: r.position,
      text: r.text,
      chapterTitle: r.chapter_title || '',
      imagePath: r.image_path,
      // keep the photo we already have if it is the same file
      imageBlob: local && local.imagePath === r.image_path && !r.deleted ? local.imageBlob : null,
    }),
  },
  {
    name: 'marks',
    toRow: (m) => ({
      id: m.id,
      book_id: m.bookId,
      page_id: m.pageId,
      kind: m.kind,
      start_pos: m.start,
      end_pos: m.end,
      quote: m.quote,
      note: m.note,
      created_at: iso(m.createdAt),
    }),
    fromRow: (r) => ({
      id: r.id,
      bookId: r.book_id,
      pageId: r.page_id,
      kind: r.kind,
      start: r.start_pos,
      end: r.end_pos,
      quote: r.quote,
      note: r.note,
      createdAt: ms(r.created_at),
    }),
  },
  {
    name: 'vocab',
    toRow: (v) => ({
      id: v.id,
      word: v.word,
      lang: v.lang,
      translations: v.translations || [],
      definition: v.definition || '',
      sentence: v.sentence || '',
      book_id: v.bookId || null,
      learned: Boolean(v.learned),
      created_at: iso(v.createdAt),
    }),
    fromRow: (r) => ({
      id: r.id,
      word: r.word,
      lang: r.lang,
      translations: r.translations || [],
      definition: r.definition,
      sentence: r.sentence,
      bookId: r.book_id,
      learned: r.learned ? 1 : 0,
      createdAt: ms(r.created_at),
    }),
  },
]

// Clear the dirty flag only if nothing changed locally while we were uploading.
async function markClean(table, snapshot, extra = {}) {
  await db.transaction('rw', table, async () => {
    const now = await table.get(snapshot.id)
    if (!now) return
    if (now.updatedAt === snapshot.updatedAt) await table.update(snapshot.id, { ...extra, dirty: 0 })
    else if (Object.keys(extra).length) await table.update(snapshot.id, extra)
  })
}

// Page photos go to Storage before the page row is written.
async function uploadPageImage(p) {
  if (!p.deleted && p.imageBlob && !p.imagePath) {
    const path = `${userId}/${p.id}.jpg`
    const { error } = await supabase.storage
      .from(IMAGE_BUCKET)
      .upload(path, p.imageBlob, { upsert: true, contentType: 'image/jpeg' })
    if (error) throw error
    return path
  }
  if (p.deleted && p.imagePath) {
    await supabase.storage.from(IMAGE_BUCKET).remove([p.imagePath]) // best effort
    return null
  }
  return p.imagePath
}

// Cover photos: upload a new one (versioned file name so other devices notice
// the change) and delete the one it replaced.
async function syncCover(b) {
  const extra = {}
  if (b.oldCoverPath) {
    await supabase.storage.from(IMAGE_BUCKET).remove([b.oldCoverPath]) // best effort
    extra.oldCoverPath = null
  }
  if (!b.deleted && b.coverBlob && !b.coverPath) {
    const path = `${userId}/covers/${b.id}-${Date.now()}.jpg`
    const { error } = await supabase.storage
      .from(IMAGE_BUCKET)
      .upload(path, b.coverBlob, { upsert: true, contentType: 'image/jpeg' })
    if (error) throw error
    extra.coverPath = path
  }
  if (b.deleted && b.coverPath) {
    await supabase.storage.from(IMAGE_BUCKET).remove([b.coverPath])
    extra.coverPath = null
  }
  return Object.keys(extra).length ? extra : null
}

async function push() {
  for (const t of TABLES) {
    const table = db.table(t.name)
    const rows = await table.where('dirty').equals(1).toArray()
    if (!rows.length) continue
    const extras = {}
    if (t.name === 'books') {
      for (const b of rows) {
        const extra = await syncCover(b)
        if (extra) {
          extras[b.id] = extra
          Object.assign(b, extra)
        }
      }
    }
    if (t.name === 'pages') {
      for (const p of rows) {
        const imagePath = await uploadPageImage(p)
        extras[p.id] = { imagePath }
        p.imagePath = imagePath
      }
    }
    for (let i = 0; i < rows.length; i += 200) {
      const batch = rows.slice(i, i + 200)
      const { error } = await supabase.from(t.name).upsert(
        batch.map((r) => ({ ...t.toRow(r), user_id: userId, updated_at: iso(r.updatedAt), deleted: Boolean(r.deleted) })),
      )
      if (error) throw error
    }
    for (const r of rows) await markClean(table, r, extras[r.id])
  }
}

async function fetchChanged(name, since) {
  const all = []
  const size = 500
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase
      .from(name)
      .select('*')
      .gt('updated_at', iso(since))
      .order('updated_at')
      .range(from, from + size - 1)
    if (error) throw error
    all.push(...data)
    if (data.length < size) return all
  }
}

async function pull() {
  const key = `shruti-lastpull-${userId}`
  const startedAt = Date.now()
  // 10 minute overlap guards against small clock differences between devices.
  const since = Math.max(0, Number(localStorage.getItem(key) || 0) - 10 * 60_000)

  for (const t of TABLES) {
    const table = db.table(t.name)
    for (const r of await fetchChanged(t.name, since)) {
      const local = await table.get(r.id)
      if (local && local.updatedAt >= ms(r.updated_at)) continue
      await table.put({ ...t.fromRow(r, local), updatedAt: ms(r.updated_at), deleted: r.deleted ? 1 : 0, dirty: 0 })
    }
  }

  localStorage.setItem(key, String(startedAt))
}

// Download a cover photo that only exists in the cloud, and keep it locally.
export async function fetchCoverImage(book) {
  if (!supabase || !book.coverPath) return null
  const { data, error } = await supabase.storage.from(IMAGE_BUCKET).download(book.coverPath)
  if (error) return null
  await db.books.update(book.id, { coverBlob: data }) // not a user change, so no dirty flag
  return data
}

// Download a page photo that only exists in the cloud, and keep it locally.
export async function fetchPageImage(page) {
  if (!supabase || !page.imagePath) return null
  const { data, error } = await supabase.storage.from(IMAGE_BUCKET).download(page.imagePath)
  if (error) return null
  await db.pages.update(page.id, { imageBlob: data }) // not a user change, so no dirty flag
  return data
}
