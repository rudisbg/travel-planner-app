import tzLookup from '@photostructure/tz-lookup'
import { guessCategory } from '../shared/categories'
import { googleLinkIn, isShortLink, pastConsent, readGoogleLink } from '../shared/google-link'
import { isStop, simple, townIn } from '../shared/names'
import { metersBetween, type Point, type SpotType } from '../shared/spots'
import type { FoundPlace, Kind, ZoneGuess } from '../shared/types'
import { zoneNow } from '../shared/zones'
import cityList from './cities.txt?raw'
import { UserError } from './user-error'

// Finds places by name. Larger cities and countries are known without internet. Anything else is looked up with
// Photon, a free search over OpenStreetMap: https://photon.komoot.io

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; url?: string; json(): Promise<unknown> }>
interface City extends Point { name: string; country: string }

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
const zoneOf = (at: Point): string => zoneNow(tzLookup(at.lat, at.lon))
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
  ['tourism', /^(zoo|aquarium)$/, 'nature', 'Zoo or aquarium'], ['natural', /^(peak|volcano|ridge|saddle)$/, 'nature', 'Hike'], ['route', /hiking|foot/, 'nature', 'Hike'],
  ['natural', /^cave_entrance$/, 'nature', 'Cave'], ['natural', /^(gorge|canyon)$/, 'nature', 'Gorge'], ['boundary', /^(national_park|protected_area)$/, 'nature', 'National park'],
  ['leisure', /^nature_reserve$/, 'nature', 'National park'], ['leisure', /^(park|garden)$/, 'nature', 'Park or garden'],
  ['natural', /^hot_spring$/, 'relax', 'Hot spring'], ['leisure', /^(spa|sauna)$/, 'relax', 'Spa or sauna'], ['amenity', /^(spa|public_bath)$/, 'relax', 'Spa or sauna'],
  ['natural', /^beach$/, 'swimming', 'Beach'], ['leisure', /^beach_resort$/, 'swimming', 'Beach'], ['leisure', /^(water_park|swimming_pool)$/, 'swimming', 'Pool or water park'],
  ['leisure', /^swimming_area$/, 'swimming', 'Other'], ['natural', /^(water|bay)$/, 'swimming', 'Lake'], ['water', /./, 'swimming', 'Lake'], ['waterway', /^(river|stream)$/, 'swimming', 'River'],
  ['amenity', /^restaurant$/, 'food', 'Restaurant'], ['amenity', /^cafe$/, 'food', 'Café'], ['amenity', /^(fast_food|food_court)$/, 'food', 'Street food'],
  ['shop', /^(bakery|pastry)$/, 'food', 'Bakery'], ['amenity', /^ice_cream$/, 'food', 'Dessert or ice cream'], ['shop', /^(ice_cream|confectionery|chocolate)$/, 'food', 'Dessert or ice cream'],
  ['shop', /^coffee$/, 'food', 'Café'], ['amenity', /^bar$/, 'drinks', 'Bar'], ['amenity', /^(pub|biergarten)$/, 'drinks', 'Pub'],
  ['craft', /^(brewery|distillery)$/, 'drinks', 'Brewery'], ['craft', /^winery$/, 'drinks', 'Winery or wine bar'], ['shop', /^wine$/, 'drinks', 'Winery or wine bar'],
  ['tourism', /^museum$/, 'cultural', 'Museum'], ['tourism', /^gallery$/, 'cultural', 'Gallery'], ['amenity', /^(theatre|arts_centre)$/, 'cultural', 'Theatre'],
  ['historic', /^(castle|fort|fortress|manor|citywalls|city_gate)$/, 'cultural', 'Castle'], ['historic', /^(ruins|archaeological_site)$/, 'cultural', 'Ruins'],
  ['historic', /^(church|monastery|chapel|temple|shrine)$/, 'cultural', 'Church or temple'], ['amenity', /^(place_of_worship|monastery)$/, 'cultural', 'Church or temple'],
  ['building', /^(church|cathedral|chapel|temple|shrine|mosque|synagogue)$/, 'cultural', 'Church or temple'], ['historic', /./, 'cultural', 'Architecture'],
  ['man_made', /^(tower|lighthouse|bridge|windmill)$/, 'cultural', 'Architecture'], ['tourism', /^theme_park$/, 'entertainment', 'Theme park'],
  ['amenity', /^(music_venue|concert_hall)$/, 'entertainment', 'Concert'], ['amenity', /^(events_venue|casino)$/, 'entertainment', 'Other'], ['amenity', /^cinema$/, 'entertainment', 'Cinema'],
  ['amenity', /^nightclub$/, 'entertainment', 'Nightclub'], ['leisure', /^(amusement_arcade|bowling_alley|escape_game)$/, 'entertainment', 'Arcade'], ['leisure', /^stadium$/, 'entertainment', 'Sports event'],
  ['aerialway', /^zip_line$/, 'adventure', 'Zipline or ropes course'], ['landuse', /^winter_sports$/, 'adventure', 'Skiing'], ['route', /^(piste|ski)$/, 'adventure', 'Skiing'], ['route', /bicycle|mtb/, 'adventure', 'Cycling'],
  ['sport', /climbing/, 'adventure', 'Climbing or via ferrata'], ['amenity', /^marketplace$/, 'shop', 'Market'], ['shop', /^(supermarket|convenience|greengrocer)$/, 'shop', 'Groceries'],
  ['shop', /^(clothes|shoes|boutique)$/, 'shop', 'Clothes'], ['shop', /^(gift|souvenir)$/, 'shop', 'Souvenirs'], ['shop', /./, 'shop', 'Other']
]
/** Stations, airports and other places where transport stops. */
const STOPS: [key: string, value: RegExp][] = [
  ['railway', /^(station|halt|stop|tram_stop|subway_entrance)$/], ['aeroway', /^(aerodrome|terminal)$/], ['public_transport', /./], ['highway', /^bus_stop$/],
  ['amenity', /^(bus_station|ferry_terminal)$/], ['building', /^train_station$/]
]
/** Words that say what a plan is instead of what a place is called. */
const PLAIN = new Set(('a an the of in at on to by and with near from for visit see tour trip day morning evening afternoon night walk around lunch dinner breakfast brunch drinks coffee '
  + 'museum castle church restaurant cafe bar pub beach lake park market concert festival hike hiking climbing swim swimming sauna spa shopping check out ticket tickets guided free '
  + 'de la le les du der die das den im am und il lo del della di el los las y e na v').split(' '))
