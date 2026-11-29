import { useEffect, useRef, useState } from 'react'
import { useSettings, setSettings } from '../settings'
import { useVoiceChoices, findVoice, effectiveVoiceId } from '../lib/speech'
import { NATURAL_VOICES, naturalReady, naturalKnown, onNaturalChange, isNaturalId, fetchSpeech } from '../lib/natural'

// Four voices to choose from: 2 female + 2 male.
// When the site has the natural voice set up, these are human-sounding Gemini voices
// (the device voice is used offline). Otherwise, the most natural voices on this device.
// Tapping one picks it and plays a short sample.
export default function VoicePicker({ sample = true }) {
  const settings = useSettings()
  const device = useVoiceChoices()
  const [natural, setNatural] = useState(naturalKnown())
  const [loading, setLoading] = useState(null)
  const audioRef = useRef(null)

  useEffect(() => {
    naturalReady().then(setNatural)
    return onNaturalChange(setNatural)
  }, [])
  useEffect(() => () => audioRef.current?.pause(), [])

  // Natural voices are the default when available
  const chosen = effectiveVoiceId(settings.voiceURI, natural)
  const current = isNaturalId(chosen) ? chosen : findVoice(chosen)?.voiceURI

  function sampleDevice(voice, name) {
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(`Hello, I am ${name}. This is how I will read your books to you.`)
    u.voice = voice
    u.lang = voice.lang
    u.rate = settings.rate
    setTimeout(() => speechSynthesis.speak(u), 60)
  }

  async function sampleNatural(v) {
    speechSynthesis.cancel()
    audioRef.current?.pause()
    const audio = (audioRef.current ||= new Audio())
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQAAAAA='
    audio.play().catch(() => {}) // during the tap, so the sample may play later
    setLoading(v.id)
    try {
      const blob = await fetchSpeech(`Hello, I am ${v.name}. This is how I will read your books to you.`, v.name)
      audio.src = URL.createObjectURL(blob)
      audio.playbackRate = settings.rate
      await audio.play()
    } catch {
      const fb = findVoice(v.id)
      if (fb) sampleDevice(fb, v.name)
    } finally {
      setLoading(null)
    }
  }

  function choose(id, play) {
    setSettings({ voiceURI: id })
    if (sample) play()
  }

  if (natural) {
    let f = 0
    let m = 0
    return (
      <>
        <div className="voice-grid" role="radiogroup" aria-label="Voice">
          {NATURAL_VOICES.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={current === v.id}
              className={`voice-card${current === v.id ? ' on' : ''}`}
              onClick={() => choose(v.id, () => sampleNatural(v))}
            >
              <strong>{v.gender === 'female' ? `Female ${++f}` : `Male ${++m}`}</strong>
              <span>{v.name}</span>
              <small className="muted">{loading === v.id ? 'Loading sample…' : v.note}</small>
            </button>
          ))}
        </div>
        <small className="muted">Natural voices need internet; pages you have listened to are saved, and offline the device voice reads instead.</small>
      </>
    )
  }

  if (!device.length) return <p className="muted small">No English voices found on this device yet.</p>
  let f = 0
  let m = 0
  return (
    <div className="voice-grid" role="radiogroup" aria-label="Voice">
      {device.map((c) => (
        <button
          key={c.id}
          type="button"
          role="radio"
          aria-checked={current === c.id}
          className={`voice-card${current === c.id ? ' on' : ''}`}
          onClick={() => choose(c.id, () => sampleDevice(c.voice, c.name))}
        >
          <strong>{c.gender === 'female' ? `Female ${++f}` : c.gender === 'male' ? `Male ${++m}` : 'Voice'}</strong>
          <span>{c.name}</span>
          <small className="muted">
            {c.accent}
            {c.voice.localService ? '' : ' · online'}
          </small>
        </button>
      ))}
    </div>
  )
}
