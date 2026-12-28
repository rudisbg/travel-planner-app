import tzLookup from '@photostructure/tz-lookup'
import { metersBetween, type Point, type SpotType } from '../shared/spots'
import type { FoundPlace, ZoneGuess } from '../shared/types'
import cityList from './cities.txt?raw'
import { UserError } from './user-error'

// Finds places by name. Larger cities and countries are known without internet. Anything else is looked up with
// Photon, a free search over OpenStreetMap: https://photon.komoot.io

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>
interface City extends Point { name: string; country: string }

/** "Šķērsojot Alpus!" becomes "skersojot alpus", so spelling with or without accents finds the same place. */
const simple = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ø', 'o').replaceAll('ł', 'l').replace(/[^\p{L}\d]+/gu, ' ').trim()

/** Cities by simple name, the largest first. The file is sorted that way. */
const CITIES = new Map<string, City[]>()
for (const line of cityList.trim().split(/\r?\n/)) {
  const [name, country, lat, lon] = line.split('|') as [string, string, string, string]
  CITIES.set(simple(name), [...(CITIES.get(simple(name)) ?? []), { name, country, lat: Number(lat), lon: Number(lon) }])
}

// Names people use for cities that the list holds under their local name, in English and Latvian.
const OTHER_NAMES: Record<string, string> = {
  seville: 'sevilla', gothenburg: 'goteborg', saigon: 'ho chi minh city', cologne: 'koln', nuremberg: 'nurnberg', antwerp: 'antwerpen',
  bruges: 'brugge', ghent: 'gent', lucerne: 'luzern', geneva: 'geneve', nyc: 'new york city', 'new york': 'new york city',
  parize: 'paris', londona: 'london', berline: 'berlin', minhene: 'munich', hamburga: 'hamburg', vine: 'vienna', praga: 'prague', varsava: 'warsaw',
  krakova: 'krakow', budapesta: 'budapest', kopenhagena: 'copenhagen', stokholma: 'stockholm', tallina: 'tallinn', vilna: 'vilnius',
  kauna: 'kaunas', roma: 'rome', milana: 'milan', venecija: 'venice', neapole: 'naples', barselona: 'barcelona', madride: 'madrid',
  lisabona: 'lisbon', atenas: 'athens', stambula: 'istanbul', dublina: 'dublin', edinburga: 'edinburgh', amsterdama: 'amsterdam', brisele: 'brussels',
  cirihe: 'zurich', zeneva: 'geneve', lublana: 'ljubljana', zagreba: 'zagreb', belgrada: 'belgrade', reikjavika: 'reykjavik', tokija: 'tokyo',
  kioto: 'kyoto', singapura: 'singapore', dubaija: 'dubai', bangkoka: 'bangkok', nujorka: 'new york city'
}
/** Regions that people name a trip after. Their zone is known, and the biggest city of the country could be in another one. */
const REGIONS: Record<string, string> = {
  bali: 'Asia/Makassar', lombok: 'Asia/Makassar', java: 'Asia/Jakarta', crete: 'Europe/Athens', kreta: 'Europe/Athens', santorini: 'Europe/Athens',
  rhodes: 'Europe/Athens', corfu: 'Europe/Athens', sicily: 'Europe/Rome', sicilija: 'Europe/Rome', sardinia: 'Europe/Rome', tuscany: 'Europe/Rome',
  dolomites: 'Europe/Rome', corsica: 'Europe/Paris', provence: 'Europe/Paris', mallorca: 'Europe/Madrid', majorca: 'Europe/Madrid', ibiza: 'Europe/Madrid',
  tenerife: 'Atlantic/Canary', 'gran canaria': 'Atlantic/Canary', lanzarote: 'Atlantic/Canary', 'canary islands': 'Atlantic/Canary', madeira: 'Atlantic/Madeira',
  azores: 'Atlantic/Azores', lofoten: 'Europe/Oslo', svalbard: 'Arctic/Longyearbyen', lapland: 'Europe/Helsinki', lapzeme: 'Europe/Helsinki',
  england: 'Europe/London', scotland: 'Europe/London', skotija: 'Europe/London', wales: 'Europe/London', 'northern ireland': 'Europe/London',
  bavaria: 'Europe/Berlin', tyrol: 'Europe/Vienna', cappadocia: 'Europe/Istanbul', hawaii: 'Pacific/Honolulu', alaska: 'America/Anchorage',
  california: 'America/Los_Angeles', florida: 'America/New_York', texas: 'America/Chicago', yucatan: 'America/Merida', patagonia: 'America/Argentina/Buenos_Aires',
  zanzibar: 'Africa/Dar_es_Salaam', phuket: 'Asia/Bangkok', okinawa: 'Asia/Tokyo', hokkaido: 'Asia/Tokyo', tasmania: 'Australia/Hobart'
}
// Words that are common in the name of a trip and are also a city or country somewhere, such as Nice, Split and Spring.
const WORDS = new Set(('a an the of nice most best man van bath reading mobile orange sale spring deal un split enterprise union bend surprise paradise '
  + 'liberty concord independence day days week weekend month year new old trip tour city break holiday holidays vacation road summer winter autumn fall '
  + 'by with and from to in at on for our my first last hut hike hiking camp camping train car bus boat ferry ski sun sea lake island islands isle beach '
  + 'park national forest river mountain mountains coast loop family friends birthday wedding honeymoon christmas easter eve plan ideas visit around '
  + 'january february march april may june july august september october november december cels celojums brivdienas uz un ar no pa nedela diena dienas sample').split(' '))
