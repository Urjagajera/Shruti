// Shared helpers for Shruti's API (Vercel functions; also served by the Vite dev
// server in development). Files starting with "_" are not deployed as endpoints.
//
// Environment (server only, never VITE_…):
//   DATABASE_URL         Neon PostgreSQL connection string
//   NEON_AUTH_BASE_URL   Neon Auth "Base URL" (switches login on; same value as VITE_NEON_AUTH_URL)
//   OWNER_EMAIL          the email whose account receives the books saved before login existed
//
// With login on, every saved row has an owner (the signed-in user's id) and each request
// only reads and writes the caller's rows. Without NEON_AUTH_BASE_URL the site works as
// before (one shared library, owner ''), so nothing breaks while login is being set up.

import { neon } from '@neondatabase/serverless'
import { createRemoteJWKSet, jwtVerify } from 'jose'

export const SYNCED_TABLES = ['books', 'pages', 'marks', 'vocab']
export const LEGACY_OWNER = '' // rows saved before login existed

let sqlClient = null
export function getSql() {
  if (sqlClient) return sqlClient
  if (!process.env.DATABASE_URL) return null
  sqlClient = neon(process.env.DATABASE_URL)
  return sqlClient
}
// tests only: use another database (e.g. an in-memory Postgres)
export function useSqlForTests(sql) {
  sqlClient = sql
  schemaReady = null
}

export const isConfigured = () => Boolean(process.env.DATABASE_URL || sqlClient)
const authBase = () => (process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_URL || '').replace(/\/+$/, '')
export const authConfigured = () => Boolean(authBase())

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

// ---------- who is asking ----------

let jwks = null
let jwksFor = ''
let testKey = null
// tests only: verify tokens with this key instead of Neon's published keys
export function useKeyForTests(key) {
  testKey = key
}

// The signed-in user from the "Authorization: Bearer <token>" header (a Neon Auth JWT),
// or null. Only users who confirmed their email count.
export async function userFrom(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || ''
  const token = String(header).match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return null
  const base = authBase()
  const origin = new URL(base).origin
  if (!testKey && (!jwks || jwksFor !== base)) {
    jwks = createRemoteJWKSet(new URL(`${base}/.well-known/jwks.json`))
    jwksFor = base
  }
  try {
    const { payload } = await jwtVerify(token, testKey || jwks, { algorithms: ['EdDSA'], issuer: origin, audience: origin })
    if (!payload.sub) return null
    return { id: String(payload.sub), email: String(payload.email || '').toLowerCase(), emailVerified: payload.emailVerified === true }
  } catch {
    return null
  }
}

// ---------- tables ----------

// Created (or brought up to date) automatically the first time the API is used.
// Every change here only adds things: no data is dropped.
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
      // login: who each row belongs to ('' = saved before login existed)
      sql`alter table shruti_records add column if not exists owner text not null default ''`,
      sql`create index if not exists shruti_records_owner_seq on shruti_records (owner, seq)`,
      sql`alter table shruti_blobs add column if not exists owner text not null default ''`,
      sql`create table if not exists shruti_user_kv (
            owner text not null,
            key text not null,
            value jsonb not null,
            updated_at bigint not null,
            primary key (owner, key)
          )`,
      // reading progress and stats saved before login: keep them for their owner
      sql`insert into shruti_user_kv (owner, key, value, updated_at)
          select '', key, value, updated_at from shruti_kv
          on conflict (owner, key) do nothing`,
    ])
    .catch((err) => {
      schemaReady = null
      throw err
    })
  return schemaReady
}

// The owner's first visit after login is switched on: the books saved before login
// (owner '') become theirs. Runs once; only moves rows that have no owner yet.
const claimed = new Set()
export async function claimLegacy(sql, user) {
  const ownerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase()
  if (!ownerEmail || !user?.emailVerified || user.email !== ownerEmail || claimed.has(user.id)) return false
  await sql.transaction([
    sql`update shruti_records set owner = ${user.id}, seq = nextval(pg_get_serial_sequence('shruti_records', 'seq')) where owner = ''`,
    sql`update shruti_blobs set owner = ${user.id} where owner = ''`,
    sql`insert into shruti_user_kv (owner, key, value, updated_at)
        select ${user.id}, key, value, updated_at from shruti_user_kv where owner = ''
        on conflict (owner, key) do nothing`,
  ])
  claimed.add(user.id)
  return true
}

// Wrap an endpoint: configured? tables ready? who is asking? errors → JSON.
// fn(req, res, sql, owner, user): owner is the id whose rows this request may touch.
export function apiHandler(fn) {
  return async (req, res) => {
    try {
      if (!isConfigured()) return send(res, 503, { error: 'not-configured' })
      const sql = getSql()
      await ensureSchema(sql)
      let owner = LEGACY_OWNER
      let user = null
      if (authConfigured()) {
        user = await userFrom(req)
        if (!user) return send(res, 401, { error: 'sign-in' })
        if (!user.emailVerified) return send(res, 403, { error: 'verify-email' })
        await claimLegacy(sql, user)
        owner = user.id
      }
      return await fn(req, res, sql, owner, user)
    } catch (err) {
      console.error('[shruti api]', err)
      return send(res, 500, { error: 'server-error', message: err.message })
    }
  }
}

// For endpoints that don't use the database (text reader, voices): with login on,
// only signed-in users with a confirmed email may use them.
export async function requireUser(req, res) {
  if (!authConfigured()) return true
  const user = await userFrom(req)
  if (!user) {
    send(res, 401, { error: 'sign-in' })
    return false
  }
  if (!user.emailVerified) {
    send(res, 403, { error: 'verify-email' })
    return false
  }
  return true
}
