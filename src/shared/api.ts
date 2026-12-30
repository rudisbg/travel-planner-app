import type { Point, SpotFields } from './spots'
import type { Transport } from './transport'
import type {
  FoundPlace, ItemFields, Memories, Path, PathMode, Photo, PlaceNights, Placing, Removable, Result, Settings, Snapshot, StopFields, Trail, TripFields, UpdateState, ZoneGuess
} from './types'

/** Everything the screens can ask the app to do. Each change is followed by a fresh snapshot. */
export interface Actions {
  load(): Snapshot
  /** With several places, the nights in each are their first plan. */
  addTrip(fields: TripFields, nights?: PlaceNights[]): string
  changeTrip(id: string, changes: Partial<TripFields>): void
  /** Changes a trip, and moves everything in it by this many days. */
  moveTrip(id: string, changes: Partial<TripFields>, days: number): void
  removeTrip(id: string): void
  addItem(tripId: string, fields: Partial<ItemFields>): string
  changeItem(id: string, changes: Partial<ItemFields>): void
  removeItem(id: string): void
  /** Moves things without a time in the calendar, to another day or behind something else. */
  placeItems(placings: Placing[]): void
  restore(target: Removable, id: string): void
  /** Starts an empty plan with every night free, or a copy of another one. */
  addPlan(tripId: string, copyOf: string | null): string
  /** Leaves out the stays that are booked in another plan, or counts with them again. */
  setPlanFresh(id: string, fresh: boolean): void
  removePlan(id: string): void
  addStop(planId: string, fields: StopFields): string
  /** Several at once, because the next stop often moves along. The options move with their stop. */
  changeStops(changes: { id: string; set: Partial<StopFields> }[]): void
  removeStop(id: string): void
  /** Chooses an option for now. Null leaves the stop undecided. */
  pickStay(stopId: string, itemId: string | null): void
  /** Adds a stay to a stop as one of its options. */
  addOption(stopId: string, fields: Partial<ItemFields>): string
  addSpot(tripId: string, fields: SpotFields, trail: Trail | null): string
  changeSpot(id: string, changes: Partial<SpotFields>): void
  setTrail(id: string, trail: Trail | null): void
  removeSpot(id: string): void
  /** Ties a place on the map to what was put in the calendar for it. */
  linkSpot(id: string, itemId: string): void
  /** Says where a place that the trip goes through is. */
  setPlace(tripId: string, name: string, at: Point): void
  /** Looks up where these places are and remembers it. Returns the ones to ask for again, because the search did not answer. */
  findPlaces(tripId: string, names: string[]): Promise<string[]>
  /** How a way lies on the map. Null when there is none. Fails without internet. */
  findPath(mode: PathMode, from: Point, to: Point): Promise<Path | null>
  /** Suggestions for a place to stay, while somebody is typing it. */
  suggestTowns(query: string, near: Point | null): Promise<FoundPlace[]>
  /** Finds a place by name. What is in view comes first, then what is close to the given places of the trip. */
  searchPlaces(query: string, near: Point[], view: (Point & { zoom: number }) | null): Promise<FoundPlace[]>
  /** Suggestions for where transport leaves or arrives: towns, stations and airports. */
  /** Where a flight leaves or lands. Null when nothing has that name. */
  findStop(name: string): Promise<Point | null>
  suggestStops(query: string, near: Point | null): Promise<FoundPlace[]>
  /** The place that a Google Maps link is about. */
  openMapLink(text: string, near: Point[]): Promise<FoundPlace>
  /** Looks up where the plans of a trip are that have a place and no spot on the map yet. False when the search did not answer. */
  findPlans(tripId: string): Promise<boolean>
  guessZone(name: string, destinations: string): Promise<ZoneGuess | null>
  saveTransport(tripId: string, transport: Transport): void
  /** Puts a part of the way or a rental car in the calendar as booked. */
  bookTransport(tripId: string, id: string, fields: Partial<ItemFields>): string
  unbookTransport(tripId: string, id: string): void
  saveMemories(tripId: string, memories: Memories): void
  /** Keeps a favourite photo in the app. */
  addPhoto(jpeg: Uint8Array): Photo
  /** Asks for the folder with all photos of a trip. Null when the person cancelled. */
  choosePhotoFolder(tripId: string): Promise<string | null>
  /** How many photos are in that folder. Null when it can't be found. */
  countPhotos(tripId: string): number | null
  openPhotoFolder(tripId: string): Promise<void>
  /** Returns the name of the saved file, or null when the person cancelled. */
  exportMap(tripId: string): Promise<string | null>
  openGoogleMyMaps(): Promise<void>
  /** Returns how many files were attached, or 0 when the person cancelled. */
  attachTickets(itemId: string): Promise<number>
  openTicket(id: string): Promise<void>
  removeTicket(id: string): void
  /** Puts back a ticket that was just taken off. */
  restoreTicket(id: string): void
  setCoverPhoto(tripId: string, jpeg: Uint8Array): void
  setPresetCover(tripId: string, name: string): void
  /** Returns the name of the saved file, or null when the person cancelled. */
  exportCalendar(tripId: string, bookedOnly: boolean): Promise<string | null>
  openGoogleImport(): Promise<void>
  openLink(url: string): Promise<void>
  changeSettings(changes: Partial<Pick<Settings, 'look' | 'colour' | 'dateFormat' | 'distance' | 'currency' | 'textSize' | 'strongContrast' | 'aiShareReferences'>>): void
  /** Gets the newest exchange rates now. */
  refreshRates(): Promise<void>
  backUp(): Promise<string | null>
  restoreBackup(): Promise<boolean>
  openDataFolder(): Promise<void>
  turnOnAiFolder(): Promise<void>
  turnOffAiFolder(): void
  openAiFolder(): Promise<void>
  undoBatch(id: string): number
  decideProposal(id: string, approve: boolean): void
  version(): string
  /** Remembers that the patch notes of this version were shown. */
  notesSeen(): void
  updateState(): UpdateState
  checkForUpdate(): void
  /** Closes the app, installs the downloaded version and opens it again. */
  installUpdate(): void
}

export type Call = <K extends keyof Actions>(name: K, ...args: Parameters<Actions[K]>) => Promise<Result<Awaited<ReturnType<Actions[K]>>>>

export interface Bridge {
  call: Call
  /** Runs fn whenever saved data changes, also when an AI chat adds something. */
  onChange(fn: (snapshot: Snapshot, note: string | null) => void): () => void
  onUpdate(fn: (state: UpdateState) => void): () => void
}
