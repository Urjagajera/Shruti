import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, BookOpenText, ArrowRight, X } from 'lucide-react'
import { useBooks, SHELVES } from '../lib/library'
import { PRESET_CATEGORIES, UNCATEGORISED, categoryColor } from '../lib/categories'
import Cover from '../components/Cover'
import NewBookButton from '../components/NewBookButton'
import SampleBooksButton from '../components/SampleBooksButton'
import CategoryTag from '../components/CategoryTag'

const SORTS = {
  recent: { label: 'Recently read', fn: (a, b) => Math.max(b.lastOpened, b.updatedAt) - Math.max(a.lastOpened, a.updatedAt) },
  title: { label: 'Title A–Z', fn: (a, b) => a.title.localeCompare(b.title) },
  progress: { label: 'Progress', fn: (a, b) => b.progress - a.progress },
  added: { label: 'Newest', fn: (a, b) => b.createdAt - a.createdAt },
}

// Order inside each reading shelf
const SHELF_ORDER = {
  reading: (a, b) => b.lastOpened - a.lastOpened,
  next: (a, b) => b.createdAt - a.createdAt,
  finished: (a, b) => b.lastOpened - a.lastOpened,
}

const catOf = (b) => b.category || UNCATEGORISED
const presetRank = (name) => {
  const i = PRESET_CATEGORIES.findIndex((c) => c.name === name)
  return i < 0 ? 100 : i
}
// Categories that have books: presets first (in their usual order), then custom A–Z, Uncategorised last
function categoriesIn(books) {
  const names = [...new Set(books.map(catOf))]
  return names.sort((a, b) => (a === UNCATEGORISED) - (b === UNCATEGORISED) || presetRank(a) - presetRank(b) || a.localeCompare(b))
}

