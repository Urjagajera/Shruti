import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2, Globe } from 'lucide-react'
import CoverSearch from './CoverSearch'
import CategoryPicker from './CategoryPicker'
import Cropper from './Cropper'
import { TEXTURES, FONTS, COVER_COLORS } from '../db'
import { prepareCover } from '../lib/image'
import Cover from './Cover'

// Create / edit a book: cover (photo or drawn), title, author, category, page texture, font and size.
// onSubmit receives the fields plus { coverBlob, coverChanged }.
export default function BookForm({ initial = {}, submitLabel = 'Save', onSubmit, onCancel }) {
  const [form, setForm] = useState({
    title: initial.title || '',
    author: initial.author || '',
    category: initial.category || '',
    coverColor: initial.coverColor || COVER_COLORS[0],
    texture: initial.texture || 'cream',
    font: initial.font || 'serif',
    fontSize: initial.fontSize || 19,
  })
  const [cover, setCover] = useState({ changed: false, blob: null, url: null, busy: false, error: null })
  const [searching, setSearching] = useState(false)
  const fileRef = useRef()
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  useEffect(() => () => cover.url && URL.revokeObjectURL(cover.url), [cover.url])

  // A chosen photo opens the crop screen first; the crop becomes the cover
  const [cropFile, setCropFile] = useState(null)

  async function pickCover(file, edit) {
    if (!file) return
    setCover((c) => ({ ...c, busy: true, error: null }))
    try {
      const blob = await prepareCover(file, edit)
      setCover({ changed: true, blob, url: URL.createObjectURL(blob), busy: false, error: null })
    } catch {
      setCover((c) => ({ ...c, busy: false, error: 'Could not use that image. Try another photo.' }))
    }
  }

  const hasStoredPhoto = !cover.changed && initial.coverBlob
  const hasPhoto = cover.changed ? Boolean(cover.blob) : Boolean(hasStoredPhoto)
  // What the preview shows: new photo, stored photo, or the drawn cover
  const previewBook = cover.changed ? { ...form } : { ...form, coverBlob: initial.coverBlob }

  return (
    <form
      className="book-form"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({ ...form, fontSize: Number(form.fontSize), coverBlob: cover.blob, coverChanged: cover.changed })
      }}
    >
      <div className="cover-editor">
        <Cover book={previewBook} size="md" imageUrl={cover.changed ? cover.url : undefined} />
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (e.target.files[0] && setCropFile(e.target.files[0]), (e.target.value = ''))} />
        {cropFile && (
          <Cropper
            file={cropFile}
            title="Crop the cover"
            hint="Drag the corners to the edges of the book's cover."
            doneLabel="Use as cover"
            onClose={() => setCropFile(null)}
            onDone={(edit) => {
              pickCover(cropFile, edit)
              setCropFile(null)
            }}
          />
        )}
        <button type="button" className="btn sm" onClick={() => fileRef.current.click()} disabled={cover.busy}>
          <ImagePlus size={16} /> {cover.busy ? 'Loading…' : hasPhoto ? 'Change photo' : 'Upload cover photo'}
        </button>
        <button type="button" className="btn sm" onClick={() => setSearching(true)} disabled={cover.busy}>
          <Globe size={16} /> Find cover online
        </button>
        {hasPhoto && (
          <button type="button" className="btn sm ghost" onClick={() => setCover({ changed: true, blob: null, url: null, busy: false, error: null })}>
            <Trash2 size={16} /> Use drawn cover
          </button>
        )}
        {cover.error && <p className="error small">{cover.error}</p>}
        {searching && (
          <CoverSearch
            title={form.title}
            author={form.author}
            onClose={() => setSearching(false)}
            onPick={(blob, result) => {
              setCover({ changed: true, blob, url: URL.createObjectURL(blob), busy: false, error: null })
              setForm((f) => ({ ...f, title: f.title || result.title, author: f.author || result.author }))
              setSearching(false)
            }}
          />
        )}
      </div>

      <div className="stack">
        <label className="field">
          <span>Title</span>
          <input value={form.title} onChange={set('title')} placeholder="e.g. The Little Prince" autoFocus required />
        </label>
        <label className="field">
          <span>Author (optional)</span>
          <input value={form.author} onChange={set('author')} />
        </label>

        <fieldset className="field">
          <legend>Category</legend>
          <CategoryPicker value={form.category} onChange={(category) => setForm((f) => ({ ...f, category }))} />
        </fieldset>

        {!hasPhoto && (
          <fieldset className="field">
            <legend>Cover colour</legend>
            <div className="swatches">
              {COVER_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={'swatch' + (form.coverColor === c ? ' selected' : '')}
                  style={{ background: c }}
                  onClick={() => set('coverColor')(c)}
                  aria-label={`Cover colour ${c}`}
                />
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="field">
          <legend>Page texture</legend>
          <div className="texture-grid">
            {TEXTURES.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`texture-option paper tex-${t.id}` + (form.texture === t.id ? ' selected' : '')}
                onClick={() => set('texture')(t.id)}
              >
                <span className={`font-${form.font}`}>Aa</span>
                <small>{t.label}</small>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="row wrap form-row">
          <label className="field grow">
            <span>Font</span>
            <select value={form.font} onChange={set('font')}>
              {FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span>Text size: {form.fontSize}px</span>
            <input type="range" min="14" max="30" value={form.fontSize} onChange={set('fontSize')} />
          </label>
        </div>

        <div className={`paper tex-${form.texture} preview-page font-${form.font}`} style={{ fontSize: form.fontSize }}>
          <div className="page-text">Once upon a time there was a little reader who loved to listen to stories.</div>
        </div>

        <div className="row end">
          {onCancel && (
            <button type="button" className="btn" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn primary" disabled={cover.busy}>
            {submitLabel}
          </button>
        </div>
      </div>
    </form>
  )
}
