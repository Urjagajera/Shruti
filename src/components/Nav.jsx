import { NavLink } from 'react-router-dom'
import { House, BookOpen, Languages, Timer, Settings, Sun, Moon } from 'lucide-react'
import { useSettings, setSettings } from '../settings'
import { useSystemDark, isDarkMode } from '../lib/theme'

const LINKS = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/library', label: 'My library', short: 'Library', icon: BookOpen },
  { to: '/words', label: 'My words', short: 'Words', icon: Languages },
  { to: '/stats', label: 'Progress', icon: Timer },
  { to: '/settings', label: 'Settings', icon: Settings },
]

// Slim icon rail on wide screens, bottom tab bar on phones (switched in CSS).
export default function Nav() {
  const { themeMode } = useSettings()
  const dark = isDarkMode(themeMode, useSystemDark())

  return (
    <nav className="nav" aria-label="Main">
      <NavLink to="/" className="nav-logo" aria-label="Shruti home" title="Shruti">
        <img src="/icon.svg" alt="" width="36" height="36" />
      </NavLink>
      <ul className="nav-links">
        {LINKS.map(({ to, label, short, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')} aria-label={label} data-tip={label}>
              <span className="nav-icon">
                <Icon size={21} strokeWidth={1.8} />
              </span>
              <span className="nav-label">{short || label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
      <button
        className="nav-mode"
        onClick={() => setSettings({ themeMode: dark ? 'light' : 'dark' })}
        aria-label={dark ? 'Switch to Paper (light)' : 'Switch to Paper Night (dark)'}
        data-tip={dark ? 'Light mode' : 'Night mode'}
      >
        {dark ? <Sun size={20} strokeWidth={1.8} /> : <Moon size={20} strokeWidth={1.8} />}
      </button>
    </nav>
  )
}
