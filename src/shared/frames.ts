import type { Frame } from './types'

type Part = Exclude<Frame, 'whole'>
interface Size { width: number; height: number }

/** How large the photo is drawn when it just covers the box. */
function covering(photo: Size, box: Size): Size {
  const scale = Math.max(box.width / photo.width, box.height / photo.height)
  return { width: photo.width * scale, height: photo.height * scale }
}
const within = (n: number): number => Math.round(Math.max(0, Math.min(100, n)) * 10) / 10

/** The frame after the photo was dragged this many pixels. It never leaves a part of the box empty. */
export function moved(frame: Part, by: { x: number; y: number }, photo: Size, box: Size): Part {
  const drawn = covering(photo, box)
  const along = (p: number, d: number, all: number, room: number): number => { const over = all * frame.zoom - room; return over < 0.5 ? p : within(p - (d / over) * 100) }
  return { ...frame, x: along(frame.x, by.x, drawn.width, box.width), y: along(frame.y, by.y, drawn.height, box.height) }
}

/** The frame with another zoom, and with the same spot of the photo in the middle. */
export function zoomed(frame: Part, zoom: number, photo: Size, box: Size): Part {
  const drawn = covering(photo, box)
  const along = (p: number, all: number, room: number): number => {
    const middle = (room / 2 - (p / 100) * (room - all * frame.zoom)) / (all * frame.zoom)
    const over = room - all * zoom
    return Math.abs(over) < 0.5 ? 50 : within(((room / 2 - middle * all * zoom) / over) * 100)
  }
  return { x: along(frame.x, drawn.width, box.width), y: along(frame.y, drawn.height, box.height), zoom: Math.round(zoom * 100) / 100 }
}
