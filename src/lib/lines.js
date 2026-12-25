// Lines of text found on a page photo → flowing text with paragraphs.
//
// `items`: [{ poly: [[x,y] ×4: top-left, top-right, bottom-right, bottom-left], text, score }]
// Photos of books are never flat: lines tilt and bend, and the left margin wanders. So
// everything is judged against the neighbouring lines, not against straight rulers.

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const median = (list) => {
  const s = [...list].sort((a, b) => a - b)
  return s.length ? s[s.length >> 1] : 0
}

// Straight line x = a + b·y through points, by least squares
function fit(points) {
  const n = points.length
  const my = points.reduce((s, p) => s + p.y, 0) / n
  const mx = points.reduce((s, p) => s + p.x, 0) / n
  const den = points.reduce((s, p) => s + (p.y - my) ** 2, 0)
  const b = den ? points.reduce((s, p) => s + (p.y - my) * (p.x - mx), 0) / den : 0
  return (y) => mx + b * (y - my)
}

// The left (side = 1) or right (side = -1) edge of the text at each height: a line fitted
// through the ends of the lines, leaving out indented and short ones step by step
function edge(rows, key, side, em) {
  let points = rows.map((r) => ({ x: r[key], y: r.y }))
  let at = fit(points)
  for (let i = 0; i < 8; i++) {
    const kept = points.filter((p) => side * (p.x - at(p.y)) < em * 0.5)
    if (kept.length < 3 || kept.length === points.length) break
    points = kept
    at = fit(points)
  }
  return at
}

export function linesToText(items, { minScore = 0.5 } = {}) {
  const parts = items
    .filter((it) => it.text?.trim() && it.score >= minScore)
    .map((it) => {
      const [tl, tr, br, bl] = it.poly.map((p) => (Array.isArray(p) ? p : [p.x, p.y]))
      const l = mid(tl, bl)
      const r = mid(tr, br)
      return { text: it.text.trim(), l, r, h: Math.hypot(bl[0] - tl[0], bl[1] - tl[1]), score: it.score }
    })
  if (!parts.length) return { text: '', confidence: 0, lines: 0 }
  const em = median(parts.map((p) => p.h))

  // Pieces of one printed line: the next piece starts where the last one ends
  parts.sort((a, b) => a.l[0] - b.l[0])
  const rows = []
  for (const p of parts) {
    const row = rows
      .filter((r) => p.l[0] > r.r[0] - em * 0.6 && p.l[0] - r.r[0] < em * 2.5 && Math.abs(p.l[1] - r.r[1]) < em * 0.45)
      .sort((a, b) => Math.abs(p.l[1] - a.r[1]) - Math.abs(p.l[1] - b.r[1]))[0]
    if (row) {
      row.text += ' ' + p.text
      row.r = p.r
      row.scores.push(p.score)
    } else rows.push({ text: p.text, l: p.l, r: p.r, h: p.h, scores: [p.score] })
  }

  // Top to bottom, following the tilt of the lines: compare heights at the same x
  const tilt = median(rows.filter((r) => r.r[0] - r.l[0] > em * 6).map((r) => (r.r[1] - r.l[1]) / (r.r[0] - r.l[0])))
  const heightAt = (r, x) => {
    const w = r.r[0] - r.l[0]
    if (w > em * 3 && x >= r.l[0] && x <= r.r[0]) return r.l[1] + ((r.r[1] - r.l[1]) * (x - r.l[0])) / w
    const from = Math.abs(x - r.l[0]) < Math.abs(x - r.r[0]) ? r.l : r.r
    return from[1] + tilt * (x - from[0])
  }
  const x0 = median(rows.map((r) => r.l[0]))
  for (const r of rows) {
    r.y = heightAt(r, x0)
    r.x = r.l[0]
    r.end = r.r[0]
  }
  rows.sort((a, b) => a.y - b.y)

  const left = edge(rows, 'x', 1, em)
  const right = edge(rows, 'end', -1, em)
  const gap = median(rows.slice(1).map((r, i) => r.y - rows[i].y))

  // A page number alone at the very bottom or top is not part of the text
  const isNumber = (r) => /^[\divxlc]{1,5}$/i.test(r.text.replace(/[^\w]/g, '')) && r.h < em * 1.4
  if (rows.length > 3 && isNumber(rows[rows.length - 1])) rows.pop()
  if (rows.length > 3 && isNumber(rows[0]) && rows[1].y - rows[0].y > gap * 1.3) rows.shift()

  let text = ''
  rows.forEach((r, i) => {
    if (!i) return (text = r.text)
    const prev = rows[i - 1]
    const indented = r.x - left(r.y) > em * 0.75
    const prevShort = right(prev.y) - prev.end > em * 2.5
    const prevCentred = prev.x - left(prev.y) > em * 3 && prevShort
    const far = r.y - prev.y > gap * 1.6
    const sentenceDone = /[.!?:…]["'”’)]*$/.test(prev.text)
    const starts = (indented && (sentenceDone || prevShort || !/^[a-z]/.test(r.text))) || (prevShort && sentenceDone) || prevCentred || (far && !/^[a-z]/.test(r.text))
    // a word split at the end of a line is joined again (not before a capital letter)
    if (!starts && /[a-z]-$/.test(prev.text) && /^[a-z]/.test(r.text)) text = text.slice(0, -1) + r.text
    else text += (starts ? '\n\n' : ' ') + r.text
  })
  const scores = rows.flatMap((r) => r.scores)
  return { text, confidence: Math.round((scores.reduce((s, x) => s + x, 0) / scores.length) * 100), lines: rows.length }
}