const AFTER = new Set(['in', 'to', 'at', 'near', 'around', 'visit', 'uz'])
const SEVERAL_ZONES = new Set(['US', 'CA', 'AU', 'BR', 'RU', 'MX', 'ID', 'CD', 'MN', 'GL'])

/** Country codes by simple name, in English, Latvian and the language of this computer. */
const COUNTRIES = new Map<string, string>([['usa', 'US'], ['us', 'US'], ['america', 'US'], ['uk', 'GB'], ['holland', 'NL'], ['czech republic', 'CZ'], ['turkey', 'TR'], ['asv', 'US']])
/** Latvian names change their ending, as in "Slovēnija" and "uz Slovēniju". */
const LATVIAN: [stem: string, code: string][] = []
{
  const cities = new Set([...CITIES.values()].flat().map((c) => c.country))
  for (const language of ['en', 'lv', new Intl.DateTimeFormat().resolvedOptions().locale]) {
    const names = new Intl.DisplayNames(language, { type: 'region', fallback: 'none' })
    for (const code of cities) {
      const name = simple(names.of(code) ?? '')
      if (!name) continue
      if (!COUNTRIES.has(name)) COUNTRIES.set(name, code)
      const stem = name.replace(/([aeiou]+s?|s)$/, '')
      if (language === 'lv' && stem.length > 3 && !name.includes(' ')) LATVIAN.push([stem, code])
    }
  }
}
const country = (words: string): string | undefined => COUNTRIES.get(words)
  ?? LATVIAN.find(([stem]) => words.startsWith(stem) && words.length <= stem.length + 3 && /^[aeiou]/.test(words.slice(stem.length)))?.[1]
const citiesCalled = (words: string): City[] => CITIES.get(OTHER_NAMES[words] ?? words) ?? []
const zoneOf = (at: Point): string => tzLookup(at.lat, at.lon)
/** The name as it was written, for telling people what was found. */
const capital = (s: string): string => s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase())