const SMALL = new Set('a an the of in at on to by and de la le les du der die das del della di el los las'.split(' '))
const wordsOf = (s: string): string[] => simple(s).split(' ').filter(Boolean)

/** Places where people live, or that they stay in, by what the map calls them. The first ones win when a name is found more than once. */
const TOWNS: Record<string, string> = {
  city: 'city', town: 'town', village: 'village', borough: 'part of a city', suburb: 'part of a city', quarter: 'part of a city', neighbourhood: 'part of a city',
  hamlet: 'village', municipality: 'municipality', island: 'island', islet: 'island', archipelago: 'islands', region: 'region', county: 'region', state: 'region', province: 'region', country: 'country'
}
const TOWN_ORDER = [...new Set(Object.values(TOWNS))]

interface PhotonAnswer {
  features?: { geometry: { coordinates: [number, number] }; properties: Partial<Record<'name' | 'street' | 'housenumber' | 'city' | 'county' | 'state' | 'country' | 'osm_key' | 'osm_value', string>> }[]
}

type Found = FoundPlace & { key: string; value: string; city: string }
/** Where to look first: the part of the map that is in view, and how far that is zoomed in. */
export type View = Point & { zoom: number }
/** This close to a place of the trip counts as being there. */
const AROUND = 30_000
const away = (from: Point[], p: Point): number => Math.min(Infinity, ...from.map((o) => metersBetween(o, p)))

