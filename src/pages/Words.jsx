import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Search, Volume2, Check, Trash2, GraduationCap, Languages, RotateCcw, Shuffle } from 'lucide-react'
import { db, listBooks, updateWord, deleteWord } from '../db'
import { findVoice } from '../lib/speech'
import { getSettings } from '../settings'
import { lookupWord, meaningLangOf } from '../lib/meaning'
import Modal from '../components/Modal'

// For words saved while offline or before their meaning loaded
function LookUpButton({ word }) {
  const [status, setStatus] = useState(null)
  async function run() {
    setStatus('Looking up…')
    try {
      const lang = meaningLangOf(getSettings())
      const data = await lookupWord(word.word, lang)
      const d = data.definitions[0]
      if (!d && !data.translations.length) return setStatus('No meaning found for this word.')
      await updateWord(word.id, { definition: d ? `(${d.partOfSpeech}) ${d.text}` : '', translations: data.translations, lang })
      setStatus(null)
    } catch (err) {
      setStatus(err.message)
    }
  }
  return (
    <div className="row wrap">
      <button className="btn sm" onClick={run} disabled={status === 'Looking up…'}>
        <Search size={15} /> Look up meaning
      </button>
      {status && <small className="muted">{status}</small>}
    </div>
  )
}

function say(word) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(word)
  const v = findVoice(getSettings().voiceURI)
  if (v) u.voice = v
  u.lang = v?.lang || 'en-US'
  u.rate = 0.9
  speechSynthesis.speak(u)
}

export default function Words() {
  const words = useLiveQuery(async () => (await db.vocab.toArray()).filter((w) => !w.deleted).sort((a, b) => b.createdAt - a.createdAt), [])
  const books = useLiveQuery(listBooks, [])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('learning')
  const [practice, setPractice] = useState(false)

  const bookTitle = useMemo(() => Object.fromEntries((books || []).map((b) => [b.id, b.title])), [books])

  if (!words) return null
  const learning = words.filter((w) => !w.learned)
  const learned = words.filter((w) => w.learned)
  const list = { learning, learned, all: words }[filter].filter((w) => !q.trim() || w.word.includes(q.trim().toLowerCase()) || (w.translations || []).join(' ').includes(q.trim()))

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            {learning.length} learning · {learned.length} learned
          </p>
          <h1>My words</h1>
        </div>
        <button className="btn primary" onClick={() => setPractice(true)} disabled={!learning.length}>
          <GraduationCap size={18} /> Practice
        </button>
      </header>

      {words.length === 0 ? (
        <section className="hero-empty">
          <Languages size={44} strokeWidth={1.5} />
          <h2>No saved words yet</h2>
          <p className="muted">
            While reading, turn on word meanings (the <strong>Aa</strong> button), tap a word, then press <strong>Save word</strong>.
          </p>
        </section>
      ) : (
        <>
          <div className="toolbar">
            <label className="search-box">
              <Search size={18} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search words" />
            </label>
            <div className="seg">
              {[
                ['learning', `Learning (${learning.length})`],
                ['learned', `Learned (${learned.length})`],
                ['all', 'All'],
              ].map(([k, label]) => (
                <button key={k} className={'seg-btn' + (filter === k ? ' active' : '')} onClick={() => setFilter(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {list.length === 0 && <p className="muted">Nothing here.</p>}
          <ul className="word-grid">
            {list.map((w) => (
              <li key={w.id} className={'card word-card' + (w.learned ? ' learned' : '')}>
                <div className="row between">
                  <h3 className="word-title">{w.word}</h3>
                  <div className="row">
                    <button className="icon-btn sm" onClick={() => say(w.word)} aria-label={`Say ${w.word}`} title="Say it">
                      <Volume2 size={18} />
                    </button>
                    <button
                      className={'icon-btn sm' + (w.learned ? ' active' : '')}
                      onClick={() => updateWord(w.id, { learned: w.learned ? 0 : 1 })}
                      aria-label={w.learned ? 'Mark as still learning' : 'Mark as learned'}
                      title={w.learned ? 'Mark as still learning' : 'Mark as learned'}
                    >
                      {w.learned ? <RotateCcw size={18} /> : <Check size={18} />}
                    </button>
                    <button className="icon-btn sm" onClick={() => deleteWord(w.id)} aria-label="Delete word" title="Delete">
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
                {w.translations?.length > 0 && <p className="word-translation">{w.translations.join(', ')}</p>}
                {w.definition && <p className="small">{w.definition}</p>}
                {!w.definition && !w.translations?.length && <LookUpButton word={w} />}
                {w.sentence && <p className="word-sentence">“{w.sentence}”</p>}
                {w.bookId && bookTitle[w.bookId] && <p className="muted small">From {bookTitle[w.bookId]}</p>}
              </li>
            ))}
          </ul>
        </>
      )}

      {practice && <Practice words={learning} onClose={() => setPractice(false)} />}
    </main>
  )
}

// Simple flashcards: see the word, try to remember, then reveal the meaning.
function Practice({ words, onClose }) {
  const [deck] = useState(() => [...words].sort(() => Math.random() - 0.5))
  const [i, setI] = useState(0)
  const [shown, setShown] = useState(false)
  const [known, setKnown] = useState(0)
  const card = deck[i]

  function next(knewIt) {
    if (knewIt) {
      updateWord(card.id, { learned: 1 })
      setKnown((k) => k + 1)
    }
    setShown(false)
    setI((n) => n + 1)
  }

  return (
    <Modal title="Practice" onClose={onClose}>
      {card ? (
        <div className="stack flashcard-wrap">
          <p className="muted small">
            Card {i + 1} of {deck.length}
          </p>
          <div className={'flashcard' + (shown ? ' shown' : '')}>
            <h2 className="flash-word">{card.word}</h2>
            <button className="icon-btn" onClick={() => say(card.word)} aria-label="Say it">
              <Volume2 size={20} />
            </button>
            {card.sentence && !shown && <p className="word-sentence">“{card.sentence}”</p>}
            {shown && (
              <div className="stack tight">
                {card.translations?.length > 0 && <p className="word-translation big">{card.translations.join(', ')}</p>}
                {card.definition && <p>{card.definition}</p>}
              </div>
            )}
          </div>
          {!shown ? (
            <button className="btn primary lg" onClick={() => setShown(true)}>
              Show meaning
            </button>
          ) : (
            <div className="row">
              <button className="btn lg grow" onClick={() => next(false)}>
                <Shuffle size={18} /> Still learning
              </button>
              <button className="btn primary lg grow" onClick={() => next(true)}>
                <Check size={18} /> I know it
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="stack center">
          <GraduationCap size={44} strokeWidth={1.5} />
          <h2>Done!</h2>
          <p className="muted">
            You knew {known} of {deck.length} words.
          </p>
          <button className="btn primary" onClick={onClose}>
            Finish
          </button>
        </div>
      )}
    </Modal>
  )
}
