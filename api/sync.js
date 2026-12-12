// POST /api/sync
//
// Request:  { changes?: [{ tbl, id, data, updated_at, deleted }], pull?: boolean, since?: number,
//             progress?: { [bookId]: { page, at, finished } }, stats?: [{ day, seconds, pages, words }] }
// Response: { changes: [...], cursor, more, progress?, stats? }
//
// Each row keeps the newest version (by updated_at). Pulling returns every row changed
// after `since` (a server-side counter, so device clocks don't matter).
// With login on, a request only sees and changes the signed-in user's own rows: a row
// that belongs to someone else is never overwritten, even if a device sends its id.
import { SYNCED_TABLES, apiHandler, readJson, send } from './_lib.js'

const PAGE = 500
const MAX_CHANGES = 1000

function cleanChanges(list) {
  if (!Array.isArray(list)) throw new Error('changes must be a list')
  if (list.length > MAX_CHANGES) throw new Error(`at most ${MAX_CHANGES} changes per request`)
  return list.map((c) => {
    if (!SYNCED_TABLES.includes(c.tbl)) throw new Error(`unknown table: ${c.tbl}`)
    if (typeof c.id !== 'string' || !c.id || c.id.length > 100) throw new Error('bad id')
    if (!Number.isFinite(c.updated_at)) throw new Error('bad updated_at')
    return { tbl: c.tbl, id: c.id, data: c.data && typeof c.data === 'object' ? c.data : {}, updated_at: Math.trunc(c.updated_at), deleted: Boolean(c.deleted) }
  })
}

// Reading position per book: the most recent one wins
function mergeProgress(a = {}, b = {}) {
  const out = { ...a }
  for (const [id, p] of Object.entries(b || {})) if (p && (!out[id] || (p.at || 0) > (out[id].at || 0))) out[id] = p
  return out
}

// Reading time per day: keep the larger count from either side
function mergeStats(a = {}, list = []) {
  const out = { ...a }
  for (const r of list || []) {
    if (!r?.day) continue
    const cur = out[r.day]
    if (!cur || (r.seconds || 0) >= (cur.seconds || 0)) out[r.day] = { day: r.day, seconds: r.seconds || 0, pages: r.pages || 0, words: r.words || 0 }
  }
  return out
}

async function mergeKv(sql, owner, key, incoming, merge) {
  const [row] = await sql`select value from shruti_user_kv where owner = ${owner} and key = ${key}`
  const merged = merge(row?.value || {}, incoming)
  await sql`insert into shruti_user_kv (owner, key, value, updated_at) values (${owner}, ${key}, ${JSON.stringify(merged)}::jsonb, ${Date.now()})
            on conflict (owner, key) do update set value = excluded.value, updated_at = excluded.updated_at`
  return merged
}

export default apiHandler(async (req, res, sql, owner) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'use POST' })
  let body
  try {
    body = await readJson(req)
  } catch {
    return send(res, 400, { error: 'bad-json' })
  }

  let changes
  try {
    changes = cleanChanges(body.changes || [])
  } catch (err) {
    return send(res, 400, { error: 'bad-request', message: err.message })
  }

  // 1. save this device's changes (only if newer than what the server has)
  if (changes.length) {
    await sql.query(
      `insert into shruti_records (tbl, id, data, updated_at, deleted, owner)
       select tbl, id, data, updated_at, deleted, $2
       from jsonb_to_recordset($1::jsonb) as x(tbl text, id text, data jsonb, updated_at bigint, deleted boolean)
       on conflict (tbl, id) do update
         set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted,
             seq = nextval(pg_get_serial_sequence('shruti_records', 'seq'))
         where shruti_records.owner = excluded.owner and shruti_records.updated_at <= excluded.updated_at`,
      [JSON.stringify(changes), owner],
    )
  }

  const out = {}

  // 2. reading progress and stats are small: merge whole and send back
  if (body.progress) out.progress = await mergeKv(sql, owner, 'progress', body.progress, mergeProgress)
  if (body.stats) out.stats = Object.values(await mergeKv(sql, owner, 'stats', body.stats, mergeStats))

  // 3. everything changed since the device last asked
  if (body.pull) {
    const since = Number(body.since) || 0
    const rows = await sql`select tbl, id, data, updated_at, deleted, seq from shruti_records where owner = ${owner} and seq > ${since} order by seq limit ${PAGE}`
    out.changes = rows.map((r) => ({ tbl: r.tbl, id: r.id, data: r.data, updated_at: Number(r.updated_at), deleted: r.deleted }))
    out.cursor = rows.length ? Number(rows[rows.length - 1].seq) : since
    out.more = rows.length === PAGE
  }

  return send(res, 200, out)
})
