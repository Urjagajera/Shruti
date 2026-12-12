import { useSyncExternalStore } from 'react'
import { userKey } from './account'

// Where the reader left off in each book, and when it was last opened.
const KEY = userKey('shruti-progress') // per account
const listeners = new Set()
let cache = load()

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

export function getProgress(bookId) {
  return cache[bookId] || { page: 0, at: 0 }
}

function write(bookId, entry) {
  cache = { ...cache, [bookId]: entry }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn())
}

// Remember the page. Moving to another page means the book is being read (again),
// so a "finished" mark is kept only while the reader stays on the same page.
export function saveProgress(bookId, page) {
  const prev = cache[bookId]
  write(bookId, { page, at: Date.now(), finished: Boolean(prev?.finished && prev.page === page) })
}

// A book is finished only when the reader listens through the last page or taps Finish,
// never just because the last page is open.
export function markFinished(bookId, page) {
  write(bookId, { page, at: Date.now(), finished: true })
}

export function getAllProgress() {
  return cache
}

// Replace every book's position at once (used after the online copy merges devices)
export function replaceAllProgress(all) {
  cache = { ...(all || {}) }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn())
}

export function restartBook(bookId) {
  write(bookId, { page: 0, at: Date.now(), finished: false })
}

export function useAllProgress() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => cache,
  )
}
