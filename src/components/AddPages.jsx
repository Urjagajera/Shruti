import { useEffect, useRef, useState } from 'react'
import { Camera, Images, RotateCw, X } from 'lucide-react'
import { addPage, uid } from '../db'
import { prepareImage } from '../lib/image'
import { recognize } from '../lib/ocr'

// Pick or take photos, rotate them if needed, then convert each to a page with OCR.
export default function AddPages({ bookId, onDone }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const galleryRef = useRef()
  const cameraRef = useRef()
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => () => itemsRef.current.forEach((it) => URL.revokeObjectURL(it.url)), [])

  const patch = (id, fields) => setItems((list) => list.map((it) => (it.id === id ? { ...it, ...fields } : it)))

  function addFiles(fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'))
    setItems((list) => [
      ...list,
      ...files.map((file) => ({ id: uid(), file, url: URL.createObjectURL(file), rotation: 0, status: 'ready', progress: 0 })),
    ])
  }

  function remove(id) {
    setItems((list) => {
      const it = list.find((x) => x.id === id)
      if (it) URL.revokeObjectURL(it.url)
      return list.filter((x) => x.id !== id)
    })
  }

  async function convertAll() {
    setBusy(true)
    let done = 0
    let failed = 0
    for (const it of itemsRef.current) {
      if (it.status === 'done') continue
      try {
        patch(it.id, { status: 'working', label: 'Preparing photo…', progress: 0 })
        const { blob, ocrCanvas } = await prepareImage(it.file, it.rotation)
        const text = await recognize(ocrCanvas, ({ label, progress }) => patch(it.id, { label, progress }))
        await addPage(bookId, { text, imageBlob: blob })
        patch(it.id, { status: 'done', label: text ? 'Added' : 'Added (no text found, you can type it)' })
        done++
      } catch (err) {
        console.error(err)
        failed++
        patch(it.id, {
          status: 'error',
          label: navigator.onLine
            ? 'Could not read this photo.'
            : 'Offline: the text reader needs internet the first time it is used.',
        })
      }
    }
    setBusy(false)
    // Clear finished items, keep failed ones so they can be retried
    setItems((list) => {
      list.filter((x) => x.status === 'done').forEach((x) => URL.revokeObjectURL(x.url))
      return list.filter((x) => x.status !== 'done')
    })
    if (done && !failed) onDone?.(done)
  }

  const pending = items.filter((x) => x.status !== 'done').length

  return (
    <div className="stack">
      <div className="pick-grid">
        <button className="pick-btn" onClick={() => cameraRef.current.click()} disabled={busy}>
          <Camera size={28} strokeWidth={1.6} />
          <strong>Take photo</strong>
          <small className="muted">Use the camera</small>
        </button>
        <button className="pick-btn" onClick={() => galleryRef.current.click()} disabled={busy}>
          <Images size={28} strokeWidth={1.6} />
          <strong>Choose photos</strong>
          <small className="muted">Pick several at once</small>
        </button>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
        <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
      </div>
      <p className="muted small">Tip: flat page, good light, whole page in the frame. Pages are added in this order.</p>

      {items.length > 0 && (
        <>
          <ul className="upload-list">
            {items.map((it, n) => (
              <li key={it.id} className={`upload-item ${it.status}`}>
                <div className="thumb-wrap">
                  <img src={it.url} alt={`Photo ${n + 1}`} style={{ transform: `rotate(${it.rotation}deg)` }} />
                </div>
                <div className="upload-info">
                  <strong>Photo {n + 1}</strong>
                  {it.label && <span className="small">{it.label}</span>}
                  {it.status === 'working' && <progress value={it.progress} max="1" />}
                </div>
                {!busy && it.status !== 'done' && (
                  <div className="row">
                    <button className="icon-btn" title="Rotate" aria-label="Rotate" onClick={() => patch(it.id, { rotation: (it.rotation + 90) % 360 })}>
                      <RotateCw size={18} />
                    </button>
                    <button className="icon-btn" title="Remove" aria-label="Remove" onClick={() => remove(it.id)}>
                      <X size={18} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <button className="btn primary" onClick={convertAll} disabled={busy || !pending}>
            {busy ? 'Converting…' : `Convert ${pending} ${pending === 1 ? 'photo' : 'photos'} to pages`}
          </button>
        </>
      )}
    </div>
  )
}
