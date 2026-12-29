import { addDays, shortDay, zonedInstant } from './dates'
import { stayName } from './plan'
import { KIND_LABEL, type Item, type PlaceAt, type Trip } from './types'
import { zonesOf } from './where'

const escape = (s: string): string => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const utc = (d: Date): string => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
const dateOnly = (day: string): string => day.replace(/-/g, '')

/** Calendar lines may hold 75 bytes; longer ones continue on the next line after a space. */
function fold(line: string): string {
  const out: string[] = []
  let row = '', size = 0
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length
    if (size + bytes > 74) { out.push(row); row = ' '; size = 1 }
    row += char
    size += bytes
  }
  return [...out, row].join('\r\n')
}

function event(trip: Trip, item: Item, places: PlaceAt[]): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${item.id}@travel-planner`, `DTSTAMP:${utc(new Date(item.updatedAt))}`]
  const start = item.startDate!
  if (item.startTime && item.kind !== 'stay') {
    const zone = zonesOf(item, trip, places)
    const from = zonedInstant(start, item.startTime, zone.start)
    // A rental or a festival can last for days. The end only counts when its time is known.
    let to = item.endTime ? zonedInstant(item.endDate ?? start, item.endTime, zone.end) : null
    if (!to || to <= from) to = new Date(from.getTime() + 3_600_000)
    lines.push(`DTSTART:${utc(from)}`, `DTEND:${utc(to)}`)
  } else {
    // An all-day event ends on the day after its last day. A stay's last day is the day you leave.
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(start)}`, `DTEND;VALUE=DATE:${dateOnly(addDays(item.endDate ?? start, 1))}`, 'TRANSP:TRANSPARENT')
  }
  const title = item.kind === 'stay' ? `Stay: ${item.title}` : item.title
  lines.push(`SUMMARY:${escape(item.booked ? title : `${title} (planned)`)}`)
  const where = item.place || (item.kind === 'stay' ? stayName(item) : '')
  if (where) lines.push(`LOCATION:${escape(where)}`)
  const details = [
    `${KIND_LABEL[item.kind]}, ${trip.name}`,
    item.endPlace && `To: ${item.endPlace}`,
    item.kind !== 'stay' && item.startTime && item.endDate && !item.endTime && `Until ${shortDay(item.endDate)}`,
    item.info,
    item.reference && `Reference: ${item.reference}`,
    item.link
  ].filter(Boolean).join('\n')
  lines.push(`DESCRIPTION:${escape(details)}`, 'END:VEVENT')
  return lines
}

/** The trip as a calendar file that Google Calendar can import. Items without a day are left out. */
export function toCalendarFile(trip: Trip, items: Item[], places: PlaceAt[] = []): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Travel planner//EN', 'CALSCALE:GREGORIAN',
    ...items.filter((i) => i.startDate).flatMap((i) => event(trip, i, places)),
    'END:VCALENDAR', ''
  ].map(fold).join('\r\n')
}