export default function Library() {
  const books = useBooks()
  const [params] = useSearchParams()
  const [view, setView] = useState(params.get('category') ? 'all' : 'shelves') // 'shelves' | 'categories' | 'all'
  const [shelfFilter, setShelfFilter] = useState('all')
  const [catFilter, setCatFilter] = useState(params.get('category') || 'all')
  const [query, setQuery] = useState(params.get('q') || '')
  const [sort, setSort] = useState('recent')

  // A search from the top bar arrives as ?q=, a category link as ?category=
  useEffect(() => {
    const q = params.get('q')
    if (q !== null) setQuery(q)
    const c = params.get('category')
    if (c) {
      setCatFilter(c)
      setShelfFilter('all')
      setView('all')
    }
  }, [params])

  if (!books) return null
  const q = query.trim().toLowerCase()
  const matching = books.filter((b) => !q || [b.title, b.author, b.category].some((s) => (s || '').toLowerCase().includes(q)))

  function openAll(shelf = 'all', category = 'all') {
    setShelfFilter(shelf)
    setCatFilter(category)
    setView('all')
  }

  const tabs = [
    ['shelves', 'Shelves'],
    ['categories', 'Categories'],
    ['all', 'All books'],
  ]

  return (
    <main className="page library-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            {books.length} {books.length === 1 ? 'book' : 'books'} · {categoriesIn(books).filter((c) => c !== UNCATEGORISED).length} categories
          </p>
          <h1>My library</h1>
        </div>
        <NewBookButton />
      </header>

      <section className="library-panel">
        <div className="library-bar">
          <div className="seg">
            {tabs.map(([id, label]) => (
              <button key={id} className={'seg-btn' + (view === id ? ' active' : '')} onClick={() => (id === 'all' ? openAll() : setView(id))}>
                {label}
              </button>
            ))}
          </div>
          <label className="search-box">
            <Search size={18} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, author or category" />
            {query && (
              <button className="icon-btn sm" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </label>
        </div>

        {books.length === 0 ? (
          <div className="hero-empty">
            <BookOpenText size={44} strokeWidth={1.5} />
            <h2>Your shelves are empty</h2>
            <p className="muted">Make a book from photos of its pages, or start with a few classics.</p>
            <div className="row wrap center-row">
              <NewBookButton label="Make a book" />
              <SampleBooksButton />
            </div>
          </div>
        ) : view === 'all' ? (
          <AllBooks
            books={matching}
            allBooks={books}
            query={query}
            shelfFilter={shelfFilter}
            setShelfFilter={setShelfFilter}
            catFilter={catFilter}
            setCatFilter={setCatFilter}
            sort={sort}
            setSort={setSort}
          />
        ) : (
          <div className="shelves">
            {q && matching.length === 0 && <p className="muted">No books match “{query}”.</p>}
            {view === 'shelves'
              ? SHELVES.map((s) => {
                  const list = matching.filter((b) => b.shelf === s.id).sort(SHELF_ORDER[s.id])
                  if (q && !list.length) return null
                  return <Shelf key={s.id} title={s.label} books={list} empty={s.empty} showProgress={s.id === 'reading'} onFull={() => openAll(s.id)} />
                })
              : categoriesIn(matching).map((name) => (
                  <Shelf
                    key={name}
                    title={name}
                    color={name === UNCATEGORISED ? null : categoryColor(name)}
                    books={matching.filter((b) => catOf(b) === name).sort(SORTS.title.fn)}
                    showProgress
                    onFull={() => openAll('all', name)}
                  />
                ))}
          </div>
        )}
      </section>
    </main>
  )
}

// One wooden shelf with books standing on it
function Shelf({ title, color, books, empty, showProgress, onFull }) {
  return (
    <div className="shelf">
      <div className="shelf-head">
        <h2>
          {color && <span className="cat-dot big" style={{ '--cat': color }} />}
          {title} <span className="shelf-count">{books.length}</span>
        </h2>
        {books.length > 0 && (
          <button className="link-btn shelf-link" onClick={onFull}>
            Full shelf <ArrowRight size={16} />
          </button>
        )}
      </div>
      <div className="shelf-books">
        {books.length ? (
          books.map((b) => (
            <Link key={b.id} to={`/book/${b.id}`} className="shelf-book" title={b.title}>
              <Cover book={b} size="shelf" />
              {showProgress && b.lastOpened > 0 && (
                <span className="shelf-progress" aria-label={`${Math.round(b.progress * 100)}% read`}>
                  <span style={{ width: `${Math.round(b.progress * 100)}%` }} />
                </span>
              )}
            </Link>
          ))
        ) : (
          <p className="shelf-empty muted small">{empty}</p>
        )}
      </div>
      <div className="shelf-plank" aria-hidden="true" />
    </div>
  )
}

function AllBooks({ books, allBooks, query, shelfFilter, setShelfFilter, catFilter, setCatFilter, sort, setSort }) {
  const shown = books
    .filter((b) => shelfFilter === 'all' || b.shelf === shelfFilter)
    .filter((b) => catFilter === 'all' || catOf(b) === catFilter)
    .sort(SORTS[sort].fn)
  const cats = categoriesIn(allBooks)

  return (
    <div className="stack">
      <div className="row between">
        <div className="chips filter-chips">
          {[{ id: 'all', label: 'All' }, ...SHELVES].map((s) => (
            <button key={s.id} className={'chip' + (shelfFilter === s.id ? ' active' : '')} onClick={() => setShelfFilter(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="row">
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="Filter by category">
            <option value="all">All categories</option>
            {cats.map((c) => (
              <option key={c} value={c}>
                {c} ({allBooks.filter((b) => catOf(b) === c).length})
              </option>
            ))}
          </select>
          <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort books">
            {Object.entries(SORTS).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {shown.length === 0 && <p className="muted">{query ? `No books match “${query}”.` : 'No books here yet.'}</p>}
      <div className="book-grid">
        {shown.map((b) => (
          <Link to={`/book/${b.id}`} key={b.id} className="book-tile">
            <Cover book={b} size="md" progress={b.pageCount && b.lastOpened ? b.progress : null} />
            <div className="book-tile-meta">
              <strong>{b.title}</strong>
              {b.author && <span className="muted small">{b.author}</span>}
              <span className="book-tile-foot">
                <CategoryTag name={b.category} />
                <span className="muted small">
                  {b.pageCount} {b.pageCount === 1 ? 'pg' : 'pgs'}
                  {b.lastOpened > 0 && ` · ${Math.round(b.progress * 100)}%`}
                </span>
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
