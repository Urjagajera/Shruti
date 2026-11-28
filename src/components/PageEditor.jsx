import { useState } from 'react'
import { usePageImage } from '../lib/hooks'

// Fix OCR mistakes by hand, with the original photo alongside for reference.
export default function PageEditor({ page, onSave, onCancel }) {
  const [text, setText] = useState(page?.text || '')
  const img = usePageImage(page)

  return (
    <div className="stack">
      <div className={'editor-grid' + (img ? '' : ' single')}>
        {img && <img className="editor-photo" src={img} alt="Original page photo" />}
        <textarea
          className="editor-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type or paste the page text. Leave an empty line between paragraphs."
          autoFocus
        />
      </div>
      <div className="row end">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => onSave(text.trim())}>
          Save
        </button>
      </div>
    </div>
  )
}
