import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, Cloud, CloudOff, RefreshCw, Sun, Moon } from 'lucide-react'
import { useSettings, setSettings } from '../settings'
import { useSystemDark, isDarkMode } from '../lib/theme'
import { useAuth } from '../cloud/auth'
import { useSyncStatus } from '../cloud/sync'
import { useOnlineStatus } from '../cloud/online'

export function useReaderName() {
  const { user } = useAuth()
  const email = user?.email
  if (!email) return 'Reader'
  const name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim()
  return name ? name.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Reader'
}

// Search on the left, the reader's name on the right.
export default function TopBar() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const { cloudEnabled } = useAuth()
  const supabaseSync = useSyncStatus()
  const online = useOnlineStatus()
  const name = useReaderName()
  const { themeMode } = useSettings()
  const dark = isDarkMode(themeMode, useSystemDark())

  // Supabase login (optional) or the passcode online copy; otherwise this device only
  const sync = cloudEnabled ? supabaseSync : online
  const syncing = cloudEnabled || online.state !== 'off'
  const SyncIcon = !syncing || ['offline', 'error', 'locked'].includes(sync.state) ? CloudOff : sync.state === 'syncing' ? RefreshCw : Cloud
  const status = !syncing ? 'On this device' : { syncing: 'Syncing…', offline: 'Offline', error: 'Sync issue', locked: 'Passcode needed' }[sync.state] || 'Synced'

  return (
    <header className="topbar">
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
      {/* phones have no side rail, so the light/dark switch lives here */}
      <button
        className="icon-btn topbar-mode"
        onClick={() => setSettings({ themeMode: dark ? 'light' : 'dark' })}
        aria-label={dark ? 'Switch to Paper (light)' : 'Switch to Paper Night (dark)'}
      >
        {dark ? <Sun size={20} /> : <Moon size={20} />}
      </button>
      <Link to="/settings" className="topbar-user" title={sync.error || status}>
        <span className="avatar">{name.charAt(0).toUpperCase()}</span>
        <span className="topbar-user-text">
          <strong>{name}</strong>
          <small>
            <SyncIcon size={11} className={sync.state === 'syncing' ? 'spin' : ''} /> {status}
          </small>
        </span>
      </Link>
    </header>
  )
}
