import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Search, Cloud, CloudOff, RefreshCw, Sun, Moon } from 'lucide-react'
import { useSettings, setSettings } from '../settings'
import { useSystemDark, isDarkMode } from '../lib/theme'
import { useOnlineStatus } from '../cloud/online'
import { activeUser, useName } from '../lib/account'

// The name chosen in Settings; otherwise taken from the email ("Reader" without either)
export function useReaderName() {
  const chosen = useName()
  if (chosen) return chosen
  const local = activeUser?.email?.split('@')[0]
  if (!local) return 'Reader'
  const word = local.split(/[._+-]/)[0]
  return /[a-z]/i.test(word) ? word.charAt(0).toUpperCase() + word.slice(1) : 'Reader'
}

// Search on the left; the light/dark switch (phones) and sync status on the right.
export default function TopBar() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [q, setQ] = useState('')
  const online = useOnlineStatus()
  const name = useReaderName()
  const { themeMode } = useSettings()
  const dark = isDarkMode(themeMode, useSystemDark())

  // Online copy if it is on for this device; otherwise this device only
  const syncing = online.state !== 'off'
  const SyncIcon = !syncing || ['offline', 'error'].includes(online.state) ? CloudOff : online.state === 'syncing' ? RefreshCw : Cloud
  const status = !syncing ? 'On this device' : { syncing: 'Syncing…', offline: 'Offline', error: 'Sync issue' }[online.state] || 'Synced'

  return (
    <header className="topbar">
      {/* the library has its own search, right above the shelves */}
      {pathname !== '/library' ? (
        <form
          className="topbar-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(`/library?q=${encodeURIComponent(q.trim())}`)
          }}
        >
          <Search size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search book name, author…" aria-label="Search books" />
        </form>
      ) : (
        <span className="topbar-search-gap" />
      )}
      {/* phones have no side rail, so the light/dark switch lives here */}
      <button
        className="icon-btn topbar-mode"
        onClick={() => setSettings({ themeMode: dark ? 'light' : 'dark' })}
        aria-label={dark ? 'Switch to Paper (light)' : 'Switch to Paper Night (dark)'}
      >
        {dark ? <Sun size={20} /> : <Moon size={20} />}
      </button>
      <Link to="/settings" className="topbar-user" title={online.error || status}>
        <span className="avatar">{name.charAt(0).toUpperCase()}</span>
        <span className="topbar-user-text">
          <strong>{name}</strong>
          <small>
            <SyncIcon size={11} className={online.state === 'syncing' ? 'spin' : ''} /> {status}
          </small>
        </span>
      </Link>
    </header>
  )
}
