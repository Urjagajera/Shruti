import { useEffect, useState } from 'react'
import { Cloud, CloudOff, RefreshCw, KeyRound, Unplug, Lock } from 'lucide-react'
import { checkServer, connect, disconnect, syncNow, isConnected, useOnlineStatus } from '../cloud/online'

// Settings section for the online copy (Vercel API + Neon), unlocked with a passcode.
export default function OnlineCopy() {
  const status = useOnlineStatus()
  const [server, setServer] = useState(null) // { configured } | { unreachable }
  const [passcode, setPasscode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const connected = isConnected() && status.state !== 'off'

  useEffect(() => {
    checkServer('').then(setServer)
  }, [])

  async function onConnect(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await connect(passcode.trim())
      setPasscode('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const stateText = {
    idle: status.lastSynced ? `Up to date · last synced ${new Date(status.lastSynced).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Connected',
    syncing: 'Syncing…',
    offline: 'Offline. Changes are kept on this device and sync when you are back online.',
    error: `Sync problem: ${status.error}`,
    locked: status.error,
  }[status.state]

  return (
    <section className="card stack">
      <h2>Online copy</h2>
      <p className="muted small">
        Keep your library in your own online database too. It is backed up automatically, and every device that enters the
        passcode (for example your PC and your iPad) shares the same books, photos, notes, words and progress.
      </p>

      {server === null ? (
        <p className="muted small">Checking…</p>
      ) : server.unreachable || !server.configured ? (
        <p className="device-pill warn">
          <CloudOff size={16} /> Not set up on this site yet
        </p>
      ) : connected && status.state !== 'locked' ? (
        <>
          <p className={'device-pill ' + (status.state === 'error' ? 'warn' : 'ok')}>
            {status.state === 'syncing' ? <RefreshCw size={16} className="spin" /> : status.state === 'offline' || status.state === 'error' ? <CloudOff size={16} /> : <Cloud size={16} />}
            {stateText}
          </p>
          <div className="row wrap">
            <button className="btn" onClick={syncNow} disabled={status.state === 'syncing'}>
              <RefreshCw size={16} /> Sync now
            </button>
            <button
              className="btn ghost danger"
              onClick={() => confirm('Stop syncing this device? Your books stay on this device and in the online copy.') && disconnect()}
            >
              <Unplug size={16} /> Disconnect this device
            </button>
          </div>
        </>
      ) : (
        <form className="stack tight" onSubmit={onConnect}>
          {status.state === 'locked' && (
            <p className="device-pill warn">
              <Lock size={16} /> {status.error}
            </p>
          )}
          <label className="field">
            <span>Passcode</span>
            <div className="row">
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="The SHRUTI_PASSCODE you set on the server"
                autoComplete="current-password"
                required
              />
              <button className="btn primary" disabled={busy || !passcode.trim()}>
                <KeyRound size={16} /> {busy ? 'Connecting…' : 'Connect'}
              </button>
            </div>
          </label>
          <small className="muted">The first sync uploads this device's books and downloads what is already online.</small>
          {error && <p className="error small">{error}</p>}
        </form>
      )}
    </section>
  )
}
