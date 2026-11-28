import { useEffect, useRef, useState } from 'react'
import { RotateCcw, RotateCw, Maximize, ScanLine, Check } from 'lucide-react'
import Modal from './Modal'
import { loadImage, rotateCanvas, scaleCanvas, detectPage, fullQuad } from '../lib/image'

const PREVIEW_SIDE = 1400

// Rotating the photo by 90° also moves the crop corners (order stays TL, TR, BR, BL)
const turnQuad = (q, dir) =>
  dir > 0
    ? [q[3], q[0], q[1], q[2]].map(([x, y]) => [1 - y, x]) // clockwise
    : [q[1], q[2], q[3], q[0]].map(([x, y]) => [y, 1 - x]) // counter-clockwise

// Crop a photo to just the page: drag the 4 corners to the page edges. A tilted or angled
// page is straightened afterwards. Returns { rotation, quad } through onDone.
export default function Cropper({ file, initial, title = 'Crop photo', hint, onDone, onSkip, onClose, doneLabel = 'Done' }) {
  const [rotation, setRotation] = useState(initial?.rotation || 0)
  const [quad, setQuad] = useState(initial?.quad || null)
  const [preview, setPreview] = useState(null) // { url, w, h }
  const [detected, setDetected] = useState(false)
  const [drag, setDrag] = useState(null) // index of the corner being moved
  const baseRef = useRef(null)
  const imgRef = useRef(null)
  const [box, setBox] = useState({ w: 0, h: 0 })

  // load the photo once (upright, small enough to edit smoothly)
  useEffect(() => {
    let cancelled = false
    loadImage(file).then((c) => {
      if (cancelled) return
      baseRef.current = scaleCanvas(c, PREVIEW_SIDE)
      renderPreview(rotation, !initial?.quad)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file])

  // release the preview image when the cropper closes
  const urlRef = useRef(null)
  urlRef.current = preview?.url
  useEffect(() => () => urlRef.current && URL.revokeObjectURL(urlRef.current), [])

  function renderPreview(rot, autoDetect) {
    const c = rotateCanvas(baseRef.current, rot)
    if (autoDetect) {
      const found = detectPage(c)
      setQuad(found || fullQuad())
      setDetected(Boolean(found))
    }
    c.toBlob((b) => {
      setPreview((old) => {
        if (old?.url) URL.revokeObjectURL(old.url)
        return { url: URL.createObjectURL(b), w: c.width, h: c.height }
      })
    }, 'image/jpeg', 0.9)
  }

  // keep the overlay the same size as the shown image
  useEffect(() => {
    const img = imgRef.current
    if (!img) return
    const ro = new ResizeObserver(() => setBox({ w: img.clientWidth, h: img.clientHeight }))
    ro.observe(img)
    return () => ro.disconnect()
  }, [preview])

  function turn(dir) {
    const next = (rotation + dir * 90 + 360) % 360
    setRotation(next)
    setQuad((q) => turnQuad(q || fullQuad(), dir))
    renderPreview(next, false)
  }

  function onPointerDown(i, e) {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setDrag(i)
  }
  function onPointerMove(e) {
    if (drag === null) return
    const r = imgRef.current.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    setQuad((q) => q.map((p, j) => (j === drag ? [x, y] : p)))
    setDetected(false)
  }
  const endDrag = () => setDrag(null)

  const q = quad || fullQuad()
  const pts = q.map(([x, y]) => [x * box.w, y * box.h])
  const poly = pts.map((p) => p.join(',')).join(' ')
  const zoom = 2.5
  const loupe = drag !== null && preview && box.w ? pts[drag] : null

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="cropper">
        <p className="muted small cropper-hint">
          {hint ||
            (detected ? 'Shruti found the page. Drag the corners if they are not quite on its edges.' : 'Drag the four corners to the edges of the page.')}
        </p>

        <div className="cropper-stage" onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
          {preview ? (
            <div className="cropper-frame">
              <img ref={imgRef} src={preview.url} alt="Photo to crop" draggable="false" onLoad={(e) => setBox({ w: e.currentTarget.clientWidth, h: e.currentTarget.clientHeight })} />
              {box.w > 0 && (
                <svg className="cropper-overlay" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`}>
                  <path className="cropper-shade" fillRule="evenodd" d={`M0 0H${box.w}V${box.h}H0Z M${pts.map((p) => p.join(' ')).join(' L')}Z`} />
                  <polygon className="cropper-edge" points={poly} />
                  {pts.map(([x, y], i) => (
                    <g key={i} className={'cropper-handle' + (drag === i ? ' active' : '')} onPointerDown={(e) => onPointerDown(i, e)}>
                      <circle cx={x} cy={y} r="22" className="hit" />
                      <circle cx={x} cy={y} r="10" className="dot" />
                    </g>
                  ))}
                </svg>
              )}
              {loupe && (
                <div
                  className="cropper-loupe"
                  style={{
                    left: loupe[0],
                    top: loupe[1],
                    backgroundImage: `url(${preview.url})`,
                    backgroundSize: `${box.w * zoom}px ${box.h * zoom}px`,
                    backgroundPosition: `${-loupe[0] * zoom + 48}px ${-loupe[1] * zoom + 48}px`,
                  }}
                />
              )}
            </div>
          ) : (
            <div className="cropper-loading">Opening photo…</div>
          )}
        </div>

        <div className="cropper-tools">
          <button type="button" className="btn sm" onClick={() => turn(-1)} disabled={!preview} aria-label="Rotate left">
            <RotateCcw size={16} /> Left
          </button>
          <button type="button" className="btn sm" onClick={() => turn(1)} disabled={!preview} aria-label="Rotate right">
            <RotateCw size={16} /> Right
          </button>
          <button
            type="button"
            className="btn sm"
            disabled={!preview}
            onClick={() => {
              const found = detectPage(rotateCanvas(baseRef.current, rotation))
              setQuad(found || fullQuad())
              setDetected(Boolean(found))
            }}
          >
            <ScanLine size={16} /> Find page
          </button>
          <button type="button" className="btn sm" disabled={!preview} onClick={() => (setQuad(fullQuad()), setDetected(false))}>
            <Maximize size={16} /> Whole photo
          </button>
        </div>

        <div className="row end wrap">
          {onSkip && (
            <button type="button" className="btn ghost" onClick={onSkip}>
              Skip
            </button>
          )}
          <button type="button" className="btn primary" disabled={!preview} onClick={() => onDone({ rotation, quad: q })}>
            <Check size={18} /> {doneLabel}
          </button>
        </div>
      </div>
    </Modal>
  )
}
