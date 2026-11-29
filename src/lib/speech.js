import { useEffect, useState } from 'react'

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
  const n = v.name.toLowerCase()
  let s = 10
  if (/natural|neural/.test(n)) s = 100 // Edge "Online (Natural)"
  else if (/premium/.test(n)) s = 90 // Apple premium
  else if (/enhanced/.test(n)) s = 80 // Apple enhanced
  else if (/^google/.test(n)) s = 70 // Chrome
  else if (/samantha|daniel|karen|moira|tessa|rishi|fiona|serena/.test(n)) s = 50 // good Apple voices
  else if (/^microsoft/.test(n) && v.localService) s = 20 // older Windows voices sound robotic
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

// The chosen voice if it is one of the 4 offered on this device, otherwise the best one
export function findVoice(voiceURI) {
  if (!synthSupported) return null
  const choices = pickVoices(speechSynthesis.getVoices())
  return (choices.find((c) => c.id === voiceURI) || choices[0])?.voice || null
}

// End of a sentence: . ! ? … (optionally followed by a closing quote or bracket)
const SENTENCE_END = /[.!?…]["'”’)\]]*$/
// Passages are made of whole sentences, up to about this many characters (at 1×).
// Long enough to sound natural, short enough that Chrome doesn't cut a voice off.
const PASSAGE_CHARS = 230

export class Narrator {
  constructor({ onWord, onEnd, onPlayingChange }) {
    this.onWord = onWord
    this.onEnd = onEnd
    this.onPlayingChange = onPlayingChange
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

  setVoice(voice) {
    this.voice = voice
    if (this.playing) this.play(this.index)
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
      if (SENTENCE_END.test(w.text)) break
      if (next && /\n\s*\n/.test(this.text.slice(w.end, next.start))) break
    }
    return i
  }

  // A passage: as many whole sentences as fit in about PASSAGE_CHARS, so the voice
  // reads with natural sentence flow. A very long sentence is split at a comma.
  passageEnd(from) {
    const limit = this.voice && !this.voice.localService ? 200 : PASSAGE_CHARS // online voices stop after ~15 s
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
      if (/\n\s*\n/.test(gap)) break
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

  // With pauses: one sentence at a time, then a moment of silence before the next.
  // Slower speeds get a little longer pauses.
  speakSentence(from, session) {
    if (session !== this.session) return
    let to = this.sentenceEnd(from)
    // a very long sentence is still split, like passages are
    const p = this.passageEnd(from)
    if (p < to) to = p
    const last = to >= this.words.length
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
    const u = new SpeechSynthesisUtterance(this.text.slice(base, this.words[to - 1].end).replace(/\n/g, ' ')) // same length, so word positions still match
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