interface Known { city?: City; country?: string; region?: string; words: string }
/** Every city, country and region in a text, the longest names first. */
function known(text: string): Known[] {
  const words = simple(text).split(' ').filter(Boolean)
  const used = new Set<number>()
  const out: (Known & { at: number })[] = []
  for (let size = 4; size > 0; size--) {
    for (let at = 0; at + size <= words.length; at++) {
      const range = Array.from({ length: size }, (_, i) => at + i)
      if (range.some((i) => used.has(i))) continue
      const name = range.map((i) => words[i]).join(' ')
      if (size === 1 && WORDS.has(name) && !AFTER.has(words[at - 1] ?? '')) continue
      if (size === 1 && (name.length < 2 || AFTER.has(name))) continue
      const found: Known = { words: name, region: REGIONS[name], country: country(name), city: citiesCalled(name)[0] }
      if (!found.region && !found.country && !found.city) continue
      range.forEach((i) => used.add(i))
      out.push({ ...found, at })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** The words of a trip's name that could be a place the app does not know: what follows "in", or else what is not a common word. */
function likelyPlace(name: string): string {
  const after = name.match(/(?:^|\s)(?:in|to|around|visit|uz)\s+(?:the\s+)?(.+)$/iu)?.[1] ?? name
  const words = after.split(/[\s,()]+/).filter((w) => w && !/\d/.test(w) && !WORDS.has(simple(w)))
  return words.length && words.length < 4 ? words.join(' ') : ''
}

/** Works out the time zone of a trip without internet. The name counts first, and the places settle which part of a country it is. */
export function knownZone(name: string, destinations: string): ZoneGuess | null {
  const inName = known(name)
  const inPlaces = destinations.split(/[,;\n]/).flatMap((p) => known(p))
  const guess = (from: Known, zone: string, several = false): ZoneGuess => ({ zone, from: capital(from.words), several })
  const named = inName.find((k) => k.region ?? k.country ?? k.city)
  const city = (list: Known[], code?: string): Known | undefined => list.find((k) => k.city && !k.country && !k.region && (!code || citiesCalled(k.words).some((c) => c.country === code)))
  const cityZone = (k: Known, code?: string): string => zoneOf(citiesCalled(k.words).find((c) => !code || c.country === code)!)

  if (named?.region) return guess(named, named.region)
  const land = inName.find((k) => k.country) ?? (inName.length ? undefined : inPlaces.find((k) => k.country))
  // "Paris and Norway" starts in Paris, while "London, Canada" is the one in Canada.
  if (named && !named.country && !(land && citiesCalled(named.words).some((c) => c.country === land.country))) return guess(named, cityZone(named))
  const inLand = land && (city(inName, land.country) ?? city(inPlaces, land.country))
  if (inLand) return guess(inLand, cityZone(inLand, land.country))
  if (land) {
    const biggest = [...CITIES.values()].flat().find((c) => c.country === land.country)
    return biggest ? guess(land, zoneOf(biggest), SEVERAL_ZONES.has(land.country!)) : null
  }
  const only = inPlaces.find((k) => k.region ?? k.city)
  return only ? guess(only, only.region ?? cityZone(only)) : null
}

const KINDS: [key: string, value: RegExp, type: SpotType, kind: string][] = [
  ['tourism', /^viewpoint$/, 'nature', 'Viewpoint'], ['waterway', /^waterfall$/, 'nature', 'Waterfall'], ['natural', /^waterfall$/, 'nature', 'Waterfall'],
  ['tourism', /^(zoo|aquarium)$/, 'nature', 'Zoo'], ['natural', /^(peak|volcano|ridge)$/, 'nature', 'Hike'], ['route', /hiking|foot/, 'nature', 'Hike'],
  ['natural', /^beach$/, 'swimming', 'Beach'], ['natural', /^water$/, 'swimming', 'Lake'], ['water', /./, 'swimming', 'Lake'], ['waterway', /./, 'swimming', 'River'],
  ['amenity', /^restaurant$/, 'food', 'Restaurant'], ['amenity', /^cafe$/, 'food', 'Café'], ['amenity', /^(fast_food|food_court)$/, 'food', 'Street food'],
  ['amenity', /^bar$/, 'drinks', 'Bar'], ['amenity', /^(pub|biergarten)$/, 'drinks', 'Pub'], ['craft', /^(winery|brewery|distillery)$/, 'drinks', 'Wine'],
  ['tourism', /^(museum|gallery)$/, 'cultural', 'Museum'], ['amenity', /^(theatre|arts_centre|cinema)$/, 'cultural', 'Theatre'],
  ['historic', /./, 'cultural', 'Architecture or ruins'], ['amenity', /^place_of_worship$/, 'cultural', 'Architecture or ruins'],
  ['amenity', /^marketplace$/, 'shop', 'Market'], ['shop', /^(supermarket|convenience|greengrocer|bakery)$/, 'shop', 'Groceries'],
  ['shop', /^(clothes|shoes|boutique)$/, 'shop', 'Clothes'], ['shop', /^(gift|souvenir)$/, 'shop', 'Souvenirs'], ['shop', /./, 'shop', 'Other']
]

/** Places where people live, or that they stay in, by what the map calls them. The first ones win when a name is found more than once. */
const TOWNS: Record<string, string> = {
  city: 'city', town: 'town', village: 'village', borough: 'part of a city', suburb: 'part of a city', quarter: 'part of a city', neighbourhood: 'part of a city',
  hamlet: 'village', municipality: 'municipality', island: 'island', islet: 'island', archipelago: 'islands', region: 'region', county: 'region', state: 'region', province: 'region', country: 'country'
}
const TOWN_ORDER = [...new Set(Object.values(TOWNS))]

interface PhotonAnswer {
  features?: { geometry: { coordinates: [number, number] }; properties: Partial<Record<'name' | 'street' | 'housenumber' | 'city' | 'county' | 'state' | 'country' | 'osm_key' | 'osm_value', string>> }[]
}

export class Geo {
  private answers = new Map<string, FoundPlace[]>()

  constructor(private fetch: Fetch) {}

  /** Looks a place up on the internet. Places close to "near" come first. */
  async search(query: string, near: Point | null = null, only: 'towns' | null = null): Promise<FoundPlace[]> {
    const q = query.trim().slice(0, 200)
    if (q.length < 2) return []
    const at = near ? `&lat=${near.lat.toFixed(1)}&lon=${near.lon.toFixed(1)}` : ''
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=en&limit=${only ? 12 : 8}${at}${only ? '&osm_tag=place' : ''}`
    const kept = this.answers.get(url)
    if (kept) return kept
    let answer: PhotonAnswer
    try {
      const response = await this.fetch(url, { signal: AbortSignal.timeout(10_000) })
      if (!response.ok) throw new Error('No answer')
      answer = await response.json() as PhotonAnswer
    } catch {
      throw new UserError('The place search did not answer. Check the internet connection, or click the spot on the map instead.')
    }
    const found = (answer.features ?? []).flatMap(({ geometry, properties: p }): FoundPlace[] => {
      const [lon, lat] = geometry.coordinates
      const name = p.name ?? [p.street, p.housenumber].filter(Boolean).join(' ')
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return []
      const town = p.osm_key === 'place' ? TOWNS[p.osm_value ?? ''] ?? null : null
      // A farm or a square is tagged as a place too.
      if (only && !town) return []
      const kind = KINDS.find(([key, value]) => key === p.osm_key && value.test(p.osm_value ?? ''))
      const detail = [...new Set([p.city, p.state, p.country])].filter((x) => x && x !== name).join(', ')
      return [{ name, detail, lat, lon, type: kind?.[2] ?? null, kind: kind?.[3] ?? null, town }]
    })
    if (this.answers.size > 200) this.answers.clear()
    this.answers.set(url, found)
    return found
  }

  /** Suggestions for where to stay while somebody is typing: towns first, and anything else only when there are few. */
  async suggestTowns(query: string, near: Point | null = null): Promise<FoundPlace[]> {
    // The middle of a municipality is often in the mountains, far from the town it is named after.
    const towns = (await this.search(query, near, 'towns')).filter((f, _, all) => f.town !== 'municipality' || !all.some((o) => o !== f && o.town !== 'municipality' && simple(o.name) === simple(f.name) && metersBetween(o, f) < 30_000))
    const more = towns.length < 3 ? (await this.search(query, near)).filter((f) => !towns.some((t) => simple(t.name) === simple(f.name) && metersBetween(t, f) < 20_000)) : []
    const seen = new Set<string>()
    return [...towns, ...more].filter((f) => {
      const line = [f.name, f.town, f.detail].join()
      return !seen.has(line) && seen.add(line)
    }).slice(0, 6)
  }

  /** Like knownZone, and looks up a smaller place on the internet when the app does not know it. */
  async guessZone(name: string, destinations: string): Promise<ZoneGuess | null> {
    const sure = knownZone(name, destinations)
    if (sure) return sure
    for (const words of [likelyPlace(name), destinations.split(/[,;\n]/)[0]!.trim()]) {
      if (simple(words).length < 3) continue
      const found = (await this.search(words).catch(() => [])).find((f) => simple(f.name) === simple(words))
      if (found) return { zone: zoneOf(found), from: found.name, several: false }
    }
    return null
  }

  /**
   * Finds a place that a trip goes through. Towns and villages win from anything else with that name, such as a mountain or
   * the middle of a municipality. Many places share a name, so one in the trip's time zone wins, then one close to the rest of the trip. Null when nothing has that name: a wrong dot on the map is worse than none.
   * Without "online" only the cities that the app knows are tried.
   */
  async locate(name: string, zone: string, others: Point[], online = true): Promise<Point | null> {
    const words = simple(name)
    if (!words) return null
    const cities = citiesCalled(words)
    const there = cities.find((c) => zoneOf(c) === zone)
    if (there) return { lat: there.lat, lon: there.lon }
    const near = others[0] ?? null
    const called = (list: FoundPlace[]): FoundPlace[] => list.filter((f) => simple(f.name) === words)
    const size = (f: FoundPlace): number => (f.town ? TOWN_ORDER.indexOf(f.town) : TOWN_ORDER.length)
    const towns = online ? called(await this.search(name, near, 'towns')).sort((a, b) => size(a) - size(b)) : []
    const found: Point[] = [...(online && !towns.length ? called(await this.search(name, near)) : towns), ...cities]
    const away = (p: Point): number => Math.min(...others.map((o) => metersBetween(o, p)))
    const best = found.find((f) => zoneOf(f) === zone) ?? (others.length ? found.sort((a, b) => away(a) - away(b))[0] : found[0])
    return best ? { lat: best.lat, lon: best.lon } : null
  }
}
