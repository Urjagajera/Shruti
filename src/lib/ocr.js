import { createWorker } from 'tesseract.js'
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
const LINE_MIN = 45 // lines below this are usually junk

async function read(worker, canvas) {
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
      let best = { data: await read(worker, versions[0]), turn: 0, version: 0 }
      // Not confident? Try the other versions of the photo and keep the best read
      for (let v = 1; v < versions.length && best.data.confidence < GOOD_ENOUGH; v++) {
        reporter?.({ label: 'Trying the photo another way…', progress: 0 })
        const data = await read(worker, versions[v])
        if (score(data) > score(best.data)) best = { data, turn: 0, version: v }
      }
      canvas = versions[best.version]
      if (best.data.confidence < GOOD_ENOUGH) {
        // Maybe the page is sideways or upside down: compare quick reads of a smaller copy
        reporter?.({ label: 'Checking which way up the page is…', progress: 0 })
        const small = scaleCanvas(canvas, 1200)
        const trials = [{ turn: 0, s: score(await read(worker, small)) }]
        for (const turn of [90, 180, 270]) trials.push({ turn, s: score(await read(worker, rotateCanvas(small, turn))) })
        trials.sort((a, b) => b.s - a.s)
        const winner = trials[0]
        if (winner.turn !== 0 && winner.s > trials.find((t) => t.turn === 0).s * 1.2) {
          reporter?.({ label: 'Reading text…', progress: 0 })
          best = { data: await read(worker, rotateCanvas(canvas, winner.turn)), turn: winner.turn }
        }
      }
      return { text: cleanText(confidentText(best.data)), confidence: Math.round(best.data.confidence || 0) }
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
