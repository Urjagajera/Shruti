import { useSyncExternalStore } from 'react'
import { db, onLocalChange, markAllDirty } from '../db'
import { getAllProgress, replaceAllProgress } from '../lib/progress'

// "Online copy": keeps this device's library in sync with Shruti's own API
// (Vercel functions + Neon PostgreSQL), protected by a passcode. No login screen.
//
// Each device stores the passcode (and a sync cursor) in localStorage. Rows that
// changed locally have dirty=1; they are sent up, then everything other devices
// changed comes down. Page photos and covers travel separately via /api/blob.

const KEY = 'shruti-online'
const TABLES = ['books', 'pages', 'marks', 'vocab']
const BLOB_FIELD = { books: 'coverBlob', pages: 'imageBlob' }
// fields that stay on this device (images travel separately; the others are
// left over from an older sync design and may still exist in some saved books)
const LOCAL_ONLY = ['dirty', 'coverBlob', 'imageBlob', 'coverPath', 'oldCoverPath', 'imagePath']
const PUSH_CHUNK = 150

// ---------- saved connection ----------

function loadConfig() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    return null
  }
}
function saveConfig(cfg) {
  if (cfg) localStorage.setItem(KEY, JSON.stringify(cfg))
  else localStorage.removeItem(KEY)
}
export const isConnected = () => Boolean(loadConfig()?.passcode)

// ---------- status for the UI ----------

let status = { state: isConnected() ? 'idle' : 'off', lastSynced: loadConfig()?.lastSynced || null, error: null }
const listeners = new Set()
function setStatus(patch) {
  status = { ...status, ...patch }
  listeners.forEach((fn) => fn())
}
export function useOnlineStatus() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => status,
  )
}

// ---------- talking to the API ----------

class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code)
    this.status = status
    this.code = code
  }
}

async function api(path, { method = 'GET', body, passcode, raw = false } = {}) {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: { 'x-shruti-passcode': passcode ?? loadConfig()?.passcode ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  })
  if (!res.ok) {
    let info = {}
    try {
      info = await res.json()
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, info.error || 'http-' + res.status, info.message)
  }
  return raw ? res.blob() : res.json()
}

// Is the online copy set up on this site, and is this passcode right?
export async function checkServer(passcode) {
  try {
    return await api('health', { passcode })
  } catch {
    return { ok: false, configured: false, passcodeOk: false, unreachable: true }
  }
}

const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

// ---------- connect / disconnect ----------

export async function connect(passcode) {
  const health = await checkServer(passcode)
  if (health.unreachable) throw new Error('Could not reach the online copy. Check your internet connection.')
  if (!health.configured) throw new Error('The online copy is not set up on this site yet (DATABASE_URL and SHRUTI_PASSCODE are missing on the server).')
  if (!health.passcodeOk) throw new Error('That passcode is not right.')
  saveConfig({ passcode, cursor: 0, lastSynced: null })
  // Send everything on this device up on the first sync, then bring the rest down
  await markAllDirty()
  startOnlineSync()
  await syncNow()
}

export function disconnect() {
  stopOnlineSync()
  saveConfig(null)
  setStatus({ state: 'off', lastSynced: null, error: null })
}

// ---------- the sync itself ----------

let inflight = null // the sync running now
let queued = null // one more sync to run right after it

// Resolves only when the data has really arrived: if a sync is already running,
// one more runs after it (so changes made meanwhile are included) and we wait for that.
export function syncNow() {
  if (inflight) {
    queued ||= inflight.then(() => {
      queued = null
      return syncNow()
    })
    return queued
  }
  inflight = runSync().finally(() => {
    inflight = null
  })
  return inflight
}

async function runSync() {
  const cfg = loadConfig()
  if (!cfg?.passcode) return
  if (!navigator.onLine) return setStatus({ state: 'offline' })
  setStatus({ state: 'syncing', error: null })
  try {
    await push()
    await pull()
    const lastSynced = Date.now()
    saveConfig({ ...loadConfig(), lastSynced })
    setStatus({ state: 'idle', lastSynced })
  } catch (err) {
    console.error('Online copy sync failed', err)
    if (err.status === 401) {
      // passcode changed on the server: stop until the reader enters the new one
      stopOnlineSync()
      setStatus({ state: 'locked', error: 'The passcode has changed. Enter the new passcode in Settings.' })
    } else {
      setStatus({ state: navigator.onLine ? 'error' : 'offline', error: err.message })
    }
  }
}

