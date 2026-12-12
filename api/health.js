// GET /api/health → { ok, configured, auth, ocr, tts }
// auth: login is switched on (NEON_AUTH_BASE_URL present)
// configured: the online copy is set up on this site (DATABASE_URL present)
// ocr / tts: the exact text reader and the natural voice are set up (GEMINI_API_KEY present)
import { isConfigured, authConfigured, send } from './_lib.js'
import { ocrConfigured } from './ocr.js'
import { ttsConfigured } from './tts.js'

export default function handler(req, res) {
  return send(res, 200, { ok: true, configured: isConfigured(), auth: authConfigured(), ocr: ocrConfigured(), tts: ttsConfigured() })
}
