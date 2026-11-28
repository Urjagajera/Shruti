import { useRef, useState } from 'react'
import { DownloadCloud, UploadCloud, ShieldCheck, ShieldAlert, Smartphone } from 'lucide-react'
import { downloadBackup, restoreBackup } from '../lib/backup'
import { useStorageInfo, protectStorage, formatBytes } from '../lib/storage'

// iPhone / iPad (iPadOS reports itself as a Mac, so check for touch too)
const isApple = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

// Without login, the library lives in this browser. This section shows that,
// keeps it protected, and moves it between devices with a backup file.
export default function DeviceLibrary() {
  const { info, refresh } = useStorageInfo()
  const [status, setStatus] = useState(null) // { ok, text }
  const [busy, setBusy] = useState(false)
  const fileRef = useRef()

  async function backup() {
    setBusy(true)
    setStatus({ ok: true, text: 'Preparing backup…' })
    try {
      const r = await downloadBackup((t) => setStatus({ ok: true, text: t }))
      setStatus({ ok: true, text: `Backup saved: ${r.books} books, ${r.pages} pages, ${r.words} words (${formatBytes(r.size)}). Keep the file somewhere safe, or open it on your other device.` })
    } catch (err) {
      setStatus({ ok: false, text: `Backup failed: ${err.message}` })
    } finally {
      setBusy(false)
    }
  }

  async function restore(file) {
    if (!file) return
    if (!confirm(`Restore “${file.name}”?\n\nBooks, words and progress from the backup will be added to this device. Anything already here stays.`)) return
    setBusy(true)
    try {
      const r = await restoreBackup(file, (t) => setStatus({ ok: true, text: t }))
      setStatus({ ok: true, text: `Restored ${r.books} books, ${r.pages} pages and ${r.words} words. Reloading…` })
      setTimeout(() => location.reload(), 1500)
    } catch (err) {
      setStatus({ ok: false, text: err.message })
      setBusy(false)
    }
  }

  const showAppleTip = isApple() && !isInstalled()

  return (
    <section className="card stack">
      <h2>Your library on this device</h2>
      <p className="muted small">
        Shruti keeps your books, photos, notes, words and progress in this browser. They stay when you close the app, restart or go
        offline. To use the same library on another device (for example your PC and your iPad), make a backup here and restore it
        there.
      </p>

      {info && (
        <div className="device-status">
          {info.persisted ? (
            <span className="device-pill ok">
              <ShieldCheck size={16} /> Protected: the browser won't clear it on its own
            </span>
          ) : (
            <span className="device-pill warn">
              <ShieldAlert size={16} /> Not protected yet
              {info.supported && (
                <button className="link-btn" onClick={async () => (await protectStorage(), refresh())}>
                  Try again
                </button>
              )}
            </span>
          )}
          {!info.persisted && (
            <span className="muted small">
              Browsers protect apps you install: use <strong>Install app</strong> (computer, Android) or <strong>Add to Home Screen</strong>{' '}
              (iPad, iPhone). Until then, make a backup now and then.
            </span>
          )}
          <span className="muted small">Using {formatBytes(info.usage)} on this device</span>
        </div>
      )}

      {showAppleTip && (
        <p className="apple-tip small">
          <Smartphone size={16} />
          <span>
            <strong>On iPad and iPhone:</strong> tap Share, then <strong>Add to Home Screen</strong>, and open Shruti from there.
            Safari clears a website's saved data if you don't open it for 7 days; apps added to the Home Screen are kept.
          </span>
        </p>
      )}

      <div className="row wrap">
        <button className="btn primary" onClick={backup} disabled={busy}>
          <DownloadCloud size={18} /> Download backup
        </button>
        <button className="btn" onClick={() => fileRef.current.click()} disabled={busy}>
          <UploadCloud size={18} /> Restore from backup
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => (restore(e.target.files[0]), (e.target.value = ''))} />
      </div>
      {status && <p className={(status.ok ? 'muted' : 'error') + ' small'}>{status.text}</p>}
    </section>
  )
}
