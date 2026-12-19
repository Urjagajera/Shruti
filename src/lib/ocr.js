import { createWorker } from 'tesseract.js'
import { authHeaders } from './auth'
import { rotateCanvas, scaleCanvas } from './image'

// Text recognition with Tesseract (runs in the browser). One shared worker; jobs run in turn.
//
// What makes real photos readable:
//  - the photo arrives upright and cleaned (see image.js: rotation note, crop, lighting)
//  - if the result looks poor, the other three rotations are tried and the best one kept
//    (photos taken sideways or upside down)
//  - lines the reader is unsure about (table edges, the next page, shadows) are dropped

let workerPromise = null
let reporter = null
let queue = Promise.resolve()

const STATUS_TEXT = {
  'loading tesseract core': 'Loading text reader…',
  'initializing tesseract': 'Starting text reader…',
  'loading language traineddata': 'Loading English language data…',
  'initializing api': 'Starting text reader…',
  'recognizing text': 'Reading text…',
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await createWorker('eng', 1, {
        logger: (m) => reporter?.({ label: STATUS_TEXT[m.status] || m.status, progress: m.progress ?? 0 }),
      })
      await worker.setParameters({
        preserve_interword_spaces: '1',
      })
      return worker
    })().catch((err) => {
      workerPromise = null
      throw err
    })
  }
  return workerPromise
}

const GOOD_ENOUGH = 75 // average confidence that counts as a clean read
const UPRIGHT = 55 // an upside-down page scores far lower (about 35), so above this it is the right way up
const LINE_MIN = 45 // lines below this are usually junk

// `layout` '3' finds the text blocks by itself, '6' takes the page as one block of text
async function read(worker, canvas, layout = '3') {
  await worker.setParameters({ tessedit_pageseg_mode: layout })
  const { data } = await worker.recognize(canvas, { rotateAuto: true }, { text: true, blocks: true })
  return data
}

// Rebuild the text from confident lines only, keeping paragraphs
function confidentText(data) {
  const paragraphs = []
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      const lines = (para.lines || [])
        .filter((l) => {
          const t = l.text.trim()
          if (!t) return false
          const letters = (t.match(/[A-Za-z]/g) || []).length
          // mostly letters and reasonably sure, or very sure
          return (l.confidence >= LINE_MIN && letters / t.length > 0.5) || l.confidence >= 75
        })
        .map((l) => l.text)
      if (lines.length) paragraphs.push(lines.join(''))
    }
  }
  return paragraphs.length ? paragraphs.join('\n\n') : data.text
}

const SCATTERED = 12 // a book page has a few blocks of text; this many means it was cut to pieces
const textBlocks = (data) => (data.blocks || []).filter((b) => /[A-Za-z]{3}/.test(b.text || '')).length

// How promising a read is: confidence weighted by how much real text it found
const score = (data) => (data.confidence || 0) * Math.min(1, ((data.text || '').match(/[A-Za-z]{3,}/g) || []).length / 15)

// `canvas` may be one image or a list of versions of the same page (e.g. with and
// without the lighting fix). Returns { text, confidence } (confidence 0–100).
export function recognize(canvas, onProgress) {
  const versions = Array.isArray(canvas) ? canvas.filter(Boolean) : [canvas]
  const job = queue.then(async () => {
    reporter = onProgress
    try {
      const worker = await getWorker()
      let page = versions[0]
      let turn = 0
      let best = await read(worker, page)
      if (best.confidence < UPRIGHT) {
        // Maybe the page is sideways or upside down: compare quick reads of a smaller copy
        reporter?.({ label: 'Checking which way up the page is…', progress: 0 })
        const small = scaleCanvas(page, 1200)
        const trials = []
        for (const t of [0, 180, 90, 270]) {
          const data = await read(worker, rotateCanvas(small, t))
          trials.push({ turn: t, s: score(data) })
          if (score(data) >= GOOD_ENOUGH) break // clearly the right way up
        }
        const asIs = trials[0].s
        const winner = trials.sort((a, b) => b.s - a.s)[0]
        if (winner.turn !== 0 && winner.s > asIs * 1.2) {
          reporter?.({ label: 'Reading text…', progress: 0 })
          turn = winner.turn
          page = rotateCanvas(page, turn)
          best = await read(worker, page)
        }
      }
      if (best.confidence < GOOD_ENOUGH) {
        reporter?.({ label: 'Trying the photo another way…', progress: 0 })
        if (textBlocks(best) >= SCATTERED) {
          // Strongly curved lines were cut into many pieces, which come out in the wrong
          // order: read the page as one block instead
          const whole = await read(worker, page, '6')
          if (score(whole) > score(best) * 0.9) best = whole
        } else {
          for (const version of versions.slice(1)) {
            const data = await read(worker, rotateCanvas(version, turn))
            if (score(data) > score(best)) best = data
          }
        }
      }
      return { text: cleanText(confidentText(best)), confidence: Math.round(best.confidence || 0) }
    } finally {
      reporter = null
    }
  })
  queue = job.catch(() => {})
  return job
}

