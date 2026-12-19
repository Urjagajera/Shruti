import { useState } from 'react'
import { ScanText, Undo2 } from 'lucide-react'
import { usePageImage } from '../lib/hooks'
import { exactReaderReady, recognizeExact, whyNotExact } from '../lib/ocr'

// Fix OCR mistakes by hand, with the original photo alongside for reference, or have the
// exact reader read the photo again. Nothing changes in the book until Save.
export default function PageEditor({ page, onSave, onCancel }) {
  const [text, setText] = useState(page?.text || '')
  const [reading, setReading] = useState(false)
  const [note, setNote] = useState('')
  const [before, setBefore] = useState(null) // the text before reading again, for Undo
  const img = usePageImage(page)

  async function readAgain() {
    setReading(true)
    setNote('Reading the page exactly…')
    try {
      if (!(await exactReaderReady())) {
        setNote(navigator.onLine ? 'The exact reader is not available right now.' : 'You are offline. Reading the photo again needs internet.')
        return
      }
      const r = await recognizeExact(page.imageBlob, setNote)
      if (!r.text) setNote('No text was found in the photo. Your text is unchanged.')
      else if (r.text === text.trim()) setNote('Read again: the text is the same.')
      else {
        setBefore(text)
        setText(r.text)
        setNote('Read again. Check it against the photo, then tap Save.')
      }
    } catch (err) {
      console.warn(err)
      setNote(`Could not read it again: ${whyNotExact(err)}. Your text is unchanged.`)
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
