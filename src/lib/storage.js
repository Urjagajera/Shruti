import { useEffect, useState } from 'react'

// Without login, everything lives in this browser's storage (IndexedDB + localStorage).
// Browsers may clear a site's storage when the device runs low on space, unless the
// site asks for "persistent" storage. Shruti asks once at start-up.

export async function protectStorage() {
  if (!navigator.storage?.persist) return false
  try {
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

// Storage protection status and how much space the library uses
export function useStorageInfo() {
  const [info, setInfo] = useState(null)
  async function refresh() {
    const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => false) : false
    const est = navigator.storage?.estimate ? await navigator.storage.estimate().catch(() => null) : null
    setInfo({ supported: Boolean(navigator.storage?.persist), persisted, usage: est?.usage ?? null, quota: est?.quota ?? null })
  }
  useEffect(() => {
    refresh()
  }, [])
  return { info, refresh }
}

export function formatBytes(n) {
  if (n == null) return '—'
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`
}
