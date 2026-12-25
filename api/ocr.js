// POST /api/ocr  { image: "<base64 JPEG>" }  →  { text, model }
//
// Exact text from a page photo, read by Google's Gemini (free API key from
// https://aistudio.google.com/apikey). Far more accurate than the in-browser reader
// on real photos: curved pages, small print, shadows, uneven light.
//
// Errors the app acts on:
//   429 { error: 'limit', retryAfter }  too many pages this minute: wait that many seconds
//   429 { error: 'limit-day' }          the free daily limit is used up
//   503 { error: 'busy' }               Google is overloaded: worth trying again
//   422 { error: 'blocked', again }     Google would not give this page's text (it holds back
//                                       text of well-known books); again: another model was busy
//
// Environment (server only, never VITE_…):
//   GEMINI_API_KEY   the key; without it this endpoint answers 503 and the app uses
//                    the in-browser reader instead
//   GEMINI_MODEL     optional: a model to try first (default: Flash-Lite, then Flash)
//
// Note: page photos are sent to Google to be read. On the free tier Google may use
// what is sent to improve its products, so don't send pages with private information.

import { send, readJson, requireUser } from './_lib.js'

const API = 'https://generativelanguage.googleapis.com/v1beta'

const PROMPT = `This is a photo of a page from a book. Transcribe its text exactly, word for word.

Rules:
- Copy every word, number and punctuation mark exactly as printed. Do not fix spelling, do not summarise, do not add anything.
- Keep single quotation marks single and double ones double, and keep long dashes long.
- Read every line to both ends, also where the page curves, is blurred or lies in shadow.
- Keep the reading order. Separate paragraphs with one blank line. Join the lines inside a paragraph with spaces.
- A word split by a hyphen at the end of a line: join it back into one word.
- Keep chapter titles and headings, each as its own paragraph.
- Leave out the page number and the running header or footer. A running header is one short line alone at the very top edge, above the text and often in small capitals or italics: the book's name, the author or the chapter's name. Never include it, even if it looks like a title. (A real chapter title is larger and stands directly above its text: keep that.)
- Leave out text from a neighbouring page that is only partly in the photo.
- Output only the page's text, nothing else: no quotes around it, no notes, no markdown.
- If there is no readable text, output nothing.`

export const ocrConfigured = () => Boolean(process.env.GEMINI_API_KEY)

// Flash-Lite first: in tests it copied even dark, curved, blurred pages word for word in
// 2 to 6 seconds, while Flash was often overloaded (errors or a minute of silence).
const DEFAULT_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest']
const HEAD_START_MS = 8000 // no answer after this long: also ask the next model, first answer wins
const PATIENCE_MS = 15000 // every other model has failed: how long the last one may still take
const TOTAL_MS = 50000 // stay inside the function's 60 s limit

// Copying text needs no long "thinking"; the least each model allows is also the fastest
const thinkingFor = (model) => (/lite/.test(model) ? 'minimal' : 'low')

// Models that just failed wait at the back of the line: model → time it may go first again
const resting = new Map()
const dayLimit = new Set() // resting because its free daily limit is used up
function rest(model, ms, daily = false) {
  resting.set(model, Date.now() + ms)
  if (daily) dayLimit.add(model)
  else dayLimit.delete(model)
}
const isResting = (model) => (resting.get(model) || 0) > Date.now()

class ReadError extends Error {
  constructor(kind, extra = {}) {
    super(kind)
    this.kind = kind // 'limit' | 'limit-day' | 'busy' | 'bad-key' | 'retired' | 'blocked' | 'empty'
    Object.assign(this, extra)
  }
}

// The newest "flash" model this key can use (only needed if the default names stop working)
async function findModel(key, signal) {
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal })
  if (!r.ok) return null
  const { models = [] } = await r.json()
  const usable = models
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n))
  const version = (n) => parseFloat(n.match(/[\d.]+/)[0])
  usable.sort((a, b) => version(b) - version(a) || Number(b.includes('lite')) - Number(a.includes('lite')))
  return usable[0] || null
}

// What a "429 too many requests" answer means: this minute, or the whole day?
function limitFrom(body) {
  const details = body?.error?.details || []
  const ids = details.flatMap((d) => d.violations || []).map((v) => v.quotaId || '')
  if (ids.some((id) => /PerDay/i.test(id))) return new ReadError('limit-day')
  const delay = parseFloat(details.find((d) => d.retryDelay)?.retryDelay) || 20
  return new ReadError('limit', { retryAfter: Math.min(60, Math.ceil(delay) + 1) })
}

