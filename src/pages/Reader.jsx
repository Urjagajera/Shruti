import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeft, List, Search, Bookmark, BookmarkCheck, Type, Play, Pause, SkipBack, SkipForward, Moon, Highlighter, StickyNote, X, CheckCheck, RotateCcw, Heading, Heading2,
} from 'lucide-react'
import { db, listPages, listMarks, addMark, deleteMark, addStats, updatePage } from '../db'
import { pageHeadings, withHeading, chapterAt, contentsOf, startsChapter } from '../lib/headings'
import { Narrator, tokenize, useVoices, findVoice, narratorVoice, effectiveVoiceId, synthSupported } from '../lib/speech'
import VoicePicker from '../components/VoicePicker'
import { naturalReady, naturalKnown, onNaturalChange, isNaturalId } from '../lib/natural'
import { useSettings, getSettings, setSettings, changeTextSize, TEXT_SIZE_MIN, TEXT_SIZE_MAX, PAUSES, pauseMsOf } from '../settings'
import { usePageImage } from '../lib/hooks'
import { saveProgress, markFinished, restartBook, useAllProgress } from '../lib/progress'
import { useReadingTimer } from '../lib/stats'
import { MEANING_LANGS, meaningLangOf } from '../lib/meaning'
import MeaningPanel from '../components/MeaningPanel'
import ReaderDrawer from '../components/ReaderDrawer'
import Modal from '../components/Modal'

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
const SLEEP_OFF = { mode: 'off' }
const isNarrow = () => window.matchMedia('(max-width: 640px)').matches // phones: panels cover the page

// The sentence around a character position, for saving words with context.
function sentenceAround(text, pos) {
  const before = text.slice(0, pos)
  const start = Math.max(before.lastIndexOf('. '), before.lastIndexOf('! '), before.lastIndexOf('? '), before.lastIndexOf('\n'))
  const rest = text.slice(pos)
  const m = rest.search(/[.!?](\s|$)/)
  return text.slice(start + 1, m === -1 ? text.length : pos + m + 1).trim()
}

