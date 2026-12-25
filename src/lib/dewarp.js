// Flatten a curved book page: photos of open books have lines that tilt and bend, more
// and more towards the spine and the bottom. Text readers then mix up or skip lines.
//
// How: cut the page into narrow upright strips. Printed lines make a pattern of dark and
// light rows in each strip; how far that pattern moves up or down from one strip to the
// next is the slope of the lines there. A smooth surface through all those slopes gives
// the path of every line, and each pixel is moved back onto a straight one.

const WORK_WIDTH = 900 // slopes are measured on a small copy
const STRIPS = 22
const TERMS = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3]] // x^m·y^n
const terms = (x, y) => TERMS.map(([m, n]) => x ** m * y ** n)

// Darkness of the ink, 0 for paper: how much darker a pixel is than its surroundings
function inkOf(canvas) {
  const w = canvas.width
  const h = canvas.height
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
  const gray = new Float32Array(w * h)
  for (let i = 0, p = 0; p < gray.length; i += 4, p++) gray[p] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
  const W = w + 1
  const sum = new Float64Array(W * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + (row += gray[y * w + x])
  }
  const r = Math.round(w / 45)
  const ink = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0))
      const dark = 1 - gray[y * w + x] / Math.max(30, mean) - 0.12 // faint print from the other side stays paper
      ink[y * w + x] = dark > 0 ? Math.min(dark, 0.45) : 0
    }
  }
  return { ink, w, h }
}

// Solve A·x = b (small, symmetric)
function solve(A, b) {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < n; r++) {
      if (r === c || !M[r][c]) continue
      const f = M[r][c] / M[c][c]
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  return M.map((row, i) => row[n] / row[i])
}

// Slopes measured all over the page: [{ x, y (−1…1), slope, weight }]
function measure({ ink, w, h }) {
  const sw = w / STRIPS
  const profiles = []
  for (let s = 0; s < STRIPS; s++) {
    const x0 = Math.round(s * sw), x1 = Math.round((s + 1) * sw)
    const p = new Float32Array(h)
    for (let y = 0; y < h; y++) {
      let t = 0
      for (let x = x0; x < x1; x++) t += ink[y * w + x]
      p[y] = t
    }
    // smooth a little, so single letters matter less than whole lines
    const q = new Float32Array(h)
    for (let y = 2; y < h - 2; y++) q[y] = (p[y - 2] + 2 * p[y - 1] + 3 * p[y] + 2 * p[y + 1] + p[y + 2]) / 9
    profiles.push(q)
  }
  const win = Math.round(w / 6) // a few lines of text high
  const reach = Math.max(4, Math.round(sw * 0.3)) // steepest slope looked for: 0.3
  const out = []
  for (let s = 0; s + 1 < STRIPS; s++) {
    const a = profiles[s], b = profiles[s + 1]
    for (let top = reach; top + win + reach < h; top += Math.round(win / 2)) {
      let ma = 0
      for (let y = top; y < top + win; y++) ma += a[y]
      ma /= win
      let va = 0
      for (let y = top; y < top + win; y++) va += (a[y] - ma) ** 2
      if (va < 1e-3) continue
      const score = []
      for (let k = -reach; k <= reach; k++) {
        let mb = 0, vb = 0, c = 0
        for (let y = top; y < top + win; y++) mb += b[y + k]
        mb /= win
        for (let y = top; y < top + win; y++) {
          const db = b[y + k] - mb
          vb += db * db
          c += (a[y] - ma) * db
        }
        score.push(vb > 1e-3 ? c / Math.sqrt(va * vb) : 0)
      }
      let best = 0
      score.forEach((v, i) => v > score[best] && (best = i))
      if (score[best] < 0.45 || best === 0 || best === score.length - 1) continue
      const l = score[best - 1], m = score[best], r = score[best + 1]
      const sub = (l - r) / (2 * (l - 2 * m + r) || 1) // between two pixels
      out.push({
        x: (2 * (s + 1) * sw) / w - 1,
        y: (2 * (top + win / 2)) / h - 1,
        slope: (best - reach + sub) / sw,
        weight: score[best] ** 2 * Math.min(1, Math.sqrt(va / win)),
      })
    }
  }
  return out
}