// One model reads the page: returns its text or throws a ReadError
async function readWith(key, model, image, signal, thinking = thinkingFor(model)) {
  const generationConfig = { temperature: 0, maxOutputTokens: 16384 }
  if (thinking) generationConfig.thinkingConfig = { thinkingLevel: thinking }
  const r = await fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal,
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: image } }, { text: PROMPT }] }],
      generationConfig,
    }),
  })
  if (!r.ok) {
    const raw = await r.text()
    let body = null
    try { body = JSON.parse(raw) } catch { /* not JSON */ }
    // an older or newer model may not know this setting: ask again without it
    if (r.status === 400 && thinking && /thinking/i.test(raw)) return readWith(key, model, image, signal, null)
    console.warn('[shruti ocr]', model, r.status, raw.slice(0, 300))
    if (r.status === 429) throw limitFrom(body)
    if (r.status === 401 || r.status === 403 || /API[ _]key/i.test(body?.error?.message || '')) throw new ReadError('bad-key')
    if (r.status === 404 || r.status === 400) throw new ReadError('retired')
    throw new ReadError('busy')
  }
  const data = await r.json()
  const candidate = data.candidates?.[0]
  const text = (candidate?.content?.parts || [])
    .filter((p) => !p.thought)
    .map((p) => p.text || '')
    .join('')
    .trim()
  // anything but a normal finish means missing or cut-off text
  if (candidate?.finishReason !== 'STOP') {
    console.warn('[shruti ocr]', model, 'stopped:', candidate?.finishReason || data.promptFeedback?.blockReason)
    throw new ReadError('blocked')
  }
  if (!text) throw new ReadError('empty')
  return text
}

// Ask the models in order. The next one starts when one fails, or when it is taking long;
// the first good answer wins and the others are cancelled.
export async function readPage(key, image) {
  const wanted = [...new Set([process.env.GEMINI_MODEL, ...DEFAULT_MODELS].filter(Boolean))]
  if (wanted.every((m) => isResting(m) && dayLimit.has(m))) throw new ReadError('limit-day')
  const models = [...wanted.filter((m) => !isResting(m)), ...wanted.filter(isResting)]
  const stop = new AbortController()
  const started = Date.now()

  return new Promise((resolve, reject) => {
    const errors = []
    let next = 0
    let running = 0
    let lookingUp = false
    let lookedUp = false
    let settled = false
    let timer = null
    let patience = null

    const finish = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(deadline)
      clearTimeout(patience)
      fn(value)
      stop.abort()
    }
    const giveUp = () => {
      const has = (kind) => errors.find((e) => e.kind === kind)
      // a model looked and found nothing to read: a blank page or a picture
      if (has('empty')) return finish(resolve, { text: '', model: null })
      const limits = errors.filter((e) => e.kind === 'limit').sort((a, b) => a.retryAfter - b.retryAfter)
      const blocked = has('blocked')
      if (blocked) blocked.again = Boolean(limits[0] || has('busy')) // another model may still read it
      const worst = has('bad-key') || blocked || limits[0] || has('busy') || has('limit-day') || new ReadError('busy')
      finish(reject, worst)
    }
    const outOfTime = () => {
      models.slice(0, next).forEach((m) => !errors.some((e) => e.model === m) && rest(m, 60000))
      errors.push(new ReadError('busy'))
      giveUp()
    }
    const deadline = setTimeout(outOfTime, TOTAL_MS)

    const startNext = () => {
      clearTimeout(timer)
      if (settled) return
      if (next >= models.length) {
        if (!running && !lookingUp) giveUp()
        else if (errors.length && !patience) patience = setTimeout(outOfTime, PATIENCE_MS)
        return
      }
      const model = models[next++]
      running++
      const began = Date.now()
      timer = setTimeout(startNext, HEAD_START_MS)
      readWith(key, model, image, stop.signal)
        .then((text) => {
          if (settled) return
          resting.delete(model)
          dayLimit.delete(model)
          // a model that lost its head start is overloaded: let the winner go first for a while
          models.slice(0, next).forEach((m) => m !== model && !errors.some((e) => e.model === m) && began - started >= HEAD_START_MS - 500 && rest(m, 60000))
          finish(resolve, { text, model })
        })
        .catch((err) => {
          if (settled) return
          const e = err instanceof ReadError ? err : new ReadError('busy')
          e.model = model
          errors.push(e)
          if (e.kind === 'bad-key') return giveUp()
          if (e.kind === 'limit') rest(model, e.retryAfter * 1000)
          if (e.kind === 'limit-day') rest(model, 30 * 60000, true)
          if (e.kind === 'busy') rest(model, 60000)
          if (e.kind === 'retired' && !lookedUp) {
            // a model name may be gone: add the newest one this key can use
            lookedUp = true
            lookingUp = true
            findModel(key, stop.signal)
              .then((found) => found && !models.includes(found) && models.push(found))
              .catch(() => {})
              .finally(() => {
                lookingUp = false
                if (!running) startNext()
              })
          }
          running--
          startNext()
        })
    }
    startNext()
  })
}

const STATUS = { limit: 429, 'limit-day': 429, 'bad-key': 502, blocked: 422 }

export default async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return send(res, 503, { error: 'not-configured' })
  if (req.method !== 'POST') return send(res, 405, { error: 'method' })
  if (!(await requireUser(req, res))) return // with login on: signed-in users only
  try {
    const { image } = await readJson(req)
    if (typeof image !== 'string' || image.length < 100) return send(res, 400, { error: 'no-image' })
    return send(res, 200, await readPage(key, image))
  } catch (err) {
    if (err instanceof ReadError) return send(res, STATUS[err.kind] || 503, { error: STATUS[err.kind] ? err.kind : 'busy', retryAfter: err.retryAfter, again: err.again })
    console.error('[shruti ocr]', err)
    return send(res, 500, { error: 'server-error', message: err.message })
  }
}

// For tests only: forget which models are resting
export const resetForTests = () => (resting.clear(), dayLimit.clear())
