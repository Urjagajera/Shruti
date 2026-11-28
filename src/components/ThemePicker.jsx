import { Sun, Moon, SunMoon, Check } from 'lucide-react'
import { useSystemDark } from '../lib/theme'
import { useSettings, setSettings } from '../settings'

const LIGHT = { bg: '#f3f1ec', side: '#faf9f6', text: '#1f1e1c', btn: '#262523', accent: '#e2554f' }
const DARK = { bg: '#151412', side: '#1a1916', text: '#ecebe6', btn: '#ecebe6', accent: '#ff6f61' }

const MODES = [
  { id: 'light', label: 'Paper', note: 'Light · the default', icon: Sun },
  { id: 'dark', label: 'Paper Night', note: 'Always dark', icon: Moon },
  { id: 'auto', label: 'Auto', note: 'Follows your device', icon: SunMoon },
]

function Preview({ c }) {
  return (
    <span className="tp-scene" style={{ background: c.bg }}>
      <span className="tp-rail">
        <span className="tp-rail-dot" style={{ background: c.accent }} />
      </span>
      <span className="tp-main">
        <span className="tp-title" style={{ color: c.text }}>Aa</span>
        <span className="tp-pill" style={{ background: c.btn }} />
      </span>
      <span className="tp-side" style={{ background: c.side }} />
    </span>
  )
}

export default function ThemePicker() {
  const { themeMode } = useSettings()
  const systemDark = useSystemDark()

  return (
    <div className="stack">
      <div className="appearance-grid">
        {MODES.map(({ id, label, note, icon: Icon }) => {
          const chosen = themeMode === id
          return (
            <button key={id} className={'theme-card' + (chosen ? ' chosen' : '')} onClick={() => setSettings({ themeMode: id })} aria-pressed={chosen}>
              <span className="theme-preview">
                {id === 'auto' ? (
                  <span className="tp-split">
                    <Preview c={LIGHT} />
                    <Preview c={DARK} />
                  </span>
                ) : (
                  <Preview c={id === 'dark' ? DARK : LIGHT} />
                )}
                {chosen && (
                  <span className="tp-check">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="theme-name">
                <Icon size={15} /> {label}
              </span>
              <span className="theme-note">{note}</span>
            </button>
          )
        })}
      </div>
      {themeMode === 'auto' && <p className="muted small">Your phone is in {systemDark ? 'dark' : 'light'} mode right now, so Shruti is using {systemDark ? 'Paper Night' : 'Paper'}.</p>}
    </div>
  )
}