const COUNTRY_NAMES = new Intl.DisplayNames('en', { type: 'region', fallback: 'code' })
/** Larger cities whose name begins like this, the ones with exactly that name first. These need no internet. */
function cityHits(query: string, most = 4): FoundPlace[] {
  const words = simple(query)
  if (words.length < 3) return []
  const exact = citiesCalled(words)
  const more = [...CITIES].flatMap(([name, cities]) => (name.startsWith(words) ? cities : [])).filter((c) => !exact.includes(c))
  return [...exact, ...(exact.length < most ? more : [])].slice(0, most)
    .map((c) => ({ name: c.name, detail: COUNTRY_NAMES.of(c.country) ?? c.country, lat: c.lat, lon: c.lon, type: null, kind: null, town: 'city' }))
}
/** Something with the same name in about the same spot. */
const twinOf = (list: FoundPlace[], f: FoundPlace): boolean => list.some((o) => simple(o.name) === simple(f.name) && metersBetween(o, f) < 20_000)

export class Geo {
  private answers = new Map<string, Found[]>()
  private asking = new Map<string, Promise<Found[]>>()

  /** "Online" says whether this computer has a network at all, to tell that from a search service that is down. */
  constructor(private fetch: Fetch, private follow: (link: string) => Promise<string> = async (link) => link, private online = (): boolean => true, private pause = 700) {}

  private ask(url: string): Promise<Found[]> {
    const kept = this.answers.get(url)
    if (kept) return Promise.resolve(kept)
    // The same question that is still open is not sent twice.
    const open = this.asking.get(url) ?? this.askNow(url).finally(() => this.asking.delete(url))
    this.asking.set(url, open)
    return open
  }

  private async askNow(url: string): Promise<Found[]> {
    // The service is free and sometimes drops a question, so each one gets a second try.
    const read = async (patience: number): Promise<PhotonAnswer> => {
      const response = await this.fetch(url, { signal: AbortSignal.timeout(patience) })
      if (!response.ok) throw new Error('No answer')
      return await response.json() as PhotonAnswer
    }
    let answer: PhotonAnswer
    try {
      answer = await read(6_000).catch(async () => {
        if (!this.online()) throw new Error('No internet')
        await new Promise((done) => setTimeout(done, this.pause))
        return read(8_000)
      })
    } catch {
      throw new UserError(this.online() ? 'The place search is not answering right now. The app keeps trying by itself.' : 'There is no internet, so places can’t be found by name. The app tries again once it is back.')
    }
    const found = (answer.features ?? []).flatMap(({ geometry, properties: p }): Found[] => {
      const [lon, lat] = geometry.coordinates
      const name = p.name ?? [p.street, p.housenumber].filter(Boolean).join(' ')
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return []
      const town = p.osm_key === 'place' ? TOWNS[p.osm_value ?? ''] ?? null : null
      const kind = KINDS.find(([key, value]) => key === p.osm_key && value.test(p.osm_value ?? ''))
      const guess = kind || town ? null : guessCategory(name)
      const detail = [...new Set([p.name && p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : '', p.city, p.state, p.country])].filter((x) => x && x !== name).join(', ')
      return [{ name, detail, lat, lon, type: kind?.[2] ?? guess?.type ?? null, kind: kind?.[3] ?? guess?.kind ?? null, town, key: p.osm_key ?? '', value: p.osm_value ?? '', city: p.city ?? '' }]
    })
    if (this.answers.size > 200) this.answers.clear()
    this.answers.set(url, found)
    return found
  }

