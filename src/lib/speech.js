import { useEffect, useState } from 'react'
import { fetchSpeech, SILENCE, naturalVoice, isNaturalId, NATURAL_VOICES } from './natural'

// Read-aloud engine on top of the browser's free speechSynthesis.
// Speaks whole sentences joined into natural passages, all queued at once so there is
// no gap between them; tracks the spoken word from boundary events, and estimates
// timing for voices that never send boundary events.

export const synthSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

// ---------- choosing voices: 2 female + 2 male, best quality first ----------

const FEMALE = new Set('female woman aria jenny michelle ana emma ava sara nancy jane libby sonia maisie natasha clara neerja heera kalpana swara zira hazel susan catherine linda eva samantha karen moira tessa fiona victoria allison serena nicky veena kate martha joanna salli kendra kimberly ivy amy raveena aditi isha lekha'.split(' '))
const MALE = new Set('male man guy davis tony jason christopher eric roger steffan brian andrew ryan thomas william prabhat ravi hemant david mark george james daniel alex aaron fred rishi oliver arthur gordon lee matthew joey justin kevin russell'.split(' '))

const ACCENT = { 'en-US': 'American', 'en-GB': 'British', 'en-IN': 'Indian', 'en-AU': 'Australian', 'en-IE': 'Irish', 'en-ZA': 'South African', 'en-CA': 'Canadian', 'en-NZ': 'New Zealand', 'en-SG': 'Singaporean' }

function voiceGender(v) {
  const name = v.name.toLowerCase()
  if (/google us english$/.test(name)) return 'female' // Chrome's US voice is female
  const words = name.split(/[^a-z]+/).filter(Boolean)
  if (words.includes('female')) return 'female'
  if (words.includes('male')) return 'male'
  for (const w of words) {
    if (FEMALE.has(w)) return 'female'
    if (MALE.has(w)) return 'male'
  }
  return null
}

// Higher = more natural sounding
function voiceQuality(v) {
  // iPads/Macs mark their better voices in the id (com.apple.voice.premium… / enhanced…)
  const n = (v.name + ' ' + (v.voiceURI || '')).toLowerCase()
  let s = 10
  if (/natural|neural/.test(n)) s = 100 // Edge "Online (Natural)"
  else if (/premium/.test(n)) s = 90 // Apple premium
  else if (/enhanced/.test(n)) s = 80 // Apple enhanced
  else if (/^google|siri/.test(n)) s = 70 // Chrome, Siri voices
  else if (/samantha|daniel|karen|moira|tessa|rishi|fiona|serena/.test(n)) s = 50 // good Apple voices
  else if (/^microsoft/.test(n) && v.localService) s = 20 // older Windows voices sound robotic
  else if (/com\.apple\.(speech|eloquence)|compact/.test(n)) s = 5 // basic Apple voices
  if (v.lang === 'en-US') s += 3
  else if (v.lang === 'en-GB' || v.lang === 'en-IN') s += 2
  return s
}

