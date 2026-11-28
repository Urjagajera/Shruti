import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { createBook } from '../db'
import BookForm from './BookForm'
import Modal from './Modal'

export default function NewBookButton({ label = 'New book', className = 'btn primary' }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} aria-label={label || 'New book'} title={label ? undefined : 'New book'}>
        <Plus size={18} /> {label}
      </button>
      {open && (
        <Modal title="New book" onClose={() => setOpen(false)} wide>
          <BookForm
            submitLabel="Create book"
            onCancel={() => setOpen(false)}
            onSubmit={async (fields) => {
              const book = await createBook(fields)
              navigate(`/book/${book.id}`)
            }}
          />
        </Modal>
      )}
    </>
  )
}
