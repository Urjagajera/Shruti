import { db } from '../db'

// Word meanings from free services, cached in IndexedDB so lookups work offline afterwards.
//   English definitions: dictionaryapi.dev
//   Gujarati / Hindi:    MyMemory translation API

// Tapping a word always shows its English meaning; this only picks the optional translation.
export const MEANING_LANGS = [
  { id: 'off', label: 'No translation (English meaning only)' },
  { id: 'gu', label: 'Gujarati (ગુજરાતી)' },
  { id: 'hi', label: 'Hindi (हिन्दी)' },
  { id: 'both', label: 'Gujarati and Hindi (both)' },
]
export const TRANSLATED = ['gu', 'hi', 'both']
const LANG_NAME = { gu: 'Gujarati (ગુજરાતી)', hi: 'Hindi (हिन्दी)' }
export const langName = (id) => LANG_NAME[id] || id

// Older versions stored 'en' for "English only"; it now means the same as 'off'.
export const meaningLangOf = (settings) => (TRANSLATED.includes(settings.meaningLang) ? settings.meaningLang : 'off')

export function normalizeWord(raw) {
  return raw
    .replace(/[’‘]/g, "'")
    .replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')
    .replace(/'s$/i, '')
    .toLowerCase()
}

async function fetchDefinition(word) {
  const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`)
  if (res.status === 404) return { phonetic: '', definitions: [] }
  if (!res.ok) throw new Error(`Dictionary error ${res.status}`)
  const entries = await res.json()
  const definitions = []
  let phonetic = ''
  for (const entry of entries) {
    phonetic ||= entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || ''
    for (const m of entry.meanings || []) {
      for (const d of (m.definitions || []).slice(0, 2)) {
        if (definitions.length < 4) definitions.push({ partOfSpeech: m.partOfSpeech, text: d.definition, example: d.example })
      }
    }
  }
  return { phonetic, definitions }
}

// Keep only answers actually written in the target script
const SCRIPT = { gu: /[઀-૿]/, hi: /[ऀ-ॿ]/ }

async function fetchTranslation(word, lang) {
  const res = await fetch(
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=en|${lang}`,
  )
  if (!res.ok) throw new Error(`Translation error ${res.status}`)
  const json = await res.json()
  if (Number(json.responseStatus) !== 200) throw new Error(json.responseDetails || 'Translation unavailable')
  // The main answer, plus other saved translations of exactly this word. Other "matches"
  // are often whole sentences or unrelated phrases, so they are left out.
  const alternatives = (json.matches || [])
    .filter((m) => (m.segment || '').trim().toLowerCase() === word && Number(m.match) >= 0.7)
    .map((m) => m.translation)
  const options = [json.responseData?.translatedText, ...alternatives]
    .map((t) => (t || '').trim().replace(/[.,;:!?"“”'‘’]+$/g, '').replace(/^["“'‘]+/, ''))
    .filter((t) => SCRIPT[lang].test(t) && !/[A-Za-z]/.test(t) && t.split(/\s+/).length <= 4 && t.length <= 30)
  return [...new Set(options)].slice(0, 3)
}

export async function lookupWord(word, lang) {
  const key = `v2:${lang}:${word}` // v2: answers cleaned of junk phrases
  const cached = await db.meanings.get(key)
  if (cached) return cached.data

  // 'both' asks for Gujarati and Hindi at the same time
  const langs = lang === 'both' ? ['gu', 'hi'] : SCRIPT[lang] ? [lang] : []
  const [dict, tr] = await Promise.allSettled([
    fetchDefinition(word),
    Promise.allSettled(langs.map((l) => fetchTranslation(word, l))).then((all) => {
      const byLang = {}
      langs.forEach((l, i) => (byLang[l] = all[i].status === 'fulfilled' ? all[i].value : []))
      if (langs.length && all.every((r) => r.status === 'rejected')) throw all[0].reason
      return { byLang, partial: all.some((r) => r.status === 'rejected') }
    }),
  ])
  if (dict.status === 'rejected' && tr.status === 'rejected') {
    throw new Error(navigator.onLine ? 'Could not look up this word right now.' : 'You are offline. Meanings you looked up before still work.')
  }
  const data = {
    word,
    phonetic: dict.value?.phonetic || '',
    definitions: dict.value?.definitions || [],
    // all translations in one list (Gujarati first), and per language for 'both'
    translations: langs.flatMap((l) => tr.value?.byLang[l] || []),
    byLang: tr.value?.byLang || {},
    translationError: tr.status === 'rejected' ? tr.reason.message : null,
  }
  // Only cache complete answers, so a failed half is retried next time.
  if (dict.status === 'fulfilled' && tr.status === 'fulfilled' && !tr.value.partial) await db.meanings.put({ key, data })
  return data
}
