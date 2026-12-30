import type { Result } from '../../../shared/types'

/** Seconds to wait before the next try. The last one is used from then on. */
const WAITS = [3, 8, 20, 60]

/**
 * Asks after a short wait, and again by itself while there is no answer: later and later, and at once when the internet
 * is back. Gives a function that stops it.
 */
export function askAgain<T>(ask: () => Promise<Result<T>>, done: (result: Result<T>) => void, first = 0): () => void {
  let gone = false, busy = false, tries = 0
  let timer = setTimeout(go, first)
  function go(): void {
    busy = true
    void ask().then((result) => {
      if (gone) return
      busy = false
      done(result)
      if (result.ok) stop()
      else timer = setTimeout(go, WAITS[Math.min(tries++, WAITS.length - 1)]! * 1000)
    })
  }
  const back = (): void => {
    if (busy || !tries) return
    clearTimeout(timer)
    go()
  }
  const stop = (): void => {
    gone = true
    clearTimeout(timer)
    window.removeEventListener('online', back)
  }
  window.addEventListener('online', back)
  return stop
}
