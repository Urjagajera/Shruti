import { useEffect, useState } from 'react'
import { fetchPageImage, fetchCoverImage } from '../cloud/sync'

// Object URL for a book's cover photo (null when the book uses a drawn cover).
export function useCoverUrl(book) {
  const [url, setUrl] = useState(null)
  const blob = book?.coverBlob
  const path = book?.coverPath
  useEffect(() => {
    let objectUrl = null
    let cancelled = false
    setUrl(null)
    const show = (b) => {
      if (cancelled || !b) return
      objectUrl = URL.createObjectURL(b)
      setUrl(objectUrl)
    }
    if (blob) show(blob)
    else if (path && navigator.onLine) fetchCoverImage(book).then(show)
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, path])
  return url
}

// Object URL for a page photo; downloads it from the cloud if only the cloud has it.
export function usePageImage(page) {
  const [url, setUrl] = useState(null)
  const blob = page?.imageBlob
  const path = page?.imagePath
  useEffect(() => {
    let objectUrl = null
    let cancelled = false
    setUrl(null)
    const show = (b) => {
      if (cancelled || !b) return
      objectUrl = URL.createObjectURL(b)
      setUrl(objectUrl)
    }
    if (blob) show(blob)
    else if (path && navigator.onLine) fetchPageImage(page).then(show)
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, path])
  return url
}

export function formatMinutes(seconds) {
  const m = Math.round(seconds / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}
