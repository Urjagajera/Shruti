import { createWorker } from 'tesseract.js'
import { authHeaders } from './auth'
import { flattenLighting, rotateCanvas, scaleCanvas } from './image'
import { dewarp } from './dewarp'
import { linesToText } from './lines'

// Text recognition with Tesseract (runs in the browser). One shared worker; jobs run in turn.
//
// What makes real photos readable:
//  - the page is flattened (dewarp.js): bent lines are what this reader handles worst
//  - uneven light is evened out (image.js)
//  - if the result looks poor, the page may be sideways, upside down or blurred: those are
//    tried and the best read kept
//  - paragraphs are rebuilt from where the lines sit on the page (lines.js)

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
        tessedit_pageseg_mode: '3', // find the text blocks on the page automatically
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
const SHARP_ENOUGH = 84 // below this the photo is probably blurred: also try it sharpened
const UPRIGHT = 55 // an upside-down page scores far lower (about 35), so above this it is the right way up
const LINE_MIN = 45 // lines below this are usually junk

async function read(worker, canvas) {
  const { data } = await worker.recognize(canvas, { rotateAuto: true }, { text: true, blocks: true })
  return data
}

// Rebuild the text from the lines it is reasonably sure about
function confidentText(data) {
  const items = []
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const l of para.lines || []) {
        const t = l.text.trim()
        if (!t) continue
        const letters = (t.match(/[A-Za-z]/g) || []).length
        // mostly letters and reasonably sure, or very sure
        if (!((l.confidence >= LINE_MIN && letters / t.length > 0.5) || l.confidence >= 75)) continue
        const { x0, x1, y0, y1 } = l.bbox
        const base = l.baseline || { x0, x1, y0: y1, y1 }
        const h = l.rowAttributes?.rowHeight || y1 - y0
        items.push({ text: t, score: l.confidence / 100, poly: [[x0, base.y0 - h], [x1, base.y1 - h], [x1, base.y1], [x0, base.y0]] })
      }
    }
  }
  return linesToText(items, { minScore: 0 }).text
}

// The reader can follow lines that run up or down the photo, but their order is then lost
function isSideways(data) {
  const lines = (data.blocks || []).flatMap((b) => b.paragraphs || []).flatMap((p) => p.lines || []).filter((l) => l.text.trim().length > 8)
  const tall = lines.filter((l) => l.bbox.y1 - l.bbox.y0 > l.bbox.x1 - l.bbox.x0).length
  return lines.length > 2 && tall > lines.length / 2
}

// How promising a read is: confidence weighted by how much real text it found
const score = (data) => (data.confidence || 0) * Math.min(1, ((data.text || '').match(/[A-Za-z]{3,}/g) || []).length / 15)

// `photo`: the page as a canvas (prepareForBasicReader). Returns { text, confidence } (0–100).
export function recognize(photo, onProgress) {
  const job = queue.then(async () => {
    reporter = onProgress
    try {
      const worker = await getWorker()
      let page = dewarp(photo)
      let best = await read(worker, flattenLighting(page))
      if (best.confidence < UPRIGHT || isSideways(best)) {
        // Maybe the page is sideways or upside down: compare quick reads of a smaller copy
        reporter?.({ label: 'Checking which way up the page is…', progress: 0 })
        const small = flattenLighting(scaleCanvas(photo, 1200))
        const trials = []
        for (const t of [0, 180, 90, 270]) {
          const data = await read(worker, rotateCanvas(small, t))
          const s = isSideways(data) ? 0 : score(data)
          trials.push({ turn: t, s })
          if (s >= GOOD_ENOUGH) break // clearly the right way up
        }
        const asIs = trials[0].s
        const winner = trials.sort((a, b) => b.s - a.s)[0]
        if (winner.turn !== 0 && winner.s > asIs * 1.2) {
          reporter?.({ label: 'Reading text…', progress: 0 })
          page = dewarp(rotateCanvas(photo, winner.turn))
          best = await read(worker, flattenLighting(page))
        }
      }
      if (best.confidence < SHARP_ENOUGH) {
        reporter?.({ label: 'Sharpening the photo…', progress: 0 })
        const data = await read(worker, flattenLighting(page, 1.5))
        if (score(data) > score(best)) best = data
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
    // a paragraph that stops mid-sentence and goes on in small letters is one paragraph
    .reduce((list, para) => {
      const last = list[list.length - 1]
      if (last && /[a-z,;]$/.test(last) && /^[a-z]/.test(para)) list[list.length - 1] = last + ' ' + para
      else list.push(para)
      return list
    }, [])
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
    err.again = info.again
    throw err
  }
  const { text } = await res.json()
  return { text: cleanText(text || '') }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let pauseUntil = 0 // "too many pages this minute": every page waits together
let dayLimitUntil = 0 // the free daily limit is used up: don't keep asking for a while
let busyUntil = 0 // Google stayed busy for one page: the next pages don't wait for it either, for a minute
const TRIES = 5
const BUSY_FOR = 45000 // Google busy for this long: the in-browser reader is the better choice

// Read a page photo (JPEG blob) exactly. Returns { text } or throws.
// Waiting a little for the exact reader beats a quick but wrong read, so when Google is
// busy or asks to slow down this waits and tries again. `onStatus(label)` says so.
export async function recognizeExact(jpeg, onStatus) {
  let busyMs = 0 // time lost to "busy" answers (waiting for the minute limit does not count)
  for (let n = 1; ; n++) {
    if (Date.now() < dayLimitUntil) throw Object.assign(new Error('limit-day'), { code: 'limit-day' })
    if (Date.now() < busyUntil) throw Object.assign(new Error('busy'), { code: 'busy' })
    while (Date.now() < pauseUntil) {
      const left = Math.ceil((pauseUntil - Date.now()) / 1000)
      onStatus?.(`Google's free limit for this minute is reached. Going on in ${left} s…`)
      await wait(Math.min(1000, left * 1000))
    }
    onStatus?.(n > 1 ? 'Reading the page again…' : 'Reading the page exactly…')
    const asked = Date.now()
    try {
      return await askExact(jpeg)
    } catch (err) {
      if (err.code === 'limit-day') dayLimitUntil = Date.now() + 10 * 60000
      if (err.code === 'blocked' && err.again && n < 2) continue // the other model was busy: it may still read it
      const passing = err.code === 'limit' || err.code === 'busy' || err.code === 'server-error' || !err.code // no code: the connection broke
      if (err.code !== 'limit') busyMs += Date.now() - asked
      if (passing && err.code !== 'limit' && (n >= TRIES || busyMs > BUSY_FOR)) busyUntil = Date.now() + 60000
      if (!passing || n >= TRIES || busyMs > BUSY_FOR || !navigator.onLine) throw err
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
        ? 'Google does not copy text from this published book'
        : 'Google is too busy right now'
