import libheif from 'libheif-js/libheif-wasm/libheif-bundle.mjs'

/** "Display P3" as a colour profile spells it, with a zero before each letter. iPhones take photos in these colours. */
const P3 = [...'Display P3'].flatMap((c) => [0, c.charCodeAt(0)])
const holds = (file: Uint8Array, words: number[]): boolean => {
  for (let i = file.indexOf(words[1]!); i > 0; i = file.indexOf(words[1]!, i + 1)) if (words.every((b, n) => file[i - 1 + n] === b)) return true
  return false
}

// Opening one takes a second or so, and the app stays quick because that happens here.
onmessage = async ({ data: file }: MessageEvent<Uint8Array>) => {
  try {
    const heif = libheif()
    const images = new heif.HeifDecoder().decode(file)
    const image = images.find((i) => i.is_primary()) ?? images[0]
    if (!image) throw new Error('There is no photo in it.')
    const width = image.get_width(), height = image.get_height()
    // It comes out the right way up.
    const pixels = new ImageData(width, height, { colorSpace: holds(file.subarray(0, 200_000), P3) ? 'display-p3' : 'srgb' })
    await new Promise<void>((done, fail) => image.display(pixels, (shown) => (shown ? done() : fail(new Error('It could not be read.')))))
    const bitmap = await createImageBitmap(pixels)
    postMessage({ bitmap }, { transfer: [bitmap] })
  } catch (error) {
    postMessage({ error: String(error) })
  }
}
