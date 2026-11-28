import { useLiveQuery } from 'dexie-react-hooks'
import { Flame, Clock, FileText, Trophy, Languages, BookOpen } from 'lucide-react'
import { db } from '../db'
import { useStatsSummary } from '../lib/stats'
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

  if (!stats || !books || !vocab) return null
  const todayMin = Math.floor(stats.today.seconds / 60)
  const maxDay = Math.max(settings.dailyGoal * 60, ...stats.last7.map((d) => d.seconds))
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

        <div className="card week-card">
          <p className="eyebrow">Last 7 days</p>
          <div className="bars">
            {stats.last7.map((d) => {
              const date = new Date(d.day + 'T12:00')
              const met = d.seconds >= settings.dailyGoal * 60
              return (
                <div key={d.day} className="bar-col" title={`${formatMinutes(d.seconds)} on ${date.toLocaleDateString()}`}>
                  <span className="bar-val">{Math.round(d.seconds / 60) || ''}</span>
                  <div className="bar-track">
                    <div className={'bar' + (met ? ' met' : '')} style={{ height: `${(d.seconds / maxDay) * 100}%` }} />
                  </div>
                  <span className="bar-label">{date.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
                </div>
              )
            })}
          </div>
          <p className="muted small">Minutes per day. Green bars met your goal.</p>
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
