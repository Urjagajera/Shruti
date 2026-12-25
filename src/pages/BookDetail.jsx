import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Play, Palette, Trash2, Camera, Type, Pencil, ArrowUp, ArrowDown, Heading, FileText, Bookmark, RotateCcw, CheckCheck, ScanText } from 'lucide-react'
import { db, listPages, listMarks, updateBook, setBookCover, deleteBook, addPage, updatePage, setPageText, deletePage, movePage } from '../db'
import BookForm from '../components/BookForm'
import Modal from '../components/Modal'
import Menu from '../components/Menu'
import CheckText from '../components/CheckText'
import AddPages from '../components/AddPages'
import { chapterCountOf, levelChange } from '../lib/headings'
import BookOutline from '../components/BookOutline'
import PageEditor from '../components/PageEditor'
import MarksList from '../components/MarksList'
import Cover from '../components/Cover'
import CategoryTag from '../components/CategoryTag'
import { usePageImage } from '../lib/hooks'
import { useAllProgress, restartBook } from '../lib/progress'

export default function BookDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const book = useLiveQuery(() => db.books.get(id), [id])
  const pages = useLiveQuery(() => listPages(id), [id])
  const marks = useLiveQuery(() => listMarks(id), [id])
  const allProgress = useAllProgress()
  const [tab, setTab] = useState('pages')
  const [modal, setModal] = useState(null) // 'look' | 'add' | 'new-text' | {edit} | {chapter}
  const [checking, setChecking] = useState(false) // pages are being checked, or differences wait for an answer
  const [chapterDraft, setChapterDraft] = useState('')
  const [levelDraft, setLevelDraft] = useState('sub')

  if (book === undefined || pages === undefined || marks === undefined) return null
  if (!book || book.deleted) {
    return (
      <main className="page">
        <p>This book was not found.</p>
        <Link to="/library">Back to library</Link>
      </main>
    )
  }

  const saved = allProgress[id] || { page: 0, at: 0 }
  const lastPos = Math.min(saved.page, Math.max(0, pages.length - 1))
  const finished = Boolean(saved.finished && pages.length)
  const progress = finished ? 1 : saved.at && pages.length ? lastPos / pages.length : 0
  const chapterCount = chapterCountOf(pages)
  const read = (i) => navigate(`/book/${id}/read?page=${i}`)
  const openTopic = (p) => {
    setChapterDraft(p.chapterTitle || '')
    setLevelDraft(p.chapterLevel === 'main' ? 'main' : 'sub')
    setModal({ chapter: p })
  }
  const pageRow = (p, i, showTopic) => (
    <PageRow
      key={p.id}
      page={p}
      index={i}
      showTopic={showTopic}
      here={Boolean(saved.at) && i === lastPos}
      isFirst={i === 0}
      isLast={i === pages.length - 1}
      onRead={() => read(i)}
      onEdit={() => setModal({ edit: p })}
      onChapter={() => openTopic(p)}
      onUp={() => movePage(id, p.id, -1)}
      onDown={() => movePage(id, p.id, 1)}
      onDelete={() => confirm(`Delete page ${i + 1}? This cannot be undone.`) && deletePage(p.id)}
    />
  )

  return (
    <main className="page">
      <Link to="/library" className="back-link">
        <ArrowLeft size={18} /> Library
      </Link>

      <section className="book-hero">
        <Cover book={book} size="lg" />
        <div className="book-hero-info">
          <h1>{book.title}</h1>
          {book.author && <p className="muted">by {book.author}</p>}
          <div className="chips">
            {book.category ? (
              <CategoryTag name={book.category} link />
            ) : (
              <button className="chip add-cat" onClick={() => setModal('look')}>
                + Add a category
              </button>
            )}
            {finished && (
              <span className="chip done-chip">
                <CheckCheck size={14} /> Finished
              </span>
            )}
            <span className="chip">
              <FileText size={14} /> {pages.length} {pages.length === 1 ? 'page' : 'pages'}
            </span>
            {chapterCount > 0 && (
              <span className="chip">
                <Heading size={14} /> {chapterCount} {chapterCount === 1 ? 'topic' : 'topics'}
              </span>
            )}
            {marks.length > 0 && (
              <span className="chip">
                <Bookmark size={14} /> {marks.length} saved
              </span>
            )}
          </div>
          {pages.length > 0 && (
            <div className="hero-progress">
              <div className="progress-line">
                <span style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <span className="muted small">{Math.round(progress * 100)}% read</span>
            </div>
          )}
          <div className="row wrap">
            {finished ? (
              <button
                className="btn primary lg"
                onClick={() => {
                  restartBook(id)
                  read(0)
                }}
              >
                <RotateCcw size={18} /> Read again
              </button>
            ) : (
              <button className="btn primary lg" disabled={!pages.length} onClick={() => read(lastPos)}>
                <Play size={18} fill="currentColor" /> {lastPos > 0 ? `Continue from page ${lastPos + 1}` : 'Read & listen'}
              </button>
            )}
            <button className="btn" onClick={() => setModal('look')}>
              <Palette size={18} /> Edit cover & style
            </button>
            <button
              className="btn ghost danger"
              onClick={async () => {
                if (confirm(`Delete "${book.title}" and all its pages?`)) {
                  await deleteBook(id)
                  navigate('/library')
                }
              }}
            >
              <Trash2 size={18} /> Delete
            </button>
          </div>
        </div>
      </section>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'pages'} className={'tab' + (tab === 'pages' ? ' active' : '')} onClick={() => setTab('pages')}>
          Pages
        </button>
        <button role="tab" aria-selected={tab === 'notes'} className={'tab' + (tab === 'notes' ? ' active' : '')} onClick={() => setTab('notes')}>
          Bookmarks & notes {marks.length > 0 && <span className="count">{marks.length}</span>}
        </button>
      </div>

      {tab === 'pages' && (
        <section className="card">
          <div className="row wrap pages-bar">
            <button className="btn primary" onClick={() => setModal('add')}>
              <Camera size={18} /> Add photos or PDF
            </button>
            <button className="btn" onClick={() => setModal('new-text')}>
              <Type size={18} /> Type a page
            </button>
            {pages.some((p) => p.imageBlob) && (
              <button className="btn" onClick={() => setModal('check')}>
                <ScanText size={18} /> Check text
              </button>
            )}
          </div>
          {pages.length > 1 && chapterCount === 0 && (
            <p className="muted small">To fold these pages into chapters, open the ⋯ menu on the page where a chapter begins and choose Start a topic here.</p>
          )}
          {pages.length === 0 && (
            <div className="empty-note">
              <p>No pages yet. Add photos of the book's pages to begin.</p>
            </div>
          )}
          {chapterCount > 0 ? (
            <BookOutline
              bookId={id}
              pages={pages}
              currentPage={lastPos}
              onRead={read}
              renderPage={(i) => pageRow(pages[i], i, false)}
              onLevel={(topic, level) => {
                const page = pages.find((p) => p.id === topic.pageId)
                if (page) updatePage(page.id, levelChange(page, topic, level))
              }}
              onRename={(topic) => {
                const page = pages.find((p) => p.id === topic.pageId)
                if (page) openTopic(page)
              }}
            />
          ) : (
            <ol className="page-list">{pages.map((p, i) => pageRow(p, i, true))}</ol>
          )}
        </section>
      )}

      {tab === 'notes' && (
        <section className="card">
          <MarksList marks={marks} pages={pages} onOpen={(i) => read(i)} />
        </section>
      )}

      {modal === 'look' && (
        <Modal title="Edit book" onClose={() => setModal(null)} wide>
          <BookForm
            initial={book}
            onCancel={() => setModal(null)}
            onSubmit={async ({ coverBlob, coverChanged, ...fields }) => {
              await updateBook(id, fields)
              if (coverChanged) await setBookCover(id, coverBlob)
              setModal(null)
            }}
          />
        </Modal>
      )}
      {modal === 'add' && (
        <Modal title="Add pages from photos or a PDF" onClose={() => setModal(null)} wide>
          <AddPages bookId={id} onDone={() => setModal(null)} />
        </Modal>
      )}
      {modal === 'check' && (
        <Modal title="Check text against the photos" onClose={() => (!checking || confirm('Close this check? Differences you have not answered are left as they are.')) && setModal(null)} wide>
          <CheckText pages={pages} onBusy={setChecking} />
        </Modal>
      )}
      {modal === 'new-text' && (
        <Modal title="Type a page" onClose={() => setModal(null)} wide>
          <PageEditor
            onCancel={() => setModal(null)}
            onSave={async (text) => {
              if (text) await addPage(id, { text })
              setModal(null)
            }}
          />
        </Modal>
      )}
      {modal?.edit && (
        <Modal title="Edit page text" onClose={() => setModal(null)} wide>
          <PageEditor
            page={modal.edit}
            onCancel={() => setModal(null)}
            onSave={async (text) => {
              await setPageText(modal.edit.id, text)
              setModal(null)
            }}
          />
        </Modal>
      )}
      {modal?.chapter && (
        <Modal title="Topic" onClose={() => setModal(null)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              await updatePage(modal.chapter.id, { chapterTitle: chapterDraft.trim(), chapterLevel: levelDraft === 'main' ? 'main' : '' })
              setModal(null)
            }}
          >
            <label className="field">
              <span>Topic that starts on this page</span>
              <input value={chapterDraft} onChange={(e) => setChapterDraft(e.target.value)} placeholder="e.g. Chapter 1: The Journey" autoFocus />
              <small className="muted">Leave empty if no topic starts here.</small>
            </label>
            <div className="field">
              <span>Kind</span>
              <div className="seg" role="radiogroup" aria-label="Kind of topic">
                <button type="button" role="radio" aria-checked={levelDraft === 'sub'} className={'seg-btn' + (levelDraft === 'sub' ? ' active' : '')} onClick={() => setLevelDraft('sub')}>
                  Subtopic
                </button>
                <button type="button" role="radio" aria-checked={levelDraft === 'main'} className={'seg-btn' + (levelDraft === 'main' ? ' active' : '')} onClick={() => setLevelDraft('main')}>
                  Main topic
                </button>
              </div>
              <small className="muted">A main topic (like “Part 1”) holds the subtopics that follow it (like its chapters).</small>
            </div>
            <div className="row end">
              {modal.chapter.chapterTitle && (
                <button
                  type="button"
                  className="btn ghost danger"
                  onClick={async () => {
                    await updatePage(modal.chapter.id, { chapterTitle: '', chapterLevel: '' })
                    setModal(null)
                  }}
                >
                  Remove topic
                </button>
              )}
              <button className="btn primary">Save</button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  )
}