const firstName = (v) => {
  const cleaned = v.name.replace(/^(Microsoft|Google|Apple)\s+/i, '').replace(/\s*\(.*$/, '').replace(/\s+-\s+.*$/, '').replace(/\s+Online$/i, '')
  return cleaned.split(/\s+/)[0] || v.name
}

// The 4 voices to offer: 2 female + 2 male (best first). Fills from other English
// voices only when a device has fewer.
export function pickVoices(all) {
  const english = all.filter((v) => /^en([-_]|$)/i.test(v.lang))
  const ranked = [...english].sort((a, b) => voiceQuality(b) - voiceQuality(a))
  const female = ranked.filter((v) => voiceGender(v) === 'female').slice(0, 2)
  const male = ranked.filter((v) => voiceGender(v) === 'male').slice(0, 2)
  const chosen = [...female, ...male]
  for (const v of ranked) if (chosen.length < 4 && !chosen.includes(v)) chosen.push(v)
  return chosen.map((v) => {
    const gender = voiceGender(v)
    return {
      voice: v,
      id: v.voiceURI,
      gender,
      name: firstName(v),
      accent: ACCENT[v.lang.replace('_', '-')] || v.lang,
      natural: voiceQuality(v) >= 50,
    }
  })
}

export function useVoiceChoices() {
  return pickVoices(useVoices())
}

// Device voice for a chosen voice id. A natural voice id gives the best device voice of
// the same gender (used offline, for single words, and as the narrator's fallback).
export function findVoice(voiceURI) {
  if (!synthSupported) return null
  const choices = pickVoices(speechSynthesis.getVoices())
  const nat = naturalVoice(voiceURI)
  if (nat) return (choices.find((c) => c.gender === nat.gender) || choices[0])?.voice || null
  return (choices.find((c) => c.id === voiceURI) || choices[0])?.voice || null
}

// The voice id to use: when natural voices are available, a saved device voice becomes
// the natural voice of the same gender (device voices are only the offline fallback then)
export function effectiveVoiceId(voiceURI, naturalOn) {
  if (isNaturalId(voiceURI)) return naturalOn === false ? '' : voiceURI
  if (!naturalOn) return voiceURI || ''
  const all = synthSupported ? speechSynthesis.getVoices() : []
  const dev = all.find((v) => v.voiceURI === voiceURI)
  const gender = dev ? voiceGender(dev) : null
  return (NATURAL_VOICES.find((n) => n.gender === gender) || NATURAL_VOICES[0]).id
}

// What the narrator should use: a natural voice (with its device fallback) or a device voice
export function narratorVoice(voiceURI) {
  const nat = naturalVoice(voiceURI)
  if (nat) return { natural: true, name: nat.name, gender: nat.gender, fallback: findVoice(voiceURI) }
  return findVoice(voiceURI)
}

export function tokenize(text) {
  const words = []
  const re = /\S+/g
  let m
  while ((m = re.exec(text))) words.push({ start: m.index, end: m.index + m[0].length, text: m[0] })
  return words
}

export function useVoices() {
  const [voices, setVoices] = useState(() => (synthSupported ? speechSynthesis.getVoices() : []))
  useEffect(() => {
    if (!synthSupported) return
    const update = () => setVoices(speechSynthesis.getVoices())
    update()
    speechSynthesis.addEventListener('voiceschanged', update)
    return () => speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])
  // English voices first, then everything else
  return [...voices].sort((a, b) => {
    const ea = a.lang.startsWith('en') ? 0 : 1
    const eb = b.lang.startsWith('en') ? 0 : 1
    return ea - eb || a.name.localeCompare(b.name)
  })
}


// End of a sentence: . ! ? … (optionally followed by a closing quote or bracket)
const SENTENCE_END = /[.!?…]["'”’)\]]*$/
// Short forms that end in a dot but don't end the sentence
const NOT_AN_END = /^(mr|mrs|ms|dr|st|prof|sr|jr|vs|i\.e|e\.g|no|vol|ch|fig|p|pp|mt)\.$/i
// A "word" that is only punctuation (a stray dot, the dots of ". . .")
const ONLY_PUNCT = /^[^\p{L}\p{N}]+$/u
const endsSentence = (w) => SENTENCE_END.test(w) && !NOT_AN_END.test(w.replace(/^["'“‘(]+/, ''))

// Text as a device voice should hear it. Device voices read lone punctuation out loud
// ("full stop", "dot dot dot"), so spaced dots become a comma-pause and stray marks are
// moved onto the word before. The length never changes, so word positions still match.
export function speakable(text) {
  return text
    .replace(/\n/g, ' ')
    .replace(/(?:\s*\.){3,}|…/g, (m) => ',' + ' '.repeat(m.length - 1)) // ". . ." / "..." / "…"
    .replace(/(?:\s*\.){2}(?=\s|$)/g, (m) => '.' + ' '.repeat(m.length - 1))
    .replace(/([\p{L}\p{N}"'”’)])(\s+)([.,;:!?]+)(?=\s|$)/gu, (_, a, sp, p) => a + p + sp) // "word ." → "word. "
    .replace(/^\s*[^\p{L}\p{N}\s]+(?=\s|$)/u, (m) => ' '.repeat(m.length)) // starts with lone marks
}

// Text for the natural (Gemini) voice: the same clean-up, lengths may change
// (it reads an ellipsis well, so ". . ." becomes "…" rather than a comma)
export function speakableNatural(text) {
  return text
    .split(/\n\s*\n/)
    .map((para) =>
      para
        .replace(/\s+/g, ' ')
        .replace(/(?:\s*\.){3,}/g, '…')
        .replace(/([\p{L}\p{N}"'”’)…])\s+([.,;:!?]+)(?=\s|$)/gu, '$1$2') // "word ." → "word."
        .replace(/^\s*[^\p{L}\p{N}\s"'“‘(]+\s*/u, '') // stray marks at the start
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n')
}
// Passages are made of whole sentences, up to about this many characters (at 1×).
// Long enough to sound natural, short enough that Chrome doesn't cut a voice off.
const PASSAGE_CHARS = 230

export class Narrator {
  constructor({ onWord, onEnd, onPlayingChange, onStatus, nextText }) {
    this.nextText = nextText // () => text of the page that will be read next (to prepare its voice early)
    this.onWord = onWord
    this.onEnd = onEnd
    this.onPlayingChange = onPlayingChange
    this.onStatus = onStatus // (text | null): 'Preparing the voice…', or why the device voice is used
    this.audio = null // <audio> for natural voices
    this.raf = 0
    this.naturalOff = false // natural voice failed this time: use the device voice
    this.text = ''
    this.words = []
    this.index = 0
    this.rate = 1
    this.voice = null
    this.playing = false
    this.session = 0
    this.timer = null
    this.gapTimer = null
    this.utterances = []
    this.pauseMs = 0 // silence after each sentence (0 = read straight on)
  }

  load(text) {
    this.stop()
    this.text = text || ''
    this.words = tokenize(this.text)
    this.index = 0
  }

  // voice: a device voice (SpeechSynthesisVoice), or a natural one: { natural: true, name, fallback }
  setVoice(voice) {
    const changed = voice?.natural ? this.voice?.name !== voice.name : this.voice !== voice
    this.voice = voice
    this.chosen = voice // kept, so the natural voice is tried again after falling back
    this.naturalOff = false
    if (changed && this.playing) this.play(this.index)
  }

  get natural() {
    return Boolean(this.voice?.natural) && !this.naturalOff
  }

  setRate(rate) {
    this.rate = rate
    if (this.playing) this.play(this.index)
  }

  // Pause after each sentence, in ms (a paragraph gets twice as long). 0 = no extra pauses.
  setPause(ms) {
    if (ms === this.pauseMs) return
    this.pauseMs = ms
    if (this.playing) this.play(this.index)
  }

  play(from = this.index) {
    if (!synthSupported) return
    if (!this.words.length) {
      this.onEnd?.()
      return
    }
    this.stop()
    const session = this.session
    // fell back to the device voice earlier (offline, busy)? try the natural voice again
    if (this.chosen?.natural && this.naturalOff) {
      this.voice = this.chosen
      this.naturalOff = false
    }
    if (this.natural) {
      // play something during the tap itself, so iPads let the voice play afterwards
      this.audio ||= new Audio()
      this.audio.src = SILENCE
      this.audio.play().catch(() => {})
    }
    this.setPlaying(true)
    this.setIndex(Math.max(0, Math.min(from, this.words.length - 1)))
    // A short gap after cancel(): some browsers drop a speak() that follows it immediately.
    setTimeout(() => this.speakAll(this.index, session), 60)
  }

  pause() {
    this.stop() // index is kept, so play() resumes from the current word
  }

  stop() {
    this.session++
    this.clearTimer()
    clearTimeout(this.gapTimer)
    cancelAnimationFrame(this.raf)
    if (this.audio) {
      this.audio.onended = this.audio.onerror = null
      this.audio.pause()
    }
    this.onStatus?.(null)
    if (synthSupported) speechSynthesis.cancel()
    this.setPlaying(false)
  }

  // ---- internals ----

  setPlaying(p) {
    if (this.playing === p) return
    this.playing = p
    this.onPlayingChange?.(p)
  }

  setIndex(i) {
    this.index = i
    this.onWord?.(i)
  }

  clearTimer() {
    clearTimeout(this.timer)
    this.timer = null
  }

  // End (exclusive word index) of the sentence starting at `from`. A sentence also
  // ends at a paragraph break (blank line), never at a single line break.
  sentenceEnd(from) {
    let i = from
    while (i < this.words.length) {
      const w = this.words[i]
      const next = this.words[i + 1]
      i++
      if (endsSentence(w.text) && !(next && ONLY_PUNCT.test(next.text))) break
      if (next && /\n\s*\n/.test(this.text.slice(w.end, next.start))) break
    }
    // never leave stray marks (". . .") to start the next sentence on their own
    while (i < this.words.length && ONLY_PUNCT.test(this.words[i].text) && !/\n\s*\n/.test(this.text.slice(this.words[i - 1].end, this.words[i].start))) i++
    return i
  }

  // A passage: as many whole sentences as fit in about PASSAGE_CHARS, so the voice
  // reads with natural sentence flow. A very long sentence is split at a comma.
  passageEnd(from, limit = this.voice && !this.voice.localService && !this.voice.natural ? 200 : PASSAGE_CHARS, acrossParagraphs = false) {
    // (online browser voices stop after ~15 s, hence the shorter passages for them)
    const startChar = this.words[from].start
    let end = this.sentenceEnd(from)
    // one sentence longer than the limit: break after a comma (or a word) near the limit
    if (this.words[end - 1].end - startChar > limit * 1.6) {
      let cut = from
      for (let i = from; i < end - 1; i++) {
        if (this.words[i].end - startChar > limit) break
        if (/[,;:—–-]$/.test(this.words[i].text)) cut = i + 1
      }
      if (cut === from) {
        cut = from
        while (cut < end - 1 && this.words[cut].end - startChar < limit) cut++
        cut++
      }
      return cut
    }
    // add following sentences while they fit and the paragraph continues
    while (end < this.words.length) {
      const gap = this.text.slice(this.words[end - 1].end, this.words[end].start)
      if (/\n\s*\n/.test(gap) && !acrossParagraphs) break
      const next = this.sentenceEnd(end)
      if (this.words[next - 1].end - startChar > limit) break
      end = next
    }
    return end
  }

  wordAt(charPos, from, to) {
    let found = from
    for (let i = from; i < to; i++) {
      if (this.words[i].start <= charPos) found = i
      else break
    }
    return found
  }

  // Queue every passage from `from` to the end of the page at once. The browser then
  // goes straight from one passage to the next without a gap, so it sounds like
  // continuous reading rather than separate pieces.
  speakAll(from, session) {
    if (session !== this.session) return
    if (from >= this.words.length) {
      this.setPlaying(false)
      this.onEnd?.()
      return
    }
    if (this.natural) return this.speakNatural(from, session)
    if (this.pauseMs > 0) return this.speakSentence(from, session)
    const passages = []
    for (let i = from; i < this.words.length; ) {
      const to = this.passageEnd(i)
      passages.push([i, to])
      i = to
    }
    this.utterances = passages.map(([pFrom, to], n) => this.makeUtterance(pFrom, to, session, n === passages.length - 1))
    if (speechSynthesis.paused) speechSynthesis.resume()
    for (const u of this.utterances) speechSynthesis.speak(u)
  }

  // ---------- natural voice (Gemini audio) ----------
  // The page is split into passages of whole sentences; each passage's audio is fetched
  // (two ahead, so there is no wait between them), played, and the words are highlighted
  // in step with the audio.
  speakNatural(from, session) {
    const passages = []
    for (let i = from; i < this.words.length; ) {
      // Google's free plan allows only a few voice requests a day, so passages are long
      // (a page is 1–2 requests); the first is a little shorter so the voice starts sooner
      const to = this.passageEnd(i, passages.length ? 950 : 750, true)
      passages.push([i, to])
      i = to
    }
    const speed = Math.min(2, Math.max(0.25, this.rate)) // the player changes speed, keeping the pitch
    const audioOf = new Map()
    const get = (k) => {
      if (!audioOf.has(k)) {
        const [a, b] = passages[k]
        const text = speakableNatural(this.text.slice(this.words[a].start, this.words[b - 1].end))
        const p = fetchSpeech(text, this.voice.name)
        p.catch(() => {}) // handled where it is awaited
        audioOf.set(k, p)
      }
      return audioOf.get(k)
    }
    let url = null

    const fallBack = (a, why) => {
      // offline, not set up, or Google is busy: carry on with the device voice
      this.naturalOff = true
      this.voice = this.voice.fallback || null
      this.onStatus?.(why)
      this.speakAll(a, session)
    }

    const playPassage = async (k) => {
      if (session !== this.session) return
      if (k >= passages.length) {
        if (url) URL.revokeObjectURL(url)
        this.setPlaying(false)
        this.onEnd?.()
        return
      }
      const [a, b] = passages[k]
      get(k)
      if (k + 1 < passages.length) get(k + 1) // one ahead: enough to flow, without wasting requests
      // last passage of the page: prepare the start of the next page, so there is no wait
      if (k === passages.length - 1) this.prepareNext()
      let blob
      const slowTimer = setTimeout(() => session === this.session && this.onStatus?.('Preparing the natural voice…'), 400)
      try {
        blob = await get(k)
      } catch (err) {
        clearTimeout(slowTimer)
        if (session !== this.session) return
        return fallBack(
          a,
          err.code === 'offline'
            ? 'Offline: using the device voice.'
            : err.code === 'limit'
              ? 'The natural voice has used up today’s free limit: using the device voice.'
              : err.code === 'busy' || err.code === 429
                ? 'The natural voice is busy right now: using the device voice.'
              : 'The natural voice is not available: using the device voice.',
        )
      }
      clearTimeout(slowTimer)
      if (session !== this.session) return
      this.onStatus?.(null)
      if (url) URL.revokeObjectURL(url)
      url = URL.createObjectURL(blob)
      const audio = (this.audio ||= new Audio())
      const mine = url
      audio.src = mine
      audio.preservesPitch = true
      audio.defaultPlaybackRate = speed
      audio.playbackRate = speed
      this.setIndex(a)
      // only react to this passage's own sound (a late "ended" from the silent clip or the
      // previous passage must not skip ahead)
      const ours = () => session === this.session && audio.src === mine
      audio.onended = () => {
        if (!ours() || audio.currentTime < Math.min(0.5, (audio.duration || 1) * 0.5)) return
        cancelAnimationFrame(this.raf)
        this.index = b
        const paragraph = b < this.words.length && /\n\s*\n/.test(this.text.slice(this.words[b - 1].end, this.words[b].start))
        const wait = this.pauseMs ? this.pauseMs * (paragraph ? 2 : 1) * (this.rate < 1 ? Math.min(2, 1 / this.rate) : 1) : 0
        this.gapTimer = setTimeout(() => playPassage(k + 1), wait)
      }
      audio.onerror = () => {
        if (!ours()) return
        fallBack(this.index, 'Could not play the natural voice: using the device voice.')
      }
      try {
        await audio.play()
      } catch (err) {
        if (session !== this.session) return
        // the browser refused to start the sound (needs a tap): stop and let the user press play
        console.warn('Audio blocked', err)
        this.setPlaying(false)
        this.onStatus?.('Tap play to start.')
        return
      }
      audio.playbackRate = speed // some browsers reset it when a new sound starts
      this.follow(a, b, session)
    }
    playPassage(0)
  }

  prepareNext() {
    const text = this.nextText?.()
    if (!text || !this.voice?.natural) return
    const n = new Narrator({})
    n.voice = this.voice
    n.load(text)
    if (!n.words.length) return
    const to = n.passageEnd(0, 750, true)
    fetchSpeech(speakableNatural(n.text.slice(n.words[0].start, n.words[to - 1].end)), this.voice.name).catch(() => {})
  }

  // Highlight the word being spoken, from how far the audio has played
  follow(from, to, session) {
    const weight = (w) => Math.max(0.6, (w.text.length + 1) / 6) + (SENTENCE_END.test(w.text) ? 0.7 : /[,;:]$/.test(w.text) ? 0.35 : 0)
    const marks = []
    let total = 0
    for (let i = from; i < to; i++) {
      marks.push(total)
      total += weight(this.words[i])
      if (i + 1 < to && /\n\s*\n/.test(this.text.slice(this.words[i].end, this.words[i + 1].start))) total += 1.2 // paragraph pause
    }
    const tick = () => {
      if (session !== this.session || !this.audio) return
      const d = this.audio.duration
      if (d && isFinite(d)) {
        const lead = Math.min(0.25, d * 0.03) // a little silence at the start of the audio
        const frac = Math.max(0, Math.min(1, (this.audio.currentTime - lead) / Math.max(0.1, d - lead * 2)))
        const pos = frac * total
        let i = 0
        while (i + 1 < marks.length && marks[i + 1] <= pos) i++
        if (from + i !== this.index) this.setIndex(from + i)
      }
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  // With pauses: one sentence at a time, then a moment of silence before the next.
  // Slower speeds get a little longer pauses.
  speakSentence(from, session) {
    if (session !== this.session) return
    let to = this.sentenceEnd(from)
    // a very long sentence is still split, like passages are
    const p = this.passageEnd(from)
    if (p < to) to = p
    const last = to >= this.words.length
    // nothing to say (only stray marks): go straight on, without a pause
    if (!last && !/[\p{L}\p{N}]/u.test(this.text.slice(this.words[from].start, this.words[to - 1].end))) {
      this.index = to
      return this.speakSentence(to, session)
    }
    const u = this.makeUtterance(from, to, session, last, () => {
      const paragraph = /\n\s*\n/.test(this.text.slice(this.words[to - 1].end, this.words[to].start))
      const slow = this.rate < 1 ? Math.min(2, 1 / this.rate) : 1
      const wait = this.pauseMs * (paragraph ? 2 : 1) * slow
      this.index = to
      this.gapTimer = setTimeout(() => this.speakSentence(to, session), wait)
    })
    this.utterances = [u]
    if (speechSynthesis.paused) speechSynthesis.resume()
    speechSynthesis.speak(u)
  }

  makeUtterance(from, to, session, last, next) {
    const base = this.words[from].start
    const u = new SpeechSynthesisUtterance(speakable(this.text.slice(base, this.words[to - 1].end))) // same length, so word positions still match
    u.rate = this.rate
    if (this.voice) {
      u.voice = this.voice
      u.lang = this.voice.lang
    } else {
      u.lang = 'en-US'
    }
    let gotBoundary = false
    u.onstart = () => {
      if (session !== this.session) return
      this.clearTimer()
      this.setIndex(from)
      this.timer = setTimeout(() => {
        if (!gotBoundary && session === this.session) this.estimate(from, to, session)
      }, 500)
    }
    u.onboundary = (e) => {
      if (session !== this.session || (e.name && e.name !== 'word')) return
      gotBoundary = true
      this.clearTimer()
      this.setIndex(this.wordAt(base + e.charIndex, from, to))
    }
    u.onend = () => {
      if (session !== this.session) return
      this.clearTimer()
      if (last) {
        this.setPlaying(false)
        this.onEnd?.()
      } else if (next) {
        next()
      } else {
        this.index = to // where to resume if paused between passages
      }
    }
    u.onerror = (e) => {
      if (session !== this.session || e.error === 'interrupted' || e.error === 'canceled') return
      console.warn('Speech error', e.error)
      this.clearTimer()
      this.stop()
    }
    return u
  }

  // For voices without boundary events: move the highlight at an estimated pace.
  estimate(from, to, session) {
    const msPerWord = 60000 / (165 * this.rate)
    const weight = (w) => Math.max(0.6, (w.text.length + 1) / 6) + (SENTENCE_END.test(w.text) ? 0.6 : /,$/.test(w.text) ? 0.3 : 0)
    // ~500ms have already passed since speech started
    let i = from
    let carry = 500
    while (i < to - 1 && carry > weight(this.words[i]) * msPerWord) {
      carry -= weight(this.words[i]) * msPerWord
      i++
    }
    const step = (idx, wait) => {
      this.setIndex(idx)
      if (idx >= to - 1) return
      this.timer = setTimeout(() => {
        if (session === this.session) step(idx + 1, weight(this.words[idx + 1]) * msPerWord)
      }, wait)
    }
    step(i, Math.max(50, weight(this.words[i]) * msPerWord - carry))
  }
}
