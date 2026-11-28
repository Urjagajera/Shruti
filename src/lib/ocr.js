import { createWorker } from 'tesseract.js'

// One shared Tesseract worker; jobs run one at a time.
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
    workerPromise = createWorker('eng', 1, {
      logger: (m) => reporter?.({ label: STATUS_TEXT[m.status] || m.status, progress: m.progress ?? 0 }),
    }).catch((err) => {
      workerPromise = null
      throw err
    })
  }
  return workerPromise
}

export function recognize(canvas, onProgress) {
  const job = queue.then(async () => {
    reporter = onProgress
    try {
      const worker = await getWorker()
      const { data } = await worker.recognize(canvas)
      return cleanText(data.text)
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
    .replace(/(\w)[-­]\n(\w)/g, '$1$2') // words split across lines
    .split(/\n\s*\n/)
    .map((para) => para.replace(/\s*\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
}
