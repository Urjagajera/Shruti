import { db } from '../db'

// Backup & restore: the whole library in one file, so it can be moved between
// devices (PC ↔ iPad) or recovered, without any login or server.
//
// File format (JSON):
//   { app: 'shruti', version: 1, exportedAt, tables: { books: [...], ... }, local: { settings, progress } }
// Photos and covers (Blobs) are stored inline as { __blob: 'data:image/jpeg;base64,…' }.

const TABLES = ['books', 'pages', 'marks', 'vocab', 'stats', 'meanings']
const LOCAL_KEYS = { settings: 'shruti-settings', progress: 'shruti-progress' }

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

async function packRow(row) {
  const out = {}
  for (const [k, v] of Object.entries(row)) out[k] = v instanceof Blob ? { __blob: await blobToDataUrl(v) } : v
  return out
}

async function unpackRow(row) {
  const out = {}
  for (const [k, v] of Object.entries(row)) out[k] = v && typeof v === 'object' && typeof v.__blob === 'string' ? await (await fetch(v.__blob)).blob() : v
  return out
}

const readLocal = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

export async function createBackup(onProgress) {
  const tables = {}
  for (const name of TABLES) {
    onProgress?.(`Packing ${name}…`)
    const rows = await db.table(name).toArray()
    const live = name === 'stats' || name === 'meanings' ? rows : rows.filter((r) => !r.deleted)
    tables[name] = []
    for (const r of live) tables[name].push(await packRow(r))
  }
  const data = {
    app: 'shruti',
    version: 1,
    exportedAt: new Date().toISOString(),
    tables,
    local: { settings: readLocal(LOCAL_KEYS.settings), progress: readLocal(LOCAL_KEYS.progress) },
  }
  const counts = { books: tables.books.length, pages: tables.pages.length, words: tables.vocab.length }
  return { blob: new Blob([JSON.stringify(data)], { type: 'application/json' }), counts }
}

// Save the backup with the browser's normal download (works on PC, iPad and phones)
export async function downloadBackup(onProgress) {
  const { blob, counts } = await createBackup(onProgress)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `shruti-backup-${new Date().toLocaleDateString('en-CA')}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return { ...counts, size: blob.size }
}

// Read a backup file and add everything to this device.
// Same item on both: the backup's copy is kept. Reading position: the newer one wins.
export async function restoreBackup(file, onProgress) {
  let data
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new Error('This file is not a Shruti backup.')
  }
  if (data?.app !== 'shruti' || !data.tables) throw new Error('This file is not a Shruti backup.')
  if (data.version > 1) throw new Error('This backup was made by a newer version of Shruti. Update the app first.')

  for (const name of TABLES) {
    const rows = data.tables[name] || []
    if (!rows.length) continue
    onProgress?.(`Restoring ${name}…`)
    const unpacked = []
    for (const r of rows) unpacked.push(await unpackRow(r))
    if (name === 'stats') {
      // reading time per day: keep whichever copy has more
      for (const r of unpacked) {
        const mine = await db.stats.get(r.day)
        if (!mine || (r.seconds || 0) > (mine.seconds || 0)) await db.stats.put(r)
      }
    } else {
      await db.table(name).bulkPut(unpacked)
    }
  }

  const progress = { ...(readLocal(LOCAL_KEYS.progress) || {}) }
  for (const [id, p] of Object.entries(data.local?.progress || {})) {
    if (!progress[id] || (p.at || 0) > (progress[id].at || 0)) progress[id] = p
  }
  localStorage.setItem(LOCAL_KEYS.progress, JSON.stringify(progress))
  if (data.local?.settings) localStorage.setItem(LOCAL_KEYS.settings, JSON.stringify({ ...(readLocal(LOCAL_KEYS.settings) || {}), ...data.local.settings }))

  return { books: (data.tables.books || []).length, pages: (data.tables.pages || []).length, words: (data.tables.vocab || []).length }
}
