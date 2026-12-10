// Topics: main topics and subtopics, and the outline of a book built from them.
//
// A topic starts in one of two ways:
//  - on a page: page.chapterTitle (set on the book page). page.chapterLevel === 'main'
//    makes it a main topic; otherwise it is a subtopic.
//  - inside a page's text: page.headings = [{ id, start, end, title, level }]
//    level 'chapter' = main topic, 'heading' = subtopic. start/end are character
//    positions in page.text; if the text is edited later the heading is found again by
//    its title, and dropped if its words are gone.
// Every topic is a subtopic until the reader makes it a main topic. Changing the level
// only changes that one field: pages are never moved or deleted.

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

const atTop = (page, start) => !/[A-Za-z]{3}/.test((page.text || '').slice(0, start))

// Every topic in reading order:
// [{ key, i (page index), title, level: 'main'|'sub', top (starts at the top of the page),
//    start?, end? (for headings inside the text), pageId, headingId? }]
export function contentsOf(pages) {
  const list = []
  pages.forEach((p, i) => {
    if (p.chapterTitle) {
      list.push({ key: `p:${p.id}`, i, title: p.chapterTitle, level: p.chapterLevel === 'main' ? 'main' : 'sub', top: true, pageId: p.id })
    }
    for (const h of pageHeadings(p)) {
      list.push({
        key: `h:${p.id}:${h.id}`,
        i,
        title: h.title,
        level: h.level === 'chapter' ? 'main' : 'sub',
        top: atTop(p, h.start),
        start: h.start,
        end: h.end,
        pageId: p.id,
        headingId: h.id,
      })
    }
  })
  return list
}

export const chapterCountOf = (pages) => contentsOf(pages).length

// Does a topic begin at (or very near) the top of this page? (used to stop at the end of a topic)
export function startsChapter(page) {
  if (!page) return false
  if (page.chapterTitle) return true
  const first = pageHeadings(page)[0]
  return Boolean(first) && atTop(page, first.start)
}

// Where the reader is at page `index`: { main, sub } titles (either may be null)
export function topicAt(pages, index) {
  let main = null
  let sub = null
  for (const c of contentsOf(pages)) {
    if (c.i > index) break
    if (c.level === 'main') {
      main = c.title
      sub = null
    } else sub = c.title
  }
  return { main, sub }
}

// Title to show at the top of the reader: "Main · Sub", or just one of them
export function chapterAt(pages, index) {
  const { main, sub } = topicAt(pages, index)
  return [main, sub].filter(Boolean).join(' · ') || null
}

// The book as a tree, for the fold-up lists:
// [{ key, kind: 'start'|'main'|'sub', title, from, to (page indexes, to is exclusive),
//    pagesFrom, pagesTo (the node's own pages before its first child), children, topic }]
export function outlineOf(pages) {
  const topics = contentsOf(pages)
  const n = pages.length
  if (!topics.length) return []
  // a topic's pages run until the next topic of the given levels starts
  const endOf = (k, levels) => {
    for (let j = k + 1; j < topics.length; j++) {
      const t = topics[j]
      if (!levels.includes(t.level)) continue
      return t.top ? t.i : t.i + 1
    }
    return n
  }
  const nodes = []
  const firstStart = topics[0].top ? topics[0].i : topics[0].i + 1
  if (firstStart > 0) nodes.push({ key: 'start', kind: 'start', title: 'Beginning', from: 0, to: firstStart, children: [] })
  let main = null
  topics.forEach((t, k) => {
    const from = t.i
    if (t.level === 'main') {
      main = { key: t.key, kind: 'main', title: t.title, from, to: endOf(k, ['main']), children: [], topic: t }
      nodes.push(main)
    } else {
      const sub = { key: t.key, kind: 'sub', title: t.title, from, to: endOf(k, ['main', 'sub']), children: [], topic: t }
      if (main && from < main.to) main.children.push(sub)
      else {
        main = null
        nodes.push(sub)
      }
    }
  })
  // pages of a main topic that come before its first subtopic
  for (const node of nodes) {
    node.to = Math.max(node.to, node.from + 1)
    const first = node.children[0]
    node.pagesFrom = node.from
    node.pagesTo = first ? Math.max(node.from, first.topic.top ? first.from : first.from + 1) : node.to
    for (const c of node.children) {
      c.to = Math.max(c.to, c.from + 1)
      c.pagesFrom = c.from
      c.pagesTo = c.to
    }
  }
  return nodes
}

// Change a topic between main and subtopic: returns the fields to save on its page
export function levelChange(page, topic, level) {
  if (topic.headingId) {
    return { headings: (page.headings || []).map((h) => (h.id === topic.headingId ? { ...h, level: level === 'main' ? 'chapter' : 'heading' } : h)) }
  }
  return { chapterLevel: level === 'main' ? 'main' : '' }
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
