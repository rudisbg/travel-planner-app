/** Puts the things of a day on a scale of hours. Whatever has no time stands between the ones that have one, in its order. */

/** Something in a day, in the order it is shown. */
export interface Timed {
  /** Null when it has no time. */
  start: string | null
  /** Empty when it goes on after midnight. */
  end: string | null
  /** For something without a time: about when it happens, when that is known. */
  about?: string | null
}
/** In hours from the top. */
export interface Block { top: number; height: number }

const hours = (time: string): number => { const [h, m] = time.split(':').map(Number); return h! + m! / 60 }

/** The hours to draw. It is the day from 7 to 22, and more when something is earlier or later. */
export function spanOf(all: Timed[]): { from: number; to: number } {
  const starts = all.flatMap((t) => (t.start ? [hours(t.start)] : [])), ends = all.flatMap((t) => (t.start ? [t.end === '' ? 24 : t.end ? hours(t.end) : hours(t.start) + 1] : []))
  return { from: Math.floor(Math.min(7, ...starts)), to: Math.min(24, Math.ceil(Math.max(22, ...ends))) }
}

/** The smallest height of a thing with a time, and the height of one without, both in hours. */
export function blocksOf(list: Timed[], from: number, to: number, least: number, small: number): Block[] {
  const out: Block[] = []
  const at = (time: string): number => hours(time) - from
  // Where the thing before ends, and how early the next one can begin when there is little room.
  let after = 0, free = 0
  for (let i = 0; i < list.length;) {
    const { start, end } = list[i]!
    if (start) {
      const top = Math.max(at(start), free)
      const until = end === '' ? to - from : end ? at(end) : 0
      const height = Math.max(least, until - top)
      out.push({ top, height })
      free = top + least
      after = top + height
      i++
      continue
    }
    let next = i
    while (next < list.length && !list[next]!.start) next++
    const room = (next - i) * small
    const limit = next < list.length ? at(list[next]!.start!) : Infinity
    let top = Math.max(free, Math.min(Math.max(after, list[i]!.about ? at(list[i]!.about!) : 0), limit - room))
    for (; i < next; i++) {
      // Later ones may wait for their usual hour as long as everything still fits.
      const about = list[i]!.about
      if (about) top = Math.max(top, Math.min(at(about), limit - (next - i) * small))
      out.push({ top, height: small })
      top += small
    }
    free = after = top
  }
  // A long one makes room for what happens in the meantime.
  return out.map((b, i) => ({ top: b.top, height: out[i + 1] ? Math.min(b.height, Math.max(Math.min(least, small), out[i + 1]!.top - b.top)) : b.height }))
}
