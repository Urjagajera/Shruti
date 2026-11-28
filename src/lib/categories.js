import { useLiveQuery } from 'dexie-react-hooks'
import { listBooks } from '../db'

// Every book sits in one category. These are offered by default;
// readers can also type their own, which then appear alongside these.
export const PRESET_CATEGORIES = [
  { name: 'Fiction', color: '#6366f1' },
  { name: 'Classics', color: '#b45309' },
  { name: 'Romance', color: '#db2777' },
  { name: 'Mystery', color: '#475569' },
  { name: 'Fantasy', color: '#7c3aed' },
  { name: 'Adventure', color: '#0d9488' },
  { name: 'Children', color: '#f59e0b' },
  { name: 'Poetry', color: '#e11d48' },
  { name: 'History', color: '#92400e' },
  { name: 'Biography', color: '#0369a1' },
  { name: 'Science', color: '#16a34a' },
  { name: 'Self-help', color: '#ea580c' },
  { name: 'Study', color: '#2563eb' },
  { name: 'Religion', color: '#a16207' },
]

export const UNCATEGORISED = 'Uncategorised'

// Preset colour, or a steady colour worked out from the name for custom categories
export function categoryColor(name) {
  const preset = PRESET_CATEGORIES.find((c) => c.name.toLowerCase() === (name || '').toLowerCase())
  if (preset) return preset.color
  if (!name) return '#9ca3af'
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return `hsl(${h} 55% 45%)`
}

// Tidy what the reader typed: trim, single spaces, capital first letter
export function cleanCategory(name) {
  const t = (name || '').trim().replace(/\s+/g, ' ')
  if (!t) return ''
  const preset = PRESET_CATEGORIES.find((c) => c.name.toLowerCase() === t.toLowerCase())
  return preset ? preset.name : t.charAt(0).toUpperCase() + t.slice(1)
}

// Presets plus any custom categories already used by books
export function useCategoryNames() {
  const custom = useLiveQuery(async () => {
    const used = new Set((await listBooks()).map((b) => b.category).filter(Boolean))
    PRESET_CATEGORIES.forEach((c) => used.delete(c.name))
    return [...used].sort((a, b) => a.localeCompare(b))
  }, [])
  return [...PRESET_CATEGORIES.map((c) => c.name), ...(custom || [])]
}