function PageRow({ page, index, showTopic = true, here, isFirst, isLast, onRead, onEdit, onChapter, onUp, onDown, onDelete }) {
  const img = usePageImage(page)
  const preview = page.text ? page.text.slice(0, 160) + (page.text.length > 160 ? '…' : '') : 'No text yet. Use Edit to type it.'
  return (
    <>
      {showTopic && page.chapterTitle && (
        <li className="chapter-row">
          <Heading size={16} /> {page.chapterTitle}
        </li>
      )}
      <li className={'page-row' + (here ? ' here' : '')}>
        <button className="page-thumb" onClick={onRead} aria-label={`Read page ${index + 1}`}>
          {img ? <img src={img} alt="" /> : <span>{index + 1}</span>}
        </button>
        <div className="page-info" onClick={onRead}>
          <strong>
            Page {index + 1}
            {here && <span className="here-tag">You are here</span>}
          </strong>
          <p className={page.text ? 'small' : 'small muted'}>{preview}</p>
        </div>
        <div className="page-actions">
          <button className="icon-btn sm" onClick={onEdit} title="Edit text" aria-label="Edit text">
            <Pencil size={17} />
          </button>
          <Menu
            label={`More for page ${index + 1}`}
            items={[
              { label: page.chapterTitle ? 'Edit the topic here' : 'Start a topic here', icon: Heading, onClick: onChapter },
              { label: 'Move up', icon: ArrowUp, onClick: onUp, disabled: isFirst },
              { label: 'Move down', icon: ArrowDown, onClick: onDown, disabled: isLast },
              { label: 'Delete page', icon: Trash2, onClick: onDelete, danger: true },
            ]}
          />
        </div>
      </li>
    </>
  )
}
