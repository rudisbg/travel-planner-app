import { pointOfId } from './cell'
import type { Point } from './spots'

/** What a Google Maps link says about a place. */
export interface GoogleLink {
  /** Empty when the link has no name in it, such as one to a dropped pin. */
  name: string
  /** What follows the name in links that are shared from a phone. */
  address: string
  /** The pin itself. Null when the link only holds a name and address. */
  at: Point | null
  /** The middle of the view, which is only near the place. */
  near: Point | null
  /** Close to the pin, from Google's number for the place. Only there when the pin itself is not. */
  about: Point | null
}

const HOSTS = /^(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/
const SHORT = /^(?:maps\.app\.goo\.gl|goo\.gl)$/

function urlIn(text: string): URL | null {
  // Google Maps on a phone shares the name and the link together.
  const found = text.match(/(?:https?:\/\/)?(?:[a-z]+\.)*(?:google\.[a-z.]+|goo\.gl)[/?]\S+/i)?.[0]
  try {
    return found ? new URL(/^https?:/i.test(found) ? found : 'https://' + found) : null
  } catch {
    return null
  }
}
const isMap = (url: URL): boolean => HOSTS.test(url.hostname) && (url.pathname.startsWith('/maps') || url.hostname.startsWith('maps.'))

/** The Google Maps link in a pasted text, as an address to open. Null when there is none. */
export function googleLinkIn(text: string): string | null {
  const url = urlIn(text)
  if (!url) return null
  if (SHORT.test(url.hostname)) return url.hostname === 'goo.gl' && !url.pathname.startsWith('/maps') ? null : `https://${url.hostname}${url.pathname}`
  return isMap(url) ? url.href : null
}
/** Whether the link only leads to the real one. */
export const isShortLink = (link: string): boolean => { try { return SHORT.test(new URL(link).hostname) } catch { return false } }
/** Google can ask for consent about cookies first, and holds the real link in that address. */
export function pastConsent(link: string): string {
  try {
    const url = new URL(link)
    return url.hostname.startsWith('consent.google.') ? url.searchParams.get('continue') ?? link : link
  } catch {
    return link
  }
}

const point = (lat: string | undefined, lon: string | undefined): Point | null => {
  const p = { lat: Number(lat), lon: Number(lon) }
  return lat && lon && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? p : null
}
const PAIR = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/
/** "46°22'07.0"N 14°05'44.6"E", which Google writes for a dropped pin. */
const DEGREES = /^\s*\d{1,2}°.*[NS].*\d{1,3}°.*[EW]\s*$/
const decode = (s: string): string => { try { return decodeURIComponent(s.replaceAll('+', ' ')).trim() } catch { return s.replaceAll('+', ' ') } }

/** Reads a long Google Maps link. Null when it is not a link to one place, such as directions or a view of the map. */
export function readGoogleLink(link: string): GoogleLink | null {
  let url: URL
  try { url = new URL(pastConsent(link)) } catch { return null }
  if (!isMap(url)) return null
  const path = url.pathname.split('/').slice(1)
  if (path[1] === 'dir') return null
  // The pin of the place itself is written last. Without one, the numbers behind @ are only the middle of the view.
  const pins = [...url.href.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)]
  let at = point(pins.at(-1)?.[1], pins.at(-1)?.[2])
  const view = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  const near = point(view?.[1], view?.[2])
  const asked = ['query', 'q', 'daddr'].map((k) => url.searchParams.get(k)).find(Boolean) ?? ''
  const text = (['place', 'search'].includes(path[1] ?? '') && path[2] && !path[2].startsWith('@') && !path[2].startsWith('data=') ? decode(path[2]) : asked).trim()
  const id = url.searchParams.get('ftid') ?? url.href.match(/!1s(0x[0-9a-f]+(?::|%3A)0x[0-9a-f]+)/i)?.[1] ?? ''
  const pair = text.match(PAIR) ?? (url.searchParams.get('ll') ?? '').match(PAIR)
  at ??= pair && point(pair[1], pair[2])
  if (PAIR.test(text) || DEGREES.test(text)) return at || near ? { name: '', address: '', at: at ?? near, near, about: null } : null
  if (!text) return at ? { name: '', address: '', at, near, about: null } : null
  if (at) return { name: text, address: '', at, near, about: null }
  const [name, ...rest] = text.split(',')
  return { name: name!.trim(), address: rest.join(',').trim(), at: null, near, about: pointOfId(id.replace(/%3A/i, ':')) }
}
