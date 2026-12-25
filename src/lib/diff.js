// What changed between two readings of the same page, word by word.

const words = (t) => t.split(/\s+/).filter(Boolean)
// curly or straight quotes, long or short dashes: not a difference worth showing
const same = (w) => w.replace(/[‘’`´]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...')

// longest common subsequence of two word lists: len[i][j] for the ends from i and j
function common(ka, kb) {
  const n = ka.length
  const m = kb.length
  const len = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i][j] = ka[i] === kb[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1])
  return len
}

// → { hunks: [{ before, removed, added, after }], alike } alike: share of words in common (0–1)
export function compareText(oldText, newText, context = 4) {
  const a = words(oldText)
  const b = words(newText)
  const ka = a.map(same)
  const kb = b.map(same)
  const n = a.length
  const m = b.length
  const len = common(ka, kb)
  const hunks = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && ka[i] === kb[j]) {
      i++
      j++
      continue
    }
    const i0 = i
    const j0 = j
    // up to the next two words in a row that agree, so single stray matches don't split a change
    while (i < n || j < m) {
      if (i < n && j < m && ka[i] === kb[j] && (i + 1 >= n || j + 1 >= m || ka[i + 1] === kb[j + 1])) break
      if (j >= m || (i < n && len[i + 1][j] >= len[i][j + 1])) i++
      else j++
    }
    hunks.push({
      before: a.slice(Math.max(0, i0 - context), i0).join(' '),
      removed: a.slice(i0, i).join(' '),
      added: b.slice(j0, j).join(' '),
      after: a.slice(i, i + context).join(' '),
    })
  }
  return { hunks, alike: Math.max(n, m) ? len[0][0] / Math.max(n, m) : 1 }
}

// Where a passage of the old text is in the new text, also when some of its words were
// corrected: it is found between the nearest words around it that stayed the same.
// → (start, end) => { start, end } or null when the passage is gone
export function passageMover(oldText, newText) {
  const spots = (t) => [...t.matchAll(/\S+/g)].map((m) => ({ k: same(m[0]), start: m.index, end: m.index + m[0].length }))
  const a = spots(oldText)
  const b = spots(newText)
  const len = common(a.map((w) => w.k), b.map((w) => w.k))
  const to = new Array(a.length).fill(-1) // old word → new word
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i].k === b[j].k) to[i++] = j++
    else if (len[i + 1][j] >= len[i][j + 1]) i++
    else j++
  }
  return (start, end) => {
    const first = a.findIndex((w) => w.end > start)
    let last = a.length - 1
    while (last >= 0 && a[last].start >= end) last--
    if (first < 0 || last < first) return null
    let from = to[first]
    let till = to[last]
    if (from < 0) {
      let p = first - 1
      while (p >= 0 && to[p] < 0) p--
      from = p >= 0 ? to[p] + 1 : 0
    }
    if (till < 0) {
      let p = last + 1
      while (p < a.length && to[p] < 0) p++
      till = p < a.length ? to[p] - 1 : b.length - 1
    }
    if (till < from) return null
    // keep the passage's own edges, e.g. a highlight that starts after a quotation mark
    const s = to[first] >= 0 ? Math.min(b[from].end, b[from].start + Math.max(0, start - a[first].start)) : b[from].start
    const e = to[last] >= 0 ? Math.max(s, b[till].end - Math.max(0, a[last].end - end)) : b[till].end
    return e > s ? { start: s, end: e } : null
  }
}
