import type { ReactNode } from 'react'

const GRAIN = [
  'M0 7 C60 3 120 12 190 7 S270 5 300 9', 'M0 15 C50 12 90 20 150 16 S250 11 300 17',
  'M0 25 C40 23 70 30 110 26 C140 20 170 18 200 24 C230 31 270 25 300 26',
  'M0 34 C60 37 110 32 150 35 C180 38 215 35 240 34 S280 36 300 33', 'M0 43 C70 46 140 40 200 44 S280 41 300 44'
]

/** A wooden arrow sign with two nails. */
export function Sign({ flip = false, className = '', children }: { flip?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={'sign ' + className}>
      <div className="wood" aria-hidden="true">
        <svg viewBox="0 0 300 50" preserveAspectRatio="none" className={flip ? 'flip' : ''}>
          {GRAIN.map((d) => <path key={d} d={d} />)}
          <ellipse cx="178" cy="26" rx="11" ry="3.6" />
        </svg>
      </div>
      <span className="nail" aria-hidden="true" />
      <span className="nail low" aria-hidden="true" />
      <div className="label">{children}</div>
    </div>
  )
}

export const SignHeading = ({ flip, children }: { flip?: boolean; children: ReactNode }) => (
  <h2><Sign flip={flip} className="sign-heading">{children}</Sign></h2>
)

/** Map contour lines behind every page. */
export function Contours() {
  const lines = Array.from({ length: 90 }, (_, i) => 40 + i * 44)
  return (
    <div className="contours" aria-hidden="true">
      <svg viewBox="0 0 1280 4000" preserveAspectRatio="xMinYMin slice">
        <g fill="none" stroke="var(--ground-line)" strokeWidth="2" opacity=".45">
          {lines.map((y) => <path key={y} d={`M-20 ${y}C120 ${y - 60} 260 ${y + 50} 430 ${y - 10}S700 ${y - 46} 860 ${y + 14}S1130 ${y + 44} 1300 ${y - 20}`} />)}
        </g>
      </svg>
    </div>
  )
}
