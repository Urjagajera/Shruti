import { useState } from 'react'
import { BookOpen, Eye, EyeOff } from 'lucide-react'
import { signIn, signUp, confirmCode, sendCode, requestReset, resetPassword } from '../lib/auth'

// Sign in, create an account, confirm the email with a code, or reset a forgotten password.
export default function AuthScreen({ expired = false }) {
  const [view, setView] = useState('signin') // signin | signup | code | forgot | reset
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(expired ? 'Please sign in again.' : '')
  const [note, setNote] = useState('')

  const go = (v) => {
    setView(v)
    setError('')
    setNote('')
    setCode('')
  }

  async function run(fn) {
    setBusy(true)
    setError('')
    setNote('')
    try {
      const r = await fn()
      if (r?.needsCode) {
        setView('code')
        setCode('')
        if (r.error) setNote(r.error)
        else setNote(`We sent a 6-digit code to ${email.trim()}. It expires in 15 minutes.`)
      } else if (r?.needsSignIn) {
        go('signin')
        setNote('Email confirmed. Please sign in.')
      } else if (r && !r.ok) setError(r.error)
      return r
    } catch (err) {
      console.error(err)
      setError(navigator.onLine ? 'Something went wrong. Please try again.' : 'You are offline. Connect to the internet to sign in.')
    } finally {
      setBusy(false)
    }
  }

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim())
  const passOk = password.length >= 8
  const codeOk = /^\d{6}$/.test(code.trim())

  const emailField = (
    <label className="field">
      <span>Email</span>
      <input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
    </label>
  )
  const passwordField = (label, auto) => (
    <label className="field">
      <span>{label}</span>
      <div className="pass-wrap">
        <input type={show ? 'text' : 'password'} autoComplete={auto} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        <button type="button" className="icon-btn sm" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {auto === 'new-password' && <small className="muted">At least 8 characters.</small>}
    </label>
  )
  const codeField = (
    <label className="field">
      <span>6-digit code from the email</span>
      <input className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
    </label>
  )

  return (
    <main className="auth-screen">
      <div className="auth-card card stack">
        <div className="auth-brand">
          <BookOpen size={30} strokeWidth={1.6} />
          <h1>Shruti</h1>
        </div>

        {view === 'signin' && (
          <form className="stack" onSubmit={(e) => (e.preventDefault(), run(() => signIn(email, password)))}>
            <h2>Sign in</h2>
            {emailField}
            {passwordField('Password', 'current-password')}
            <button className="btn primary" disabled={busy || !emailOk || !password}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <div className="auth-links">
              <button type="button" className="link-btn" onClick={() => go('forgot')}>
                Forgot password?
              </button>
              <button type="button" className="link-btn" onClick={() => go('signup')}>
                Create an account
              </button>
            </div>
          </form>
        )}

        {view === 'signup' && (
          <form className="stack" onSubmit={(e) => (e.preventDefault(), run(() => signUp(email, password)))}>
            <h2>Create an account</h2>
            <p className="muted small">Your books are private to your account and kept in sync across your devices.</p>
            {emailField}
            {passwordField('Choose a password', 'new-password')}
            <button className="btn primary" disabled={busy || !emailOk || !passOk}>
              {busy ? 'Creating…' : 'Create account'}
            </button>
            <div className="auth-links">
              <button type="button" className="link-btn" onClick={() => go('signin')}>
                I already have an account
              </button>
            </div>
          </form>
        )}

        {view === 'code' && (
          <form className="stack" onSubmit={(e) => (e.preventDefault(), run(() => confirmCode(email, code, password)))}>
            <h2>Confirm your email</h2>
            {codeField}
            <button className="btn primary" disabled={busy || !codeOk}>
              {busy ? 'Checking…' : 'Confirm'}
            </button>
            <div className="auth-links">
              <button type="button" className="link-btn" disabled={busy} onClick={() => run(async () => { const r = await sendCode(email); if (r.ok) setNote('A new code is on its way. Check your spam folder too.'); return r })}>
                Send a new code
              </button>
              <button type="button" className="link-btn" onClick={() => go('signin')}>
                Back
              </button>
            </div>
          </form>
        )}

        {view === 'forgot' && (
          <form className="stack" onSubmit={(e) => (e.preventDefault(), run(async () => { const r = await requestReset(email); if (r.ok) { setView('reset'); setPassword(''); setNote(`If ${email.trim()} has an account, a 6-digit code is on its way.`) } return r }))}>
            <h2>Reset your password</h2>
            <p className="muted small">We’ll email you a 6-digit code.</p>
            {emailField}
            <button className="btn primary" disabled={busy || !emailOk}>
              {busy ? 'Sending…' : 'Send code'}
            </button>
            <div className="auth-links">
              <button type="button" className="link-btn" onClick={() => go('signin')}>
                Back to sign in
              </button>
            </div>
          </form>
        )}

        {view === 'reset' && (
          <form className="stack" onSubmit={(e) => (e.preventDefault(), run(() => resetPassword(email, code, password)))}>
            <h2>Choose a new password</h2>
            {codeField}
            {passwordField('New password', 'new-password')}
            <button className="btn primary" disabled={busy || !codeOk || !passOk}>
              {busy ? 'Saving…' : 'Save and sign in'}
            </button>
            <div className="auth-links">
              <button type="button" className="link-btn" onClick={() => go('forgot')}>
                Send a new code
              </button>
              <button type="button" className="link-btn" onClick={() => go('signin')}>
                Back to sign in
              </button>
            </div>
          </form>
        )}

        {note && <p className="auth-note small">{note}</p>}
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  )
}
