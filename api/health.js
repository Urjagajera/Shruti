// GET /api/health → { ok, configured }
// Says whether the online copy is set up on this site (DATABASE_URL present).
import { isConfigured, send } from './_lib.js'

export default function handler(req, res) {
  return send(res, 200, { ok: true, configured: isConfigured() })
}
