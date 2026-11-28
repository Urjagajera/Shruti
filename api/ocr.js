// POST /api/ocr  { image: "<base64 JPEG>" }  →  { text, model }
//
// Exact text from a page photo, read by Google's Gemini (free API key from
// https://aistudio.google.com/apikey). Far more accurate than the in-browser reader
// on real photos: curved pages, small print, shadows, uneven light.
//
// Environment (server only, never VITE_…):
//   GEMINI_API_KEY   the key; without it this endpoint answers 503 and the app uses
//                    the in-browser reader instead
//   GEMINI_MODEL     optional, e.g. "gemini-flash-latest" (the default)
//
// Note: page photos are sent to Google to be read. On the free tier Google may use
// what is sent to improve its products, so don't send pages with private information.

import { send, readJson } from './_lib.js'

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

let modelCache = null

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

async function generate(key, model, image) {
  return fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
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
  try {
    const { image } = await readJson(req)
    if (typeof image !== 'string' || image.length < 100) return send(res, 400, { error: 'no-image' })

    let model = modelCache || process.env.GEMINI_MODEL || 'gemini-flash-latest'
    let r = await generate(key, model, image)
    if (r.status === 404 || r.status === 400) {
      // the model name may be retired: look up a current one and try again
      const found = await findModel(key)
      if (found && found !== model) {
        model = found
        r = await generate(key, model, image)
      }
    }
    if (!r.ok) {
      const detail = await r.text()
      console.error('[shruti ocr]', r.status, detail.slice(0, 500))
      return send(res, r.status === 429 ? 429 : 502, { error: r.status === 429 ? 'busy' : 'reader-error', status: r.status })
    }
    modelCache = model
    const data = await r.json()
    const parts = data.candidates?.[0]?.content?.parts || []
    const text = parts
      .filter((p) => !p.thought)
      .map((p) => p.text || '')
      .join('')
      .trim()
    return send(res, 200, { text, model })
  } catch (err) {
    console.error('[shruti ocr]', err)
    return send(res, 500, { error: 'server-error', message: err.message })
  }
}
