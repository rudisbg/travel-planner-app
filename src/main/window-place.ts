import { readFileSync, writeFileSync } from 'node:fs'

// Where the window was when the app closed. This is about one computer and its screens, so it is a small file next to the
// trips and not a setting that goes along in a backup.

export interface Box { x: number; y: number; width: number; height: number }
export interface WindowPlace extends Box { full: boolean }

export const SMALLEST = { width: 760, height: 560 }
const FIRST = { width: 1320, height: 900 }

/** What a window opens with: the place it had, as long as enough of it to grab is on a screen that is there now. */
export function openAt(saved: WindowPlace | null, screens: Box[]): Partial<Box> & { width: number; height: number } {
  if (!saved) return FIRST
  const shows = (s: Box): number => Math.max(0, Math.min(saved.x + saved.width, s.x + s.width) - Math.max(saved.x, s.x)) * Math.max(0, Math.min(saved.y + saved.height, s.y + s.height) - Math.max(saved.y, s.y))
  const screen = screens.reduce<Box | undefined>((best, s) => (shows(s) > (best ? shows(best) : 0) ? s : best), undefined)
  const room = screen ?? screens[0]
  const width = Math.max(SMALLEST.width, Math.min(saved.width, room?.width ?? saved.width)), height = Math.max(SMALLEST.height, Math.min(saved.height, room?.height ?? saved.height))
  // Without a place the window goes to the middle of the main screen.
  if (!screen) return { width, height }
  const into = (at: number, size: number, from: number, all: number): number => Math.max(from, Math.min(at, from + all - size))
  return { x: into(saved.x, width, screen.x, screen.width), y: into(saved.y, height, screen.y, screen.height), width, height }
}

export function readPlace(file: string): WindowPlace | null {
  try {
    const { x, y, width, height, full } = JSON.parse(readFileSync(file, 'utf8')) as WindowPlace
    return [x, y, width, height].every(Number.isFinite) ? { x, y, width, height, full: full === true } : null
  } catch {
    return null
  }
}

export function keepPlace(file: string, place: WindowPlace): void {
  // Not worth a message. The window just opens at its first size next time.
  try { writeFileSync(file, JSON.stringify(place)) } catch (error) { console.error('Could not keep the place of the window.', error) }
}
