import { useRef, useState } from 'react'

/** Something that is saved after every change. A change shows at once, and what is saved takes over when the app has it. */
export function useDraft<T>(saved: T, save: (value: T) => Promise<unknown>): { value: T; change: (fn: (value: T) => T) => void; latest: () => T } {
  const [draft, setDraft] = useState<T | null>(null)
  const value = draft ?? saved
  const newest = useRef(value)
  newest.current = value
  const saving = useRef(0)
  const change = (fn: (value: T) => T): void => {
    const next = fn(newest.current)
    newest.current = next
    setDraft(next)
    saving.current++
    void save(next).then(() => { if (!--saving.current) setDraft(null) })
  }
  return { value, change, latest: () => newest.current }
}
