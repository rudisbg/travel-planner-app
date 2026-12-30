import { createContext, useContext } from 'react'
import type { Actions, Bridge } from '../../shared/api'
import { today } from '../../shared/dates'
import type { Exchange } from '../../shared/money'
import type { Item, ItemFields, Photo, Snapshot, Stop, Trip, UpdateState } from '../../shared/types'

declare global {
  interface Window { planner: Bridge }
}

/** The recap and memories are only there for a trip that is over. */
export type Tab = 'overview' | 'calendar' | 'stays' | 'transport' | 'map' | 'recap' | 'memories'
/** Where a trip opens: with its recap once it is over. */
export const firstTab = (trip: Trip): Tab => (trip.endDate < today() ? 'recap' : 'overview')
export type Place = { at: 'trips' } | { at: 'settings'; /** The page of a trip that it was opened from. */ from?: Extract<Place, { at: 'trip' }> } | { at: 'trip'; id: string; tab: Tab; itemId?: string; part?: string; /** A plan that gets its place on the map with the next click. */ pin?: string }
export interface Toast { text: string; bad?: boolean; undo?: () => void }

export interface AppContext {
  data: Snapshot
  update: UpdateState
  /** Runs an action. A failure is shown to the person and gives undefined. */
  act<K extends keyof Actions>(name: K, ...args: Parameters<Actions[K]>): Promise<{ value: Awaited<ReturnType<Actions[K]>> } | undefined>
  go(place: Place): void
  say(toast: Toast): void
  /** A new item can start with some fields filled in, and tells its id once it is saved. */
  editItem(trip: Trip, item: Item | null, start?: Partial<ItemFields>, onAdded?: (id: string) => void): void
  /** With a stop the stay is an option to compare there. */
  editStay(trip: Trip, stay: Item | null, stop: Stop | null): void
  editTrip(trip: Trip | null): void
  removeItem(item: Item): void
}

export const Context = createContext<AppContext | null>(null)
export const useApp = (): AppContext => useContext(Context)!
/** The currency prices are shown in, with the rates to get there. */
export const useExchange = (): Exchange => {
  const { currency, rates } = useApp().data.settings
  return { currency, rates }
}

export const PRESET_COVERS: [name: string, label: string][] = [
  ['hills', 'Path through green hills'], ['fjord', 'Mountains mirrored in a fjord'], ['lake', 'Green mountain lake'],
  ['larches', 'Golden larches'], ['fuji', 'Mount Fuji at dusk'], ['canyon', 'Red canyon walls'],
  ['edinburgh', 'Stone houses by a river'], ['poppies', 'Poppies below hills']
]
export const coverUrl = (cover: string): string =>
  cover.startsWith('file:') ? `cover://photos/${cover.slice(5)}` : `./covers/${cover.replace('preset:', '')}.jpg`
/** The address of a favourite photo from the memories of a trip. */
export const photoUrl = (photo: Photo): string => (photo.startsWith('file:') ? `cover://memories/${photo.slice(5)}` : coverUrl(photo))
