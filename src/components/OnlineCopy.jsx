import { useEffect, useState } from 'react'
import { Cloud, CloudOff, RefreshCw, Power, PowerOff } from 'lucide-react'
import { checkServer, connect, disconnect, syncNow, isConnected, useOnlineStatus } from '../cloud/online'

// Settings section for the online copy (Vercel API + Neon). No passcode: it is on
// automatically when the site has a database, and can be turned off per device.
export default function OnlineCopy() {
  const status = useOnlineStatus()
  const [server, setServer] = useState(null) // { configured } | { unreachable }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const on = isConnected() && status.state !== 'off'

  useEffect(() => {
    checkServer().then(setServer)
  }, [])

  async function turnOn() {
    setBusy(true)
    setError(null)
    try {
      await connect()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const stateText = {
    idle: status.lastSynced ? `Up to date · last synced ${new Date(status.lastSynced).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'On',
    syncing: 'Syncing…',
    offline: 'Offline. Changes are kept on this device and sync when you are back online.',
    error: `Sync problem: ${status.error}. It will try again by itself.`,
  }[status.state]

  return (
    <section className="card stack">
      <h2>Online copy</h2>
      <p className="muted small">
        Your library is also kept in your own online database, so it is backed up automatically and every device that opens this
        site (for example your PC and your iPad) shares the same books, photos, notes, words and progress.
      </p>

      {server === null ? (
        <p className="muted small">Checking…</p>
      ) : server.unreachable || !server.configured ? (
        <p className="device-pill warn">
          <CloudOff size={16} /> Not set up on this site, so books stay on this device only
        </p>
      ) : on ? (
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
              onClick={() => confirm('Turn off the online copy on this device? Your books stay on this device and in the online copy.') && disconnect()}
            >
              <PowerOff size={16} /> Turn off on this device
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="device-pill warn">
            <CloudOff size={16} /> Off on this device
          </p>
          <div>
            <button className="btn primary" onClick={turnOn} disabled={busy}>
              <Power size={16} /> {busy ? 'Turning on…' : 'Turn on'}
            </button>
          </div>
          {error && <p className="error small">{error}</p>}
        </>
      )}
    </section>
  )
}
