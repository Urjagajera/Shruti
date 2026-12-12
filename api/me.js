// GET /api/me → { id, email, owner }
// Who is signed in. owner: this account received the books saved before login existed
// (so the device may also bring over the library it kept from before).
import { apiHandler, send } from './_lib.js'

export default apiHandler(async (req, res, sql, owner, user) => {
  if (!user) return send(res, 200, { id: null, email: null, owner: false, auth: false })
  const ownerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase()
  return send(res, 200, { id: user.id, email: user.email, owner: Boolean(ownerEmail) && user.email === ownerEmail, auth: true })
})
