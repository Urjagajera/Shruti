import { usePageImage, useCoverUrl } from '../lib/hooks'

// A realistic open book drawn in CSS, showing the book you are reading:
// left page = the current page's text (framed, with a drop capital);
// right page = the page photo, else the cover photo, else the next page's text.
export default function OpenBook({ book, page, nextPage, onClick }) {
  const pagePhoto = usePageImage(page)
  const coverPhoto = useCoverUrl(book)
  const picture = pagePhoto || coverPhoto
  const text = page?.text || 'This page has no text yet.'

  return (
    <button className="open-book" onClick={onClick} aria-label={`Continue reading ${book?.title || ''}`} style={{ '--book-cover': book?.coverColor || '#2f5d5d' }}>
      <span className="ob-shadow" aria-hidden="true" />
      <span className="ob-body">
        <span className="ob-cover" aria-hidden="true" />
        <span className="ob-page ob-left">
          <span className="ob-frame">
            {page?.chapterTitle && <span className="ob-chapter">{page.chapterTitle}</span>}
            <span className="ob-text">
              <span className="ob-dropcap">{text.charAt(0)}</span>
              {text.slice(1)}
            </span>
          </span>
        </span>
        <span className="ob-page ob-right">
          {picture ? (
            <span className="ob-picture">
              <img src={picture} alt="" />
            </span>
          ) : (
            <span className="ob-frame">
              <span className="ob-text">{nextPage?.text || ''}</span>
            </span>
          )}
        </span>
        <span className="ob-spine" aria-hidden="true" />
        <span className="ob-ribbon" aria-hidden="true" />
      </span>
    </button>
  )
}
