import { useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, addStats, dayKey } from '../db'

const TICK = 5 // seconds
const IDLE_AFTER = 120_000 // stop counting after 2 min with no activity and no audio

// Counts time spent in the reader: while listening, or while the reader was
// touched / scrolled in the last 2 minutes and the tab is visible.
export function useReadingTimer(isPlaying) {
  const lastActive = useRef(Date.now())
  const playing = useRef(isPlaying)
  playing.current = isPlaying

  useEffect(() => {
    const poke = () => (lastActive.current = Date.now())
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']
    events.forEach((e) => window.addEventListener(e, poke, { passive: true, capture: true }))
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (playing.current || Date.now() - lastActive.current < IDLE_AFTER) addStats({ seconds: TICK })
    }, TICK * 1000)
    return () => {
      clearInterval(id)
      events.forEach((e) => window.removeEventListener(e, poke, { capture: true }))
    }
  }, [])
}

function shiftDay(key, delta) {
  const [y, m, d] = key.split('-').map(Number)
  return dayKey(new Date(y, m - 1, d + delta))
}

export function useStatsSummary() {
  return useLiveQuery(async () => {
    const rows = await db.stats.toArray()
    const byDay = Object.fromEntries(rows.map((r) => [r.day, r]))
    const today = dayKey()
    const active = (k) => (byDay[k]?.seconds || 0) >= 60

    let streak = 0
    let cursor = active(today) ? today : shiftDay(today, -1)
    while (active(cursor)) {
      streak++
      cursor = shiftDay(cursor, -1)
    }

    let best = 0
    let run = 0
    let prev = null
    for (const k of rows.filter((r) => active(r.day)).map((r) => r.day).sort()) {
      run = prev && shiftDay(k, -1) === prev ? run + 1 : 1
      prev = k
      best = Math.max(best, run)
    }

    const last7 = []
    for (let i = 6; i >= 0; i--) {
      const k = shiftDay(today, -i)
      last7.push({ day: k, seconds: byDay[k]?.seconds || 0, pages: byDay[k]?.pages || 0 })
    }

    const total = rows.reduce((a, r) => ({ seconds: a.seconds + r.seconds, pages: a.pages + r.pages, words: a.words + r.words }), {
      seconds: 0,
      pages: 0,
      words: 0,
    })

    return { today: byDay[today] || { seconds: 0, pages: 0, words: 0 }, streak, best, last7, total, daysActive: rows.filter((r) => active(r.day)).length }
  }, [])
}
