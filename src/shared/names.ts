/** "Šķērsojot Alpus!" becomes "skersojot alpus", so spelling with or without accents finds the same place. */
export const simple = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ø', 'o').replaceAll('ł', 'l').replaceAll('ß', 'ss').replace(/[^\p{L}\d]+/gu, ' ').trim()

// Words that say what a stop is instead of where. "Vienna central" and "Berlin Hbf" are stations of Vienna and Berlin.
const STOP_WORDS = new Set(('central centraal centrale centralstation hbf hauptbahnhof bahnhof bhf main station stations stn gare stazione estacion estacao station stacija '
  + 'train railway bus coach metro terminal terminus stop airport airports aeroport aeroporto aeropuerto flughafen lufthavn lidosta intl international port harbour harbor '
  + 'ferry pier city centre center autoosta kolodvor nadrazi dworzec glowny glavni').split(' '))
/** The town in the name of a stop, such as "vienna" for "Vienna central". */
export function townIn(stop: string): string {
  const words = simple(stop.replace(/\([^)]*\)/g, ' ')).split(' ')
  return words.filter((w) => !STOP_WORDS.has(w)).join(' ') || words.join(' ')
}
/** Whether the name is that of a stop, and not only of a town. */
export const isStop = (name: string): boolean => simple(name).split(' ').some((w) => STOP_WORDS.has(w))
/** The same town, also when one of the names is a station or airport there. */
export const sameTown = (a: string, b: string): boolean => Boolean(simple(a)) && townIn(a) === townIn(b)
