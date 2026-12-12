// Login with email and password (Neon Auth, free). New accounts confirm their email
// with a 6-digit code; a forgotten password is reset with a code sent by email.
//
// The Neon client is loaded only when login is on. Requests to Shruti's own API carry
// the signed-in user's token (a short-lived JWT) in the Authorization header; the server
// checks it and only touches that user's books.

import { useSyncExternalStore } from 'react'
import Dexie from 'dexie'
import { AUTH_URL, authEnabled, activeUser, setActiveUser, LEGACY_DB, getName, setLocalName } from './account'

let clientPromise = null
function client() {
  clientPromise ||= import('@neon/neon-js/auth').then(({ createAuthClient }) => createAuthClient(AUTH_URL))
  return clientPromise
}

// ---------- state for the screens ----------
// 'off'      login not set up on this site (the app works as before)
// 'checking' asking the server whether the saved login is still good
// 'in'       signed in (activeUser is set)
// 'out'      needs to sign in
let state = !authEnabled ? 'off' : activeUser ? 'checking' : 'out'
const listeners = new Set()
function setState(s) {
  state = s
  listeners.forEach((fn) => fn())
}
export const getAuthState = () => state
export function useAuthState() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => state,
  )
}

// A request came back "please sign in": the login ran out on this device
export function onSignedOut() {
  if (authEnabled && state !== 'out') setState('out')
}

// On start: is the saved login still good? Offline, the saved account is trusted so
// books can be read without internet.
export async function checkLogin() {
  if (!authEnabled || !activeUser) return
  if (!navigator.onLine) return setState('in')
  try {
    const c = await client()
    const { data } = await c.getSession()
    if (data?.user?.id === activeUser.id) {
      // a name set on another device: use it here too (unless one was set on this device)
      const accountName = data.user.name
      if (accountName && !getName() && accountName !== (activeUser.email || '').split('@')[0]) setLocalName(accountName)
      return setState('in')
    }
    setState('out')
  } catch {
    setState('in') // can't reach the login service right now: keep reading
  }
}

