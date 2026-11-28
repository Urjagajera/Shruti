import { useSettings, setSettings } from '../settings'
import { useVoiceChoices, findVoice } from '../lib/speech'

// Four voices to choose from: 2 female + 2 male, the most natural ones this device has.
// Tapping one picks it and plays a short sample.
export default function VoicePicker({ sample = true }) {
  const settings = useSettings()
  const choices = useVoiceChoices()
  const current = findVoice(settings.voiceURI)

  if (!choices.length) return <p className="muted small">No English voices found on this device yet.</p>

  let f = 0
  let m = 0
  const labelled = choices.map((c) => ({
    ...c,
    label: c.gender === 'female' ? `Female ${++f}` : c.gender === 'male' ? `Male ${++m}` : 'Voice',
  }))

  function choose(c) {
    setSettings({ voiceURI: c.id })
    if (!sample) return
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(`Hello, I am ${c.name}. This is how I will read your books to you.`)
    u.voice = c.voice
    u.lang = c.voice.lang
    u.rate = settings.rate
    setTimeout(() => speechSynthesis.speak(u), 60)
  }

  return (
    <div className="voice-grid" role="radiogroup" aria-label="Voice">
      {labelled.map((c) => (
        <button
          key={c.id}
          type="button"
          role="radio"
          aria-checked={current?.voiceURI === c.id}
          className={`voice-card${current?.voiceURI === c.id ? ' on' : ''}`}
          onClick={() => choose(c)}
        >
          <strong>{c.label}</strong>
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
