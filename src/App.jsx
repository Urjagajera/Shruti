import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Nav from './components/Nav'
import TopBar from './components/TopBar'
import Home from './pages/Home'
import Library from './pages/Library'
import BookDetail from './pages/BookDetail'
import Reader from './pages/Reader'
import Words from './pages/Words'
import Stats from './pages/Stats'
import Settings from './pages/Settings'
import { useApplyTheme } from './lib/theme'
import AuthScreen from './components/AuthScreen'
import { useAuthState } from './lib/auth'
import { activeUser } from './lib/account'

// With login on, people sign in first; then the app opens their own library.
export default function App() {
  useApplyTheme()
  const location = useLocation()
  const auth = useAuthState()
  if (auth === 'out') return <AuthScreen expired={Boolean(activeUser)} />

  // The reader is full screen, without the app navigation
  if (/^\/book\/[^/]+\/read$/.test(location.pathname)) {
    return (
      <Routes>
        <Route path="/book/:id/read" element={<Reader />} />
      </Routes>
    )
  }

  return (
    <div className="shell">
      {/* one app window: rail, top bar and page share a single surface */}
      <div className="window">
        <Nav />
        <div className="shell-main">
          <TopBar />
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/library" element={<Library />} />
            <Route path="/book/:id" element={<BookDetail />} />
            <Route path="/words" element={<Words />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  )
}
