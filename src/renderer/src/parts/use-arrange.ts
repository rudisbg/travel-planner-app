import { useState, type DragEvent, type KeyboardEvent } from 'react'
import { addDays, longDay } from '../../../shared/dates'
import { canMove, entriesOn, placings, type Entry } from '../../../shared/plan'
import type { Item, Trip } from '../../../shared/types'
import { useApp } from '../app-context'

/** Where a box would land: in this day, before the box at this place in it. */
interface Spot { day: string; at: number }

/** Lets people drag things without a time to another spot in their day or to another day. Alt and an arrow key do the same. */
export function useArrange(trip: Trip, items: Item[], onDay: (day: string) => Entry[]) {
  const { act, say } = useApp()
  const [held, setHeld] = useState<Item | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const inside = (day: string): boolean => day >= trip.startDate && day <= trip.endDate
  /** The boxes of a day without the one that moves. */
  const others = (day: string, item: Item): Entry[] => onDay(day).filter((e) => e.item.id !== item.id)

  const move = async (item: Item, { day, at }: Spot): Promise<void> => {
    const list = others(day, item)
    if (item.startDate === day && onDay(day).findIndex((e) => e.item.id === item.id) === at) return
    // On top of the day it still comes after what isn't shown there, such as the flight that morning.
    const all = entriesOn(items, day).filter((e) => e.item.id !== item.id)
    const behind = at > 0 ? list[at - 1]!.item.id : list.length ? all[all.findIndex((e) => e.item.id === list[0]!.item.id) - 1]?.item.id ?? '' : null
    const changes = placings(items, item, day, behind)
    const before = changes.map(({ id }) => items.find((i) => i.id === id)!).map(({ id, startDate, endDate, behind }) => ({ id, startDate, endDate, behind }))
    if (await act('placeItems', changes)) say({ text: item.startDate === day ? `${item.title} moved.` : `${item.title} is on ${longDay(day)} now.`, undo: () => void act('placeItems', before) })
  }

  /** For the box of an item. One with a time stays where its time puts it. */
  const box = (item: Item, movable: boolean) => (!movable ? {} : {
    draggable: true, 'data-held': held?.id === item.id || undefined, 'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight',
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.title); setHeld(item) },
    onDragEnd: () => { setHeld(null); setSpot(null) },
    onKeyDown: (e: KeyboardEvent) => {
      if (!e.altKey || !e.key.startsWith('Arrow') || !item.startDate) return
      e.preventDefault()
      const day = addDays(item.startDate, e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0)
      if (!inside(day)) return
      const at = day !== item.startDate ? others(day, item).length : onDay(day).findIndex((x) => x.item.id === item.id) + (e.key === 'ArrowUp' ? -1 : 1)
      if (at >= 0 && at <= others(day, item).length) void move(item, { day, at })
    }
  })

  /** For a day that boxes can be dropped on. Its boxes carry data-box, and the one that moves doesn't count. */
  const target = (day: string) => (!held || !inside(day) ? {} : {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      e.preventDefault()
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
  return { box: (e: Entry) => box(e.item, canMove(e)), loose: (i: Item) => box(i, !i.startDate && i.kind !== 'stay'), target, landing }
}
