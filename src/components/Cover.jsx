import { useCoverUrl } from '../lib/hooks'

// A book cover: the uploaded photo if there is one, otherwise a drawn cover
// with colour, spine, title and author.
export default function Cover({ book, size = 'md', progress, imageUrl }) {
  const stored = useCoverUrl(imageUrl ? null : book)
  const photo = imageUrl || stored

  return (
    <div className={`cover cover-${size}` + (photo ? ' has-photo' : '')} style={{ '--cover': book.coverColor }}>
      {photo ? (
        <img className="cover-photo" src={photo} alt={`Cover of ${book.title}`} draggable="false" />
      ) : (
        <div className="cover-body">
          <div className="cover-rule" />
          <span className="cover-title">{book.title || 'Untitled'}</span>
          {book.author && <span className="cover-author">{book.author}</span>}
        </div>
      )}
      <div className="cover-spine" />
      {progress != null && (
        <div className="cover-progress" aria-label={`${Math.round(progress * 100)}% read`}>
          <span style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
    </div>
  )
}
