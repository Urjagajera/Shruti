import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { captureInstallPrompt } from './lib/install'
import { protectStorage } from './lib/storage'
import { startOnlineSync } from './cloud/online'
import { authEnabled } from './lib/account'
import { checkLogin, getAuthState } from './lib/auth'
import { registerSW } from 'virtual:pwa-register'
import './styles.css'

// Always run the newest version: installed apps (iPad Home Screen) otherwise keep an
// old copy until a later reload. Check at start and every hour; reload when one arrives.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (registration) setInterval(() => registration.update(), 60 * 60 * 1000)
  },
})

captureInstallPrompt()
// Ask the browser never to clear Shruti's saved books on its own
protectStorage()
// Keep the online copy (Neon) in sync; switches on by itself when the site has a database.
// With login on, only once someone is signed in (their own library).
if (!authEnabled) startOnlineSync()
else checkLogin().then(() => getAuthState() === 'in' && startOnlineSync())

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
