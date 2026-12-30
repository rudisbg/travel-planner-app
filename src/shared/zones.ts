import { simple } from './names'

/** Names that were changed since. Windows and the browser still know these places by their old ones. */
const NOW: Record<string, string> = {
  'Africa/Asmera': 'Africa/Asmara', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Coral_Harbour': 'America/Atikokan', 'America/Cordoba': 'America/Argentina/Cordoba', 'America/Godthab': 'America/Nuuk', 'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy', 'America/Louisville': 'America/Kentucky/Louisville', 'America/Mendoza': 'America/Argentina/Mendoza', 'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Atlantic/Faeroe': 'Atlantic/Faroe', 'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton', 'Pacific/Ponape': 'Pacific/Pohnpei', 'Pacific/Truk': 'Pacific/Chuuk'
}
/** The name a time zone has today. */
export const zoneNow = (zone: string): string => NOW[zone] ?? zone
/** "America/New York" */
export const zoneText = (zone: string): string => zoneNow(zone).replaceAll('_', ' ')

interface Zone { zone: string; country: string }
type Country = Intl.Locale & { getTimeZones?: () => string[] | undefined }

let all: Zone[] | null = null
/** Every time zone with its country, by name. */
function zones(): Zone[] {
  if (all) return all
  const names = new Intl.DisplayNames('en', { type: 'region' })
  const countries = new Map<string, string>()
  const letters = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))
  for (const code of letters.flatMap((a) => letters.map((b) => a + b))) {
    for (const zone of (new Intl.Locale('und-' + code) as Country).getTimeZones?.() ?? []) if (!countries.has(zoneNow(zone))) countries.set(zoneNow(zone), names.of(code) ?? '')
  }
  all = [...new Set(Intl.supportedValuesOf('timeZone').map(zoneNow))].sort().map((zone) => ({ zone, country: countries.get(zone) ?? '' }))
  return all
}

/** The time zones that go with these words, a city or a country. The given zone comes first, then the others of its country. */
export function findZones(words: string, near: string): Zone[] {
  const country = zones().find((z) => z.zone === zoneNow(near))?.country
  const wanted = ' ' + simple(words)
  // The old names still lead to the new ones.
  const old = (zone: string): string => Object.keys(NOW).find((k) => NOW[k] === zone) ?? ''
  const found = zones().filter((z) => (' ' + simple(`${z.zone} ${z.country} ${old(z.zone)}`)).includes(wanted))
  const rank = (z: Zone): number => z.zone === zoneNow(near) ? 0 : country && z.country === country ? 1 : 2
  return found.sort((a, b) => rank(a) - rank(b))
}
