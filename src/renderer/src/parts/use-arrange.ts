import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { addDays, longDay } from '../../../shared/dates'
import { canMove, entriesOn, placings, type Entry } from '../../../shared/plan'
import type { Item, Placing, Trip } from '../../../shared/types'
import { useApp } from '../app-context'

/** Where a box would land: in this day, before the box at this place in it, or at this hour where the day shows its hours. */
interface Spot { day: string; at: number; near?: string }
const MINUTES = 24 * 60
const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
/** An hour with decimals as a time, to the nearest quarter and within the day. */
export const quarter = (hour: number): string => clock(Math.max(0, Math.min(MINUTES - 15, Math.round(hour * 4) * 15)))
const later = (time: string, minutes: number): string => { const [h, m] = time.split(':').map(Number); return clock(Math.max(0, Math.min(MINUTES - 15, h! * 60 + m! + minutes))) }

/** Lets people drag things without a time to another spot in their day or to another day. Alt and an arrow key do the same. */
export function useArrange(trip: Trip, items: Item[], onDay: (day: string) => Entry[]) {
  const { act, say } = useApp()
  const [held, setHeld] = useState<Item | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const inside = (day: string): boolean => day >= trip.startDate && day <= trip.endDate
  /** The boxes of a day without the one that moves. */
  const others = (day: string, item: Item): Entry[] => onDay(day).filter((e) => e.item.id !== item.id)

  /** How far below its top edge the box was taken, because it lands where its top is. */
  const grip = useRef(0)

  const move = async (item: Item, { day, at, near }: Spot): Promise<void> => {
    if (near !== undefined) {
      if (item.startDate !== day || item.near !== near) await save(item, day, placings(items, item, day, null, near))
      return
    }
    const list = others(day, item)
    if (item.startDate === day && onDay(day).findIndex((e) => e.item.id === item.id) === at) return
    // On top of the day it still comes after what isn't shown there, such as the flight that morning.
    const all = entriesOn(items, day).filter((e) => e.item.id !== item.id)
    const behind = at > 0 ? list[at - 1]!.item.id : list.length ? all[all.findIndex((e) => e.item.id === list[0]!.item.id) - 1]?.item.id ?? '' : null
    await save(item, day, placings(items, item, day, behind))
  }
  const save = async (item: Item, day: string, changes: Placing[]): Promise<void> => {
    const before = changes.map(({ id }) => items.find((i) => i.id === id)!).map(({ id, startDate, endDate, behind, near }) => ({ id, startDate, endDate, behind, near }))
    if (await act('placeItems', changes)) say({ text: item.startDate === day ? `${item.title} moved.` : `${item.title} is on ${longDay(day)} now.`, undo: () => void act('placeItems', before) })
  }

  /** For the box of an item. One with a time stays where its time puts it. "shown" is the hour it stands at, where days show their hours. */
  const box = (item: Item, movable: boolean, shown?: string) => (!movable ? {} : {
    draggable: true, 'data-held': held?.id === item.id || undefined, 'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight',
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.title); grip.current = shown ? e.clientY - e.currentTarget.getBoundingClientRect().top : 12; setHeld(item) },
    onDragEnd: () => { setHeld(null); setSpot(null) },
    onKeyDown: (e: KeyboardEvent) => {
      if (!e.altKey || !e.key.startsWith('Arrow') || !item.startDate) return
      e.preventDefault()
      const day = addDays(item.startDate, e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0)
      if (!inside(day)) return
      if (shown) return void move(item, { day, at: 0, near: day !== item.startDate ? shown : later(shown, e.key === 'ArrowUp' ? -30 : 30) })
      const at = day !== item.startDate ? others(day, item).length : onDay(day).findIndex((x) => x.item.id === item.id) + (e.key === 'ArrowUp' ? -1 : 1)
      if (at >= 0 && at <= others(day, item).length) void move(item, { day, at })
    }
  })

  /**
   * For a day that boxes can be dropped on. Its boxes carry data-box, and the one that moves doesn't count. A day that
   * shows its hours says which one is this far down in it.
   */
  const target = (day: string, hourAt?: (down: number) => string) => (!held || !inside(day) ? {} : {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      e.preventDefault()
      if (hourAt) {
        const near = hourAt(e.clientY - grip.current - e.currentTarget.getBoundingClientRect().top)
        if (spot?.day !== day || spot.near !== near) setSpot({ day, at: 0, near })
        return
      }
      const boxes = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-box]')].filter((b) => b.dataset.box !== held.id)
      const at = boxes.filter((b) => { const { top, height } = b.getBoundingClientRect(); return e.clientY > top + height / 2 }).length
      if (spot?.day !== day || spot.at !== at) setSpot({ day, at })
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSpot(null) },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (spot) void move(held, spot); setHeld(null); setSpot(null) }
  })

  /** Whether the line that shows where it lands goes before this box, or after the last one. */
  const landing = (day: string, item: Item | null): boolean => {
    if (!held || spot?.day !== day || item?.id === held.id) return false
    const list = others(day, held)
    return item ? list[spot.at]?.item.id === item.id : spot.at === list.length
  }
  /** The hour it would land at in this day. */
  const hour = (day: string): string | null => (held && spot?.day === day && spot.near) || null
  return { hour, box: (e: Entry, shown?: string) => box(e.item, canMove(e), shown), loose: (i: Item) => box(i, !i.startDate && i.kind !== 'stay'), target, landing }
}
