import { Volume2, LogOut, RefreshCw, Download } from 'lucide-react'
import { useAuth } from '../cloud/auth'
import ThemePicker from '../components/ThemePicker'
import SampleBooksButton from '../components/SampleBooksButton'
import DeviceLibrary from '../components/DeviceLibrary'
import OnlineCopy from '../components/OnlineCopy'
import { useSyncStatus, syncNow } from '../cloud/sync'
import { useSettings, setSettings } from '../settings'
import { useVoices, findVoice, synthSupported } from '../lib/speech'
import { MEANING_LANGS, meaningLangOf } from '../lib/meaning'
import { useInstallPrompt } from '../lib/install'

export default function Settings() {
  const { cloudEnabled, user, signOut } = useAuth()
  const sync = useSyncStatus()
  const settings = useSettings()
  const voices = useVoices()
  const { available: canInstall, install } = useInstallPrompt()

  function testVoice() {
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance('Hello! This is how I will read your books.')
    const v = findVoice(settings.voiceURI)
    if (v) u.voice = v
    u.lang = v?.lang || 'en-US'
    u.rate = settings.rate
    speechSynthesis.speak(u)
  }

  const syncText = {
    idle: sync.lastSynced ? `Up to date (${new Date(sync.lastSynced).toLocaleTimeString()})` : 'Waiting to sync',
    syncing: 'Syncing…',
    offline: 'Offline — changes are saved on this device and will upload later',
    error: `Sync problem: ${sync.error}`,
  }[sync.state]

  return (
    <main className="page narrow">
      <header className="page-head">
        <div>
          <p className="eyebrow">Shruti</p>
          <h1>Settings</h1>
        </div>
      </header>

      <section className="card stack">
        <h2>Appearance</h2>
        <ThemePicker />
      </section>

      {/* Login and cloud sync only appear once Supabase keys are added (see README) */}
      {cloudEnabled && (
        <section className="card stack">
          <h2>Account</h2>
          <p>
            Signed in as <strong>{user?.email}</strong>
          </p>
          <p className="muted small">{syncText}</p>
          <div className="row">
            <button className="btn" onClick={syncNow}>
              <RefreshCw size={16} /> Sync now
            </button>
            <button className="btn ghost danger" onClick={signOut}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </section>
      )}

      {!cloudEnabled && <OnlineCopy />}

      <DeviceLibrary />

      <section className="card stack">
        <h2>Reading voice</h2>
        {!synthSupported && <p className="error">This browser cannot read aloud. Try Chrome or Edge.</p>}
        <label className="field">
          <span>Voice</span>
          <select value={settings.voiceURI} onChange={(e) => setSettings({ voiceURI: e.target.value })}>
            <option value="">Default English voice</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang}){v.localService ? '' : ' · online'}
              </option>
            ))}
          </select>
          <small className="muted">Voices come from your device. Voices marked “online” need internet.</small>
        </label>
        <label className="field">
          <span>Speed: {settings.rate}×</span>
          <input type="range" min="0.5" max="2" step="0.25" value={settings.rate} onChange={(e) => setSettings({ rate: Number(e.target.value) })} />
        </label>
        <div>
          <button className="btn" onClick={testVoice} disabled={!synthSupported}>
            <Volume2 size={18} /> Test voice
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={settings.autoNextPage} onChange={(e) => setSettings({ autoNextPage: e.target.checked })} />
          Turn to the next page automatically
        </label>
      </section>

      <section className="card stack">
        <h2>Word meanings</h2>
        <label className="field">
          <span>Translate tapped words into</span>
          <select value={meaningLangOf(settings)} onChange={(e) => setSettings({ meaningLang: e.target.value })}>
            {MEANING_LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
          <small className="muted">
            While reading, tap any word to see its English meaning (and this translation), save it to My words, or start reading from it.
            Needs internet the first time for each word.
          </small>
        </label>
      </section>

      <section className="card stack">
        <h2>Daily goal</h2>
        <label className="field">
          <span>Read for</span>
          <select value={settings.dailyGoal} onChange={(e) => setSettings({ dailyGoal: Number(e.target.value) })}>
            {[5, 10, 15, 20, 30, 45, 60].map((g) => (
              <option key={g} value={g}>
                {g} minutes a day
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="card stack">
        <h2>Sample books</h2>
        <p className="muted small">
          Add six classics (Pride and Prejudice, Alice in Wonderland, Sherlock Holmes and more) with their real covers and opening
          pages. Their text is free to use. Covers come from Open Library and need internet once.
        </p>
        <div>
          <SampleBooksButton />
        </div>
      </section>

      {canInstall && (
        <section className="card stack">
          <h2>Install</h2>
          <p className="muted">Add Shruti to your home screen and use it like an app.</p>
          <div>
            <button className="btn primary" onClick={install}>
              <Download size={18} /> Install app
            </button>
          </div>
        </section>
      )}
    </main>
  )
}