// A smooth surface through the slopes; measurements far off it count less each round
function surface(points) {
  let k = null
  let robust = points.map(() => 1)
  for (let round = 0; round < 6; round++) {
    const n = TERMS.length
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? (TERMS[i][0] + TERMS[i][1]) * 0.15 + 1e-6 : 0)))
    const b = new Array(n).fill(0)
    points.forEach((p, i) => {
      const t = terms(p.x, p.y)
      const wt = p.weight * robust[i]
      for (let r = 0; r < n; r++) {
        b[r] += wt * t[r] * p.slope
        for (let c = 0; c < n; c++) A[r][c] += wt * t[r] * t[c]
      }
    })
    k = solve(A, b)
    robust = points.map((p) => {
      const off = (p.slope - terms(p.x, p.y).reduce((s, t, i) => s + t * k[i], 0)) / 0.025
      return 1 / (1 + off * off)
    })
  }
  // how well the measurements agree with the surface (0–1)
  const total = points.reduce((s, p) => s + p.weight, 0)
  const agree = points.reduce((s, p, i) => s + p.weight * robust[i], 0) / (total || 1)
  return { slopeAt: (x, y) => terms(x, y).reduce((s, t, i) => s + t * k[i], 0), agree }
}

// Returns a flattened copy, or the same canvas when it is flat already or there is too
// little text to tell. `info` says what was done (for tests).
export function dewarp(src, info = {}) {
  const small = document.createElement('canvas')
  small.width = WORK_WIDTH
  small.height = Math.round((src.height * WORK_WIDTH) / src.width)
  const sctx = small.getContext('2d', { willReadFrequently: true })
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(src, 0, 0, small.width, small.height)
  const points = measure(inkOf(small))
  info.points = points.length
  if (points.length < 40) return src
  const { slopeAt, agree } = surface(points)
  info.agree = agree
  if (agree < 0.35) return src

  // Follow the line through every GRID-th row from the middle of the page to both sides:
  // path[row][column] = height in the photo
  const w = src.width, h = src.height
  const COLS = 48
  const ROWS = 80
  const step = (w - 1) / COLS
  const lim = (v) => Math.max(-0.35, Math.min(0.35, v))
  const at = (x, y) => lim(slopeAt((2 * x) / w - 1, Math.max(-1.05, Math.min(1.05, (2 * y) / h - 1))))
  const path = []
  let most = 0
  for (let r = 0; r <= ROWS; r++) {
    const row = new Float32Array(COLS + 1)
    const y0 = (r * (h - 1)) / ROWS
    const c0 = COLS / 2
    row[c0] = y0
    for (const dir of [1, -1]) {
      let y = y0
      for (let c = c0; dir > 0 ? c < COLS : c > 0; c += dir) {
        const half = y + dir * (step / 2) * at(c * step, y)
        y += dir * step * at((c + dir / 2) * step, half)
        row[c + dir] = y
        most = Math.max(most, Math.abs(y - y0))
      }
    }
    path.push(row)
  }
  info.bend = most / h
  if (most < h * 0.004) return src // flat enough

  const sd = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const octx = out.getContext('2d', { willReadFrequently: true })
  const od = octx.createImageData(w, h)
  const o = od.data
  for (let y = 0; y < h; y++) {
    const gr = Math.min(ROWS - 1e-6, (y * ROWS) / (h - 1))
    const r = gr | 0
    const fr = gr - r
    for (let x = 0; x < w; x++) {
      const gc = Math.min(COLS - 1e-6, x / step)
      const c = gc | 0
      const fc = gc - c
      const top = path[r][c] * (1 - fc) + path[r][c + 1] * fc
      const low = path[r + 1][c] * (1 - fc) + path[r + 1][c + 1] * fc
      const sy = Math.max(0, Math.min(h - 1.001, top * (1 - fr) + low * fr))
      const y0 = sy | 0
      const fy = sy - y0
      const i = (y0 * w + x) * 4
      const j = i + w * 4
      const oi = (y * w + x) * 4
      o[oi] = sd[i] + (sd[j] - sd[i]) * fy
      o[oi + 1] = sd[i + 1] + (sd[j + 1] - sd[i + 1]) * fy
      o[oi + 2] = sd[i + 2] + (sd[j + 2] - sd[i + 2]) * fy
      o[oi + 3] = 255
    }
  }
  octx.putImageData(od, 0, 0)
  return out
}
