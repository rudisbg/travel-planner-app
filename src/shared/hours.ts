/** Puts the things of a day on a scale of hours. Whatever has no time stands between the ones that have one, in its order. */

/** Something in a day, in the order it is shown. */
export interface Timed {
  /** Null when it has no time. */
  start: string | null
  /** Empty when it goes on after midnight. */
  end: string | null
  /** For something without a time: about when it happens, when that is known. */
  about?: string | null
  /** For something without a time: the hour somebody dragged it to, where it stays. */
  near?: string | null
  /** It could be anywhere in the day, so it doesn't have to stay behind the last thing. */
  free?: boolean
}
/** In hours from the top. */
export interface Block { top: number; height: number }

export const hoursOf = (time: string): number => { const [h, m] = time.split(':').map(Number); return h! + m! / 60 }

/** The hours to draw. It is the day from 7 to 22, and more when something is earlier or later. */
export function spanOf(all: Timed[]): { from: number; to: number } {
  const starts = all.flatMap((t) => (t.start ?? t.near ? [hoursOf((t.start ?? t.near)!)] : [])), ends = all.flatMap((t) => (t.start ? [t.end === '' ? 24 : t.end ? hoursOf(t.end) : hoursOf(t.start) + 1] : t.near ? [hoursOf(t.near) + 1] : []))
  return { from: Math.floor(Math.min(7, ...starts)), to: Math.min(24, Math.ceil(Math.max(22, ...ends))) }
}

/** The smallest height of a thing with a time, and the height of one without, both in hours. */
export function blocksOf(list: Timed[], from: number, to: number, least: number, small: number): Block[] {
  const out: Block[] = []
  const at = (time: string): number => hoursOf(time) - from
  const fixed = (t: Timed): string | null => t.start ?? t.near ?? null
  // Where the thing before ends, and how early the next one can begin when there is little room.
  let after = 0, free = 0
  for (let i = 0; i < list.length;) {
    const { start, end, near } = list[i]!
    if (!start && near) {
      // It moves up a little rather than push down something with a time.
      const next = list[i + 1]?.start
      const top = Math.max(free, Math.min(at(near), next ? at(next) - small : Infinity))
      out.push({ top, height: small })
      free = after = top + small
      i++
      continue
    }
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
    while (next < list.length && !fixed(list[next]!)) next++
    const room = (next - i) * small
    const limit = next < list.length ? at(fixed(list[next]!)!) : Infinity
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
  // What could be anywhere goes in the last gap of the day, before it makes the day longer.
  let first = list.length
  while (first > 0 && list[first - 1]!.free) first--
  const room = (list.length - first) * small
  if (room && out.at(-1)!.top + small > to - from) {
    for (let i = first; i >= 0; i--) {
      const end = i < first ? out[i]!.top : to - from, begin = i ? out[i - 1]!.top + out[i - 1]!.height : 0
      if (end - begin < room) continue
      for (let n = first; n < list.length; n++) out[n]!.top = end - room + (n - first) * small
      break
    }
  }
  // A long one makes room for what happens in the meantime.
  return out.map((b) => {
    const next = Math.min(...out.filter((o) => o !== b && o.top > b.top).map((o) => o.top))
    return { top: b.top, height: Number.isFinite(next) ? Math.min(b.height, Math.max(Math.min(least, small), next - b.top)) : b.height }
  })
}
