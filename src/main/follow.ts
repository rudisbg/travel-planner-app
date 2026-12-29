import { net } from 'electron'
import { isShortLink } from '../shared/google-link'

/**
 * Where a short Google Maps link leads. It stops at the first full address without opening it. net.fetch can't do this,
 * because it doesn't say where it ended up.
 */
export function follow(link: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = net.request({ url: link, redirect: 'manual' })
    const late = setTimeout(() => { request.abort(); reject(new Error('No answer')) }, 10_000)
    const done = (address: string): void => { clearTimeout(late); resolve(address); request.abort() }
    let steps = 0
    request.on('redirect', (_status, _method, address) => {
      if (isShortLink(address) && ++steps < 5) request.followRedirect()
      else done(address)
    })
    request.on('response', () => done(link))
    request.on('error', (error) => { clearTimeout(late); reject(error) })
    request.end()
  })
}
