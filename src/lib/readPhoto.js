import { prepareForBasicReader } from './image'
import { recognize, recognizeExact, exactReaderReady, whyNotExact } from './ocr'

// The text of one page photo: the exact reader online, otherwise the in-browser one.
//   source, edit   the photo and its crop (used by the in-browser reader)
//   exactJpeg      the prepared page for the exact reader
// → { text, confidence, exact, why }  why: the reason the exact reader was not used
export async function readPhoto(source, edit, exactJpeg, onProgress = () => {}) {
  let why = ''
  if (await exactReaderReady()) {
    try {
      const { text } = await recognizeExact(exactJpeg, (label) => onProgress({ label, progress: 0.5 }))
      return { text, confidence: 100, exact: true, why }
    } catch (err) {
      console.warn('Exact reader failed, using the in-browser reader', err)
      why = whyNotExact(err)
    }
  }
  onProgress({ label: 'Flattening the page…', progress: 0 })
  return { ...(await recognize(await prepareForBasicReader(source, edit), onProgress)), exact: false, why }
}
