import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, cloudEnabled } from './supabase'
import { clearLocalData, hasUnsyncedChanges, markAllDirty } from '../db'
import { startSync, stopSync, syncNow } from './sync'

const AuthContext = createContext(null)
const OWNER_KEY = 'shruti-owner'

// Make sure the books on this device belong to the signed-in user.
async function claimLocalData(userId) {
  const owner = localStorage.getItem(OWNER_KEY)
  if (owner === userId) return
  if (!owner || owner === 'local') {
    // Books made before logging in: keep them and upload them to this account.
    await markAllDirty()
  } else {
    // A different account used this device before: start clean.
    await clearLocalData()
  }
  localStorage.setItem(OWNER_KEY, userId)
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(!cloudEnabled)

  useEffect(() => {
    if (!cloudEnabled) return
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user?.id
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    claimLocalData(userId).then(() => {
      if (!cancelled) startSync(userId)
    })
    return () => {
      cancelled = true
      stopSync()
    }
  }, [userId])

  async function signOut() {
    if (await hasUnsyncedChanges()) {
      await syncNow()
      if (await hasUnsyncedChanges()) {
        const ok = confirm('Some changes have not been uploaded yet (you may be offline). Sign out anyway and lose them?')
        if (!ok) return
      }
    }
    stopSync()
    await supabase.auth.signOut()
    await clearLocalData()
    localStorage.removeItem(OWNER_KEY)
  }

  const value = { cloudEnabled, ready, session, user: session?.user ?? null, signOut }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
