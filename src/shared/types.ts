export const KINDS = [
  'flight', 'train', 'bus', 'ferry', 'car', 'drive', 'stay',
  'activity', 'concert', 'hike', 'food', 'other'
] as const
export type Kind = (typeof KINDS)[number]

export const KIND_LABEL: Record<Kind, string> = {
  flight: 'Flight', train: 'Train', bus: 'Bus', ferry: 'Ferry', car: 'Car rental', drive: 'Drive',
  stay: 'Stay', activity: 'Activity', concert: 'Concert', hike: 'Hike', food: 'Food', other: 'Other'
}

/** Kinds that go from one place to another and can land in another time zone. */
export const TRAVEL_KINDS: readonly Kind[] = ['flight', 'train', 'bus', 'ferry', 'drive']

/** What the entered price covers. The rest is always calculated from it. */
export const BASES = ['total', 'person', 'night', 'day'] as const
export type Basis = (typeof BASES)[number]

export type Source = 'you' | 'ai'

interface Stamped {
  id: string
  source: Source
  /** The AI file that added this record, when there is one. */
  batchId: string | null
  createdAt: string
  updatedAt: string
}

/** Fields of a trip that can be edited. Dates are YYYY-MM-DD. */
export interface TripFields {
  name: string
  startDate: string
  endDate: string
  destinations: string
  people: number
  timeZone: string
  notes: string
}

export interface Trip extends TripFields, Stamped {
  /** 'preset:<name>' for a built-in photo, 'file:<name>' for one of the person's own. */
  cover: string
}

/** Fields of an item that can be edited. Times are HH:MM, local to their time zone. */
export interface ItemFields {
  kind: Kind
  title: string
  booked: boolean
  /** Null means the item is not on a day yet. */
  startDate: string | null
  startTime: string | null
  endDate: string | null
  endTime: string | null
  /** Null means the trip's time zone. */
  startZone: string | null
  endZone: string | null
  place: string
  endPlace: string
  info: string
  reference: string
  link: string
  price: number | null
  basis: Basis
  /** Number of people sharing this cost. Null means everyone on the trip. */
  people: number | null
  /** Number of cars. 1 for everything else. */
  count: number
  /** Shown next to the cost, never added to it. */
  deposit: number | null
}

export interface Ticket {
  id: string
  itemId: string
  name: string
}

export interface Item extends ItemFields, Stamped {
  tripId: string
  tickets: Ticket[]
}

/** One file that an AI chat put in the inbox. */
export interface Batch {
  id: string
  file: string
  createdAt: string
  added: number
  undone: boolean
}

/** A change or removal an AI chat asked for. It waits until the person decides. */
export interface Proposal {
  id: string
  batchId: string
  createdAt: string
  action: 'change' | 'remove'
  target: 'trip' | 'item'
  targetId: string
  set: Record<string, unknown>
}

export interface Settings {
  time24: boolean
  textSize: 100 | 115 | 130
  strongContrast: boolean
  aiFolder: string | null
  aiShareReferences: boolean
  backupFolder: string | null
  lastBackup: string | null
}

/** Everything the screens need. It is small, so it is sent whole after each change. */
export interface Snapshot {
  trips: Trip[]
  items: Item[]
  batches: Batch[]
  proposals: Proposal[]
  settings: Settings
}

/** Where the app is with a newer version of itself. "off" is for a copy that was not installed. */
export type UpdateState =
  | { step: 'off' | 'checking' | 'current' | 'failed' }
  | { step: 'downloading' | 'ready'; version: string }

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string }
