import { useState } from 'react'
import { Plus, Check } from 'lucide-react'
import { useCategoryNames, categoryColor, cleanCategory } from '../lib/categories'

// Choose one category: tap a chip (tap again to clear) or add your own.
export default function CategoryPicker({ value, onChange }) {
  const names = useCategoryNames()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  // a custom category typed just now isn't on any book yet
  const all = value && !names.includes(value) ? [...names, value] : names

  function addDraft() {
    const name = cleanCategory(draft)
    if (name) onChange(name)
    setDraft('')
    setAdding(false)
  }

  return (
    <div className="category-picker" role="radiogroup" aria-label="Category">
      {all.map((name) => {
        const on = value === name
        return (
          <button
            type="button"
            key={name}
            role="radio"
            aria-checked={on}
            className={'cat-chip' + (on ? ' on' : '')}
            style={{ '--cat': categoryColor(name) }}
            onClick={() => onChange(on ? '' : name)}
          >
            {on ? <Check size={13} strokeWidth={3} /> : <span className="cat-dot" />}
            {name}
          </button>
        )
      })}
      {adding ? (
        <input
          className="cat-input"
          value={draft}
          autoFocus
          placeholder="New category"
          maxLength={30}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={addDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addDraft()
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              setDraft('')
              setAdding(false)
            }
          }}
        />
      ) : (
        <button type="button" className="cat-chip add" onClick={() => setAdding(true)}>
          <Plus size={13} /> New
        </button>
      )}
    </div>
  )
}
