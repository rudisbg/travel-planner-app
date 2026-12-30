import { useState } from 'react'

const STAR = 'M12 2.8L14.9 8.9L21.5 9.7L16.6 14.3L17.9 20.9L12 17.6L6.1 20.9L7.4 14.3L2.5 9.7L9.1 8.9Z'
const HALF = 'M12 2.8V17.6L6.1 20.9L7.4 14.3L2.5 9.7L9.1 8.9Z'

const Star = ({ fill, size }: { fill: 'full' | 'half' | 'empty'; size: number }) => (
  <svg className={'star ' + fill} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{fill === 'half' && <path className="part" d={HALF} />}<path d={STAR} /></svg>
)

/** A rating to look at. */
export const Stars = ({ rating, size = 24 }: { rating: number; size?: number }) => (
  <span className="stars" role="img" aria-label={`${rating} of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} fill={rating >= n - 0.25 ? 'full' : rating >= n - 0.75 ? 'half' : 'empty'} />)}
  </span>
)

const inWords = (n: number): string => (n === 0.5 ? 'half a star' : n === 1 ? '1 star' : `${n} stars`)

/** A rating to give. The left half of a star is half of it. A click on the rating it has takes it back. */
export function Rate({ label, rating, onRate }: { label: string; rating: number; onRate: (rating: number) => void }) {
  const [over, setOver] = useState<number | null>(null)
  const shown = over ?? rating
  return (
    <div className="stars rate" role="group" aria-label={label} onMouseLeave={() => setOver(null)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star}>
          <Star size={30} fill={shown >= star ? 'full' : shown >= star - 0.5 ? 'half' : 'empty'} />
          {[star - 0.5, star].map((n) => <button key={n} type="button" aria-label={inWords(n)} title={inWords(n)} aria-pressed={n === rating} onMouseEnter={() => setOver(n)} onClick={() => { setOver(null); onRate(n === rating ? 0 : n) }} />)}
        </span>
      ))}
    </div>
  )
}
