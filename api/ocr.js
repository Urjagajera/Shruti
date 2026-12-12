// POST /api/ocr  { image: "<base64 JPEG>" }  →  { text, model }
//
// Exact text from a page photo, read by Google's Gemini (free API key from
// https://aistudio.google.com/apikey). Far more accurate than the in-browser reader
// on real photos: curved pages, small print, shadows, uneven light.
//
// Environment (server only, never VITE_…):
//   GEMINI_API_KEY   the key; without it this endpoint answers 503 and the app uses
//                    the in-browser reader instead
//   GEMINI_MODEL     optional: a model to try first (default: Flash, then Flash-Lite)
//
// Note: page photos are sent to Google to be read. On the free tier Google may use
// what is sent to improve its products, so don't send pages with private information.

import { send, readJson, requireUser } from './_lib.js'

const API = 'https://generativelanguage.googleapis.com/v1beta'

const PROMPT = `This is a photo of a page from a book. Transcribe its text exactly, word for word.

Rules:
- Copy every word, number and punctuation mark exactly as printed. Do not fix spelling, do not summarise, do not add anything.
- Keep the reading order. Separate paragraphs with one blank line. Join the lines inside a paragraph with spaces.
- A word split by a hyphen at the end of a line: join it back into one word.
- Keep chapter titles and headings, each as its own paragraph.
- Leave out the page number, the running header or footer (book or chapter title repeated at the top or bottom), and any text from a neighbouring page that is only partly in the photo.
- Output only the page's text, nothing else: no quotes, no notes, no markdown.
- If there is no readable text, output nothing.`

export const ocrConfigured = () => Boolean(process.env.GEMINI_API_KEY)

let lastGood = null // the model that worked last time is tried first

// The newest "flash" model this key can use (only needed if the default name stops working)
async function findModel(key) {
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } })
  if (!r.ok) return null
  const { models = [] } = await r.json()
  const usable = models
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n) || n === 'gemini-flash-latest')
  if (usable.includes('gemini-flash-latest')) return 'gemini-flash-latest'
  const version = (n) => parseFloat(n.match(/[\d.]+/)[0])
  usable.sort((a, b) => version(b) - version(a) || Number(a.includes('lite')) - Number(b.includes('lite')))
  return usable[0] || null
}

// Models to try in order: if one is busy (Google says "high demand"), slow or retired,
// the next one reads the page instead. Flash is the most accurate; Flash-Lite is
// quicker and usually has room when Flash is busy.
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest']
const ATTEMPT_MS = 22000 // give up on one model after this long
const TOTAL_MS = 55000 // stay inside the function's 60 s limit

async function generate(key, model, image, ms) {
  return fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(ms),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/jpeg', data: image } }, { text: PROMPT }] }],
      generationConfig: { temperature: 0 },
    }),
  })
}

export default async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return send(res, 503, { error: 'not-configured' })
  if (req.method !== 'POST') return send(res, 405, { error: 'method' })
  if (!(await requireUser(req, res))) return // with login on: signed-in users only
  try {
    const { image } = await readJson(req)
    if (typeof image !== 'string' || image.length < 100) return send(res, 400, { error: 'no-image' })

    const started = Date.now()
    const models = [...new Set([lastGood, process.env.GEMINI_MODEL, ...DEFAULT_MODELS].filter(Boolean))]
    let lookedUp = false
    let lastStatus = 0
    for (let i = 0; i < models.length; i++) {
      const left = TOTAL_MS - (Date.now() - started)
      if (left < 3000) break
      const model = models[i]
      let r
      try {
        r = await generate(key, model, image, Math.min(ATTEMPT_MS, left))
      } catch (err) {
        console.warn('[shruti ocr]', model, err.name === 'TimeoutError' ? 'too slow' : err.message)
        lastStatus = 504
        continue
      }
      if (r.ok) {
        const data = await r.json()
        const parts = data.candidates?.[0]?.content?.parts || []
        const text = parts
          .filter((p) => !p.thought)
          .map((p) => p.text || '')
          .join('')
          .trim()
        lastGood = model
        return send(res, 200, { text, model })
      }
      lastStatus = r.status
      console.warn('[shruti ocr]', model, r.status, (await r.text()).slice(0, 300))
      if (r.status === 401 || r.status === 403) return send(res, 502, { error: 'bad-key', status: r.status })
      if ((r.status === 404 || r.status === 400) && !lookedUp) {
        // a model name may be retired: add the newest one this key can use
        lookedUp = true
        const found = await findModel(key)
        if (found && !models.includes(found)) models.push(found)
      }
      if (lastGood === model) lastGood = null
    }
    return send(res, lastStatus === 429 ? 429 : 503, { error: 'busy', status: lastStatus })
  } catch (err) {
    console.error('[shruti ocr]', err)
    return send(res, 500, { error: 'server-error', message: err.message })
  }
}
