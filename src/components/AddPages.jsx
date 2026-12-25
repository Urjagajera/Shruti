import { useEffect, useRef, useState } from 'react'
import { Camera, Images, Crop, X, FileText } from 'lucide-react'
import { addPage, uid } from '../db'
import { prepareImage, previewUrl, isFullQuad } from '../lib/image'
import { exactReaderReady } from '../lib/ocr'
import { readPhoto } from '../lib/readPhoto'
import { inOrder } from '../lib/inOrder'
import Cropper from './Cropper'

// "About 2 minutes left", once the first photo shows how long one takes.
function TimeLeft({ total, finished, started }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    setNow(performance.now())
    const t = setInterval(() => setNow(performance.now()), 5000)
    return () => clearInterval(t)
  }, [finished])
  if (!finished) return 'Keep Shruti open while the photos are read.'
  const sec = ((now - started) / 1000 / finished) * (total - finished)
  if (sec < 50) return 'Less than a minute left'
  const min = Math.round(sec / 60)
  return `About ${min} ${min === 1 ? 'minute' : 'minutes'} left`
}

// Take or pick photos → crop each to the page (opens straight away) → read the text into pages.
export default function AddPages({ bookId, onDone }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [cropQueue, setCropQueue] = useState([]) // ids still to crop, in order
  const [exact, setExact] = useState(null) // is the exact (online) reader available?
  const [batch, setBatch] = useState(null) // { total, finished, started } while photos are read
  const [pdf, setPdf] = useState(null) // { file, doc, pages, from, to, status, label, progress }
  const pdfRef = useRef()
  const galleryRef = useRef()
  const cameraRef = useRef()
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => {
    exactReaderReady().then(setExact)
  }, [])

  useEffect(() => () => itemsRef.current.forEach((it) => it.thumb && URL.revokeObjectURL(it.thumb)), [])

  // close the PDF when leaving
  const pdfCloseRef = useRef(null)
  pdfCloseRef.current = pdf?.close
  useEffect(() => () => pdfCloseRef.current?.(), [])

  async function pickPdf(file) {
    if (!file) return
    pdf?.close?.()
    setPdf({ file, status: 'opening', label: 'Opening the PDF…' })
    try {
      const { openPdf } = await import('../lib/pdf')
      const { doc, pages, close } = await openPdf(file)
      setPdf({ file, doc, pages, close, from: 1, to: pages, status: 'ready' })
    } catch (err) {
      console.error(err)
      setPdf({ file, status: 'error', label: err?.name === 'PasswordException' ? 'This PDF is locked with a password. Unlock it first.' : 'Could not open this PDF.' })
    }
  }

  async function convertPdf() {
    const { doc, from, to } = pdf
    const first = Math.max(1, Math.min(from, to))
    const last = Math.min(pdf.pages, Math.max(from, to))
    const { renderPage, pageText } = await import('../lib/pdf')
    setBusy(true)
    let added = 0
    let scanned = 0
    let doubtful = 0
    let why = ''
    let failed = false
    const total = last - first + 1
    const numbers = Array.from({ length: total }, (_, k) => first + k)
    const say = (label) => setPdf((p) => ({ ...p, status: 'working', label: `${added} of ${total} added. ${label}`, progress: added / total }))
    try {
      await inOrder(numbers, {
        prepare: async (n) => {
          say(`Drawing page ${n}…`)
          const picture = await renderPage(doc, n)
          // real text in the PDF is exact already: then only a picture of the page is needed
          return { picture, text: await pageText(doc, n), ...(await prepareImage(picture)) }
        },
        read: async (n, { picture, text, blob, exactJpeg }) =>
          text ? { text, blob, exact: true } : { scan: true, blob, ...(await readPhoto(picture, {}, exactJpeg, ({ label }) => say(`Page ${n}: ${label}`))) },
        save: async (n, r) => {
          await addPage(bookId, { text: r.text, imageBlob: r.blob })
          added++
          if (r.scan) scanned++
          if (r.why) why = r.why
          if (!r.exact && r.confidence < 80) doubtful++
          say('')
        },
        onError: (n, err) => {
          console.error(err)
          return (failed = true)
        },
      })
      if (failed) {
        setPdf((p) => ({ ...p, status: 'error', label: `Stopped after ${added} ${added === 1 ? 'page' : 'pages'}: ${navigator.onLine ? 'could not read the next page.' : 'offline, and the text reader needs internet the first time.'}` }))
        return
      }
      const notes = [
        scanned ? `${scanned} scanned ${scanned === 1 ? 'page was' : 'pages were'} read from the picture` : '',
        doubtful ? `please check ${doubtful} of them (tap ✎)${why ? `: ${why}, so the basic reader was used` : ''}` : '',
      ]
        .filter(Boolean)
        .join('; ')
      setPdf((p) => ({ ...p, status: 'done', label: `Added ${added} ${added === 1 ? 'page' : 'pages'}${notes ? ` (${notes})` : ''}.`, progress: 1 }))
      if (!doubtful) onDone?.(added)
    } finally {
      setBusy(false)
    }
  }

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
    const todo = itemsRef.current.filter((it) => it.status !== 'done')
    setBatch({ total: todo.length, finished: 0, started: performance.now() })
    const oneMore = () => setBatch((b) => ({ ...b, finished: b.finished + 1 }))
    todo.forEach((it) => patch(it.id, { status: 'working', label: 'Waiting…', progress: 0 }))
    // Several photos are read at once, but pages are added in the order of the list
    await inOrder(todo, {
      prepare: (it) => {
        patch(it.id, { label: 'Preparing photo…' })
        return prepareImage(it.file, it.edit)
      },
      // Best: the exact reader online. Otherwise (offline, not set up, limit used up) the in-browser reader.
      read: async (it, { blob, exactJpeg }) => {
        const result = await readPhoto(it.file, it.edit, exactJpeg, ({ label, progress }) => patch(it.id, { label, progress }))
        patch(it.id, { label: 'Read. Adding in order…', progress: 1 })
        return { ...result, blob }
      },
      save: async (it, { text, confidence, blob, exact: wasExact, why }) => {
        await addPage(bookId, { text, imageBlob: blob })
        // say how sure the reader was, so doubtful pages get checked
        const doubtful = Boolean(text) && !wasExact && confidence < 80
        const label = !text
          ? 'Added (no text found, you can type it)'
          : !doubtful
            ? 'Added'
            : why
              ? `Added with the basic reader because ${why}. Later, tap ✎ on the page and choose “Read again from photo”.`
              : confidence >= 60
                ? 'Added: please check a few words (tap ✎ on the page)'
                : 'Added, but the text may be wrong. Is the page in English, sharp and well lit? Check it with ✎.'
        if (doubtful) warned++
        patch(it.id, { status: 'done', warn: doubtful, label })
        done++
        oneMore()
      },
      onError: (it, err) => {
        console.error(err)
        failed++
        oneMore()
        patch(it.id, {
          status: 'error',
          label: navigator.onLine ? 'Could not read this photo.' : 'Offline: the text reader needs internet the first time it is used.',
        })
      },
    })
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
        <button className="pick-btn" onClick={() => pdfRef.current.click()} disabled={busy}>
          <FileText size={28} strokeWidth={1.6} />
          <strong>Choose PDF</strong>
          <small className="muted">Every page becomes a page</small>
        </button>
        <input ref={pdfRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => (pickPdf(e.target.files[0]), (e.target.value = ''))} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
        <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
      </div>
      <p className="muted small">Tips: good light, page as flat as you can, phone held straight above it. You will crop each photo to the page next.</p>
      {exact === false && (
        <p className="muted small">
          {navigator.onLine
            ? 'The exact reader is not available right now (is GEMINI_API_KEY set on the site?), so the basic reader is used: please check the text.'
            : 'Offline: using the basic text reader, so please check the text.'}
        </p>
      )}

      {pdf && (
        <div className={`pdf-box ${pdf.status}`}>
          <div className="pdf-head">
            <FileText size={22} strokeWidth={1.6} />
            <div className="upload-info">
              <strong className="pdf-name">{pdf.file.name}</strong>
              {pdf.pages && <span className="small muted">{pdf.pages} {pdf.pages === 1 ? 'page' : 'pages'}</span>}
            </div>
            {!busy && (
              <button className="icon-btn" title="Remove" aria-label="Remove PDF" onClick={() => (pdf.close?.(), setPdf(null))}>
                <X size={18} />
              </button>
            )}
          </div>
          {pdf.status === 'ready' && pdf.pages > 1 && (
            <div className="pdf-range">
              <span>Pages</span>
              <input type="number" min="1" max={pdf.pages} value={pdf.from} aria-label="First page"
                onChange={(e) => setPdf((p) => ({ ...p, from: Math.max(1, Math.min(p.pages, Number(e.target.value) || 1)) }))} />
              <span>to</span>
              <input type="number" min="1" max={pdf.pages} value={pdf.to} aria-label="Last page"
                onChange={(e) => setPdf((p) => ({ ...p, to: Math.max(1, Math.min(p.pages, Number(e.target.value) || 1)) }))} />
            </div>
          )}
          {pdf.label && <span className="small">{pdf.label}</span>}
          {pdf.status === 'working' && <progress value={pdf.progress || 0} max="1" />}
          {pdf.status === 'ready' && (
            <button className="btn primary" onClick={convertPdf} disabled={busy}>
              {`Add ${Math.abs(pdf.to - pdf.from) + 1} ${pdf.to === pdf.from ? 'page' : 'pages'} from the PDF`}
            </button>
          )}
        </div>
      )}

      {items.length > 0 && (
        <>
          {busy && batch && (
            <div className="batch" role="status">
              <strong>
                {batch.finished} of {batch.total} {batch.total === 1 ? 'photo' : 'photos'} read
              </strong>
              <progress value={batch.finished} max={batch.total} />
              <span className="small muted"><TimeLeft {...batch} /></span>
            </div>
          )}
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
