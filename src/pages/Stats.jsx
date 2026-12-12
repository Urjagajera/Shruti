import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Flame, Clock, FileText, Trophy, Languages, BookOpen, Star, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { db } from '../db'
import { useStatsSummary, periodSeries, PERIODS } from '../lib/stats'
import { useSettings, setSettings } from '../settings'
import { formatMinutes } from '../lib/hooks'
import { useBooks } from '../lib/library'
import GoalRing from '../components/GoalRing'

const GOALS = [5, 10, 15, 20, 30, 45, 60]

export default function Stats() {
  const stats = useStatsSummary()
  const settings = useSettings()
  const books = useBooks()
  const vocab = useLiveQuery(async () => (await db.vocab.toArray()).filter((v) => !v.deleted), [])
  const [period, setPeriod] = useState(() => {
    try {
      return localStorage.getItem('shruti-progress-period') || '7'
    } catch {
      return '7'
    }
  })
  const [year, setYear] = useState(() => new Date().getFullYear())
  const choose = (id) => {
    setPeriod(id)
    try {
      localStorage.setItem('shruti-progress-period', id)
    } catch {
      /* not remembered */
    }
  }

  if (!stats || !books || !vocab) return null
  const todayMin = Math.floor(stats.today.seconds / 60)
  const { bars, days, summary } = periodSeries(stats.byDay, period, year)
  const heatmap = period === '30' || period === '60' || period === '90'
  const goalSec = settings.dailyGoal * 60
  const maxBar = Math.max(bars.some((b) => b.daily) ? goalSec : 60, ...bars.map((b) => b.seconds))
  const thisYear = new Date().getFullYear()
  const unit = period === 'year' ? 'month' : period === '60' || period === '90' ? 'week' : 'day'
  const finished = books.filter((b) => b.shelf === 'finished').length

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Your reading</p>
          <h1>Progress</h1>
        </div>
      </header>

      <section className="stats-top">
        <div className="card goal-panel">
          <GoalRing value={todayMin} max={settings.dailyGoal} size={140}>
            <strong className="ring-big">{todayMin}</strong>
            <small>of {settings.dailyGoal} min</small>
          </GoalRing>
          <div className="stack tight">
            <p className="eyebrow">Today</p>
            <h2>{todayMin >= settings.dailyGoal ? 'Daily goal reached!' : `${settings.dailyGoal - todayMin} min to your goal`}</h2>
            <p className="muted small">
              {stats.today.pages} {stats.today.pages === 1 ? 'page' : 'pages'} finished today
            </p>
            <label className="field inline">
              <span>Daily goal</span>
              <select value={settings.dailyGoal} onChange={(e) => setSettings({ dailyGoal: Number(e.target.value) })}>
                {GOALS.map((g) => (
                  <option key={g} value={g}>
                    {g} minutes
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="card best-card">
          <span className="stat-icon gold">
            <Star size={22} />
          </span>
          <div className="stack tight">
            <p className="eyebrow">Best reading day</p>
            {stats.bestDay ? (
              <>
                <strong className="best-value">{formatMinutes(stats.bestDay.seconds)}</strong>
                <p className="muted small">
                  on {longDate(stats.bestDay.day)}
                  {stats.bestDay.pages ? ` · ${stats.bestDay.pages} ${stats.bestDay.pages === 1 ? 'page' : 'pages'}` : ''}
                </p>
              </>
            ) : (
              <p className="muted small">Read for a minute or more and your best day will show here.</p>
            )}
          </div>
        </div>
      </section>

      <section className="card period-card">
        <div className="period-head">
          <h2>Reading over time</h2>
          <div className="seg period-seg" role="tablist" aria-label="Period">
            {PERIODS.map((p) => (
              <button key={p.id} role="tab" aria-selected={period === p.id} className={'seg-btn' + (period === p.id ? ' active' : '')} onClick={() => choose(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        {period === 'year' && (
          <div className="year-nav">
            <button className="icon-btn sm" onClick={() => setYear((y) => y - 1)} disabled={year <= stats.firstYear} aria-label="Previous year">
              <ChevronLeft size={18} />
            </button>
            <strong>{year}</strong>
            <button className="icon-btn sm" onClick={() => setYear((y) => y + 1)} disabled={year >= thisYear} aria-label="Next year">
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {heatmap ? (
          <Heatmap days={days} byDay={stats.byDay} goalSec={goalSec} bestDay={summary.best?.day} />
        ) : (
        <div className={`bars bars-${bars.length > 20 ? 'many' : 'few'}`}>
          {bars.map((b) => {
            const met = b.daily && b.seconds >= goalSec
            const best = summary.best && b.daily && b.key === summary.best.day
            return (
              <div key={b.key} className={'bar-col' + (b.future ? ' future' : '')} title={`${b.title}: ${formatMinutes(b.seconds)}${b.pages ? `, ${b.pages} pages` : ''}`}>
                <span className="bar-val">{bars.length <= 14 && b.seconds >= 60 ? Math.round(b.seconds / 60) : ''}</span>
                <div className="bar-track">
                  <div className={'bar' + (met ? ' met' : '') + (best ? ' best' : '')} style={{ height: `${(b.seconds / maxBar) * 100}%` }} />
                </div>
                <span className="bar-label">{b.label}</span>
              </div>
            )
          })}
        </div>
        )}
        {!heatmap && (
        <p className="muted small">
          Minutes per {unit}.{bars.some((b) => b.daily) ? ' Green bars met your goal.' : ''}
          {summary.best && bars.some((b) => b.daily) ? ' The gold bar is the best day.' : ''}
        </p>
        )}

        <div className="period-summary">
          <div>
            <strong>{formatMinutes(summary.seconds)}</strong>
            <span className="muted small">total reading</span>
          </div>
          <div>
            <strong>{summary.pages}</strong>
            <span className="muted small">{summary.pages === 1 ? 'page' : 'pages'} finished</span>
          </div>
          <div>
            <strong>
              {summary.daysRead}
              <span className="muted"> / {summary.daysInPeriod}</span>
            </strong>
            <span className="muted small">days read</span>
          </div>
          <div>
            <strong>{summary.daysRead ? formatMinutes(summary.average) : '–'}</strong>
            <span className="muted small">a day, when reading</span>
          </div>
          <div className="period-best">
            <strong>
              <CalendarDays size={16} /> {summary.best ? formatMinutes(summary.best.seconds) : '–'}
            </strong>
            <span className="muted small">{summary.best ? `best day: ${longDate(summary.best.day)}` : 'best day'}</span>
          </div>
        </div>
      </section>

      <section className="tile-grid">
        <Tile icon={Flame} tone="flame" value={stats.streak} label="day streak" />
        <Tile icon={Trophy} tone="gold" value={stats.best} label="best streak" />
        <Tile icon={Clock} tone="blue" value={formatMinutes(stats.total.seconds)} label="total reading" />
        <Tile icon={FileText} tone="green" value={stats.total.pages} label="pages finished" />
        <Tile icon={BookOpen} tone="purple" value={`${finished}/${books.length}`} label="books finished" />
        <Tile icon={Languages} tone="pink" value={vocab.length} label={`words saved · ${vocab.filter((v) => v.learned).length} learned`} />
      </section>
      <p className="muted small">Reading time counts while you listen, or while you are reading and using the page. Stats are kept on this device.</p>
    </main>
  )
}

function Tile({ icon: Icon, tone, value, label }) {
  return (
    <div className="card stat-card">
      <span className={`stat-icon ${tone}`}>
        <Icon size={22} />
      </span>
      <div>
        <strong className="stat-value">{value}</strong>
        <span className="muted small"> {label}</span>
      </div>
    </div>
  )
}

// "Wed, 3 Dec 2026" (the year only when it isn't this year)
function longDate(key) {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(y !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
}

// GitHub-style grid: one square per day, a column per week (Sunday at the top).
// Darker = more reading, measured against the daily goal. Tap a square to see that day.
const LEVEL_TEXT = ['No reading', 'Under half your goal', 'Half your goal or more', 'Goal met', 'Goal met one and a half times or more']
function levelOf(seconds, goalSec) {
  if (seconds < 60) return 0
  if (seconds < goalSec * 0.5) return 1
  if (seconds < goalSec) return 2
  if (seconds < goalSec * 1.5) return 3
  return 4
}

function Heatmap({ days, byDay, goalSec, bestDay }) {
  const [picked, setPicked] = useState(null)
  const first = days[0]
  const [fy, fm, fd] = first.split('-').map(Number)
  const pad = new Date(fy, fm - 1, fd).getDay() // empty squares before the first day (Sunday = 0)
  const cells = [...Array(pad).fill(null), ...days]
  const columns = Math.ceil(cells.length / 7)
  // month name above the week in which a month begins (and above the first week)
  const monthLabels = Array.from({ length: columns }, (_, c) => {
    const week = cells.slice(c * 7, c * 7 + 7).filter(Boolean)
    const start = week.find((k) => k.endsWith('-01')) || (c === 0 ? week[0] : null)
    if (!start) return ''
    const [y, m] = start.split('-').map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short' })
  })
  const selected = picked && byDay[picked]

  return (
    <div className="heatmap-wrap">
      <div className="heatmap" style={{ '--cols': columns }}>
        <div className="hm-months" aria-hidden="true">
          {monthLabels.map((m, i) => (
            <span key={i}>{m}</span>
          ))}
        </div>
        <div className="hm-days" aria-hidden="true">
          {['', 'Mon', '', 'Wed', '', 'Fri', ''].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="hm-grid" role="grid" aria-label="Reading per day">
          {cells.map((k, i) =>
            k ? (
              <button
                key={k}
                type="button"
                className={`hm-cell l${levelOf(byDay[k]?.seconds || 0, goalSec)}${k === picked ? ' picked' : ''}${k === bestDay ? ' best' : ''}`}
                onClick={() => setPicked(k === picked ? null : k)}
                aria-label={`${longDate(k)}: ${formatMinutes(byDay[k]?.seconds || 0)}`}
                title={`${longDate(k)}: ${formatMinutes(byDay[k]?.seconds || 0)}`}
              />
            ) : (
              <span key={'pad' + i} className="hm-cell empty" />
            ),
          )}
        </div>
      </div>

      <div className="hm-foot">
        <p className="hm-detail" aria-live="polite">
          {picked ? (
            <>
              <strong>{longDate(picked)}</strong>
              {': '}
              {selected?.seconds >= 60 ? formatMinutes(selected.seconds) : 'no reading'}
              {selected?.pages ? ` · ${selected.pages} ${selected.pages === 1 ? 'page' : 'pages'}` : ''}
              {picked === bestDay ? ' · best day' : ''}
            </>
          ) : (
            <span className="muted">Tap a day to see how long you read.</span>
          )}
        </p>
        <div className="hm-legend" title={LEVEL_TEXT.join(' · ')}>
          <span className="muted small">Less</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={`hm-cell l${l}`} title={LEVEL_TEXT[l]} />
          ))}
          <span className="muted small">More</span>
        </div>
      </div>
    </div>
  )
}
