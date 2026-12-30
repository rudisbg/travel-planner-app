/** Finds a spot for each card near its place on the map, where the cards don't cover each other. All in pixels. */

interface Dot { x: number; y: number }
interface Size { w: number; h: number }
export interface Area { left: number; top: number; right: number; bottom: number }
export interface Placed { x: number; y: number; full: boolean }

const GAP = 16
const overlap = (a: Dot & Size, b: Dot & Size): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

function spotsAround({ x, y }: Dot, { w, h }: Size, area: Area): Dot[] {
  const out: Dot[] = []
  for (const gap of [GAP, 70]) {
    const across = [x - w / 2, x - 30, x - w + 30], down = [y - h / 2, y - 30, y - h + 30]
    out.push(...across.map((left) => ({ x: left, y: y - gap - h })), ...across.map((left) => ({ x: left, y: y + gap })), ...down.map((top) => ({ x: x + gap, y: top })), ...down.map((top) => ({ x: x - gap - w, y: top })))
  }
  return out.map((s) => ({ x: Math.max(area.left, Math.min(s.x, area.right - w)), y: Math.max(area.top, Math.min(s.y, area.bottom - h)) }))
}

/** What else is on the map, that cards should leave in sight. */
export interface Around {
  /** Dots that have no name of their own next to them, so nothing should lie on top of them. */
  bare?: Dot[]
  /** Points on the line of the route, each about as far from the next. */
  way?: Dot[]
  /** Boxes in a corner of the map, such as its scale. */
  boxes?: (Dot & Size)[]
}

function settle(dots: Dot[], sizes: Size[], area: Area, { bare = [], way = [], boxes: fixed = [] }: Around): (Dot & Size)[] {
  const around = dots.map((d, i) => spotsAround(d, sizes[i]!, area))
  const boxes: ((Dot & Size) | null)[] = dots.map(() => null)
  const cost = (i: number, box: Dot & Size): number => {
    let sum = 0
    boxes.forEach((b, j) => { if (b && j !== i) sum += overlap({ x: box.x - 5, y: box.y - 5, w: box.w + 10, h: box.h + 10 }, b) })
    for (const d of dots) sum += overlap(box, { x: d.x - 12, y: d.y - 12, w: 24, h: 24 }) * 4
    for (const d of bare) sum += overlap(box, { x: d.x - 12, y: d.y - 12, w: 24, h: 24 }) * 12
    for (const p of way) if (p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h) sum += 40
    for (const b of fixed) sum += overlap(box, b) * 3
    const d = dots[i]!
    const away = Math.hypot(d.x - Math.max(box.x, Math.min(d.x, box.x + box.w)), d.y - Math.max(box.y, Math.min(d.y, box.y + box.h)))
    return sum + away * 3
  }
  // Going round a few times lets the first ones make room for the later ones.
  for (let round = 0; round < 4; round++) {
    dots.forEach((_, i) => {
      const all = around[i]!.map((s, n) => ({ box: { ...s, ...sizes[i]! }, n }))
      boxes[i] = all.map((c) => ({ ...c, cost: cost(i, c.box) + c.n * 0.2 })).reduce((a, b) => (b.cost < a.cost ? b : a)).box
    })
  }
  return boxes as (Dot & Size)[]
}

/** When there is no room for all, the ones that are most in the way show only their name. The one that is kept always shows all. */
export function placeNotes(dots: Dot[], cards: (Size | null)[], names: Size[], area: Area, keep = -1, around: Around = {}): Placed[] {
  const marks = [...[...dots, ...(around.bare ?? [])].map((d) => ({ x: d.x - 9, y: d.y - 9, w: 18, h: 18 })), ...(around.boxes ?? [])]
  const full = cards.map((c) => c !== null)
  for (;;) {
    const boxes = settle(dots, cards.map((c, i) => (full[i] ? c! : names[i]!)), area, around)
    const crowded = boxes.map((a, i) => (full[i] && i !== keep ? boxes.reduce((sum, b, j) => sum + (i === j ? 0 : overlap(a, b)), 0) + marks.reduce((sum, m) => sum + overlap(a, m), 0) : 0))
    const worst = crowded.indexOf(Math.max(...crowded))
    if (!dots.length || crowded[worst]! < 80) return boxes.map((b, i) => ({ x: b.x, y: b.y, full: full[i]! }))
    full[worst] = false
  }
}
