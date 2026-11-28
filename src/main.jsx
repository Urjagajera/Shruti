import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './cloud/auth'
import { captureInstallPrompt } from './lib/install'
import { protectStorage } from './lib/storage'
import './styles.css'

captureInstallPrompt()
// Ask the browser never to clear Shruti's saved books on its own
protectStorage()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
