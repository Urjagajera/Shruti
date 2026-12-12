// Page photos and covers
//   POST /api/blob  { id, mime, data (base64), updatedAt }   → { ok }
//   GET  /api/blob?id=pages/<pageId>/imageBlob               → the image bytes
// id format: <table>/<row id>/<field>
// With login on, each photo belongs to the user who saved it; others can't read or replace it.
import { apiHandler, queryOf, readJson, send } from './_lib.js'

const ID = /^(books|pages)\/[\w-]{1,80}\/(coverBlob|imageBlob)$/
const MIME = /^image\/(jpeg|png|webp)$/
const MAX_BYTES = 3 * 1024 * 1024 // well under Vercel's 4.5 MB request limit once base64-encoded

export default apiHandler(async (req, res, sql, owner) => {
  if (req.method === 'GET') {
    const id = queryOf(req).get('id') || ''
    if (!ID.test(id)) return send(res, 400, { error: 'bad-id' })
    const [row] = await sql`select mime, bytes from shruti_blobs where id = ${id} and owner = ${owner}`
    if (!row) return send(res, 404, { error: 'not-found' })
    // bytea arrives as bytes or as Postgres hex text ("\x…") depending on the driver
    const bytes = typeof row.bytes === 'string' && row.bytes.startsWith('\\x') ? Buffer.from(row.bytes.slice(2), 'hex') : Buffer.from(row.bytes)
    res.statusCode = 200
    res.setHeader('Content-Type', row.mime)
    res.setHeader('Cache-Control', 'private, no-store')
    return res.end(bytes)
  }

  if (req.method === 'POST') {
    let body
    try {
      body = await readJson(req)
    } catch {
      return send(res, 400, { error: 'bad-json' })
    }
    const { id, mime, data, updatedAt } = body
    if (!ID.test(id || '')) return send(res, 400, { error: 'bad-id' })
    if (!MIME.test(mime || '')) return send(res, 400, { error: 'bad-type' })
    const bytes = Buffer.from(String(data || ''), 'base64')
    if (!bytes.length || bytes.length > MAX_BYTES) return send(res, 413, { error: 'too-large' })
    await sql.query(
      `insert into shruti_blobs (id, mime, bytes, updated_at, owner) values ($1, $2, $3, $4, $5)
       on conflict (id) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = excluded.updated_at
       where shruti_blobs.owner = excluded.owner and shruti_blobs.updated_at <= excluded.updated_at`,
      [id, mime, '\\x' + bytes.toString('hex'), Math.trunc(Number(updatedAt) || Date.now()), owner],
    )
    return send(res, 200, { ok: true })
  }

  return send(res, 405, { error: 'use GET or POST' })
})
