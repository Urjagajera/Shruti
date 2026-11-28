// GET /api/health → { ok, configured, passcodeOk }
// No passcode needed; it only says whether the online copy is set up, and whether
// the passcode sent (if any) is correct. It never returns any library data.
import { isConfigured, passcodeOk, send } from './_lib.js'

export default function handler(req, res) {
  const configured = isConfigured()
  return send(res, 200, { ok: true, configured, passcodeOk: configured && passcodeOk(req) })
}