export default function Reader() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const book = useLiveQuery(() => db.books.get(id), [id])
  const pages = useLiveQuery(() => listPages(id), [id])
  const marks = useLiveQuery(() => listMarks(id), [id])
  const settings = useSettings()
  const voices = useVoices()

  const total = pages?.length || 0
  const pageIndex = Math.max(0, Math.min(Number(params.get('page') || 0), total - 1))
  const page = pages?.[pageIndex]
  const text = page?.text || ''
  const words = useMemo(() => tokenize(text), [text])
  const progress = useAllProgress()
  const isFinished = Boolean(progress[id]?.finished)
  const idRef = useRef(id)
  idRef.current = id

  const [playing, setPlaying] = useState(false)
  const [wordIndex, setWordIndex] = useState(-1)
  const [voiceStatus, setVoiceStatus] = useState(null) // 'Preparing the natural voice…' etc.
  const [naturalOn, setNaturalOn] = useState(naturalKnown())
  useEffect(() => {
    naturalReady().then(setNaturalOn)
    return onNaturalChange(setNaturalOn)
  }, [])
  // natural voice by default when the site has it; a natural choice falls back to the
  // device voice on sites without it
  const useVoiceId = effectiveVoiceId(settings.voiceURI, naturalOn)
  const [panel, setPanel] = useState(null) // word meaning: { word, index }
  const [drawer, setDrawer] = useState(null) // 'contents' | 'search' | 'notes'
  const [showOptions, setShowOptions] = useState(false)
  const [showPhoto, setShowPhoto] = useState(false)
  const [flip, setFlip] = useState('')
  const [sleep, setSleep] = useState(SLEEP_OFF)
  const [sleepMenu, setSleepMenu] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [selection, setSelection] = useState(null) // { a, b } word indexes
  const [noteDraft, setNoteDraft] = useState(null) // { start, end, quote, note }
  const [focus, setFocus] = useState(null) // { pageId, start, end, n }

  useReadingTimer(playing)

  const textRef = useRef(null)
  const scrollRef = useRef(null)
  const autoPlayRef = useRef(false)
  const sleepRef = useRef(sleep)
  sleepRef.current = sleep
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const navRef = useRef({})
  navRef.current = { pageIndex, total, pages }
  const pageEnteredAt = useRef(Date.now())
  const counted = useRef(new Set())

  // Count a page as read once per visit to the reader
  const countPage = useCallback((i) => {
    const p = navRef.current.pages?.[i]
    if (!p || counted.current.has(p.id)) return
    counted.current.add(p.id)
    addStats({ pages: 1, words: tokenize(p.text).length })
  }, [])

  const goTo = useCallback(
    (i, dir) => {
      const cur = navRef.current.pageIndex
      if (i < 0 || i >= navRef.current.total || i === cur) return
      if (i === cur + 1 && Date.now() - pageEnteredAt.current > 20_000) countPage(cur)
      setFlip(dir || (i > cur ? 'next' : 'prev'))
      setPanel(null)
      setSelection(null)
      setParams({ page: String(i) }, { replace: true })
    },
    [setParams, countPage],
  )

  const [narrator] = useState(
    () =>
      new Narrator({
        onWord: setWordIndex,
        onStatus: setVoiceStatus,
        nextText: () => {
          const { pageIndex: pi, pages: ps } = navRef.current
          return getSettings().autoNextPage ? ps?.[pi + 1]?.text : null
        },
        onPlayingChange: setPlaying,
        onEnd: () => {
          const { pageIndex: pi, total: t, pages: ps } = navRef.current
          countPage(pi)
          const s = sleepRef.current
          const next = ps?.[pi + 1]
          const stopHere = s.mode === 'page' || (s.mode === 'chapter' && (!next || startsChapter(next)))
          if (stopHere) setSleep(SLEEP_OFF)
          // listened all the way through the last page: the book is finished
          if (pi === t - 1) markFinished(idRef.current, pi)
          if (pi < t - 1 && (stopHere || getSettings().autoNextPage)) {
            autoPlayRef.current = !stopHere
            goTo(pi + 1, 'next')
          } else {
            narrator.index = 0
            setWordIndex(-1)
          }
        },
      }),
  )

  // New page (or edited text): load it, and keep playing if we flipped automatically
  useEffect(() => {
    if (!page) return
    narrator.load(text)
    setWordIndex(-1)
    pageEnteredAt.current = Date.now()
    scrollRef.current?.scrollTo({ top: 0 })
    if (autoPlayRef.current) {
      autoPlayRef.current = false
      narrator.play(0)
    }
  }, [page?.id, text]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (page) saveProgress(id, pageIndex)
  }, [id, pageIndex, page])

  useEffect(() => {
    narrator.setVoice(isNaturalId(useVoiceId) ? narratorVoice(useVoiceId) : findVoice(useVoiceId))
  }, [useVoiceId, voices.length, narrator])

  useEffect(() => {
    narrator.setRate(settings.rate)
  }, [settings.rate, narrator])

  useEffect(() => {
    narrator.setPause(pauseMsOf(settings))
  }, [settings.pauses, narrator]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => narrator.stop(), [narrator])

  // Sleep timer countdown
  useEffect(() => {
    if (sleep.mode !== 'time') return
    const t = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= sleep.endsAt) {
        narrator.pause()
        setSleep(SLEEP_OFF)
      }
    }, 1000)
    return () => clearInterval(t)
  }, [sleep, narrator])

  // Which words on this page are highlighted by the reader's notes
  const pageMarks = useMemo(() => (marks || []).filter((m) => m.pageId === page?.id), [marks, page?.id])
  const bookmark = pageMarks.find((m) => m.kind === 'bookmark')
  const noted = useMemo(() => {
    const set = new Set()
    for (const m of pageMarks) {
      if (m.kind !== 'note') continue
      words.forEach((w, i) => w.start < m.end && w.end > m.start && set.add(i))
    }
    return set
  }, [pageMarks, words])

  const headings = useMemo(() => pageHeadings(page), [page])

  const segments = useMemo(() => {
    const out = []
    let pos = 0
    let group = null // words of the heading being built
    let hi = 0
    // an empty line between paragraphs becomes a smaller gap
    const between = (gap) =>
      gap.split(/[ \t]*\n[ \t]*\n\s*/).forEach((part, k) => {
        if (k) out.push(<span key={`g${pos}-${k}`} className="para-gap" />)
        if (part) out.push(part)
      })
    const word = (w, i) => (
      <span key={i} data-i={i} className={noted.has(i) ? 'w noted' : 'w'}>
        {w.text}
      </span>
    )
    words.forEach((w, i) => {
      while (hi < headings.length && headings[hi].end <= w.start) hi++
      const h = headings[hi]
      const inHeading = h && w.start >= h.start && w.end <= h.end
      if (inHeading) {
        if (!group || group.h !== h) {
          // the heading is its own block: drop the line breaks just before it
          if (w.start > pos) out.push(text.slice(pos, w.start).replace(/\s*\n\s*$/, ''))
          group = { h, parts: [] }
          out.push(group)
        } else if (w.start > pos) group.parts.push(text.slice(pos, w.start))
        group.parts.push(word(w, i))
      } else {
        let gap = w.start > pos ? text.slice(pos, w.start) : ''
        if (group) gap = gap.replace(/^\s*\n\s*/, '') // and just after it
        group = null
        if (gap) between(gap)
        out.push(word(w, i))
      }
      pos = w.end
    })
    if (pos < text.length) between(text.slice(pos))
    return out.map((o, k) =>
      o && o.h ? (
        <span key={'h' + o.h.id} className={`pg-heading ${o.h.level}`} role="heading" aria-level={o.h.level === 'chapter' ? 2 : 3}>
          {o.parts}
        </span>
      ) : (
        o
      ),
    )
  }, [words, text, noted, headings])

  // Move the spoken-word highlight without re-rendering every word
  useEffect(() => {
    const root = textRef.current
    if (!root) return
    root.querySelector('.w.current')?.classList.remove('current')
    if (wordIndex < 0) return
    const el = root.querySelector(`[data-i="${wordIndex}"]`)
    if (!el) return
    el.classList.add('current')
    const box = scrollRef.current.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    if (r.top < box.top + 40 || r.bottom > box.bottom - 40) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [wordIndex, segments])

  useEffect(() => {
    const root = textRef.current
    if (!root) return
    root.querySelector('.w.selected')?.classList.remove('selected')
    if (panel) root.querySelector(`[data-i="${panel.index}"]`)?.classList.add('selected')
  }, [panel, segments])

  // Flash the words found by search or a note, after jumping to their page
  useEffect(() => {
    if (!focus || focus.pageId !== page?.id || !textRef.current) return
    const els = []
    words.forEach((w, i) => {
      if (w.start < focus.end && w.end > focus.start) els.push(textRef.current.querySelector(`[data-i="${i}"]`))
    })
    els.forEach((el) => el?.classList.add('flash'))
    els[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const t = setTimeout(() => els.forEach((el) => el?.classList.remove('flash')), 2600)
    return () => clearTimeout(t)
  }, [focus, page?.id, segments, words])

  // Text selection → highlight / note
  useEffect(() => {
    const onSel = () => {
      const sel = document.getSelection()
      const root = textRef.current
      if (!sel || sel.isCollapsed || !root || !sel.rangeCount || !root.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        setSelection(null)
        return
      }
      const hit = [...root.querySelectorAll('[data-i]')].filter((el) => sel.containsNode(el, true))
      if (!hit.length) return setSelection(null)
      setSelection({ a: Number(hit[0].dataset.i), b: Number(hit[hit.length - 1].dataset.i) })
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [])

  function selectionRange() {
    const s = selectionRef.current
    if (!s) return null
    const start = words[s.a].start
    const end = words[s.b].end
    return { start, end, quote: text.slice(start, end) }
  }

  // Mark the selected words as a chapter or a heading (or remove one)
  async function markHeading(level) {
    const r = selectionRange()
    if (!r) return
    document.getSelection()?.removeAllRanges()
    setSelection(null)
    await updatePage(page.id, { headings: withHeading(page, { start: r.start, end: r.end, level }) })
  }

  async function highlightSelection(withNote) {
    const r = selectionRange()
    if (!r) return
    document.getSelection()?.removeAllRanges()
    setSelection(null)
    if (withNote) setNoteDraft({ ...r, note: '' })
    else await addMark({ bookId: id, pageId: page.id, kind: 'note', ...r })
  }

  function togglePlay() {
    if (narrator.playing) narrator.pause()
    else narrator.play(narrator.index)
  }

  function speakWord(w) {
    narrator.pause()
    const u = new SpeechSynthesisUtterance(w)
    const v = findVoice(settings.voiceURI)
    if (v) u.voice = v
    u.lang = v?.lang || 'en-US'
    u.rate = Math.min(settings.rate, 1)
    speechSynthesis.speak(u)
  }

  function jump(i, range) {
    narrator.stop()
    goTo(i)
    if (range) setFocus({ pageId: pages[i].id, ...range, n: Date.now() })
    if (isNarrow()) setDrawer(null)
  }

  function openDrawer(tab) {
    setPanel(null)
    setDrawer((d) => (d === tab ? null : tab))
  }

  // Keyboard: space = play/pause, arrows = flip pages
  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName) || showOptions || noteDraft) return
      if (e.key === ' ') {
        e.preventDefault()
        togglePlay()
      } else if (e.key === 'ArrowRight') goTo(navRef.current.pageIndex + 1, 'next')
      else if (e.key === 'ArrowLeft') goTo(navRef.current.pageIndex - 1, 'prev')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Swipe left/right to flip pages
  const touch = useRef(null)
  const onTouchStart = (e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })
  const onTouchEnd = (e) => {
    if (!touch.current || selectionRef.current) return
    const dx = e.changedTouches[0].clientX - touch.current.x
    const dy = e.changedTouches[0].clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      narrator.stop()
      goTo(pageIndex + (dx < 0 ? 1 : -1))
    }
  }

  function onTextClick(e) {
    if (!document.getSelection()?.isCollapsed) return
    const el = e.target.closest('[data-i]')
    if (!el) return
    const i = Number(el.dataset.i)
    // While listening: carry on reading from the tapped word
    if (narrator.playing) {
      narrator.play(i)
      return
    }
    // Otherwise open the word panel: read from this word, meaning, or save
    setDrawer(null)
    setPanel({ word: words[i].text, index: i })
  }

  if (book === undefined || pages === undefined || marks === undefined) return <div className="center-screen">Loading…</div>
  if (!book || book.deleted || !page) {
    return (
      <div className="center-screen stack">
        <p>This book has no pages to read yet.</p>
        <button className="btn" onClick={() => navigate(`/book/${id}`)}>
          Back to book
        </button>
      </div>
    )
  }

  const chapter = chapterAt(pages, pageIndex)
  const hasChapters = contentsOf(pages).length > 0
  const sleepLeft = sleep.mode === 'time' ? Math.max(0, Math.ceil((sleep.endsAt - now) / 60000)) : null

  return (
    <div className={`reader reader-${book.texture}`}>
      <header className="reader-top">
        <button
          className="icon-btn"
          onClick={() => {
            narrator.stop()
            navigate(`/book/${id}`)
          }}
          aria-label="Back to book"
        >
          <ArrowLeft size={22} />
        </button>
        <div className="reader-title">
          <strong>{book.title}</strong>
          <span className="muted small">{chapter || `Page ${pageIndex + 1} of ${total}`}</span>
        </div>
        <button className={'icon-btn' + (drawer === 'contents' ? ' active' : '')} onClick={() => openDrawer('contents')} title="Contents" aria-label="Contents">
          <List size={21} />
        </button>
        <button className={'icon-btn' + (drawer === 'search' ? ' active' : '')} onClick={() => openDrawer('search')} title="Search in book" aria-label="Search in book">
          <Search size={21} />
        </button>
        <button
          className={'icon-btn' + (bookmark ? ' bookmarked' : '')}
          onClick={() => (bookmark ? deleteMark(bookmark.id) : addMark({ bookId: id, pageId: page.id, kind: 'bookmark' }))}
          title={bookmark ? 'Remove bookmark' : 'Bookmark this page'}
          aria-label={bookmark ? 'Remove bookmark' : 'Bookmark this page'}
        >
          {bookmark ? <BookmarkCheck size={21} fill="currentColor" /> : <Bookmark size={21} />}
        </button>
        <div className="size-quick" role="group" aria-label="Text size">
          <button className="icon-btn size-quick-btn" onClick={() => changeTextSize(-2)} disabled={settings.textSize <= TEXT_SIZE_MIN} title="Smaller text" aria-label="Smaller text">
            A<sup>−</sup>
          </button>
          <button className="icon-btn size-quick-btn big" onClick={() => changeTextSize(2)} disabled={settings.textSize >= TEXT_SIZE_MAX} title="Bigger text" aria-label="Bigger text">
            A<sup>+</sup>
          </button>
        </div>
        <button className="icon-btn" onClick={() => setShowOptions(true)} title="Reading options" aria-label="Reading options">
          <Type size={21} />
        </button>
      </header>

      <div className="reader-body">
        <div className="reader-scroll" ref={scrollRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <article key={page.id} className={`paper tex-${book.texture} font-${book.font} reader-page flip-${flip}`} style={{ fontSize: settings.textSize }}>
            {bookmark && <span className="ribbon" aria-hidden="true" />}
            {page.chapterTitle && <h2 className="chapter-title">{page.chapterTitle}</h2>}
            {showPhoto && <PagePhoto page={page} />}
            {text ? (
              <div className="page-text" ref={textRef} onClick={onTextClick}>
                {segments}
              </div>
            ) : (
              <p className="muted">This page has no text. Edit it from the book page to add text.</p>
            )}
            <div className="page-number">{pageIndex + 1}</div>
          </article>
        </div>

        {selection && (
          <div className="selection-bar" onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.preventDefault()}>
            <button onClick={() => highlightSelection(false)}>
              <Highlighter size={18} /> Highlight
            </button>
            <button onClick={() => highlightSelection(true)}>
              <StickyNote size={18} /> Add note
            </button>
            {(() => {
              const r = selectionRange()
              const over = r && headings.some((h) => h.start < r.end && h.end > r.start)
              return over ? (
                <button onClick={() => markHeading(null)}>
                  <X size={18} /> Not a heading
                </button>
              ) : (
                <>
                  <button onClick={() => markHeading('heading')} title="Mark as a subtopic (like a chapter)">
                    <Heading2 size={18} /> Subtopic
                  </button>
                  <button onClick={() => markHeading('chapter')} title="Mark as a main topic (like Part 1)">
                    <Heading size={18} /> Main topic
                  </button>
                </>
              )
            })()}
          </div>
        )}

        {drawer && (
          <ReaderDrawer tab={drawer} onTab={setDrawer} onClose={() => setDrawer(null)} pages={pages} marks={marks} pageIndex={pageIndex} onJump={jump} />
        )}

        {panel && (
          <MeaningPanel
            word={panel.word}
            lang={meaningLangOf(settings)}
            bookId={id}
            sentence={sentenceAround(text, words[panel.index]?.start || 0)}
            onClose={() => setPanel(null)}
            onSpeakWord={speakWord}
            onReadFrom={() => {
              narrator.play(panel.index)
              setPanel(null)
            }}
          />
        )}
      </div>

      <footer className="player">
        <div className="page-track" aria-hidden="true">
          <span style={{ width: `${((pageIndex + 1) / total) * 100}%` }} />
        </div>
        {!synthSupported && <p className="error small">This browser cannot read aloud. Try Chrome or Edge.</p>}
        {synthSupported && !playing && (
          <div className="start-hint">
            {wordIndex > 0 && words[wordIndex] ? (
              <>
                <span>
                  Starts from “<strong>{words[wordIndex].text.replace(/^[^\w]+|[^\w]+$/g, '') || words[wordIndex].text}</strong>”
                </span>
                <button className="link-btn" onClick={() => narrator.setIndex(0)}>
                  <RotateCcw size={14} /> From the top of the page
                </button>
              </>
            ) : (
              <span>Tap any word to start reading from there</span>
            )}
          </div>
        )}
        {synthSupported && playing && <div className="start-hint">{voiceStatus || 'Tap any word to jump there'}</div>}
        {synthSupported && !playing && voiceStatus && <div className="start-hint">{voiceStatus}</div>}
        <div className="player-controls">
          <div className="player-side">
            <button
              className={'icon-btn' + (sleep.mode !== 'off' ? ' active' : '')}
              onClick={() => setSleepMenu((s) => !s)}
              title="Sleep timer"
              aria-label="Sleep timer"
            >
              <Moon size={20} />
              {sleep.mode === 'time' && <span className="badge">{sleepLeft}m</span>}
              {sleep.mode === 'page' && <span className="badge">pg</span>}
              {sleep.mode === 'chapter' && <span className="badge">ch</span>}
            </button>
            {sleepMenu && (
              <div className="popover" role="menu">
                <p className="popover-title">Stop reading after…</p>
                {[5, 10, 15, 30, 60].map((m) => (
                  <button
                    key={m}
                    role="menuitem"
                    className={sleep.mode === 'time' && sleep.minutes === m ? 'active' : ''}
                    onClick={() => {
                      setSleep({ mode: 'time', minutes: m, endsAt: Date.now() + m * 60000 })
                      setNow(Date.now())
                      setSleepMenu(false)
                    }}
                  >
                    {m} minutes
                  </button>
                ))}
                <button role="menuitem" className={sleep.mode === 'page' ? 'active' : ''} onClick={() => (setSleep({ mode: 'page' }), setSleepMenu(false))}>
                  End of this page
                </button>
                {hasChapters && (
                  <button role="menuitem" className={sleep.mode === 'chapter' ? 'active' : ''} onClick={() => (setSleep({ mode: 'chapter' }), setSleepMenu(false))}>
                    End of this topic
                  </button>
                )}
                {sleep.mode !== 'off' && (
                  <button role="menuitem" className="danger" onClick={() => (setSleep(SLEEP_OFF), setSleepMenu(false))}>
                    <X size={16} /> Turn off timer
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="player-main">
            <button className="icon-btn big" onClick={() => (narrator.stop(), goTo(pageIndex - 1))} disabled={pageIndex === 0} aria-label="Previous page">
              <SkipBack size={24} />
            </button>
            <button className="play-btn" onClick={togglePlay} disabled={!synthSupported} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="play-icon" />}
            </button>
            {pageIndex < total - 1 ? (
              <button className="icon-btn big" onClick={() => (narrator.stop(), goTo(pageIndex + 1))} aria-label="Next page">
                <SkipForward size={24} />
              </button>
            ) : (
              // last page: this button finishes the book instead
              <button
                className={'icon-btn big finish-btn' + (isFinished ? ' done' : '')}
                onClick={() => (isFinished ? restartBook(id) : markFinished(id, pageIndex))}
                aria-label={isFinished ? 'Finished. Tap to mark as not finished' : 'Mark book as finished'}
                title={isFinished ? 'Finished' : 'Mark as finished'}
              >
                <CheckCheck size={24} />
              </button>
            )}
          </div>

          <div className="player-side right">
            <label className="speed">
              <span className="sr-only">Speed</span>
              <select value={settings.rate} onChange={(e) => setSettings({ rate: Number(e.target.value) })}>
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <p className="player-page muted small">
          Page {pageIndex + 1} of {total}
        </p>
      </footer>

      {noteDraft && (
        <Modal title="Add a note" onClose={() => setNoteDraft(null)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const { start, end, quote, note } = noteDraft
              await addMark({ bookId: id, pageId: page.id, kind: 'note', start, end, quote, note: note.trim() })
              setNoteDraft(null)
            }}
          >
            <blockquote className="quote">{noteDraft.quote}</blockquote>
            <textarea rows={4} value={noteDraft.note} onChange={(e) => setNoteDraft({ ...noteDraft, note: e.target.value })} placeholder="Write your note…" autoFocus />
            <div className="row end">
              <button type="button" className="btn" onClick={() => setNoteDraft(null)}>
                Cancel
              </button>
              <button className="btn primary">Save note</button>
            </div>
          </form>
        </Modal>
      )}

      {showOptions && (
        <Modal title="Reading options" onClose={() => setShowOptions(false)}>
          <div className="stack">
            <div className="field">
              <span>Text size: {settings.textSize}px (all books)</span>
              <div className="size-control">
                <button type="button" className="btn size-btn" onClick={() => changeTextSize(-2)} disabled={settings.textSize <= TEXT_SIZE_MIN} aria-label="Smaller text">
                  A−
                </button>
                <input
                  type="range"
                  min={TEXT_SIZE_MIN}
                  max={TEXT_SIZE_MAX}
                  step="1"
                  value={settings.textSize}
                  onChange={(e) => setSettings({ textSize: Number(e.target.value) })}
                  aria-label="Text size"
                />
                <button type="button" className="btn size-btn big" onClick={() => changeTextSize(2)} disabled={settings.textSize >= TEXT_SIZE_MAX} aria-label="Bigger text">
                  A+
                </button>
              </div>
              <p className={`size-sample paper tex-${book.texture} font-${book.font}`} style={{ fontSize: settings.textSize }}>
                The quick brown fox reads a book.
              </p>
            </div>
            <div className="field">
              <span>Voice</span>
              <VoicePicker sample={!playing} />
            </div>
            <label className="field">
              <span>Pause after each sentence</span>
              <select value={settings.pauses || 'short'} onChange={(e) => setSettings({ pauses: e.target.value })}>
                {PAUSES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Translate tapped words into</span>
              <select value={meaningLangOf(settings)} onChange={(e) => setSettings({ meaningLang: e.target.value })}>
                {MEANING_LANGS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
              <small className="muted">Tap any word to see its meaning, save it, or read from there.</small>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.autoNextPage} onChange={(e) => setSettings({ autoNextPage: e.target.checked })} />
              Turn to the next page automatically
            </label>
            <label className="check">
              <input type="checkbox" checked={showPhoto} onChange={(e) => setShowPhoto(e.target.checked)} />
              Show the original photo above the text
            </label>
          </div>
        </Modal>
      )}
    </div>
  )
}

function PagePhoto({ page }) {
  const url = usePageImage(page)
  if (!url) return <p className="muted small">No photo for this page.</p>
  return <img className="page-photo" src={url} alt="Original page" />
}
