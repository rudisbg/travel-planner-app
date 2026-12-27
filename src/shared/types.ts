import type { DateFormat } from './dates'
import type { Rates } from './money'
import type { SpotFields, SpotType } from './spots'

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

/**
 * What the entered price covers. Only a stay is shared by the group, so only a
 * stay has a choice. Everything else is always priced per person.
 */
export const BASES = ['total', 'person', 'night'] as const
export type Basis = (typeof BASES)[number]

export const LODGINGS = ['room', 'camp', 'hut'] as const
export type Lodging = (typeof LODGINGS)[number]
export const LODGING_LABEL: Record<Lodging, string> = { room: 'Apartment or hotel', camp: 'Campsite', hut: 'Mountain hut' }

export const PAYMENTS = ['', 'online', 'arrival', 'free'] as const
export type Payment = (typeof PAYMENTS)[number]
export const PAYMENT_LABEL: Record<Payment, string> = { '': 'Not noted', online: 'Online', arrival: 'Pay on arrival', free: 'Free' }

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
  /** The currency the price and deposit were entered in, such as EUR. They are only converted to show them. */
  currency: string
  basis: Basis
  /** Number of people sharing a stay. Null means everyone on the trip, and for anything that is not a stay. */
  people: number | null
  /** Shown next to the cost, never added to it. */
  deposit: number | null
  /** A stay's rating. For a campsite where the car goes, and for a hut how to get there. */
  rating: string
  /** How a stay is paid. */
  payment: Payment
}

export interface Ticket {
  id: string
  itemId: string
  name: string
}

export interface Item extends ItemFields, Stamped {
  tripId: string
  /** The stop this stay is an option for. Null for anything else, and for a stay without days. */
  stopId: string | null
  tickets: Ticket[]
}

/** Fields of a stop that can be edited. The end day is the day you leave. */
export interface StopFields {
  place: string
  startDate: string
  endDate: string
  lodging: Lodging
}

/** Some nights in one place. Its options are the stays that carry its id. */
export interface Stop extends StopFields {
  id: string
  planId: string
  /** The option that is chosen for now, or null while undecided. */
  pickedId: string | null
}

/** One way to spread the nights of a trip. A trip can have several to compare. */
export interface Plan {
  id: string
  tripId: string
  stops: Stop[]
  /** Leaves out stays that are booked in another plan, so every night is free to plan again. */
  fresh: boolean
}

/** Something to see, eat or do, saved on the map of a trip. */
export interface Spot extends SpotFields, Stamped {
  tripId: string
  /** What the calendar holds for it, when it was put on a day. */
  itemId: string | null
  /** The route of a hike. */
  trail: Trail | null
}

/** A route from a trail file. */
export interface Trail {
  /** Longitude and latitude. A break in the route starts a new line. */
  lines: [lon: number, lat: number][][]
  meters: number
  /** Meters going up. Null when the file has no heights. */
  climb: number | null
}

/** A place the search found. */
export interface FoundPlace {
  name: string
  /** The town and country it is in. */
  detail: string
  lat: number
  lon: number
  /** What it is, when the map says so. */
  type: SpotType | null
  kind: string | null
}

export interface ZoneGuess {
  zone: string
  /** The name it was worked out from. */
  from: string
  /** The country has more than one time zone, and nothing says which part it is. */
  several: boolean
}

/** Where a place that a trip goes through is on the map. */
export interface PlaceAt {
  tripId: string
  /** As written in the trip or the stay. */
  name: string
  lat: number
  lon: number
}

/** What can be brought back after it was removed. */
export type Removable = 'trip' | 'item' | 'plan' | 'stop' | 'spot'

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
  target: 'trip' | 'item' | 'spot'
  targetId: string
  set: Record<string, unknown>
}

export interface Settings {
  time24: boolean
  dateFormat: DateFormat
  distance: 'km' | 'miles'
  temperature: 'celsius' | 'fahrenheit'
  /** The currency prices are shown in. */
  currency: string
  rates: Rates | null
  textSize: 100 | 115 | 130
  strongContrast: boolean
  aiFolder: string | null
  aiShareReferences: boolean
  backupFolder: string | null
  lastBackup: string | null
  /** The version whose patch notes were last shown. */
  seenVersion: string | null
}

/** Everything the screens need. It is small, so it is sent whole after each change. */
export interface Snapshot {
  trips: Trip[]
  items: Item[]
  plans: Plan[]
  spots: Spot[]
  places: PlaceAt[]
  batches: Batch[]
  proposals: Proposal[]
  settings: Settings
}

/** Where the app is with a newer version of itself. "off" is for a copy that was not installed. */
export type UpdateState =
  | { step: 'off' | 'checking' | 'current' | 'failed' }
  | { step: 'downloading' | 'ready'; version: string }

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string }
