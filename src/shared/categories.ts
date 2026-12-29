import { simple } from './names'
import { SPOT_TYPES, SPOT_TYPE_NAMES, type SpotType } from './spots'
import type { Kind } from './types'

export interface Category { type: SpotType; kind: string }

/** Words that say what a place or plan is. The first match counts, so the clearest words come first. */
const WORDS: [words: string, type: SpotType, kind: string][] = [
  ['theme park|amusement park|disneyland|tivoli|legoland|efteling|europa park|freizeitpark', 'entertainment', 'Theme park'],
  ['national park|nature reserve|nature park|narodni park|parque nacional|parc national|nationalpark|nacionalais parks', 'nature', 'National park'],
  ['water ?park|aqua ?park|swimming pool|pool|freibad|hallenbad', 'swimming', 'Pool or water park'],
  ['hot springs?|geyser|onsen|geothermal|blue lagoon', 'relax', 'Hot spring'],
  ['spa|spas|sauna|saunas|thermal baths?|thermes?|termas?|terme|therme|hammam|massage|baths|wellness|pirts', 'relax', 'Spa or sauna'],
  ['via ferrata|ferrata|klettersteig|climb|climbing|bouldering|climbing gym', 'adventure', 'Climbing or via ferrata'],
  ['kayak|kayaks|kayaking|canoe|canoeing|rafting|raft|canyoning|paddle ?boarding|sup|packraft', 'adventure', 'Kayak or rafting'],
  ['cycling|bike ride|bike tour|biking|mountain bike|bicycle|bike trail|cycle', 'adventure', 'Cycling'],
  ['ski|skiing|snowboard|snowboarding|ski resort|sledding|toboggan', 'adventure', 'Skiing'],
  ['zip ?lines?|ropes? course|rope park|high ropes|adventure park|bungee', 'adventure', 'Zipline or ropes course'],
  ['paragliding|skydiving|horse riding|quad|safari', 'adventure', 'Other'],
  ['snorkel|snorkelling|snorkeling|scuba|diving|dive', 'swimming', 'Snorkelling or diving'],
  ['natural pools?|cenote|cenotes|tide pool', 'swimming', 'Natural pool'],
  ['festival|festivals|fest|oktoberfest|carnival', 'entertainment', 'Festival'],
  ['concert|concerts|gig|live music|philharmonic|elbphilharmonie|concert hall|koncerts', 'entertainment', 'Concert'],
  ['arcade|arcades|game center|gaming|pinball|escape room|bowling', 'entertainment', 'Arcade'],
  ['cinema|movie|movies|imax|kino', 'entertainment', 'Cinema'],
  ['nightclub|night club|club night|clubbing|disco|techno', 'entertainment', 'Nightclub'],
  ['football match|basketball game|hockey game|match|stadium|arena|grand prix|formula 1|marathon', 'entertainment', 'Sports event'],
  ['opera|theatre|theater|ballet|musical|teatro|teatris|comedy', 'cultural', 'Theatre'],
  ['gallery|galleries|galerie|galleria|art exhibition', 'cultural', 'Gallery'],
  ['museum|museums|museo|musee|muzej|muzejs|muzeum|exhibition', 'cultural', 'Museum'],
  ['ruin|ruins|roman|ancient|archaeological|colosseum|acropolis|amphitheatre|pompeii', 'cultural', 'Ruins'],
  ['castle|castles|fortress|fort|citadel|schloss|burg|chateau|castello|castillo', 'cultural', 'Castle'],
  ['church|cathedral|basilica|chapel|monastery|abbey|temple|shrine|mosque|synagogue|minster|duomo|pagoda|sagrada familia', 'cultural', 'Church or temple'],
  ['old town|old city|altstadt|vecriga|historic centre|historic center|medieval town', 'cultural', 'Old town'],
  ['architecture|palace|tower|town hall|city hall|bridge|opera house|skyscraper|monument|lighthouse', 'cultural', 'Architecture'],
  ['zoo|aquarium|sea ?life|animal park|wildlife park', 'nature', 'Zoo or aquarium'],
  ['waterfall|waterfalls|falls|slap|cascade|cascades|wasserfall|cascata|foss', 'nature', 'Waterfall'],
  ['gorge|canyon|ravine|klamm|vintgar|soteska|gole', 'nature', 'Gorge'],
  ['cave|caves|cavern|grotto|jama|hohle|grotta', 'nature', 'Cave'],
  ['viewpoint|view point|lookout|observation deck|skywalk|panorama|sunset|sunrise|miradouro|mirador|belvedere', 'nature', 'Viewpoint'],
  ['hike|hikes|hiking|trail|trek|trekking|walk to|summit|peak', 'nature', 'Hike'],
  ['park|garden|gardens|botanical|giardino|jardin|parks', 'nature', 'Park or garden'],
  ['brewery|breweries|brewing|distillery|brauerei|craft beer|beer tasting', 'drinks', 'Brewery'],
  ['winery|wineries|wine|wines|vineyard|wine bar|wine tasting|enoteca', 'drinks', 'Winery or wine bar'],
  ['pub|pubs|irish pub|beer garden|biergarten', 'drinks', 'Pub'],
  ['bar|bars|cocktail|cocktails|rooftop bar|drinks|speakeasy', 'drinks', 'Bar'],
  ['ice cream|gelato|gelateria|dessert|desserts|pastel|patisserie|cakes?|chocolate|donuts?', 'food', 'Dessert or ice cream'],
  ['bakery|bakeries|boulangerie|backerei|croissant|panificio|pekarna|maiznica', 'food', 'Bakery'],
  ['cafe|cafes|coffee|kavarna|espresso|tea house|tea room|teahouse|kafejnica|brunch', 'food', 'Café'],
  ['street food|food truck|food stall|food court|food hall|food tour|night market|kebab|hot dog', 'food', 'Street food'],
  ['restaurant|restaurants|restaurante|ristorante|trattoria|osteria|pizzeria|pizza|gostilna|sushi|ramen|bistro|brasserie|taverna|steakhouse|burger|burgers|dinner|lunch|breakfast|gasthaus|restorans', 'food', 'Restaurant'],
  ['market|markets|markt|mercado|mercato|flea market|bazaar|tirgus', 'shop', 'Market'],
  ['groceries|grocery|supermarket|lidl|aldi|rimi|billa|spar', 'shop', 'Groceries'],
  ['souvenir|souvenirs|gift shop', 'shop', 'Souvenirs'],
  ['clothes|outlet|vintage shop|thrift|boutique', 'shop', 'Clothes'],
  ['shopping|mall|shop|store', 'shop', 'Other'],
  ['beach|beaches|playa|praia|plage|strand|spiaggia|pludmale', 'swimming', 'Beach'],
  ['lake|lakes|lago|lac|jezero|ezers', 'swimming', 'Lake'],
  ['swim|swimming', 'swimming', 'Other'],
  ['river', 'swimming', 'River']
]
const RULES = WORDS.map(([words, type, kind]): [RegExp, Category] => [new RegExp(`(?:^| )(?:${words})(?= |$)`), { type, kind }])
// Endings of names in German, Slovenian, Icelandic and Latvian, as in "Bleder See", "Königssee", "Ljubljanski grad" and "Skógafoss".
const ENDINGS: [RegExp, Category][] = [
  [/[a-z]{3} ?see$/, { type: 'swimming', kind: 'Lake' }], [/[a-z]{3}(?:strand|beach)$/, { type: 'swimming', kind: 'Beach' }], [/[a-z]{3}klamm$/, { type: 'nature', kind: 'Gorge' }],
  [/[a-z]{3}(?:foss|fall)$/, { type: 'nature', kind: 'Waterfall' }], [/[a-z]{3}museum$/, { type: 'cultural', kind: 'Museum' }], [/[a-z]{3} (?:grad|pils)$/, { type: 'cultural', kind: 'Castle' }],
  [/(?:kolner|berliner) dom$/, { type: 'cultural', kind: 'Church or temple' }], [/[a-z]{3}(?:therme|bad)$/, { type: 'relax', kind: 'Spa or sauna' }]
]

