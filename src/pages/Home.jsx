import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowUpRight, ChevronLeft, ChevronRight, Flame, Clock, CheckCheck, BookOpenText, Camera, Headphones } from 'lucide-react'
import { db, listPages, dayKey } from '../db'
import { useBooks } from '../lib/library'
import { useStatsSummary } from '../lib/stats'
import { useSettings } from '../settings'
import { formatMinutes } from '../lib/hooks'
import { useReaderName } from '../components/TopBar'
import Cover from '../components/Cover'
import OpenBook from '../components/OpenBook'
import NewBookButton from '../components/NewBookButton'
import CategoryTag from '../components/CategoryTag'

function timeAgo(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : `${d} days ago`
}

export default function Home() {
  const navigate = useNavigate()
  const books = useBooks()
  const stats = useStatsSummary()
  const settings = useSettings()
  const name = useReaderName()

  const recent = useMemo(
    () => (books ? [...books].sort((a, b) => Math.max(b.lastOpened, b.updatedAt) - Math.max(a.lastOpened, a.updatedAt)) : []),
    [books],
  )
  const current = recent.find((b) => b.lastOpened && b.pageCount && b.shelf === 'reading') || recent.find((b) => b.pageCount)
  const currentPages = useLiveQuery(() => (current ? listPages(current.id) : []), [current?.id])
  const marks = useLiveQuery(async () => (await db.marks.toArray()).filter((m) => !m.deleted).sort((a, b) => b.createdAt - a.createdAt).slice(0, 4), [])

  if (!books) return null
  const bookById = Object.fromEntries(books.map((b) => [b.id, b]))
  const todayMin = Math.floor((stats?.today.seconds || 0) / 60)
  const goalLeft = Math.max(0, settings.dailyGoal - todayMin)
  const readCurrent = () => navigate(`/book/${current.id}/read?page=${current.lastPage}`)
  const hasFeature = Boolean(current && currentPages?.length)
  const currentText = (hasFeature && currentPages[current.lastPage]?.text) || ''

  return (
    <main className={'dash' + (hasFeature ? '' : ' no-feature')}>
      {/* the light panel behind the right side, from the top to the bottom */}
      <div className="dash-panel" aria-hidden="true" />

      <section className="dash-hero">
          <h1>
            Happy reading,
            <br />
            {name}
          </h1>
          {current ? (
            <p className="muted">
              You're on page {current.lastPage + 1} of <em>{current.title}</em>.{' '}
              {goalLeft ? `${goalLeft} more ${goalLeft === 1 ? 'minute reaches' : 'minutes reach'} today's goal.` : "Today's goal is done. Well read!"}
            </p>
          ) : (
            <p className="muted">Turn photos of any book into one you can read and listen to, with every word highlighted as it's spoken.</p>
          )}
          <div className="row wrap">
            {current ? (
              <button className="btn primary" onClick={readCurrent}>
                {current.lastOpened ? 'Continue reading' : 'Start reading'} <ArrowUpRight size={16} />
              </button>
            ) : (
              <NewBookButton label="Make your first book" />
            )}
            <span className="hero-chip">
              <Flame size={15} /> {stats?.streak ? `${stats.streak} day streak` : 'Read today to start a streak'}
            </span>
            <span className="hero-chip">
              <Clock size={15} /> {todayMin}/{settings.dailyGoal} min today
            </span>
          </div>
      </section>

      {hasFeature && (
        <section className="dash-feature">
          <OpenBook book={current} page={currentPages[current.lastPage]} nextPage={currentPages[current.lastPage + 1]} onClick={readCurrent} />
          <div className="featured-info">
            <CategoryTag name={current.category} link />
            <div>
              <h2 className="featured-title">{current.title}</h2>
              {current.author && <p className="muted small">by {current.author}</p>}
            </div>
            <div className="featured-pages">
              <div className="progress-line">
                <span style={{ width: `${Math.round(((current.lastPage + 1) / current.pageCount) * 100)}%` }} />
              </div>
              Page {current.lastPage + 1} of {current.pageCount}
            </div>
            <p className="featured-desc">
              {currentText.slice(0, 160)}
              {currentText.length > 160 && '…'}
            </p>
          </div>
        </section>
      )}

      <div className="dash-left">
        {books.length === 0 ? (
          <div className="stack">
          <ol className="steps dash-steps">
            <li>
              <Camera size={20} /> Take photos of the pages
            </li>
            <li>
              <BookOpenText size={20} /> Shruti turns them into a digital book
            </li>
            <li>
              <Headphones size={20} /> Read and listen, with each word highlighted
            </li>
          </ol>
          </div>
        ) : (
          <>
            <section>
              <div className="dash-section-head">
                <h2>Your books</h2>
                <Link to="/library" className="see-all">
                  See all
                </Link>
              </div>
              <div className="dash-books">
                {recent.slice(0, 5).map((b) => (
                  <Link key={b.id} to={`/book/${b.id}`} className="dash-book">
                    <Cover book={b} size="dash" />
                    <span className="dash-book-title">{b.title}</span>
                    <em className="dash-book-sub">
                      {b.lastOpened && b.pageCount ? `Page ${b.lastPage + 1} of ${b.pageCount}` : b.author || `${b.pageCount} pages`}
                    </em>
                  </Link>
                ))}
              </div>
            </section>
          </>
        )}
      </div>

      <aside className="dash-side">
        <WeekSchedule goal={settings.dailyGoal} />

        <section>
          <div className="dash-section-head">
            <h2>Recent notes</h2>
          </div>
          {marks?.length ? (
            <ul className="timeline">
              {marks.map((m) => {
                const b = bookById[m.bookId]
                if (!b) return null
                return (
                  <li key={m.id} className="timeline-item">
                    <span className="timeline-avatar">
                      <Cover book={b} size="avatar" />
                    </span>
                    <div className="timeline-body">
                      <strong>{b.title}</strong>
                      <p className="timeline-quote">{m.kind === 'bookmark' ? 'Bookmarked a page' : m.note || `“${m.quote}”`}</p>
                      <div className="timeline-foot">
                        <Link to={`/book/${b.id}`} className="timeline-link">
                          <CheckCheck size={14} /> {m.kind === 'bookmark' ? 'Bookmark' : m.note ? `“${m.quote.slice(0, 28)}${m.quote.length > 28 ? '…' : ''}”` : 'Highlight'}
                        </Link>
                        <span className="muted small">{timeAgo(m.createdAt)}</span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted small">Bookmarks, highlights and notes you make while reading will show up here.</p>
          )}
        </section>
      </aside>
    </main>
  )
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// A week of reading: which days you read, and how long.
function WeekSchedule({ goal }) {
  const [offset, setOffset] = useState(0) // weeks from this one
  const today = dayKey()
  const [selected, setSelected] = useState(today)
  const rows = useLiveQuery(() => db.stats.toArray(), [])
  const byDay = Object.fromEntries((rows || []).map((r) => [r.day, r]))

  const start = new Date()
  start.setHours(12, 0, 0, 0)
  start.setDate(start.getDate() - start.getDay() + offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return { key: dayKey(d), date: d }
  })
  const sel = byDay[selected]
  const selDate = new Date(selected + 'T12:00')

  return (
    <section>
      <div className="dash-section-head">
        <h2>Reading schedule</h2>
        <div className="row">
          <button className="icon-btn sm" onClick={() => setOffset((o) => o - 1)} aria-label="Previous week">
            <ChevronLeft size={18} />
          </button>
          <button className="icon-btn sm" onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset === 0} aria-label="Next week">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="week">
        {days.map(({ key, date }, i) => {
          const secs = byDay[key]?.seconds || 0
          return (
            <button
              key={key}
              className={'week-day' + (key === selected ? ' selected' : '') + (key === today ? ' today' : '') + (i === 0 ? ' sunday' : '')}
              onClick={() => setSelected(key)}
              disabled={key > today}
            >
              <span className="week-name">{WEEKDAYS[i]}</span>
              <span className="week-num">{date.getDate()}</span>
              <span className={'week-dot' + (secs >= goal * 60 ? ' met' : secs >= 60 ? ' some' : '')} />
            </button>
          )
        })}
      </div>
      <p className="week-summary muted small">
        {selDate.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}:{' '}
        {sel?.seconds >= 60 ? `${formatMinutes(sel.seconds)} read, ${sel.pages} ${sel.pages === 1 ? 'page' : 'pages'} finished` : 'no reading'}
      </p>
    </section>
  )
}
