// Chapters and headings inside a page's text.
//
// A page can have any number of headings: page.headings = [{ id, start, end, title, level }]
//   level 'chapter' starts a new chapter (shown in Contents, counts as a chapter)
//   level 'heading' is a smaller heading inside a chapter
// start/end are character positions in page.text. If the text is edited later, a heading
// is found again by its title; if its words are gone, it is dropped.
//
// (Older books mark a chapter per page with page.chapterTitle; that still works.)

// Headings that still match the page text, in reading order
export function pageHeadings(page) {
  const text = page?.text || ''
  const out = []
  for (const h of page?.headings || []) {
    if (!h?.title) continue
    let start = h.start
    if (text.slice(h.start, h.end) !== h.title) {
      // text changed: find the title again, nearest to where it was
      let best = -1
      for (let i = text.indexOf(h.title); i !== -1; i = text.indexOf(h.title, i + 1)) {
        if (best === -1 || Math.abs(i - h.start) < Math.abs(best - h.start)) best = i
      }
      if (best === -1) continue
      start = best
    }
    out.push({ ...h, start, end: start + h.title.length })
  }
  out.sort((a, b) => a.start - b.start)
  // no overlaps
  return out.filter((h, i) => i === 0 || h.start >= out[i - 1].end)
}

// Everything for the Contents list: [{ i (page index), title, level, start?, end? }]
export function contentsOf(pages) {
  const list = []
  pages.forEach((p, i) => {
    if (p.chapterTitle) list.push({ i, title: p.chapterTitle, level: 'chapter' })
    for (const h of pageHeadings(p)) list.push({ i, title: h.title, level: h.level, start: h.start, end: h.end, id: h.id })
  })
  return list
}

export const chapterCountOf = (pages) => contentsOf(pages).filter((c) => c.level === 'chapter').length

// Does a new chapter begin at (or very near) the top of this page?
export function startsChapter(page) {
  if (!page) return false
  if (page.chapterTitle) return true
  const first = pageHeadings(page).find((h) => h.level === 'chapter')
  return Boolean(first) && !/[A-Za-z]{3}/.test((page.text || '').slice(0, first.start))
}

// The chapter a reader is in at page `index` (title or null)
export function chapterAt(pages, index) {
  let current = null
  for (const c of contentsOf(pages)) {
    if (c.i > index) break
    if (c.level === 'chapter') current = c.title
  }
  return current
}

// Add, replace or remove headings for the text between start and end
export function withHeading(page, { start, end, level }) {
  const text = page.text || ''
  // trim spaces and stray punctuation at the edges of the selection
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  const kept = pageHeadings(page).filter((h) => h.end <= start || h.start >= end)
  if (level && end > start) {
    kept.push({ id: crypto.randomUUID(), start, end, title: text.slice(start, end), level })
    kept.sort((a, b) => a.start - b.start)
  }
  return kept.map(({ id, start: s, end: e, title, level: l }) => ({ id, start: s, end: e, title, level: l }))
}
