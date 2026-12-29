import { useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useApp, type Place } from '../app-context'
import { AroundContext } from './Side'

const icon = { viewBox: '0 0 24 24', width: 26, height: 26, fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/**
 * The bar at the top of every page, with the way back to all trips. In the Map look it is the first box on the left, and
 * the tabs have a box of their own.
 */
export function Bar({ at, title, dates, tabs, actions, back, about }: {
  at: Place['at']; title: string; dates?: string; tabs?: ReactNode; actions?: ReactNode; back?: ReactNode
  /** A line that only the Map look has, because the Classic one says it on the overview. */
  about?: ReactNode
}) {
  const { go } = useApp()
  const around = useContext(AroundContext)
  const home = at !== 'trips' && (
    <button className="icon-button" aria-label="Home" title="All trips" onClick={() => go({ at: 'trips' })}>
      <svg {...icon}><path d="M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8M10 20v-5.5h4V20" /></svg>
    </button>
  )
  const settings = (
    <button className="icon-button" aria-label="Settings" title="Settings" aria-current={at === 'settings' ? 'page' : undefined} onClick={() => go({ at: 'settings' })}>
      <svg {...icon}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /><circle cx="12" cy="12" r="6.6" /></svg>
    </button>
  )
  if (around) return <>
    {around.column && createPortal(
      <header className={'card trip-box at-' + at}>
        {dates && <div className="dates num">{dates}</div>}
        <h1>{title}</h1>
        {about && <div className="about num">{about}</div>}
        <div className="trip-box-row">{home}{actions}{settings}</div>
        {back}
      </header>, around.column)}
    {tabs && <nav className="card tabs" aria-label="Trip">{tabs}</nav>}
  </>
  return (
    <header className="bar">
      {home}
      <h1>{title}</h1>
      {dates && <div className="dates">{dates}</div>}
      <div className="bar-end">
        {tabs ? <nav aria-label="Trip">{tabs}{actions}</nav> : actions}
        {back}
        {settings}
      </div>
    </header>
  )
}
