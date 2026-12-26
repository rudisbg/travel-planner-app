import type { ItemFields, Removable, Result, Settings, Snapshot, StopFields, TripFields, UpdateState } from './types'

/** Everything the screens can ask the app to do. Each change is followed by a fresh snapshot. */
export interface Actions {
  load(): Snapshot
  addTrip(fields: TripFields): string
  changeTrip(id: string, changes: Partial<TripFields>): void
  removeTrip(id: string): void
  addItem(tripId: string, fields: Partial<ItemFields>): string
  changeItem(id: string, changes: Partial<ItemFields>): void
  removeItem(id: string): void
  restore(target: Removable, id: string): void
  /** Starts an empty plan, or a copy of another one. */
  addPlan(tripId: string, copyOf: string | null): string
  removePlan(id: string): void
  addStop(planId: string, fields: StopFields): string
  /** Several at once, because the next stop often moves along. The options move with their stop. */
  changeStops(changes: { id: string; set: Partial<StopFields> }[]): void
  removeStop(id: string): void
  /** Chooses an option for now. Null leaves the stop undecided. */
  pickStay(stopId: string, itemId: string | null): void
  /** Adds a stay to a stop as one of its options. */
  addOption(stopId: string, fields: Partial<ItemFields>): string
  /** Returns how many files were attached, or 0 when the person cancelled. */
  attachTickets(itemId: string): Promise<number>
  openTicket(id: string): Promise<void>
  removeTicket(id: string): void
  setCoverPhoto(tripId: string, jpeg: Uint8Array): void
  setPresetCover(tripId: string, name: string): void
  /** Returns the name of the saved file, or null when the person cancelled. */
  exportCalendar(tripId: string, bookedOnly: boolean): Promise<string | null>
  openGoogleImport(): Promise<void>
  openLink(url: string): Promise<void>
  changeSettings(changes: Partial<Pick<Settings, 'time24' | 'textSize' | 'strongContrast' | 'aiShareReferences'>>): void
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
