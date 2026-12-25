// Photo preparation for pages and covers:
//   load (respecting the camera's rotation note) → rotate → crop/straighten → store + clean up for OCR.

const MAX_SOURCE = 4000 // longest side kept in memory while editing
const STORE_SIDE = 1600 // page photo saved with the book
const EXACT_SIDE = 2000 // what the online exact reader gets
const OCR_SIDE = 2400 // what the in-browser reader gets (text needs enough pixels)

// Decode through <img>: browsers apply the photo's EXIF orientation there (iPad/iPhone
// portrait photos are stored sideways with a "rotate me" note). createImageBitmap does
// not always do this, which made portrait photos unreadable.
export async function loadImage(fileOrBlob) {
  const url = URL.createObjectURL(fileOrBlob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    const scale = Math.min(1, MAX_SOURCE / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * scale)
    c.height = Math.round(img.naturalHeight * scale)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    return c
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Turn by quarter turns (90° steps, clockwise)
export function rotateCanvas(src, degrees) {
  const q = ((Math.round(degrees / 90) % 4) + 4) % 4
  if (!q) return src
  const c = document.createElement('canvas')
  c.width = q % 2 ? src.height : src.width
  c.height = q % 2 ? src.width : src.height
  const x = c.getContext('2d')
  x.translate(c.width / 2, c.height / 2)
  x.rotate((q * Math.PI) / 2)
  x.drawImage(src, -src.width / 2, -src.height / 2)
  return c
}

export function scaleCanvas(src, maxSide, { allowUpscale = false } = {}) {
  let s = maxSide / Math.max(src.width, src.height)
  if (!allowUpscale) s = Math.min(1, s)
  if (Math.abs(s - 1) < 0.01) return src
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(src.width * s))
  c.height = Math.max(1, Math.round(src.height * s))
  const x = c.getContext('2d')
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, 0, 0, c.width, c.height)
  return c
}

// ---------- crop & straighten (perspective correction) ----------

// Solve the 3×3 homography that maps the 4 `from` points onto the 4 `to` points
function homography(from, to) {
  const A = []
  const b = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]
    const [u, v] = to[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    b.push(v)
  }
  // Gaussian elimination with partial pivoting
  const n = 8
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    ;[A[c], A[p]] = [A[p], A[c]]
    ;[b[c], b[p]] = [b[p], b[c]]
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c]
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]
      b[r] -= f * b[c]
    }
  }
  const h = new Array(n)
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]
    for (let k = r + 1; k < n; k++) s -= A[r][k] * h[k]
    h[r] = s / A[r][r]
  }
  return [...h, 1]
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// `quad`: 4 corners [topLeft, topRight, bottomRight, bottomLeft], each [x, y] from 0 to 1
// of the source image. Returns the area inside, straightened into a rectangle.
export function warpQuad(src, quad, maxSide = MAX_SOURCE) {
  const pts = quad.map(([x, y]) => [x * src.width, y * src.height])
  const [tl, tr, br, bl] = pts
  let w = (dist(tl, tr) + dist(bl, br)) / 2
  let h = (dist(tl, bl) + dist(tr, br)) / 2
  const s = Math.min(1, maxSide / Math.max(w, h))
  w = Math.max(1, Math.round(w * s))
  h = Math.max(1, Math.round(h * s))
  // map each output pixel back to the photo (inverse mapping)
  const H = homography(
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    pts,
  )
  const sctx = src.getContext('2d', { willReadFrequently: true })
  const sd = sctx.getImageData(0, 0, src.width, src.height).data
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const octx = out.getContext('2d')
  const od = octx.createImageData(w, h)
  const o = od.data
  const SW = src.width
  const SH = src.height
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const den = H[6] * x + H[7] * y + H[8]
      const sx = (H[0] * x + H[1] * y + H[2]) / den
      const sy = (H[3] * x + H[4] * y + H[5]) / den
      // bilinear sampling
      const x0 = Math.max(0, Math.min(SW - 2, Math.floor(sx)))
      const y0 = Math.max(0, Math.min(SH - 2, Math.floor(sy)))
      const fx = Math.max(0, Math.min(1, sx - x0))
      const fy = Math.max(0, Math.min(1, sy - y0))
      const i00 = (y0 * SW + x0) * 4
      const i10 = i00 + 4
      const i01 = i00 + SW * 4
      const i11 = i01 + 4
      const oi = (y * w + x) * 4
      for (let ch = 0; ch < 3; ch++) {
        const top = sd[i00 + ch] + (sd[i10 + ch] - sd[i00 + ch]) * fx
        const bot = sd[i01 + ch] + (sd[i11 + ch] - sd[i01 + ch]) * fx
        o[oi + ch] = top + (bot - top) * fy
      }
      o[oi + 3] = 255
    }
  }
  octx.putImageData(od, 0, 0)
  return out
}

