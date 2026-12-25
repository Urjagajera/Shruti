import { useState } from 'react'
import { ScanText, Undo2 } from 'lucide-react'
import { usePageImage } from '../lib/hooks'
import { readPhoto } from '../lib/readPhoto'

// Fix OCR mistakes by hand, with the original photo alongside for reference, or have the
// photo read again. Nothing changes in the book until Save.
export default function PageEditor({ page, onSave, onCancel }) {
  const [text, setText] = useState(page?.text || '')
  const [reading, setReading] = useState(false)
  const [note, setNote] = useState('')
  const [before, setBefore] = useState(null) // the text before reading again, for Undo
  const earlier = page?.textBefore && page.textBefore !== page.text ? page.textBefore : null // before the last correction
  const img = usePageImage(page)

  async function readAgain() {
    setReading(true)
    setNote('Reading the photo…')
    try {
      const r = await readPhoto(page.imageBlob, {}, page.imageBlob, ({ label }) => label && setNote(label))
      if (!r.text) setNote('No text was found in the photo. Your text is unchanged.')
      else if (r.text === text.trim()) setNote('Read again: the text is the same.')
      else {
        setBefore(text)
        setText(r.text)
        setNote(`Read again${r.exact ? '' : ` on this device${r.why ? ` because ${r.why}` : ''}`}. Check it against the photo, then tap Save.`)
      }
    } catch (err) {
      console.warn(err)
      setNote('Could not read the photo. Your text is unchanged.')
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="stack">
      {img && (
        <div className="row wrap">
          <button type="button" className="btn sm" onClick={readAgain} disabled={reading}>
            <ScanText size={16} /> {reading ? 'Reading…' : 'Read again from photo'}
          </button>
          {before !== null && !reading && (
            <button type="button" className="btn sm" onClick={() => (setText(before), setBefore(null), setNote('Your earlier text is back.'))}>
              <Undo2 size={16} /> Undo
            </button>
          )}
          {before === null && earlier && !reading && text === page.text && (
            <button type="button" className="btn sm ghost" onClick={() => (setBefore(text), setText(earlier), setNote('This is the text from before the last change. Tap Save to go back to it.'))}>
              Show earlier text
            </button>
          )}
          {note && <span className="small muted" role="status">{note}</span>}
        </div>
      )}
      <div className={'editor-grid' + (img ? '' : ' single')}>
        {img && <img className="editor-photo" src={img} alt="Original page photo" />}
        <textarea
          className="editor-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={reading}
          placeholder="Type or paste the page text. Leave an empty line between paragraphs."
          autoFocus
        />
      </div>
      <div className="row end">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => onSave(text.trim())} disabled={reading}>
          Save
        </button>
      </div>
    </div>
  )
}
