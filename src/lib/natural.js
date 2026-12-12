// Natural voices: human-sounding speech from Gemini, made on the server (/api/tts).
// Spoken passages are kept on the device (Cache Storage), so listening again is instant,
// free and works offline.

import { authHeaders } from './auth'

// 2 female + 2 male. `fallback` is the gender of the device voice used when offline.
export const NATURAL_VOICES = [
  { id: 'gemini:Kore', name: 'Kore', gender: 'female', note: 'Calm, clear' },
  { id: 'gemini:Aoede', name: 'Aoede', gender: 'female', note: 'Warm, light' },
  { id: 'gemini:Charon', name: 'Charon', gender: 'male', note: 'Deep, steady' },
  { id: 'gemini:Puck', name: 'Puck', gender: 'male', note: 'Bright, lively' },
]
export const isNaturalId = (id) => typeof id === 'string' && id.startsWith('gemini:')
export const naturalVoice = (id) => NATURAL_VOICES.find((v) => v.id === id) || null

let available = null // null = not checked yet
const listeners = new Set()

// Is the natural voice set up on this site? (cached; online check once per session)
export async function naturalReady() {
  if (available !== null) return available
  if (!navigator.onLine) return false
  try {
    const r = await fetch('/api/health', { cache: 'no-store' })
    if (!r.ok) return false
    available = Boolean((await r.json()).tts)
    listeners.forEach((fn) => fn(available))
  } catch {
    return false
  }
  return available
}
export const naturalKnown = () => available
export function onNaturalChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ---------- saved audio ----------
const CACHE = 'shruti-voice-v1'
const MAX_SAVED = 400 // passages kept on the device (oldest are removed)

async function hash(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('')
}
const cacheOk = () => typeof caches !== 'undefined' && window.isSecureContext

async function saved(key) {
  if (!cacheOk()) return null
  try {
    const c = await caches.open(CACHE)
    const r = await c.match(key)
    return r ? await r.blob() : null
  } catch {
    return null
  }
}
async function save(key, blob) {
  if (!cacheOk()) return
  try {
    const c = await caches.open(CACHE)
    await c.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/wav' } }))
    const keys = await c.keys()
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_SAVED))) await c.delete(k)
  } catch {
    /* storage full: just don't save */
  }
}

// Speech for `text` → a WAV blob. Throws when offline / not set up / busy.
export async function fetchSpeech(text, voiceName) {
  const key = `/voice-cache/${await hash(`${voiceName}|${text}`)}`
  const hit = await saved(key)
  if (hit) return hit
  if (!navigator.onLine) throw Object.assign(new Error('offline'), { code: 'offline' })
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ text, voice: voiceName }),
    cache: 'no-store',
    signal: AbortSignal.timeout(65000),
  })
  if (!res.ok) {
    let info = {}
    try {
      info = await res.json()
    } catch {
      /* not JSON */
    }
    if (info.error === 'not-configured') available = false
    throw Object.assign(new Error(info.error || 'http-' + res.status), { code: info.error || res.status })
  }
  const blob = await res.blob()
  save(key, blob)
  return blob
}

// A tiny silent WAV: played during a tap so iPads allow the voice to play later on its own
export const SILENCE =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQAAAAA='