// Find the page in a photo (bright paper on a darker background) and return its 4 corners
// [topLeft, topRight, bottomRight, bottomLeft] as 0–1 coordinates, or null if unsure
// (e.g. the page already fills the photo).
export function detectPage(src) {
  const small = scaleCanvas(src, 320)
  const w = small.width
  const h = small.height
  const d = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
  const gray = new Uint8Array(w * h)
  const hist = new Uint32Array(256)
  for (let i = 0, p = 0; p < gray.length; i += 4, p++) {
    gray[p] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
    hist[gray[p]]++
  }
  // Otsu: the brightness that best splits paper from background
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]
  let sumB = 0
  let wB = 0
  let best = 0
  let threshold = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = gray.length - wB
    if (!wF) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) {
      best = between
      threshold = t
    }
  }
  // largest connected bright area = the page
  const seen = new Uint8Array(gray.length)
  const queue = new Int32Array(gray.length)
  let bestArea = 0
  let bestPixels = null
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] <= threshold) continue
    let head = 0
    let tail = 0
    queue[tail++] = start
    seen[start] = 1
    while (head < tail) {
      const p = queue[head++]
      const x = p % w
      const y = (p - x) / w
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]
      for (const n of nb) {
        if (n >= 0 && !seen[n] && gray[n] > threshold) {
          seen[n] = 1
          queue[tail++] = n
        }
      }
    }
    if (tail > bestArea) {
      bestArea = tail
      bestPixels = queue.slice(0, tail)
    }
  }
  const share = bestArea / gray.length
  if (!bestPixels || share < 0.15 || share > 0.97) return null
  // corners: the page pixels furthest towards each corner of the photo
  let tl = [0, 0, Infinity]
  let br = [0, 0, -Infinity]
  let tr = [0, 0, -Infinity]
  let bl = [0, 0, Infinity]
  for (const p of bestPixels) {
    const x = p % w
    const y = (p - x) / w
    if (x + y < tl[2]) tl = [x, y, x + y]
    if (x + y > br[2]) br = [x, y, x + y]
    if (x - y > tr[2]) tr = [x, y, x - y]
    if (x - y < bl[2]) bl = [x, y, x - y]
  }
  const norm = ([x, y]) => [Math.min(1, Math.max(0, (x + 0.5) / w)), Math.min(1, Math.max(0, (y + 0.5) / h))]
  const quad = keepText(gray, w, h, [norm(tl), norm(tr), norm(br), norm(bl)])
  return looksLikePage(quad, w, h) ? quad : null
}

// A page keeps roughly square corners, even photographed at an angle
function looksLikePage(q, w, h) {
  return q.every(([x, y], i) => {
    const [px, py] = q[(i + 3) % 4]
    const [nx, ny] = q[(i + 1) % 4]
    const angle = Math.abs(Math.atan2((py - y) * h, (px - x) * w) - Math.atan2((ny - y) * h, (nx - x) * w)) * (180 / Math.PI)
    const corner = angle > 180 ? 360 - angle : angle
    return corner > 73 && corner < 107
  })
}

