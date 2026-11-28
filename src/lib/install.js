import { useSyncExternalStore } from 'react'

// Keeps the browser's "install app" prompt so we can show our own Install button.
let deferred = null
const listeners = new Set()
const notify = () => listeners.forEach((fn) => fn())

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

export function useInstallPrompt() {
  const available = useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => Boolean(deferred),
  )
  async function install() {
    if (!deferred) return
    deferred.prompt()
    await deferred.userChoice
    deferred = null
    notify()
  }
  return { available, install }
}
