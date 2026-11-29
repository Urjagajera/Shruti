// Book pages from a PDF (pdf.js, runs in the browser; loaded only when a PDF is chosen).
//
// Each PDF page becomes one book page:
//  - a picture of the page (saved with it, like a photo)
//  - its text: taken straight from the PDF when it has real text (exact),
//    or read from the picture when the PDF is a scan (same readers as photos)

import { cleanText } from './ocr'

let libPromise = null
function lib() {
  libPromise ||= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'), // the "legacy" build also works on older iPads
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    return pdfjs
  })
  return libPromise
}

// Open a PDF file → { doc, pages, close } (call close() when done, to free memory)
export async function openPdf(file) {
  const pdfjs = await lib()
  const data = new Uint8Array(await file.arrayBuffer())
  const task = pdfjs.getDocument({ data, isEvalSupported: false })
  const close = () => task.destroy().catch(() => {})
  try {
    const doc = await task.promise
    return { doc, pages: doc.numPages, close }
  } catch (err) {
    close()
    throw err
  }
}

// Draw page n (1-based) as a JPEG, longest side about `side` pixels
export async function renderPage(doc, n, side = 2000) {
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(4, side / Math.max(base.width, base.height))
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff' // transparent PDFs would otherwise turn black in a JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport }).promise
  page.cleanup()
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the PDF page'))), 'image/jpeg', 0.9),
  )
  canvas.width = canvas.height = 0 // free the memory (iPads have little to spare)
  return blob
}

// The real text of page n, with paragraphs; '' if the page is only a picture (a scan)
export async function pageText(doc, n) {
  const page = await doc.getPage(n)
  const { items } = await page.getTextContent()
  const lines = []
  let line = null
  for (const it of items) {
    if (typeof it.str !== 'string') continue
    const y = it.transform[5]
    const size = Math.abs(it.transform[3]) || it.height || 10
    if (!line) line = { text: '', y, size }
    // a new line when the item sits clearly lower or higher than the current one
    else if (Math.abs(y - line.y) > size * 0.6 && line.text.trim()) {
      lines.push(line)
      line = { text: '', y, size }
    }
    line.text += it.str
    line.size = Math.max(line.size, size)
    if (it.hasEOL) {
      lines.push(line)
      line = null
    }
  }
  if (line?.text.trim()) lines.push(line)
  const real = lines.filter((l) => l.text.trim())
  if (!real.length) return ''

  // usual distance between lines; a much bigger gap starts a new paragraph
  const gaps = []
  for (let i = 1; i < real.length; i++) gaps.push(Math.abs(real[i - 1].y - real[i].y))
  // (the lower middle value, so a page with few lines isn't thrown off by one big gap)
  const usual = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor((gaps.length - 1) / 2)] : 0
  let out = real[0].text.trim()
  for (let i = 1; i < real.length; i++) {
    const gap = gaps[i - 1]
    const prev = real[i - 1].text.trim()
    const newPara = gap > usual * 1.45 || (/[.!?:"”]$/.test(prev) && prev.length < 0.6 * Math.max(...real.map((l) => l.text.trim().length)))
    out += (newPara ? '\n\n' : '\n') + real[i].text.trim()
  }
  const text = cleanText(out)
  // only a few stray characters (page number, a watermark): treat the page as a scan
  return (text.match(/[A-Za-z]/g) || []).length >= 25 ? text : ''
}
