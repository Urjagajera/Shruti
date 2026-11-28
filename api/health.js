// GET /api/health → { ok, configured, ocr }
// configured: the online copy is set up on this site (DATABASE_URL present)
// ocr: the exact text reader is set up (GEMINI_API_KEY present)
import { isConfigured, send } from './_lib.js'
import { ocrConfigured } from './ocr.js'

export default function handler(req, res) {
  return send(res, 200, { ok: true, configured: isConfigured(), ocr: ocrConfigured() })
}
