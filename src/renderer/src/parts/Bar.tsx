import type { ReactNode } from 'react'
import { useApp, type Place } from '../app-context'

const icon = { viewBox: '0 0 24 24', width: 26, height: 26, fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/** The green bar at the top of every page, with the way back to all trips. */
export function Bar({ at, title, dates, children }: { at: Place['at']; title: string; dates?: string; children?: ReactNode }) {
  const { go } = useApp()
  return (
    <header className="bar">
      {at !== 'trips' && (
        <button className="icon-button" aria-label="Home" title="All trips" onClick={() => go({ at: 'trips' })}>
          <svg {...icon}><path d="M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8M10 20v-5.5h4V20" /></svg>
        </button>
      )}
      <h1>{title}</h1>
      {dates && <div className="dates">{dates}</div>}
      <div className="bar-end">
        {children}
        <button className="icon-button" aria-label="Settings" title="Settings" aria-current={at === 'settings' ? 'page' : undefined} onClick={() => go({ at: 'settings' })}>
          <svg {...icon}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /><circle cx="12" cy="12" r="6.6" /></svg>
        </button>
      </div>
    </header>
  )
}
