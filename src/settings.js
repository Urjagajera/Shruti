import { useSyncExternalStore } from 'react'

// Per-device reader preferences, kept in localStorage.
const KEY = 'shruti-settings'
const DEFAULTS = {
  voiceURI: '', // '' = browser default English voice
  rate: 1,
  meaningLang: 'off', // translation for tapped words: 'off' | 'gu' | 'hi'
  autoNextPage: true,
  dailyGoal: 15, // minutes
  themeMode: 'auto', // 'auto' (follow phone) | 'light' | 'dark'
}

let current = load()
const listeners = new Set()

function load() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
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

export function useSettings() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => current,
  )
}