/** What something most likely is, from its name. Null when the words don't say. */
export function guessCategory(name: string): Category | null {
  const text = simple(name)
  return RULES.find(([rule]) => rule.test(text))?.[1] ?? ENDINGS.find(([end]) => end.test(text))?.[1] ?? null
}

/** The calendar's own kind of plan for a category, and the other way around. */
export const kindFor = (type: SpotType | '', kind: string): Kind =>
  type === 'food' || type === 'drinks' ? 'food' : kind === 'Concert' ? 'concert' : kind === 'Hike' ? 'hike' : 'activity'
export const categoryFor = (kind: Kind): Category | null =>
  kind === 'concert' ? { type: 'entertainment', kind: 'Concert' } : kind === 'hike' ? { type: 'nature', kind: 'Hike' } : null
/** Kinds of plans that are a thing to do somewhere, so they have a category and a pin on the map. */
export const ACTIVITY_KINDS: readonly Kind[] = ['activity', 'concert', 'hike', 'food', 'other']

/** The category of a plan from what it is called and where it is. */
export function categoryOf(item: { kind: Kind; title: string; place: string }): Category | null {
  if (!ACTIVITY_KINDS.includes(item.kind)) return null
  // "Dinner by the lake" is about dinner, and the calendar already knows that it is food.
  const found = guessCategory(item.title)
  if (item.kind === 'food') return found && (found.type === 'food' || found.type === 'drinks') ? found : guessFood(item.place) ?? { type: 'food', kind: 'Restaurant' }
  if (item.kind === 'concert') return found?.kind === 'Festival' ? found : categoryFor('concert')
  return found ?? categoryFor(item.kind) ?? guessCategory(item.place)
}
const guessFood = (place: string): Category | null => {
  const found = guessCategory(place)
  return found && (found.type === 'food' || found.type === 'drinks') ? found : null
}
/** "Food, restaurant" or "Nature" */
export const categoryLine = (type: SpotType | '', kind: string): string => (type ? [SPOT_TYPES[type].label, kind && kind !== 'Other' && kind.toLowerCase()].filter(Boolean).join(', ') : '')
/** Every pair, for a list to choose from. */
export const CATEGORY_GROUPS = SPOT_TYPE_NAMES.map((type) => ({ type, label: SPOT_TYPES[type].label, kinds: SPOT_TYPES[type].kinds as readonly string[] }))
