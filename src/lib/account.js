import { useSyncExternalStore } from 'react'

// Who is signed in on this device, and where their things are kept.
//
// Login is on when the site is built with VITE_NEON_AUTH_URL (the Neon Auth "Base URL").
// Each account gets its own library on the device (its own IndexedDB database, reading
// progress and sync position), so two people sharing an iPad never see each other's books.
// The library kept before login existed (database "shruti") is never deleted; the owner's
// account copies it in once (see auth.js).
//
// The signed-in account is remembered here; switching account reloads the app, so every
// part of it opens the right library from the start.

export const AUTH_URL = (import.meta.env.VITE_NEON_AUTH_URL || '').replace(/\/+$/, '')
export const authEnabled = Boolean(AUTH_URL)

const ACTIVE = 'shruti-active-user'

function readActive() {
  try {
    const u = JSON.parse(localStorage.getItem(ACTIVE) || 'null')
    return u && typeof u.id === 'string' ? u : null
  } catch {
    return null
  }
}

// { id, email } of the account whose library is open, or null
export const activeUser = authEnabled ? readActive() : null

export function setActiveUser(user) {
  try {
    if (user) localStorage.setItem(ACTIVE, JSON.stringify({ id: user.id, email: user.email }))
    else localStorage.removeItem(ACTIVE)
  } catch {
    /* private mode: login lasts until the app is closed */
  }
}

// A storage key that belongs to the open account (unchanged when login is off)
export const userKey = (base) => (activeUser ? `${base}:${activeUser.id}` : base)

// The library database for the open account
export const LEGACY_DB = 'shruti'
export const dbName = activeUser ? `shruti-u-${activeUser.id}` : LEGACY_DB

// ---------- the name shown in Shruti ("Happy reading, <name>") ----------
// Kept per account on the device; with login on it is also saved in the account (auth.js),
// so it follows the person to their other devices.
const NAME = userKey('shruti-name')
const nameListeners = new Set()
export function getName() {
  try {
    return localStorage.getItem(NAME) || ''
  } catch {
    return ''
  }
}
export function setLocalName(name) {
  try {
    if (name) localStorage.setItem(NAME, name)
    else localStorage.removeItem(NAME)
  } catch {
    /* not remembered */
  }
  nameListeners.forEach((fn) => fn())
}
export function useName() {
  return useSyncExternalStore(
    (fn) => {
      nameListeners.add(fn)
      return () => nameListeners.delete(fn)
    },
    getName,
  )
}
