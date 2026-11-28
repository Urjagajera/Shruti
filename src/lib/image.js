// Photo preparation: rotate, shrink for storage, and clean up a copy for OCR.

function drawRotated(bitmap, rotation, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const quarter = ((rotation % 360) + 360) % 360
  const swap = quarter === 90 || quarter === 270
  const canvas = document.createElement('canvas')
  canvas.width = swap ? h : w
  canvas.height = swap ? w : h
  const ctx = canvas.getContext('2d')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((quarter * Math.PI) / 180)
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
  return canvas
}

// Grayscale + contrast stretch. Helps Tesseract with shadows and yellowed paper.
function enhanceForOcr(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
    d[i] = g
    hist[g | 0]++
  }
  const total = d.length / 4
  let lo = 0
  let hi = 255
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.02; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.02; hi--);
  const range = Math.max(1, hi - lo)
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range))
    d[i] = d[i + 1] = d[i + 2] = v
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

const toBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality),
  )

// Cover photo: keep it small (max 900px tall) so covers load fast and sync quickly.
export async function prepareCover(file) {
  const bitmap = await createImageBitmap(file)
  try {
    return await toBlob(drawRotated(bitmap, 0, 900), 'image/jpeg', 0.85)
  } finally {
    bitmap.close?.()
  }
}

export async function prepareImage(file, rotation = 0) {
  const bitmap = await createImageBitmap(file)
  try {
    const blob = await toBlob(drawRotated(bitmap, rotation, 1600), 'image/jpeg', 0.82)
    const ocrCanvas = enhanceForOcr(drawRotated(bitmap, rotation, 2400))
    return { blob, ocrCanvas }
  } finally {
    bitmap.close?.()
  }
}
