import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Volume2, X, Star, Play } from 'lucide-react'
import { lookupWord, normalizeWord, TRANSLATED, langName } from '../lib/meaning'
import { findWord, saveWord, deleteWord, updateWord } from '../db'

const firstDefinition = (data) => (data?.definitions?.[0] ? `(${data.definitions[0].partOfSpeech}) ${data.definitions[0].text}` : '')

// Panel for a tapped word: English meaning, optional Gujarati/Hindi translation,
// save to My words, and read aloud from this word.
export default function MeaningPanel({ word, lang, bookId, sentence, onClose, onReadFrom, onSpeakWord }) {
  const clean = normalizeWord(word)
  const [state, setState] = useState({ loading: true, data: null, error: null })
  const saved = useLiveQuery(() => (clean ? findWord(clean) : null), [clean])
  const translating = TRANSLATED.includes(lang)
  const shownLangs = lang === 'both' ? ['gu', 'hi'] : [lang]

  useEffect(() => {
    if (!clean) return setState({ loading: false, data: null, error: 'No word to look up.' })
    let cancelled = false
    setState({ loading: true, data: null, error: null })
    lookupWord(clean, lang)
      .then((data) => !cancelled && setState({ loading: false, data, error: null }))
      .catch((err) => !cancelled && setState({ loading: false, data: null, error: err.message }))
    return () => {
      cancelled = true
    }
  }, [clean, lang])

  const { loading, data, error } = state

  // A word saved before its meaning arrived (or while offline) gets it filled in now
  useEffect(() => {
    if (!saved || !data) return
    const patch = {}
    if (!saved.definition && data.definitions.length) patch.definition = firstDefinition(data)
    if (!saved.translations?.length && data.translations.length) Object.assign(patch, { translations: data.translations, lang })
    if (Object.keys(patch).length) updateWord(saved.id, patch)
  }, [saved, data, lang])

  function toggleSave() {
    if (saved) return deleteWord(saved.id)
    // Saving never depends on the lookup: the meaning can be added later from My words
    saveWord({
      word: clean,
      lang,
      translations: data?.translations || [],
      definition: firstDefinition(data),
      sentence,
      bookId,
    })
  }

  return (
    <aside className="meaning-panel" aria-label="Word meaning">
      <div className="meaning-head">
        <div>
          <h2 className="meaning-word">{clean || word}</h2>
          {data?.phonetic && <span className="muted">{data.phonetic}</span>}
        </div>
        <div className="row">
          <button className="icon-btn" onClick={() => onSpeakWord(clean)} title="Say this word" aria-label="Say this word">
            <Volume2 size={20} />
          </button>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
      </div>

      <div className="meaning-body">
        {loading && <div className="skeleton" />}
        {error && <p className="error small">{error} You can still save the word and look it up later.</p>}

        {data && (
          <div className="stack">
            {translating &&
              shownLangs.map((l) => {
                // older saved lookups have only `translations` (one language)
                const list = data.byLang?.[l] || (lang !== 'both' ? data.translations : [])
                return (
                  <section key={l} className="translation-box">
                    <h3>{langName(l)}</h3>
                    {list.length ? (
                      <p className="translation">{list.join(', ')}</p>
                    ) : (
                      <p className="muted small">{data.translationError || 'No translation found.'}</p>
                    )}
                  </section>
                )
              })}
            <section>
              <h3>English meaning</h3>
              {data.definitions.length ? (
                <ol className="definitions">
                  {data.definitions.map((d, i) => (
                    <li key={i}>
                      <em className="pos">{d.partOfSpeech}</em> {d.text}
                      {d.example && <div className="muted small">“{d.example}”</div>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted small">No English definition found.</p>
              )}
            </section>
          </div>
        )}
      </div>

      <div className="meaning-actions">
        <button className="btn primary" onClick={onReadFrom}>
          <Play size={16} fill="currentColor" /> Read from here
        </button>
        <button className={'btn' + (saved ? ' saved' : '')} onClick={toggleSave} disabled={!clean} aria-pressed={Boolean(saved)}>
          <Star size={18} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Saved to words' : 'Save word'}
        </button>
      </div>
    </aside>
  )
}
