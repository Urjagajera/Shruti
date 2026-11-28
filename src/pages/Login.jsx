import { useState } from 'react'
import { supabase } from '../cloud/supabase'

export default function Login() {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        if (!data.session) setMessage({ ok: true, text: 'Account created. Check your email to confirm it, then sign in.' })
      }
    } catch (err) {
      setMessage({ ok: false, text: navigator.onLine ? err.message : 'You are offline. Connect to the internet to sign in.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <div className="card stack">
        <div className="brand big">
          <img src="/icon.svg" alt="" width="44" height="44" />
          Shruti
        </div>
        <p className="muted">Turn photos of your books into books you can read and listen to.</p>
        <form className="stack" onSubmit={submit}>
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            />
          </label>
          {message && <p className={message.ok ? 'success' : 'error'}>{message.text}</p>}
          <button className="btn primary" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <button className="link-btn" onClick={() => (setMode(mode === 'signin' ? 'signup' : 'signin'), setMessage(null))}>
          {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </main>
  )
}
