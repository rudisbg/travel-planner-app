import { isHeic, takenAt, withTaken } from '../../../shared/exif'

/** What the file fields for photos take. Windows doesn't know every HEIC file as a photo, so its endings are named. */
export const PHOTOS = 'image/*,.heic,.heif'

/** Opens a HEIC photo from an iPhone, which the browser part of the app can't do itself. */
function openHeic(file: Uint8Array): Promise<ImageBitmap> {
  // Large photos take a lot of memory, and it is all given back when the thread ends.
  const thread = new Worker(new URL('./heic-worker.ts', import.meta.url), { type: 'module' })
  return new Promise<ImageBitmap>((done, fail) => {
    thread.onmessage = ({ data }: MessageEvent<{ bitmap?: ImageBitmap; error?: string }>) => (data.bitmap ? done(data.bitmap) : fail(new Error(data.error)))
    thread.onerror = (e) => fail(new Error(e.message))
    thread.postMessage(file)
  }).finally(() => thread.terminate())
}

/** Turns any photo into a JPEG of at most this many pixels wide or high, the right way up and with its date and place. The photo itself stays as it is. */
export async function shrink(photo: File, most = 1600): Promise<Uint8Array> {
  const file = new Uint8Array(await photo.arrayBuffer())
  const bitmap = isHeic(file) ? await openHeic(file) : await createImageBitmap(photo)
  const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  const pen = canvas.getContext('2d')!
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return withTaken(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer()), takenAt(file))
}
