import { useEffect, useRef, useState } from 'react'
import { Camera, Images, Crop, X } from 'lucide-react'
import { addPage, uid } from '../db'
import { prepareImage, previewUrl, isFullQuad } from '../lib/image'
import { recognize, recognizeExact, exactReaderReady } from '../lib/ocr'
import Cropper from './Cropper'

// Take or pick photos → crop each to the page (opens straight away) → read the text into pages.
export default function AddPages({ bookId, onDone }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [cropQueue, setCropQueue] = useState([]) // ids still to crop, in order
  const [exact, setExact] = useState(null) // is the exact (online) reader available?
  const galleryRef = useRef()
  const cameraRef = useRef()
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => {
    exactReaderReady().then(setExact)
  }, [])

  useEffect(() => () => itemsRef.current.forEach((it) => it.thumb && URL.revokeObjectURL(it.thumb)), [])

  const patch = (id, fields) => setItems((list) => list.map((it) => (it.id === id ? { ...it, ...fields } : it)))

  async function setThumb(id, file, edit) {
    const url = await previewUrl(file, edit)
    setItems((list) =>
      list.map((it) => {
        if (it.id !== id) return it
        if (it.thumb) URL.revokeObjectURL(it.thumb)
        return { ...it, thumb: url }
      }),
    )
  }

  function addFiles(fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    const fresh = files.map((file) => ({ id: uid(), file, edit: { rotation: 0, quad: null }, thumb: null, status: 'ready', progress: 0 }))
    setItems((list) => [...list, ...fresh])
    fresh.forEach((it) => setThumb(it.id, it.file, it.edit))
    // open the crop screen for the new photos, one after another
    setCropQueue((q) => [...q, ...fresh.map((it) => it.id)])
  }

  function remove(id) {
    setItems((list) => {
      const it = list.find((x) => x.id === id)
      if (it?.thumb) URL.revokeObjectURL(it.thumb)
      return list.filter((x) => x.id !== id)
    })
    setCropQueue((q) => q.filter((x) => x !== id))
  }

  const cropping = items.find((it) => it.id === cropQueue[0])
  const cropIndex = cropping ? items.indexOf(cropping) : -1

  function finishCrop(edit) {
    if (edit) {
      patch(cropping.id, { edit })
      setThumb(cropping.id, cropping.file, edit)
    }
    setCropQueue((q) => q.slice(1))
  }

  async function convertAll() {
    setBusy(true)
    let done = 0
    let failed = 0
    let warned = 0
    for (const it of itemsRef.current) {
      if (it.status === 'done') continue
      try {
        patch(it.id, { status: 'working', label: 'Preparing photo…', progress: 0 })
        const { blob, ocrVersions, exactJpeg } = await prepareImage(it.file, it.edit)
        // Best: the exact reader online. Otherwise (offline, not set up, busy) the in-browser reader.
        let result = null
        if (await exactReaderReady()) {
          patch(it.id, { label: 'Reading the page exactly…', progress: 0.5 })
          try {
            result = { ...(await recognizeExact(exactJpeg)), confidence: 100, exact: true }
          } catch (err) {
            console.warn('Exact reader failed, using the in-browser reader', err)
          }
        }
        result ||= await recognize(ocrVersions, ({ label, progress }) => patch(it.id, { label, progress }))
        const { text, confidence } = result
        await addPage(bookId, { text, imageBlob: blob })
        // say how sure the reader was, so doubtful pages get checked
        const label = !text
          ? 'Added (no text found, you can type it)'
          : result.exact
            ? 'Added'
            : confidence >= 80
            ? 'Added'
            : confidence >= 60
              ? 'Added: please check a few words (tap ✎ on the page)'
              : 'Added, but the text may be wrong. Is the page in English, sharp and well lit? Check it with ✎.'
        const doubtful = Boolean(text) && confidence < 80
        if (doubtful) warned++
        patch(it.id, { status: 'done', warn: doubtful, label })
        done++
      } catch (err) {
        console.error(err)
        failed++
        patch(it.id, {
          status: 'error',
          label: navigator.onLine ? 'Could not read this photo.' : 'Offline: the text reader needs internet the first time it is used.',
        })
      }
    }
    setBusy(false)
    // Pages that need checking stay listed with their message; otherwise clear the
    // finished ones (failed ones stay so they can be retried) and close when all went well.
    if (warned) return
    setItems((list) => {
      list.filter((x) => x.status === 'done').forEach((x) => x.thumb && URL.revokeObjectURL(x.thumb))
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
      <p className="muted small">Tips: good light, page as flat as you can, phone held straight above it. You will crop each photo to the page next.</p>
      {exact === false && (
        <p className="muted small">
          {navigator.onLine
            ? 'Using the basic text reader, so please check the text. The exact reader is not set up on this site yet (GEMINI_API_KEY).'
            : 'Offline: using the basic text reader, so please check the text.'}
        </p>
      )}

      {items.length > 0 && (
        <>
          <ul className="upload-list">
            {items.map((it, n) => (
              <li key={it.id} className={`upload-item ${it.status}${it.warn ? " warn" : ""}`}>
                <div className="thumb-wrap">{it.thumb ? <img src={it.thumb} alt={`Photo ${n + 1}`} /> : <span className="muted small">…</span>}</div>
                <div className="upload-info">
                  <strong>Photo {n + 1}</strong>
                  {!it.label && it.edit.quad && !isFullQuad(it.edit.quad) && <span className="crop-tag">Cropped to the page</span>}
                  {it.label && <span className="small">{it.label}</span>}
                  {it.status === 'working' && <progress value={it.progress} max="1" />}
                </div>
                {!busy && it.status !== 'done' && (
                  <div className="row">
                    <button className="icon-btn" title="Crop" aria-label="Crop" onClick={() => setCropQueue((q) => [it.id, ...q.filter((x) => x !== it.id)])}>
                      <Crop size={18} />
                    </button>
                    <button className="icon-btn" title="Remove" aria-label="Remove" onClick={() => remove(it.id)}>
                      <X size={18} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <button className="btn primary" onClick={convertAll} disabled={busy || !pending || Boolean(cropping)}>
            {busy ? 'Converting…' : `Convert ${pending} ${pending === 1 ? 'photo' : 'photos'} to pages`}
          </button>
        </>
      )}

      {cropping && (
        <Cropper
          key={cropping.id}
          file={cropping.file}
          initial={cropping.edit.quad ? cropping.edit : null}
          title={cropQueue.length > 1 ? `Crop photo ${cropIndex + 1} (${cropQueue.length} to go)` : `Crop photo ${cropIndex + 1}`}
          onDone={(edit) => finishCrop(edit)}
          onSkip={() => finishCrop(null)}
          onClose={() => setCropQueue([])}
          doneLabel={cropQueue.length > 1 ? 'Done, next photo' : 'Done'}
        />
      )}
    </div>
  )
}