// Turn Tesseract's line-by-line output into flowing paragraphs.
export function cleanText(raw) {
  return raw
    .replace(/\r/g, '')
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/(\w)[-­]\n(\w)/g, '$1$2') // words split across lines
    .split(/\n\s*\n/)
    .map((para) => para.replace(/\s*\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
}

// ---------- exact reader (online, Gemini via /api/ocr) ----------

let exactAvailable = null // null = not checked yet

// Is the exact reader set up on this site, and are we online?
export async function exactReaderReady() {
  if (!navigator.onLine) return false
  if (exactAvailable === null) {
    try {
      const r = await fetch('/api/health', { cache: 'no-store' })
      if (!r.ok) return true // server hiccup: try the exact reader anyway, it says if it isn't set up
      exactAvailable = Boolean((await r.json()).ocr)
    } catch {
      return false // try again next time
    }
  }
  return exactAvailable
}

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1])
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(blob)
  })

// One question to the server: the text, or an error with `code` and maybe `retryAfter`
async function askExact(jpeg) {
  const res = await fetch('/api/ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ image: await toBase64(jpeg) }),
    cache: 'no-store',
    signal: AbortSignal.timeout(65000), // the server gives up at about 50 s
  })
  if (!res.ok) {
    let info = {}
    try { info = await res.json() } catch { /* not JSON */ }
    if (info.error === 'not-configured') exactAvailable = false
    const err = new Error(info.error || 'http-' + res.status)
    err.code = info.error || (res.status >= 500 ? 'busy' : 'failed')
    err.retryAfter = info.retryAfter
    throw err
  }
  const { text } = await res.json()
  return { text: cleanText(text || '') }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let pauseUntil = 0 // "too many pages this minute": every page waits together
let dayLimitUntil = 0 // the free daily limit is used up: don't keep asking for a while
const TRIES = 5

// Read a page photo (JPEG blob) exactly. Returns { text } or throws.
// Waiting a little for the exact reader beats a quick but wrong read, so when Google is
// busy or asks to slow down this waits and tries again. `onStatus(label)` says so.
export async function recognizeExact(jpeg, onStatus) {
  for (let n = 1; ; n++) {
    if (Date.now() < dayLimitUntil) throw Object.assign(new Error('limit-day'), { code: 'limit-day' })
    while (Date.now() < pauseUntil) {
      const left = Math.ceil((pauseUntil - Date.now()) / 1000)
      onStatus?.(`Google's free limit for this minute is reached. Going on in ${left} s…`)
      await wait(Math.min(1000, left * 1000))
    }
    onStatus?.(n > 1 ? 'Reading the page again…' : 'Reading the page exactly…')
    try {
      return await askExact(jpeg)
    } catch (err) {
      if (err.code === 'limit-day') dayLimitUntil = Date.now() + 10 * 60000
      const passing = err.code === 'limit' || err.code === 'busy' || err.code === 'server-error' || !err.code // no code: the connection broke
      if (!passing || n >= TRIES || !navigator.onLine) throw err
      if (err.code === 'limit') {
        pauseUntil = Math.max(pauseUntil, Date.now() + (err.retryAfter || 20) * 1000)
      } else {
        onStatus?.('Google is busy. Trying again in a moment…')
        await wait(Math.min(12000, 2000 * n))
      }
    }
  }
}

// Why the exact reader could not be used, in words for the reader of the book
export const whyNotExact = (err) =>
  !navigator.onLine
    ? 'you are offline'
    : err?.code === 'limit-day'
      ? "Google's free limit for today is used up"
      : err?.code === 'blocked'
        ? 'Google would not read this page'
        : 'Google is too busy right now'
