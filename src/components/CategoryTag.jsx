import { Link } from 'react-router-dom'
import { categoryColor } from '../lib/categories'

// A small coloured label for a book's category. With `link`, it opens the
// library filtered to that category.
export default function CategoryTag({ name, link = false }) {
  if (!name) return null
  const style = { '--cat': categoryColor(name) }
  if (link) {
    return (
      <Link to={`/library?category=${encodeURIComponent(name)}`} className="cat-tag" style={style} title={`All ${name} books`}>
        <span className="cat-dot" /> {name}
      </Link>
    )
  }
  return (
    <span className="cat-tag" style={style}>
      <span className="cat-dot" /> {name}
    </span>
  )
}
