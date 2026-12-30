import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { INSURANCES, INSURANCE_LABEL, type Insurance } from '../../../shared/transport'
import { TimeInput } from './controls'
import { priceText, toNumber } from '../../../shared/money'

// Fields that save by themselves once the person is done with them, for pages without a save button.

type Extra = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>

/** Keeps what is being typed, and follows along when the saved value changes from outside. */
function useTyped(value: string): [string, (typed: string) => void] {
  const [typed, setTyped] = useState(value)
  const [seen, setSeen] = useState(value)
  if (seen !== value) { setSeen(value); setTyped(value) }
  return [typed, setTyped]
}

export function TextField({ label, value, onSave, className, ...rest }: Extra & { label: string; value: string; onSave: (value: string) => void }) {
  const [typed, setTyped] = useTyped(value)
  const save = (): void => { if (typed.trim() !== value) onSave(typed.trim()) }
  return (
    <label className={className}><span className="label">{label}</span>
      <input {...rest} value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
    </label>
  )
}

/** A number, or nothing. Something that is not a number stays in sight, marked, and is not saved. */
export function NumberField({ label, value, onSave, whole = false, min = 0, className, ...rest }: Extra & {
  label: string; value: number | null; onSave: (value: number | null) => void; whole?: boolean; min?: number
}) {
  const [typed, setTyped] = useTyped(priceText(value))
  const n = toNumber(typed)
  const wrong = n !== null && (!Number.isFinite(n) || n < min || (whole && !Number.isInteger(n)))
  const save = (): void => {
    if (wrong) return
    setTyped(priceText(n))
    if (n !== value) onSave(n)
  }
  return (
    <label className={className}><span className="label">{label}</span>
      <input {...rest} inputMode={whole ? 'numeric' : 'decimal'} aria-invalid={wrong || undefined} value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
    </label>
  )
}

export function TimeField({ label, value, onSave }: { label: string; value: string | null; onSave: (value: string | null) => void }) {
  const [typed, setTyped] = useState(value)
  const [seen, setSeen] = useState(value)
  if (seen !== value) { setSeen(value); setTyped(value) }
  return <label><span className="label">{label}</span><TimeInput value={typed} onChange={setTyped} onDone={(time) => { if (time !== value) onSave(time) }} /></label>
}

export function NotesField({ label, value, placeholder, rows, onSave }: { label: string; value: string; placeholder?: string; rows?: number; onSave: (value: string) => void }) {
  const [typed, setTyped] = useTyped(value)
  return (
    <label className="wide"><span className="label">{label}</span>
      <textarea value={typed} rows={rows} placeholder={placeholder} onChange={(e) => setTyped(e.target.value)} onBlur={() => { if (typed !== value) onSave(typed) }} />
    </label>
  )
}

/** Buttons joined into one, for a choice between a few short words. */
export const Switch = <T extends string>({ label, options, value, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (value: T) => void }) => (
  <div className="segs" role="group" aria-label={label}>
    {options.map(([v, text]) => <button key={v} type="button" className="seg" aria-pressed={v === value} onClick={() => { if (v !== value) onPick(v) }}>{text}</button>)}
  </div>
)
export const insuranceOptions = (known: (i: Insurance) => boolean): [Insurance, string][] => INSURANCES.filter(known).map((i) => [i, INSURANCE_LABEL[i]])

export const Check = ({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) => (
  <label className="check"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>
)

export function Stepper({ label, less, more, onLess, onMore, onType, children }: {
  label: string; less: string; more: string; onLess: () => void; onMore: () => void; children: string
  /** For a number that can also be typed. */
  onType?: (n: number) => void
}) {
  return (
    <div className="stepper">
      <span className="label">{label}</span>
      <div>
        <button type="button" className="plain-button" aria-label={less} onClick={onLess}>−</button>
        {onType ? <TypedNumber label={label} value={children} onType={onType} /> : <b className="num">{children}</b>}
        <button type="button" className="plain-button" aria-label={more} onClick={onMore}>+</button>
      </div>
    </div>
  )
}

/** Whatever is no number of at least one goes back to what it was. */
function TypedNumber({ label, value, onType }: { label: string; value: string; onType: (n: number) => void }) {
  const [typed, setTyped] = useTyped(value)
  const save = (): void => {
    setTyped(value)
    if (/^\d{1,3}$/.test(typed.trim()) && Number(typed) > 0 && typed.trim() !== value) onType(Number(typed))
  }
  return <input className="num" aria-label={label} inputMode="numeric" autoComplete="off" value={typed} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
}
