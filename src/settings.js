import { useSyncExternalStore } from 'react'

// Per-device reader preferences, kept in localStorage.
const KEY = 'shruti-settings'
const DEFAULTS = {
  voiceURI: '', // '' = browser default English voice
  rate: 1,
  pauses: 'short', // silence after each sentence: 'off' | 'short' | 'long'
  meaningLang: 'off', // translation for tapped words: 'off' | 'gu' | 'hi'
  autoNextPage: true,
  dailyGoal: 15, // minutes
  textSize: 19, // reading text size in px, the same for every book
  themeMode: 'light', // 'light' (Paper, the default) | 'dark' (Paper Night) | 'auto' (follow the device)
  themeVersion: 2,
}

let current = load()
const listeners = new Set()

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}')
    // The default used to be 'auto', and it was saved along with any other setting.
    // Move those devices to the new light default once; later choices are kept.
    if (saved.themeVersion !== 2) {
      if (!saved.themeMode || saved.themeMode === 'auto') saved.themeMode = 'light'
      saved.themeVersion = 2
    }
    return { ...DEFAULTS, ...saved }
  } catch {
    return { ...DEFAULTS }
  }
}

export function getSettings() {
  return current
}

export function setSettings(patch) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* storage unavailable; keep in memory */
  }
  listeners.forEach((fn) => fn())
}

export const TEXT_SIZE_MIN = 14
export const TEXT_SIZE_MAX = 36

// Grow/shrink the reading text for every book. Uses the stored value each time,
// so quick repeated taps all count.
export function changeTextSize(delta) {
  const size = Math.max(TEXT_SIZE_MIN, Math.min(TEXT_SIZE_MAX, (current.textSize || 19) + delta))
  setSettings({ textSize: size })
  return size
}

export function useSettings() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => current,
  )
}

// Pause after each sentence while reading aloud (ms); paragraphs get twice as long
export const PAUSES = [
  { id: 'off', label: 'No pauses', ms: 0 },
  { id: 'short', label: 'Short pauses', ms: 350 },
  { id: 'long', label: 'Long pauses', ms: 900 },
]
export const pauseMsOf = (s) => (PAUSES.find((p) => p.id === s.pauses) || PAUSES[1]).ms