function toRecord(tbl, row, refPatch) {
  const data = {}
  for (const [k, v] of Object.entries(row)) if (!LOCAL_ONLY.includes(k) && k !== 'updatedAt' && k !== 'deleted' && !(v instanceof Blob)) data[k] = v
  Object.assign(data, refPatch)
  return { tbl, id: row.id, data, updated_at: row.updatedAt || 0, deleted: Boolean(row.deleted) }
}

async function push() {
  const changes = []
  const cleanups = [] // [table, snapshot row, extra fields to store locally]
  for (const tbl of TABLES) {
    const table = db.table(tbl)
    const field = BLOB_FIELD[tbl]
    for (const row of await table.where('dirty').equals(1).toArray()) {
      const refPatch = {}
      if (field) {
        const refField = field + 'Ref'
        if (!row.deleted && row[field] instanceof Blob) {
          let ref = row[refField]
          if (!ref) {
            // a photo this device hasn't uploaded yet
            const id = `${tbl}/${row.id}/${field}`
            await api('blob', { method: 'POST', body: { id, mime: row[field].type || 'image/jpeg', data: await blobToBase64(row[field]), updatedAt: row.updatedAt || Date.now() } })
            ref = `${id}@${row.updatedAt || Date.now()}`
          }
          refPatch[refField] = ref
        } else {
          refPatch[refField] = null
        }
      }
      changes.push(toRecord(tbl, row, refPatch))
      cleanups.push([table, row, refPatch])
    }
  }
  for (let i = 0; i < changes.length; i += PUSH_CHUNK) {
    await api('sync', { method: 'POST', body: { changes: changes.slice(i, i + PUSH_CHUNK) } })
  }
  // clear dirty only if nothing changed locally while uploading
  for (const [table, snap, extra] of cleanups) {
    await db.transaction('rw', table, async () => {
      const now = await table.get(snap.id)
      if (!now) return
      if (now.updatedAt === snap.updatedAt) await table.update(snap.id, { ...extra, dirty: 0 })
      else await table.update(snap.id, extra)
    })
  }
}

async function pull() {
  let since = loadConfig()?.cursor || 0
  let first = true
  for (;;) {
    const body = { pull: true, since }
    if (first) {
      // small things travel whole and are merged on the server
      body.progress = getAllProgress()
      body.stats = await db.stats.toArray()
    }
    const res = await api('sync', { method: 'POST', body })
    if (first) {
      if (res.progress) replaceAllProgress(res.progress)
      if (res.stats?.length) await db.stats.bulkPut(res.stats)
      first = false
    }
    for (const c of res.changes || []) await applyRemote(c)
    since = res.cursor
    saveConfig({ ...loadConfig(), cursor: since })
    if (!res.more) break
  }
}

async function applyRemote(c) {
  if (!TABLES.includes(c.tbl)) return
  const table = db.table(c.tbl)
  const local = await table.get(c.id)
  if (local && (local.updatedAt || 0) >= c.updated_at) return // this device already has it (or newer)

  const row = { ...c.data, id: c.id, updatedAt: c.updated_at, deleted: c.deleted ? 1 : 0, dirty: 0 }
  const field = BLOB_FIELD[c.tbl]
  if (field) {
    const ref = c.data[field + 'Ref']
    if (!ref || c.deleted) row[field] = null
    else if (local && local[field + 'Ref'] === ref && local[field]) row[field] = local[field]
    else {
      try {
        row[field] = await api(`blob?id=${encodeURIComponent(ref.split('@')[0])}`, { raw: true })
      } catch (err) {
        if (err.status !== 404) throw err
        row[field] = null
      }
    }
  }
  await table.put(row)
}

// ---------- run automatically ----------

let debounce = null
let interval = null
let unsubscribe = null
const onOnline = () => syncNow()
const onVisible = () => document.visibilityState === 'visible' && syncNow()

export function startOnlineSync() {
  if (!isConnected()) return
  stopOnlineSync()
  setStatus({ state: 'idle', error: null })
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible) // e.g. switching back to Shruti on the iPad
  interval = setInterval(syncNow, 2 * 60_000)
  unsubscribe = onLocalChange(() => {
    clearTimeout(debounce)
    debounce = setTimeout(syncNow, 4000)
  })
  syncNow()
}

export function stopOnlineSync() {
  window.removeEventListener('online', onOnline)
  document.removeEventListener('visibilitychange', onVisible)
  clearInterval(interval)
  clearTimeout(debounce)
  unsubscribe?.()
  unsubscribe = null
}
