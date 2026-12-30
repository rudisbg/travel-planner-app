import { useRef } from 'react'

/** Ignores a second press while the first one is still being saved, so a double click doesn't add something twice. */
export function useOnce<A extends unknown[]>(work: (...args: A) => unknown, rest = 200): (...args: A) => void {
  const busy = useRef(false)
  return (...args) => {
    if (busy.current) return
    busy.current = true
    // A form that closes is still there for a moment after it saved.
    void Promise.resolve(work(...args)).finally(() => setTimeout(() => { busy.current = false }, rest))
  }
}
