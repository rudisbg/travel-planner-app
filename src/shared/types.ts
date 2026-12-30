import type { DateFormat } from './dates'
import type { Rates } from './money'
import type { Point, SpotFields, SpotType } from './spots'
import type { Transport } from './transport'

export const KINDS = [
  'flight', 'train', 'bus', 'ferry', 'car', 'drive', 'transfer', 'stay',
  'activity', 'concert', 'hike', 'food', 'other'
] as const
export type Kind = (typeof KINDS)[number]

export const KIND_LABEL: Record<Kind, string> = {
  flight: 'Flight', train: 'Train', bus: 'Bus', ferry: 'Ferry', car: 'Car rental', drive: 'Drive', transfer: 'Other transport',
  stay: 'Stay', activity: 'Activity', concert: 'Concert', hike: 'Hike', food: 'Food', other: 'Other'
}

/** Kinds that go from one place to another and can land in another time zone. */
export const TRAVEL_KINDS: readonly Kind[] = ['flight', 'train', 'bus', 'ferry', 'drive', 'transfer']
/** Kinds with one price for the whole group, when that is how they are sold. */
export const SHARED_KINDS: readonly Kind[] = [...TRAVEL_KINDS, 'car']

/**
 * What the entered price covers. A stay, a car and a group ticket are shared by the group. Everything else is always
 * priced per person.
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
  /** What it is, for a thing to do: one of the types on the map and a kind of it. Empty when that is not clear. */
  category: SpotType | ''
  subcategory: string
  /** Where it is, or where it leaves from. Null until it is known, or when it is where the place of the trip with that name is. */
  lat: number | null
  lon: number | null
  /** Where it goes to. */
  endLat: number | null
  endLon: number | null
  /** How a thing to do got its pin on the map. "none" is one that somebody took off. */
  pin: PinFrom
}

export const PINS = ['', 'found', 'you', 'none'] as const
export type PinFrom = (typeof PINS)[number]

export interface Ticket {
  id: string
  itemId: string
  name: string
}

export interface Item extends ItemFields, Stamped {
  tripId: string
  /** The stop this stay is an option for. Null for anything else, and for a stay without days. */
  stopId: string | null
  /**
   * Where somebody dragged it in its day, for something without a time: right behind the item with this id, or first
   * when it is empty. Null when nobody did.
   */
  behind: string | null
  /** The hour somebody dragged it to, for something without a time. It only says where it stands, and it is never shown as a time. */
  near: string | null
  tickets: Ticket[]
}

/** A new spot in the calendar for something without a time. */
export type Placing = Pick<Item, 'id' | 'startDate' | 'endDate' | 'behind' | 'near'>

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
  /** "town", "village" and so on, for a place where people live. */
  town: string | null
  /** The web page of it, when it came from a link. */
  link?: string
  /** A link gave only its address, so the pin could be a little off. */
  check?: boolean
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

/** The ways that a line on the map can follow. A plane goes straight. */
export const PATH_MODES = ['road', 'bike', 'foot', 'rail', 'water'] as const
export type PathMode = (typeof PATH_MODES)[number]

/** The way between two places, as it lies on the map. */
export interface Path {
  points: [lon: number, lat: number][]
  meters: number
  /** Null when nobody said how long it takes. */
  minutes: number | null
}

/** A photo of the app ("preset:<name>") or one of the person's own ("file:<name>"). */
export type Photo = string

/** What shows of a photo: the point that stays in view, in percent, and how far it is zoomed in. "whole" cuts nothing off. */
export type Frame = { x: number; y: number; zoom: number } | 'whole'

/** What somebody wants to remember of one place. */
export interface PlaceMemory {
  name: string
  /** Half a star to five stars. 0 is not rated. */
  rating: number
  story: string
  photos: Photo[]
  /** The photo that is shown first and largest. */
  main: Photo | null
  /** Only for the photos that somebody framed. The photos themselves stay as they are. */
  frames: Record<Photo, Frame>
}

/** What is written down after a trip. */
export interface Memories {
  who: string
  /** One on each line. */
  best: string
  next: string
  /** Where all the photos are on this computer. The app only keeps the favourites. */
  folder: string | null
  places: PlaceMemory[]
}

/** A place on the map that moved to the town of its name. */
export interface MovedPlace { name: string; from: Point }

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

/** How the app looks. Every look comes in every colour. */
export const LOOKS = ['classic', 'map'] as const
export type Look = (typeof LOOKS)[number]
export const COLOURS = ['original', 'lagoon', 'terracotta', 'forest', 'winter', 'oldmap', 'night', 'campfire'] as const
export type Colour = (typeof COLOURS)[number]

export interface Settings {
  look: Look
  colour: Colour
  dateFormat: DateFormat
  distance: 'km' | 'miles'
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
  /** By trip. A trip without any of it is left out. */
  transport: Record<string, Transport>
  memories: Record<string, Memories>
  batches: Batch[]
  proposals: Proposal[]
  settings: Settings
}

/** Where the app is with a newer version of itself. "off" is for a copy that was not installed. */
export type UpdateState =
  | { step: 'off' | 'checking' | 'current' | 'failed' }
  | { step: 'downloading' | 'ready'; version: string }

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string }
