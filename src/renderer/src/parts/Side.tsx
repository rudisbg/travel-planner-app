import { createContext, useContext, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** The part of the way that is pointed out. "away" draws a flight from or to home all the way. */
export interface Lit { part: string; away: boolean }
/** What a page can reach of the Map look around it: the column on the left, and the map behind it. */
export interface Around {
  column: HTMLElement | null
  light: (lit: Lit | null) => void
  /** Says how much of the window is covered from below, in pixels, so the map shows the trip in the rest. Null when that is as usual. */
  cover: (pixels: number | null) => void
}
/** Null in the Classic look. */
export const AroundContext = createContext<Around | null>(null)
export const useOnMap = (): boolean => useContext(AroundContext) !== null

/**
 * Goes into a box in the left column in the Map look, and stays where it is in the Classic one. With "card" it is a box
 * there as well.
 */
export function Side({ children, className = '', label, card = false }: { children: ReactNode; className?: string; label?: string; card?: boolean }) {
  const around = useContext(AroundContext)
  if (!around) return card ? <section className={'card ' + className} aria-label={label}>{children}</section> : <>{children}</>
  return around.column && createPortal(<section className={'card side-box ' + className} aria-label={label}>{children}</section>, around.column)
}

/** Tells the map behind the page how high a box at the bottom reaches. While that is off, the map stays as it was with "keep", or else goes back to the usual room. */
export function useCover(box: { current: HTMLElement | null }, on: boolean, keep: boolean): void {
  const cover = useContext(AroundContext)?.cover
  useLayoutEffect(() => {
    if (!cover || !on) return
    const see = new ResizeObserver(() => { if (box.current) cover(Math.round(innerHeight - box.current.getBoundingClientRect().top)) })
    see.observe(box.current!)
    see.observe(document.documentElement)
    return () => { see.disconnect(); if (!keep) cover(null) }
  }, [cover, on, keep, box])
  useEffect(() => () => cover?.(null), [cover])
}

/** Points out one part of the way on the map behind the page. */
export function useLight(part: string | null, away: boolean): void {
  const light = useContext(AroundContext)?.light
  useEffect(() => {
    light?.(part === null ? null : { part, away })
    return () => light?.(null)
  }, [light, part, away])
}
