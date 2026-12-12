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

    // the day with the most reading time, ever
    const bestDay = rows.reduce((b, r) => (r.seconds > (b?.seconds || 0) ? r : b), null)

    return {
      today: byDay[today] || { seconds: 0, pages: 0, words: 0 },
      streak,
      best,
      last7,
      total,
      daysActive: rows.filter((r) => active(r.day)).length,
      bestDay: bestDay && bestDay.seconds >= 60 ? bestDay : null,
      byDay,
      firstYear: rows.length ? Math.min(...rows.map((r) => Number(r.day.slice(0, 4)))) : new Date().getFullYear(),
    }
  }, [])
}

// ---------- reading over a period ----------

export const PERIODS = [
  { id: '7', label: '7 days', days: 7 },
  { id: '30', label: '30 days', days: 30 },
  { id: '60', label: '60 days', days: 60 },
  { id: '90', label: '90 days', days: 90 },
  { id: 'year', label: 'Year' },
]

const sum = (list) => list.reduce((a, r) => ({ seconds: a.seconds + (r?.seconds || 0), pages: a.pages + (r?.pages || 0) }), { seconds: 0, pages: 0 })
const keyToDate = (k) => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// Bars and totals for a period.
//  7 / 30 days: one bar per day · 60 / 90 days: one bar per week · year: one bar per month
// Returns { bars: [{ key, label, title, seconds, pages, from, to, daily }], days: [day keys], summary }
export function periodSeries(byDay, periodId, year) {
  const today = dayKey()
  let days = []
  if (periodId === 'year') {
    const y = year || new Date().getFullYear()
    for (let d = new Date(y, 0, 1); d.getFullYear() === y; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d)
      if (k > today) break // no future days
      days.push(k)
    }
  } else {
    const n = PERIODS.find((p) => p.id === periodId)?.days || 7
    for (let i = n - 1; i >= 0; i--) days.push(shiftDay(today, -i))
  }

  let bars = []
  if (periodId === '7' || periodId === '30') {
    bars = days.map((k, i) => {
      const d = keyToDate(k)
      const r = byDay[k] || {}
      return {
        key: k,
        daily: true,
        seconds: r.seconds || 0,
        pages: r.pages || 0,
        // 30 days: a date under every 7th bar, counting back from today
        label: periodId === '7' ? d.toLocaleDateString(undefined, { weekday: 'narrow' }) : (days.length - 1 - i) % 7 === 0 ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '',
        title: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
      }
    })
  } else if (periodId === 'year') {
    const y = year || new Date().getFullYear()
    for (let m = 0; m < 12; m++) {
      const monthDays = days.filter((k) => Number(k.slice(5, 7)) === m + 1)
      const t = sum(monthDays.map((k) => byDay[k]))
      const d = new Date(y, m, 1)
      bars.push({
        key: `${y}-${m}`,
        seconds: t.seconds,
        pages: t.pages,
        future: !monthDays.length,
        label: d.toLocaleDateString(undefined, { month: 'narrow' }),
        title: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      })
    }
  } else {
    // weeks, ending today (the first one may be shorter)
    for (let end = days.length; end > 0; end -= 7) {
      const chunk = days.slice(Math.max(0, end - 7), end)
      const t = sum(chunk.map((k) => byDay[k]))
      const a = keyToDate(chunk[0])
      const b = keyToDate(chunk[chunk.length - 1])
      const fmt = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      bars.unshift({ key: chunk[0], seconds: t.seconds, pages: t.pages, label: fmt(a), title: `${fmt(a)} – ${fmt(b)}` })
    }
    // label every other week when there are many
    if (bars.length > 9) bars.forEach((bar, i) => (bar.label = (bars.length - 1 - i) % 2 === 0 ? bar.label : ''))
  }

  const rows = days.map((k) => ({ day: k, ...(byDay[k] || { seconds: 0, pages: 0 }) }))
  const total = sum(rows)
  const readDays = rows.filter((r) => (r.seconds || 0) >= 60)
  const best = rows.reduce((b, r) => ((r.seconds || 0) > (b?.seconds || 0) ? r : b), null)
  return {
    bars,
    days,
    summary: {
      seconds: total.seconds,
      pages: total.pages,
      daysRead: readDays.length,
      daysInPeriod: days.length,
      average: readDays.length ? total.seconds / readDays.length : 0,
      best: best && best.seconds >= 60 ? best : null,
    },
  }
}
