import { useEffect, useState } from 'react'

// Read-aloud engine on top of the browser's free speechSynthesis.
// Speaks one sentence at a time (avoids Chrome cutting off long utterances),
// tracks the spoken word from boundary events, and estimates timing for
// voices that never send boundary events.

export const synthSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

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

export function findVoice(voiceURI) {
  if (!synthSupported) return null
  const voices = speechSynthesis.getVoices()
  return (
    voices.find((v) => v.voiceURI === voiceURI) ||
    voices.find((v) => v.lang === 'en-US' && v.default) ||
    voices.find((v) => v.lang.startsWith('en')) ||
    null
  )
}

const SENTENCE_END = /[.!?…:;]["'”’)\]]*$/
const MAX_CHUNK_WORDS = 30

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
    this.utterance = null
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
    setTimeout(() => this.speakChunk(this.index, session), 60)
  }

  pause() {
    this.stop() // index is kept, so play() resumes from the current word
  }

  stop() {
    this.session++
    this.clearTimer()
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

  chunkEnd(from) {
    let i = from
    while (i < this.words.length) {
      const w = this.words[i]
      const next = this.words[i + 1]
      i++
      if (SENTENCE_END.test(w.text)) break
      if (next && this.text.slice(w.end, next.start).includes('\n')) break
      if (i - from >= MAX_CHUNK_WORDS) break
    }
    return i
  }

  wordAt(charPos, from, to) {
    let found = from
    for (let i = from; i < to; i++) {
      if (this.words[i].start <= charPos) found = i
      else break
    }
    return found
  }

  speakChunk(from, session) {
    if (session !== this.session) return
    if (from >= this.words.length) {
      this.setPlaying(false)
      this.onEnd?.()
      return
    }
    const to = this.chunkEnd(from)
    const base = this.words[from].start
    const u = new SpeechSynthesisUtterance(this.text.slice(base, this.words[to - 1].end))
    u.rate = this.rate
    if (this.voice) {
      u.voice = this.voice
      u.lang = this.voice.lang
    } else {
      u.lang = 'en-US'
    }

    let gotBoundary = false
    this.setIndex(from)

    u.onboundary = (e) => {
      if (session !== this.session || (e.name && e.name !== 'word')) return
      gotBoundary = true
      this.clearTimer()
      this.setIndex(this.wordAt(base + e.charIndex, from, to))
    }
    u.onstart = () => {
      if (session !== this.session) return
      this.timer = setTimeout(() => {
        if (!gotBoundary && session === this.session) this.estimate(from, to, session)
      }, 500)
    }
    u.onend = () => {
      if (session !== this.session) return
      this.clearTimer()
      this.speakChunk(to, session)
    }
    u.onerror = (e) => {
      if (session !== this.session || e.error === 'interrupted' || e.error === 'canceled') return
      console.warn('Speech error', e.error)
      this.clearTimer()
      this.stop()
    }

    this.utterance = u // keep a reference; Chrome can garbage-collect it mid-speech otherwise
    if (speechSynthesis.paused) speechSynthesis.resume()
    speechSynthesis.speak(u)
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
