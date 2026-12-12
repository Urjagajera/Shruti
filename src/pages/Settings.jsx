import { useState } from 'react'
import { Download, LogOut, Check } from 'lucide-react'
import { activeUser, useName } from '../lib/account'
import { signOut, updateName } from '../lib/auth'
import { useReaderName } from '../components/TopBar'
import ThemePicker from '../components/ThemePicker'
import DeviceLibrary from '../components/DeviceLibrary'
import OnlineCopy from '../components/OnlineCopy'
import { useSettings, setSettings, PAUSES } from '../settings'
import { synthSupported } from '../lib/speech'
import VoicePicker from '../components/VoicePicker'
import { MEANING_LANGS, meaningLangOf } from '../lib/meaning'
import { useInstallPrompt } from '../lib/install'

export default function Settings() {
  const settings = useSettings()
  const { available: canInstall, install } = useInstallPrompt()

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

      <YourName />
      {activeUser && <Account />}
      <OnlineCopy />

      <DeviceLibrary />

      <section className="card stack">
        <h2>Reading voice</h2>
        {!synthSupported && <p className="error">This browser cannot read aloud. Try Chrome or Edge.</p>}
        <div className="field">
          <span>Voice</span>
          <VoicePicker />
          <small className="muted">2 female and 2 male voices. Tap one to hear it.</small>
        </div>
        <label className="field">
          <span>Speed: {settings.rate}×</span>
          <input type="range" min="0.25" max="2" step="0.25" value={settings.rate} onChange={(e) => setSettings({ rate: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Pause after each sentence</span>
          <select value={settings.pauses || 'short'} onChange={(e) => setSettings({ pauses: e.target.value })}>
            {PAUSES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <small className="muted">A moment of silence after each sentence (twice as long after a paragraph), so it is easier to follow.</small>
        </label>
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

function Account() {
  return (
    <section className="card stack">
      <h2>Account</h2>
      <p>
        Signed in as <strong>{activeUser.email}</strong>
      </p>
      <p className="muted small">Your books are private to your account. Sign in with the same email on another device to read them there.</p>
      <div>
        <button className="btn" onClick={() => confirm('Sign out of Shruti on this device? Your books stay safe in your account.') && signOut()}>
          <LogOut size={18} /> Sign out
        </button>
      </div>
    </section>
  )
}

function YourName() {
  const saved = useName()
  const shown = useReaderName()
  const [draft, setDraft] = useState(saved)
  const [note, setNote] = useState('')
  const changed = draft.trim() !== saved
  return (
    <section className="card stack">
      <h2>Your name</h2>
      <form
        className="name-form"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await updateName(draft)
          setNote(r.synced === false ? 'Saved on this device. It will reach your account when you are online.' : 'Saved.')
        }}
      >
        <label className="field">
          <span>Shown as “Happy reading, {shown}”</span>
          <input value={draft} maxLength={40} placeholder={shown} onChange={(e) => (setDraft(e.target.value), setNote(''))} autoComplete="name" />
        </label>
        <button className="btn primary" disabled={!changed}>
          <Check size={18} /> Save name
        </button>
      </form>
      {note && <p className="muted small">{note}</p>}
      <p className="muted small">Leave it empty to use the first part of your email.</p>
    </section>
  )
}
