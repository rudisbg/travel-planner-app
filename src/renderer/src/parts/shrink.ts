/** Turns any photo into a JPEG of at most this many pixels wide or high, the right way up. */
export async function shrink(photo: File, most = 1600): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(photo)
  const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer())
}
