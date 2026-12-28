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

/** A rating to give. A click on the last star takes the rating back. */
export const Rate = ({ label, rating, onRate }: { label: string; rating: number; onRate: (rating: number) => void }) => (
  <div className="stars rate" role="group" aria-label={label}>
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" aria-label={n === 1 ? '1 star' : `${n} stars`} aria-pressed={n === rating} onClick={() => onRate(n === rating ? 0 : n)}><Star size={28} fill={n <= rating ? 'full' : 'empty'} /></button>
    ))}
  </div>
)
