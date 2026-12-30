/** Keeps the date and place of a photo when the app makes a smaller copy of it, which would lose them otherwise. */

type Entry = { tag: number; type: number; count: number; data: Uint8Array }
const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 }
const TAKEN = [0x9003, 0x9004, 0x9011, 0x9012]
const EXIF = 0x8769, GPS = 0x8825, ORIENTATION = 0x0112

/** Where the details begin: "II" or "MM", 42, and the first list right behind it. */
function startOf(file: Uint8Array): number {
  const last = Math.min(file.length - 8, 40_000_000)
  for (let i = 0; i < last; i++) {
    const a = file[i]
    if (a === 0x4d && file[i + 1] === 0x4d && file[i + 2] === 0 && file[i + 3] === 42 && file[i + 4] === 0 && file[i + 5] === 0 && file[i + 6] === 0 && file[i + 7] === 8) return i
    if (a === 0x49 && file[i + 1] === 0x49 && file[i + 2] === 42 && file[i + 3] === 0 && file[i + 4] === 8 && file[i + 5] === 0 && file[i + 6] === 0 && file[i + 7] === 0) return i
  }
  return -1
}

/** Reads one list of details. The numbers in them come out with the first byte first. */
function listAt(tiff: DataView, at: number, little: boolean): Entry[] {
  const out: Entry[] = []
  const n = tiff.getUint16(at, little)
  for (let i = 0; i < n; i++) {
    const e = at + 2 + i * 12
    const tag = tiff.getUint16(e, little), type = tiff.getUint16(e + 2, little), count = tiff.getUint32(e + 4, little)
    const size = (SIZES[type] ?? 0) * count
    if (!size || size > 1000) continue
    const from = size > 4 ? tiff.getUint32(e + 8, little) : e + 8
    const data = new Uint8Array(size), view = new DataView(data.buffer)
    const unit = type === 3 ? 2 : type === 4 || type === 5 ? 4 : 1
    for (let b = 0; b < size; b += unit) {
      if (unit === 2) view.setUint16(b, tiff.getUint16(from + b, little))
      else if (unit === 4) view.setUint32(b, tiff.getUint32(from + b, little))
      else data[b] = tiff.getUint8(from + b)
    }
    out.push({ tag, type, count, data })
  }
  return out
}

/** The bytes of a list that stands at this place. What is longer than four bytes follows behind it. */
function writeList(entries: Entry[], at: number): Uint8Array {
  const head = 2 + entries.length * 12 + 4
  const out = new Uint8Array(head + entries.reduce((n, e) => n + (e.data.length > 4 ? e.data.length + (e.data.length % 2) : 0), 0)), view = new DataView(out.buffer)
  view.setUint16(0, entries.length)
  let free = head
  entries.forEach(({ tag, type, count, data }, i) => {
    const e = 2 + i * 12
    view.setUint16(e, tag); view.setUint16(e + 2, type); view.setUint32(e + 4, count)
    if (data.length <= 4) { out.set(data, e + 8); return }
    view.setUint32(e + 8, at + free)
    out.set(data, free)
    free += data.length + (data.length % 2)
  })
  return out
}
const long = (tag: number, n: number): Entry => { const data = new Uint8Array(4); new DataView(data.buffer).setUint32(0, n); return { tag, type: 4, count: 1, data } }

/** When and where a JPEG or HEIC photo was taken, as the part of a JPEG file that holds that. Null when it doesn't say. */
export function takenAt(file: Uint8Array): Uint8Array | null {
  let taken: Entry[] = [], place: Entry[] = []
  try {
    const start = startOf(file)
    if (start < 0) return null
    const tiff = new DataView(file.buffer, file.byteOffset + start, file.length - start), little = file[start] === 0x49
    for (const { tag, data } of listAt(tiff, 8, little)) {
      if (tag !== EXIF && tag !== GPS) continue
      const list = listAt(tiff, new DataView(data.buffer).getUint32(0), little)
      if (tag === GPS) place = list
      else taken = list.filter((e) => TAKEN.includes(e.tag))
    }
  } catch {
    // Damaged details are left out. The photo itself is fine.
    return null
  }
  if (!taken.length && !place.length) return null
  // The copy is the right way up already.
  const first: Entry[] = [{ tag: ORIENTATION, type: 3, count: 1, data: new Uint8Array([0, 1]) }]
  const lists = [[EXIF, taken], [GPS, place]] as const
  let at = 8 + 2 + (1 + lists.filter(([, l]) => l.length).length) * 12 + 4
  const rest: Uint8Array[] = []
  for (const [tag, list] of lists) {
    if (!list.length) continue
    first.push(long(tag, at))
    rest.push(writeList(list, at))
    at += rest.at(-1)!.length
  }
  const body = [new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8]), writeList(first, 8), ...rest]
  const size = body.reduce((n, b) => n + b.length, 0)
  const out = new Uint8Array(4 + 6 + size)
  out.set([0xff, 0xe1, (size + 8) >> 8, (size + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0])
  let to = 10
  for (const b of body) { out.set(b, to); to += b.length }
  return out
}

/** Puts that part into a JPEG, right behind its first two bytes. */
export function withTaken(jpeg: Uint8Array, taken: Uint8Array | null): Uint8Array {
  if (!taken) return jpeg
  const out = new Uint8Array(jpeg.length + taken.length)
  out.set(jpeg.subarray(0, 2))
  out.set(taken, 2)
  out.set(jpeg.subarray(2), 2 + taken.length)
  return out
}

/** Whether these are the first bytes of a HEIC photo. Its name doesn't say so for sure. */
export const isHeic = (file: Uint8Array): boolean =>
  /^ftyp(?:hei[cxms]|hev[cxms]|mif1|msf1)/.test(String.fromCharCode(...file.subarray(4, 12))) && !String.fromCharCode(...file.subarray(8, 40)).includes('avif')