// A page edge in shadow can be as dark as the table, and the corners then land inside the
// text. Look for print beyond each side: where there is some, that side moves out to the
// edge of the photo. Too much table is harmless; a cut word is lost.
function keepText(gray, w, h, quad) {
  // print = clearly darker than its surroundings, in the light and in the shadow alike
  const W1 = w + 1
  const sum = new Float64Array(W1 * (h + 1))
  for (let y = 1; y <= h; y++) for (let x = 1, row = 0; x <= w; x++) sum[y * W1 + x] = sum[(y - 1) * W1 + x] + (row += gray[(y - 1) * w + x - 1])
  const R = 6
  const print = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R)
    const y1 = Math.min(h, y + R + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R)
      const x1 = Math.min(w, x + R + 1)
      const mean = (sum[y1 * W1 + x1] - sum[y0 * W1 + x1] - sum[y1 * W1 + x0] + sum[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0))
      if (gray[y * w + x] < mean * 0.86) print[y * w + x] = 1
    }
  }
  const q = quad.map((p) => [...p])
  // distance of a pixel beyond side k (top, right, bottom, left), in pixels; negative = inside
  const beyond = (k, x, y) => {
    const [ax, ay] = [q[k][0] * w, q[k][1] * h]
    const [bx, by] = [q[(k + 1) % 4][0] * w, q[(k + 1) % 4][1] * h]
    return ((by - ay) * (x - ax) - (bx - ax) * (y - ay)) / (Math.hypot(bx - ax, by - ay) || 1)
  }
  let inside = 0
  let insidePrint = 0
  const area = [0, 0, 0, 0]
  const found = [0, 0, 0, 0]
  const EDGE = R + 1 // right at the edge of the page the jump to the table looks like print
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ink = print[y * w + x]
      let out = false
      for (let k = 0; k < 4; k++) {
        const far = beyond(k, x, y)
        if (far > 0) out = true
        if (far > EDGE) {
          area[k]++
          found[k] += ink
        }
      }
      if (!out) {
        inside++
        insidePrint += ink
      }
    }
  }
  const usual = insidePrint / (inside || 1)
  const SIDES = [
    [0, 1, 1, 0], // top: corners 0 and 1, y = 0
    [1, 2, 0, 1],
    [2, 3, 1, 1],
    [3, 0, 0, 0],
  ]
  SIDES.forEach(([i, j, axis, edge], k) => {
    if (usual > 0.03 && found[k] > 25 && found[k] / area[k] > usual * 0.45) q[i][axis] = q[j][axis] = edge
  })
  return q
}

const FULL_QUAD = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]
export const fullQuad = () => FULL_QUAD.map((p) => [...p])
export const isFullQuad = (q) => !q || q.every(([x, y], i) => Math.abs(x - FULL_QUAD[i][0]) < 0.002 && Math.abs(y - FULL_QUAD[i][1]) < 0.002)

// ---------- clean-up for the text reader ----------

