// Shared helpers for Shruti's API (Vercel functions; also served by the Vite dev
// server in development). Files starting with "_" are not deployed as endpoints.
//
// Environment (server only, never VITE_…):
//   DATABASE_URL     Neon PostgreSQL connection string
//
// There is no passcode or login: anyone who can open the site can read and change
// the library. Keep the site's address private.

import { neon } from '@neondatabase/serverless'

export const SYNCED_TABLES = ['books', 'pages', 'marks', 'vocab']

let sqlClient = null
export function getSql() {
  if (!process.env.DATABASE_URL) return null
  sqlClient ||= neon(process.env.DATABASE_URL)
  return sqlClient
}

export const isConfigured = () => Boolean(process.env.DATABASE_URL)

export function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

export function queryOf(req) {
  return new URL(req.url, 'http://local').searchParams
}

// Vercel parses JSON bodies into req.body; the dev server hands over the raw stream.
export async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}')
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

// Tables are created automatically the first time the API is used.
let schemaReady = null
export function ensureSchema(sql) {
  schemaReady ||= sql
    .transaction([
      sql`create table if not exists shruti_records (
            tbl text not null,
            id text not null,
            data jsonb not null,
            updated_at bigint not null,
            deleted boolean not null default false,
            seq bigserial,
            primary key (tbl, id)
          )`,
      sql`create index if not exists shruti_records_seq on shruti_records (seq)`,
      sql`create table if not exists shruti_blobs (
            id text primary key,
            mime text not null,
            bytes bytea not null,
            updated_at bigint not null
          )`,
      sql`create table if not exists shruti_kv (
            key text primary key,
            value jsonb not null,
            updated_at bigint not null
          )`,
    ])
    .catch((err) => {
      schemaReady = null
      throw err
    })
  return schemaReady
}

// Wrap an endpoint: configured? tables ready? errors → JSON.
export function apiHandler(fn) {
  return async (req, res) => {
    try {
      if (!isConfigured()) return send(res, 503, { error: 'not-configured' })
      const sql = getSql()
      await ensureSchema(sql)
      return await fn(req, res, sql)
    } catch (err) {
      console.error('[shruti api]', err)
      return send(res, 500, { error: 'server-error', message: err.message })
    }
  }
}
