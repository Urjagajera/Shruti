import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { captureInstallPrompt } from './lib/install'
import { protectStorage } from './lib/storage'
import { startOnlineSync } from './cloud/online'
import './styles.css'

captureInstallPrompt()
// Ask the browser never to clear Shruti's saved books on its own
protectStorage()
// Keep the online copy (Neon) in sync; switches on by itself when the site has a database
startOnlineSync()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
