// POST /api/tts  { text, voice }  →  audio/wav
//
// Natural, human-sounding reading voice from Google's Gemini (same free key as the
// exact text reader). The browser plays the audio and highlights the words.
//
// Environment (server only, never VITE_…):
//   GEMINI_API_KEY     required (without it this answers 503 and the app uses the device voice)
//   GEMINI_TTS_MODEL   optional: a speech model to try first
//
// Note: the text being read is sent to Google. On the free tier Google may use it to
// improve its products.

import { send, readJson, requireUser } from './_lib.js'

const API = 'https://generativelanguage.googleapis.com/v1beta'
const MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts']
export const VOICES = ['Kore', 'Aoede', 'Charon', 'Puck'] // 2 female, 2 male
const ATTEMPT_MS = 25000
const TOTAL_MS = 55000
let lastGood = null

export const ttsConfigured = () => Boolean(process.env.GEMINI_API_KEY)

// Raw 16-bit PCM → WAV file
function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVE', 8)
  h.write('fmt ', 12)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20) // PCM
  h.writeUInt16LE(1, 22) // mono
  h.writeUInt32LE(rate, 24)
  h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

export default async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return send(res, 503, { error: 'not-configured' })
  if (req.method !== 'POST') return send(res, 405, { error: 'method' })
  if (!(await requireUser(req, res))) return // with login on: signed-in users only
  try {
    const { text, voice } = await readJson(req)
    if (typeof text !== 'string' || !text.trim()) return send(res, 400, { error: 'no-text' })
    if (text.length > 1600) return send(res, 413, { error: 'too-long' }) // audio must stay under Vercel's 4.5 MB
    const voiceName = VOICES.includes(voice) ? voice : VOICES[0]
    // Only the book's text is sent: these speech models read any instructions out loud too.
    // (Speed is changed by the player.)

    const started = Date.now()
    const models = [...new Set([lastGood, process.env.GEMINI_TTS_MODEL, ...MODELS].filter(Boolean))]
    let lastStatus = 0
    for (const model of models) {
      const left = TOTAL_MS - (Date.now() - started)
      if (left < 3000) break
      let r
      try {
        r = await fetch(`${API}/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          signal: AbortSignal.timeout(Math.min(ATTEMPT_MS, left)),
          body: JSON.stringify({
            contents: [{ parts: [{ text }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
            },
          }),
        })
      } catch (err) {
        console.warn('[shruti tts]', model, err.name === 'TimeoutError' ? 'too slow' : err.message)
        lastStatus = 504
        continue
      }
      if (!r.ok) {
        lastStatus = r.status
        console.warn('[shruti tts]', model, r.status, (await r.text()).slice(0, 200))
        if (r.status === 401 || r.status === 403) return send(res, 502, { error: 'bad-key' })
        if (lastGood === model) lastGood = null
        continue
      }
      const data = await r.json()
      const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
      if (!part) {
        lastStatus = 502
        continue
      }
      const bytes = Buffer.from(part.inlineData.data, 'base64')
      const mime = part.inlineData.mimeType || ''
      const rate = Number(mime.match(/rate=(\d+)/)?.[1]) || 24000
      const audio = /wav/i.test(mime) || bytes.slice(0, 4).toString() === 'RIFF' ? bytes : wav(bytes, rate)
      lastGood = model
      res.statusCode = 200
      res.setHeader('Content-Type', 'audio/wav')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Shruti-Model', model)
      return res.end(audio)
    }
    // 429 = the free plan's daily limit for every speech model
    return send(res, lastStatus === 429 ? 429 : 503, { error: lastStatus === 429 ? 'limit' : 'busy', status: lastStatus })
  } catch (err) {
    console.error('[shruti tts]', err)
    return send(res, 500, { error: 'server-error', message: err.message })
  }
}