// Authorization header for Shruti's API ({} when login is off or nobody is signed in)
export async function authHeaders() {
  if (!authEnabled || !activeUser) return {}
  try {
    const c = await client()
    const { data } = await c.getSession()
    const token = data?.session?.token
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch {
    return {}
  }
}

// ---------- errors in plain words ----------
function message(error, fallback) {
  const code = error?.code || ''
  const status = error?.status
  if (/INVALID_EMAIL_OR_PASSWORD|INVALID_PASSWORD|USER_NOT_FOUND|CREDENTIAL/i.test(code) || status === 401) return 'That email and password don’t match.'
  if (/USER_ALREADY_EXISTS|EXISTS/i.test(code)) return 'An account with this email already exists. Sign in instead.'
  if (/PASSWORD_TOO_SHORT/i.test(code)) return 'The password is too short: use at least 8 characters.'
  if (/PASSWORD_TOO_LONG/i.test(code)) return 'The password is too long.'
  if (/INVALID_EMAIL/i.test(code)) return 'Please check the email address.'
  if (/INVALID_OTP|OTP_EXPIRED|TOO_MANY_ATTEMPTS/i.test(code)) return /EXPIRED/i.test(code) ? 'That code has expired. Ask for a new one.' : 'That code isn’t right. Check the email, or ask for a new one.'
  if (status === 429 || /RATE|TOO_MANY/i.test(code)) return 'Too many tries. Please wait a minute and try again.'
  if (!navigator.onLine) return 'You are offline. Connect to the internet to sign in.'
  return error?.message || fallback
}
const failed = (error, fallback) => ({ ok: false, error: message(error, fallback), code: error?.code || '' })
const notVerified = (error) => /EMAIL_NOT_VERIFIED|NOT_VERIFIED/i.test(error?.code || '') || error?.status === 403

// ---------- the steps ----------

export async function signUp(email, password) {
  const c = await client()
  const { error } = await c.signUp.email({ email: email.trim(), password, name: email.trim().split('@')[0] })
  if (error) return failed(error, 'Could not create the account.')
  // a code is emailed at sign-up; ask for it now
  return { ok: true, needsCode: true }
}

export async function signIn(email, password) {
  const c = await client()
  const { data, error } = await c.signIn.email({ email: email.trim(), password })
  if (error) {
    if (notVerified(error)) {
      await sendCode(email)
      return { ok: false, needsCode: true, error: 'Please confirm your email first: we sent you a code.' }
    }
    return failed(error, 'Could not sign in.')
  }
  if (data?.user && data.user.emailVerified === false) {
    await sendCode(email)
    return { ok: false, needsCode: true, error: 'Please confirm your email first: we sent you a code.' }
  }
  return finish()
}

export async function sendCode(email) {
  const c = await client()
  const { error } = await c.emailOtp.sendVerificationOtp({ email: email.trim(), type: 'email-verification' })
  return error ? failed(error, 'Could not send the code.') : { ok: true }
}

// Confirm the email with the code; then sign in (with the password, if the code alone didn't)
export async function confirmCode(email, code, password) {
  const c = await client()
  const { error } = await c.emailOtp.verifyEmail({ email: email.trim(), otp: code.trim() })
  if (error) return failed(error, 'Could not check the code.')
  const { data } = await c.getSession()
  if (data?.user) return finish()
  if (password) return signIn(email, password)
  return { ok: true, needsSignIn: true }
}

export async function requestReset(email) {
  const c = await client()
  const { error } = c.emailOtp.requestPasswordReset
    ? await c.emailOtp.requestPasswordReset({ email: email.trim() })
    : await c.forgetPassword.emailOtp({ email: email.trim() })
  return error ? failed(error, 'Could not send the reset code.') : { ok: true }
}

export async function resetPassword(email, code, password) {
  const c = await client()
  const { error } = await c.emailOtp.resetPassword({ email: email.trim(), otp: code.trim(), password })
  if (error) return failed(error, 'Could not reset the password.')
  return signIn(email, password)
}

export async function signOut() {
  try {
    const c = await client()
    await c.signOut()
  } catch {
    /* offline: forget the login on this device anyway */
  }
  setActiveUser(null)
  location.reload()
}

// Signed in: remember the account, bring over the old library if this is the owner,
// then reload so the whole app opens this account's library.
async function finish() {
  const c = await client()
  const { data } = await c.getSession()
  const user = data?.user
  if (!user) return { ok: false, error: 'Signed in, but the login could not be read. Please try again.' }
  if (user.emailVerified === false) return { ok: false, needsCode: true, error: 'Please confirm your email first.' }
  try {
    const token = data.session?.token
    const me = await fetch('/api/me', { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
    if (me?.owner) await copyOldLibrary(user.id)
  } catch (err) {
    console.warn('Could not check the old library', err)
  }
  setActiveUser({ id: user.id, email: user.email })
  location.reload()
  return { ok: true }
}

// The owner's first sign-in on a device that has the library from before login:
// copy it into the account's library (the old one is kept, never deleted). Saves
// downloading every photo again, and keeps anything not yet sent online.
export async function copyOldLibrary(userId) {
  const target = `shruti-u-${userId}`
  if (!(await Dexie.exists(LEGACY_DB))) return
  const old = new Dexie(LEGACY_DB)
  await old.open() // opens with whatever version and tables it has
  const fresh = new Dexie(target)
  // same tables as db.js
  fresh.version(2).stores({
    books: 'id, updatedAt, dirty',
    pages: 'id, bookId, [bookId+order], dirty',
    meanings: 'key',
    marks: 'id, bookId, pageId, dirty',
    vocab: 'id, word, bookId, dirty',
    stats: 'day',
  })
  await fresh.open()
  if ((await fresh.table('books').count()) > 0) {
    old.close()
    fresh.close()
    return // this account already has books on this device
  }
  for (const name of ['books', 'pages', 'meanings', 'marks', 'vocab', 'stats']) {
    if (!old.tables.some((t) => t.name === name)) continue
    const rows = await old.table(name).toArray()
    if (rows.length) await fresh.table(name).bulkPut(rows)
  }
  // reading progress and the sync position travel with the library
  try {
    const progress = localStorage.getItem('shruti-progress')
    if (progress && !localStorage.getItem(`shruti-progress:${userId}`)) localStorage.setItem(`shruti-progress:${userId}`, progress)
  } catch {
    /* ignore */
  }
  old.close()
  fresh.close()
}

// Change the name shown in Shruti. Saved on this device at once; with login on, also in
// the account so other devices get it (best effort: offline it is sent next time).
export async function updateName(name) {
  const clean = String(name || '').trim().slice(0, 40)
  setLocalName(clean)
  if (!authEnabled || !activeUser) return { ok: true }
  try {
    const c = await client()
    const { error } = await c.updateUser({ name: clean || (activeUser.email || '').split('@')[0] })
    return error ? { ok: true, synced: false } : { ok: true, synced: true }
  } catch {
    return { ok: true, synced: false }
  }
}
