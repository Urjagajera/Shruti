import { useEffect, useState } from 'react'

// Object URL for a stored image (cover photo or page photo), revoked when it changes.
function useBlobUrl(blob) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!(blob instanceof Blob)) {
      setUrl(null)
      return
    }
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])
  return url
}

// A book's cover photo (null when the book uses a drawn cover)
export function useCoverUrl(book) {
  return useBlobUrl(book?.coverBlob)
}

// A page's original photo
export function usePageImage(page) {
  return useBlobUrl(page?.imageBlob)
}

export function formatMinutes(seconds) {
  const m = Math.round(seconds / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}