  private async look(query: string, near: Point | View | null, only: 'towns' | 'stops' | null = null): Promise<Found[]> {
    const q = query.trim().slice(0, 200)
    if (q.length < 2) return []
    // Only about where it is gets sent, and close by counts for more than a well-known name.
    const at = near ? `&lat=${near.lat.toFixed(only ? 1 : 2)}&lon=${near.lon.toFixed(only ? 1 : 2)}${only === 'towns' ? '' : `&zoom=${'zoom' in near ? Math.round(Math.min(16, Math.max(5, near.zoom))) : 12}&location_bias_scale=0.2`}` : ''
    const tags = only === 'towns' ? '&osm_tag=place' : only === 'stops' ? '&osm_tag=railway&osm_tag=aeroway&osm_tag=public_transport&osm_tag=amenity:bus_station&osm_tag=amenity:ferry_terminal&osm_tag=highway:bus_stop' : ''
    const found = await this.ask(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=en&limit=${only ? 12 : 10}${at}${tags}`)
    // A farm or a square is tagged as a place too.
    return only === 'towns' ? found.filter((f) => f.town) : found
  }

  /**
   * Looks a place up on the internet. What is in view comes first, then what is close to one of the places of the trip,
   * and then everything else in the order of the search service.
   */
  async search(query: string, near: Point[] = [], view: View | null = null): Promise<FoundPlace[]> {
    const words = wordsOf(query)
    const named = (f: FoundPlace): number => words.filter((w) => wordsOf(`${f.name} ${f.detail}`).some((n) => n.startsWith(w))).length / Math.max(1, words.length)
    const cities = cityHits(query)
    // One question can lean towards one spot. Two are mostly enough, because the search service allows few of them.
    const spots: Point[] = view ? [view] : []
    for (const p of near) if (spots.length < 4 && away(spots, p) > AROUND) spots.push(p)
    const answers = await Promise.allSettled([...(spots[0] ? [this.look(query, spots[0])] : []), this.look(query, null)])
    // How much of the map is in view, roughly.
    const reach = view ? 45_000_000 / 2 ** view.zoom : 0
    const lists = answers.flatMap((a) => (a.status === 'fulfilled' ? [a.value] : []))
    // The other parts of the trip are only asked about, one by one, while nothing with that name is close to any of it.
    const close = (): boolean => cities.some((c) => simple(c.name) === words.join(' ')) || lists.flat().some((f) => named(f) === 1 && ((view && metersBetween(view, f) < reach) || away(near, f) < AROUND))
    for (const p of spots.slice(1)) {
      if (!lists.length || close()) break
      const more = await this.look(query, p).catch(() => null)
      if (!more) break
      lists.push(more)
    }
    if (!lists.length) {
      if (cities.length) return cities
      throw (answers[0] as PromiseRejectedResult).reason
    }
    const all: FoundPlace[] = []
    // The first of each answer, then the second of each, so no part of the trip is left out.
    for (let i = 0; i < 10; i++) for (const list of lists) {
      const f = list[i]
      if (f && !all.some((o) => simple(o.name) === simple(f.name) && metersBetween(o, f) < 150)) all.push(f)
    }
    all.push(...cities.filter((c) => !twinOf(all, c)))
    const rank = (f: FoundPlace): number => {
      const where = view && metersBetween(view, f) < reach ? 3 : away(near, f) < AROUND ? 2 : away(near, f) < AROUND * 5 ? 1 : 0
      // Something next door with another name isn't what was meant.
      return (named(f) === 1 ? 10 : named(f) >= 0.6 ? 4 : 0) + where
    }
    return all.map((f, i) => ({ f, i, r: rank(f) })).sort((a, b) => b.r - a.r || a.i - b.i).slice(0, 12).map(({ f }) => plainFound(f))
  }

  /**
   * Opens a Google Maps link and gives the place it is about. One that was shared from a phone holds no exact spot, only a
   * name, an address and mostly a number that says roughly where it is.
   */
  async fromLink(text: string, near: Point[] = []): Promise<FoundPlace> {
    let link = googleLinkIn(text)
    if (!link) throw new UserError('That is not a link to a place on Google Maps.')
    const page = link
    if (isShortLink(link)) {
      try {
        link = pastConsent(await this.follow(link))
      } catch {
        throw new UserError('Google Maps did not answer, so the short link could not be opened. Check the internet connection.')
      }
    }
    const read = readGoogleLink(link)
    if (!read) throw new UserError('That link is not about one place. Open the place on Google Maps, press Share and copy that link.')
    const kept = { link: page, town: null } as const
    if (read.at) {
      const here = await this.around(read.at).catch(() => [])
      const twin = here.find((f) => alike(f.name, read.name))
      const known = (twin?.type ? twin : null) ?? guessed(read.name) ?? (read.name ? null : here[0])
      const name = read.name || (here[0] && metersBetween(here[0], read.at) < 40 ? here[0].name : '')
      return { ...kept, name, detail: '', ...read.at, type: known?.type ?? null, kind: known?.kind ?? null }
    }
    if (read.about) {
      // The map may know the place too, and then its spot is the exact one.
      const here = await this.around(read.about, 0.4).catch(() => [])
      const twin = here.find((f) => alike(f.name, read.name))
      const type = twin?.type ? twin : guessed(read.name)
      return { ...kept, name: read.name, detail: read.address, lat: (twin ?? read.about).lat, lon: (twin ?? read.about).lon, type: type?.type ?? null, kind: type?.kind ?? null, ...(twin ? {} : { check: true }) }
    }
    // Only words: the place by its name in that town, or else its address.
    const from = read.near ? [read.near, ...near] : near
    const places = await this.search([read.name, read.address].filter(Boolean).join(', '), from)
    const town = read.address.split(',').map((s) => s.replace(/\d[\d-]*/g, '').trim()).filter(Boolean)
    const named = places.find((f) => alike(f.name, read.name)) ?? (await this.search(`${read.name}, ${town.at(-2) ?? town.at(-1) ?? ''}`, from)).find((f) => alike(f.name, read.name) && town.some((t) => simple(f.detail).includes(simple(t))))
    const spot = named ?? (read.address ? (await this.search(read.address, from))[0] : undefined)
    if (!spot) throw new UserError(`The link only holds a name, and ${read.name} was not found. Click the map where it is instead.`)
    const type = named?.type ? named : guessed(read.name)
    return { ...kept, name: read.name, detail: spot.detail, lat: spot.lat, lon: spot.lon, type: type?.type ?? null, kind: type?.kind ?? null, check: true }
  }

  /** What the map has within a short walk, the closest first. */
  private around(at: Point, km = 0.15): Promise<Found[]> {
    return this.ask(`https://photon.komoot.io/reverse?lat=${at.lat.toFixed(5)}&lon=${at.lon.toFixed(5)}&radius=${km}&limit=${km > 0.2 ? 40 : 10}&lang=en`)
  }

  /** Suggestions for where to stay while somebody is typing: towns first, and anything else only when there are few. */
  async suggestTowns(query: string, near: Point | null = null): Promise<FoundPlace[]> {
    const cities = cityHits(query)
    // A city that the app knows itself is the answer, unless the trip is on the other side of the world.
    if (cities.some((c) => citiesCalled(simple(query)).some((o) => o.lat === c.lat && o.lon === c.lon) && (!near || metersBetween(near, c) < 1_500_000))) return cities
    let answer: Found[]
    try {
      answer = await this.look(query, near, 'towns')
    } catch (error) {
      if (cities.length) return cities
      throw error
    }
    // The middle of a municipality is often in the mountains, far from the town it is named after.
    const towns = answer.filter((f, _, all) => f.town !== 'municipality' || !all.some((o) => o !== f && o.town !== 'municipality' && simple(o.name) === simple(f.name) && metersBetween(o, f) < 30_000))
    const more = towns.length + cities.length < 3 ? (await this.look(query, near).catch(() => [])).filter((f) => !towns.some((t) => simple(t.name) === simple(f.name) && metersBetween(t, f) < 20_000)) : []
    const seen = new Set<string>()
    return [...towns, ...cities.filter((c) => !twinOf(towns, c)), ...more].filter((f) => {
      const line = [f.name, f.town, f.detail].join()
      return !seen.has(line) && seen.add(line)
    }).slice(0, 6).map(plainFound)
  }

  /** Suggestions for where a flight, train or bus leaves or arrives: towns first, then stations and airports. */
  async suggestStops(query: string, near: Point | null = null): Promise<FoundPlace[]> {
    const [lives, halts] = await Promise.allSettled([this.suggestTowns(query, near), this.look(query, near, 'stops')])
    if (lives.status === 'rejected' && halts.status === 'rejected') throw lives.reason
    const towns = lives.status === 'fulfilled' ? lives.value : [], stops = halts.status === 'fulfilled' ? halts.value : []
    const label = (f: Found): string => (f.key === 'aeroway' ? 'Airport' : f.value === 'ferry_terminal' ? 'Ferry terminal' : f.key === 'railway' ? 'Station' : /bus/.test(f.value) ? 'Bus stop' : 'Stop')
    const real = stops.filter((f, i) => STOPS.some(([key, value]) => key === f.key && value.test(f.value)) && stops.findIndex((o) => simple(o.name) === simple(f.name) && metersBetween(o, f) < 1_500) === i)
      .map((f) => ({ ...plainFound(f), type: null, kind: label(f) }))
    const lived = towns.filter((t) => t.town).slice(0, isStop(query) ? 1 : 3)
    return [...lived, ...real].slice(0, 7)
  }

  /** Like knownZone, and looks up a smaller place on the internet when the app does not know it. */
  async guessZone(name: string, destinations: string): Promise<ZoneGuess | null> {
    const sure = knownZone(name, destinations)
    if (sure) return sure
    for (const words of [likelyPlace(name), destinations.split(/[,;\n]/)[0]!.trim()]) {
      if (simple(words).length < 3) continue
      const found = (await this.look(words, null).catch(() => [])).find((f) => simple(f.name) === simple(words))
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
    const called = (list: Found[]): Found[] => list.filter((f) => simple(f.name) === words)
    const size = (f: FoundPlace): number => (f.town ? TOWN_ORDER.indexOf(f.town) : TOWN_ORDER.length)
    const towns = online ? called(await this.look(name, near, 'towns')).sort((a, b) => size(a) - size(b)) : []
    const found: Point[] = [...(online && !towns.length ? called(await this.look(name, near)) : towns), ...cities]
    const best = found.find((f) => zoneOf(f) === zone) ?? (others.length ? found.sort((a, b) => away(others, a) - away(others, b))[0] : found[0])
    return best ? { lat: best.lat, lon: best.lon } : null
  }

  /**
   * Finds where a flight, train or bus leaves or arrives: the station or airport itself, or else the town in its name.
   * A town can be a namesake of a far larger one, so a plane goes to the largest and a train to the one closest by.
   * Without "online" only the cities that the app knows are tried.
   */
  async locateStop(name: string, kind: Kind, zone: string, others: Point[], online = true): Promise<Point | null> {
    const town = townIn(name)
    if (!town) return null
    const near = others[0] ?? null
    const at = (p: Point): Point => ({ lat: p.lat, lon: p.lon })
    const cities = citiesCalled(town)
    const city = (): City | undefined => (kind === 'flight' || !others.length ? cities[0] : cities.filter((c) => away(others, c) < 1_500_000).sort((a, b) => away(others, a) - away(others, b))[0])
    if (!online && isStop(name)) return null
    if (isStop(name)) {
      const known = city()
      const stops = (await this.look(name, known ?? near, 'stops')).filter((f) => STOPS.some(([key, value]) => key === f.key && value.test(f.value)))
      const words = town.split(' ')
      const there = stops.find((f) => (known ? metersBetween(known, f) < 80_000 : away(others, f) < 1_500_000) && words.every((w) => wordsOf(`${f.name} ${f.city} ${f.detail}`).includes(w)))
      if (there) return at(there)
    }
    const known = city()
    if (known) return at(known)
    if (!online) return null
    // "London St Pancras" and "Paris Gare de Lyon" begin with their town.
    const parts = town.split(' ')
    const stop = (await this.look(name, near, 'stops')).find((f) => STOPS.some(([key, value]) => key === f.key && value.test(f.value)) && simple(f.name) === simple(name) && (kind === 'flight' || away(others, f) < 1_500_000))
    if (stop) return at(stop)
    for (let n = parts.length - 1; n > 0; n--) {
      const start = citiesCalled(parts.slice(0, n).join(' ')).filter((c) => kind === 'flight' || !others.length || away(others, c) < 1_500_000)[0]
      if (start) return at(start)
    }
    const found = await this.locate(name.replace(/\([^)]*\)/g, ' ').trim(), zone, others)
    return found && (kind === 'flight' || !others.length || away(others, found) < 1_500_000) ? found : null
  }

  /**
   * Finds the exact spot of a thing to do, from what it is called and the place it is in. Null unless something there has
   * that name, because a pin that is a guess is worse than none.
   */
  async locatePlan(title: string, place: string, near: Point[], towns: (Point & { name: string })[]): Promise<FoundPlace | null> {
    if (googleLinkIn(place)) return this.fromLink(place, near).catch(() => null)
    const [first, ...rest] = place.split(',').map((s) => s.trim()).filter(Boolean)
    if (!first) return null
    const townAt = (s: string | undefined): Point | null => (s && (towns.find((t) => simple(t.name) === simple(s)) ?? citiesCalled(simple(s)).sort((a, b) => away(near, a) - away(near, b))[0])) || null
    const middle = townAt(first) ?? townAt(rest[0]) ?? townAt(rest.at(-1))
    const inTown = townAt(first) !== null
    // "Dinner in Piran" at Piran only says "dinner", which could be anywhere there.
    const name = inTown ? title.replace(new RegExp(`\\s(?:in|at|near)\\s+${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*$`, 'iu'), '') : first
    const where = inTown ? first : rest.join(', ')
    const said = wordsOf(name).filter((w) => !SMALL.has(w)), around = wordsOf(where)
    const what = said.filter((w) => !PLAIN.has(w) && !(inTown && around.includes(w)))
    // "Bled castle" at Bled is only the place that is called exactly that.
    if (!what.length && !(said.length > 1 && (!inTown || said.some((w) => around.includes(w))))) return null
    const from = middle ? [middle, ...near] : near
    const fits = (f: FoundPlace): boolean => {
      const words = wordsOf(f.name).filter((w) => !SMALL.has(w))
      const own = words.filter((w) => !PLAIN.has(w))
      const only = words.every((w) => said.includes(w) || around.includes(w))
      const named = !what.length ? only && said.every((w) => words.includes(w)) : (what.every((w) => words.includes(w)) && (what.length > 1 || only)) || (own.length > 1 && own.every((w) => said.includes(w)))
      // Far from the trip it is another place with that name.
      return named && !f.town && (!from.length || away(from, f) < 120_000) && (!middle || metersBetween(middle, f) < 40_000)
    }
    const queries = [...new Set([[name, where].filter(Boolean).join(', '), (what.length ? what : said).join(' ')])]
    for (const q of queries) {
      const found = (await this.search(q, from)).filter(fits).sort((a, b) => Math.round(away(from, a) / 5_000) - Math.round(away(from, b) / 5_000))[0]
      if (found) return found
    }
    // An address is a spot as well. A village or an island as the place is not.
    if (!inTown && /\d/.test(first)) return (await this.search(place, from)).find((f) => simple(f.name) === simple(first) && (!from.length || away(from, f) < 120_000)) ?? null
    return null
  }
}

const plainFound = ({ name, detail, lat, lon, type, kind, town }: FoundPlace): FoundPlace => ({ name, detail, lat, lon, type, kind, town })
const guessed = (name: string): { type: SpotType; kind: string } | null => guessCategory(name)
/** Whether two names are of the same place, as in "Vintgar Gorge" and "Soteska Vintgar Gorge". */
function alike(a: string, b: string): boolean {
  const [x, y] = [wordsOf(a), wordsOf(b)].map((l) => l.filter((w) => !PLAIN.has(w)))
  if (!x!.length || !y!.length) return simple(a) === simple(b)
  const [short, long] = x!.length <= y!.length ? [x!, y!] : [y!, x!]
  return short.every((w) => long.includes(w))
}