// Even out shadows and uneven light: divide each pixel by the brightness of the paper
// around it (local mean from an integral image), so the page becomes white and the
// text stays dark, then stretch the contrast. `sharpen` (0 = off) pushes each pixel away
// from the mean of its closest neighbours: it rescues blurred photos but makes sharp ones a
// little worse, so it is only used for a second try.
// (Plain arithmetic, because Safari has no canvas blur filter.)
const SHARPEN_RADIUS = 4
export function flattenLighting(src, sharpen = 0) {
  const w = src.width
  const h = src.height
  const ctx = src.getContext('2d', { willReadFrequently: true })
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const gray = new Float32Array(w * h)
  for (let i = 0, p = 0; p < gray.length; i += 4, p++) gray[p] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114

  // integral image for fast box means
  const W1 = w + 1
  const integ = new Float64Array(W1 * (h + 1))
  for (let y = 1; y <= h; y++) {
    let row = 0
    for (let x = 1; x <= w; x++) {
      row += gray[(y - 1) * w + (x - 1)]
      integ[y * W1 + x] = integ[(y - 1) * W1 + x] + row
    }
  }
  const r = Math.max(15, Math.round(Math.max(w, h) / 40)) // window radius ~ a few text lines

  // Brightness of the paper (most of a page photo is paper). Darker areas such as a
  // table around the page are not brightened past this floor; otherwise their grain
  // becomes speckles that the text reader slowly tries to read as letters.
  const gh = new Uint32Array(256)
  for (let p = 0; p < gray.length; p++) gh[gray[p] | 0]++
  let paper = 255
  for (let acc = 0; paper > 0 && (acc += gh[paper]) < gray.length * 0.1; paper--);
  const floor = Math.max(40, paper * 0.55)

  const boxMean = (x, y, rad) => {
    const x0 = Math.max(0, x - rad)
    const x1 = Math.min(w, x + rad + 1)
    const y0 = Math.max(0, y - rad)
    const y1 = Math.min(h, y + rad + 1)
    return (integ[y1 * W1 + x1] - integ[y0 * W1 + x1] - integ[y1 * W1 + x0] + integ[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0))
  }

  const out = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const mean = boxMean(x, y, r)
      const g = gray[y * w + x]
      const sharp = sharpen ? g + sharpen * (g - boxMean(x, y, SHARPEN_RADIUS)) : g
      // paper ≈ local mean; text is darker. Slightly above the mean counts as white.
      out[y * w + x] = Math.min(255, (255 * sharp) / (Math.max(floor, mean) * 1.08))
    }
  }

  // contrast stretch (ignore the darkest/lightest 1%)
  const hist = new Uint32Array(256)
  for (let p = 0; p < out.length; p++) hist[out[p]]++
  let lo = 0
  let hi = 255
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < out.length * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < out.length * 0.01; hi--);
  const range = Math.max(1, hi - lo)
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    const v = Math.max(0, Math.min(255, ((out[p] - lo) * 255) / range))
    d[i] = d[i + 1] = d[i + 2] = v
  }
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d').putImageData(img, 0, 0)
  return c
}

const toBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality))

// Apply the reader's rotation and crop to a photo. `maxSide` limits the work for previews.
export async function editedPhoto(file, { rotation = 0, quad = null } = {}, maxSide = 2600) {
  const rotated = rotateCanvas(await loadImage(file), rotation)
  if (isFullQuad(quad)) return rotated
  // straightening a huge photo is slow; shrink first when far bigger than needed
  const src = scaleCanvas(rotated, Math.max(maxSide * 1.25, 400))
  return warpQuad(src, quad, maxSide)
}

// Page photo → { blob: photo saved with the page,
//                exactJpeg: the page in colour for the online exact reader }
export async function prepareImage(file, { rotation = 0, quad = null } = {}) {
  const page = scaleCanvas(await editedPhoto(file, { rotation, quad }, EXACT_SIDE), EXACT_SIDE)
  const exactJpeg = await toBlob(page, 'image/jpeg', 0.88)
  const blob = await toBlob(scaleCanvas(page, STORE_SIDE), 'image/jpeg', 0.85)
  return { blob, exactJpeg }
}

// The same photo for the in-browser reader (lib/ocr.js cleans and flattens it).
// Slow, so it is made only when that reader is really needed.
export async function prepareForBasicReader(file, { rotation = 0, quad = null } = {}) {
  // enough pixels for small print: upscale small crops, shrink huge photos
  return scaleCanvas(await editedPhoto(file, { rotation, quad }), OCR_SIDE, { allowUpscale: true })
}

// Cover photo: optional crop, kept small (max 900px) so covers load fast and sync quickly.
export async function prepareCover(file, { rotation = 0, quad = null } = {}) {
  const img = await editedPhoto(file, { rotation, quad }, 1200)
  return toBlob(scaleCanvas(img, 900), 'image/jpeg', 0.85)
}

// Small preview of an edited photo (for thumbnails in the upload list)
export async function previewUrl(file, edit, maxSide = 240) {
  const img = scaleCanvas(await editedPhoto(file, edit, maxSide * 2), maxSide)
  return URL.createObjectURL(await toBlob(img, 'image/jpeg', 0.8))
}
