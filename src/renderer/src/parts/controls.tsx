import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { addDays, dateNumber, dateStyle, dayRange, fullDay, isDay, monthName, readDay, readTime, today, weekdayIndex } from '../../../shared/dates'
import { CURRENCIES, currencyName, priceText, toNumber } from '../../../shared/money'
import { useOnce } from './use-once'

/** A row of buttons where one is chosen. */
export function Choices<T extends string | number>({ label, options, value, onPick }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (value: T) => void
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} className={v === value ? 'main-button' : 'plain-button'} onClick={() => onPick(v)}>{text}</button>
      ))}
    </div>
  )
}

/** A window with a form. Esc asks first once something was filled in, or when the form says that something changed. */
export function Dialog({ title, onClose, onSubmit, changed = false, footer, children }: {
  title: string; onClose: () => void; onSubmit: () => unknown; changed?: boolean; footer: ReactNode; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const typed = useRef(false)
  /** Where the person was typing when they pressed Esc. Null while nothing is asked. */
  const [leaving, setLeaving] = useState<HTMLElement | null>(null)
  const submit = useOnce(onSubmit)
  const leave = (): void => {
    if (leaving) stay()
    else if (typed.current || changed) setLeaving(document.activeElement as HTMLElement)
    else onClose()
  }
  const stay = (): void => { setLeaving(null); leaving!.focus() }
  useEffect(() => {
    const box = ref.current!
    box.showModal()
    return () => box.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); leave() }}
      onKeyDown={(e) => {
        // The browser closes a window at the second Esc in a row, whatever the page says, so Esc is handled here. An open calendar goes first.
        if (e.key !== 'Escape' || e.defaultPrevented || ref.current!.querySelector(':popover-open')) return
        e.preventDefault()
        leave()
      }}>
      <form noValidate onInput={() => { typed.current = true }} onSubmit={(e) => {
        e.preventDefault()
        // A half-typed date or time is still shown but not passed on, so saving would quietly keep the old one.
        const unfinished = e.currentTarget.querySelector<HTMLInputElement>('.date-field input:invalid, .time-field:invalid')
        if (unfinished) unfinished.reportValidity()
        else submit()
      }}>
        <header><h2 id={id}>{title}</h2></header>
        <div className="fields">{children}</div>
        <footer>{leaving ? <>
          <p className="ask">Discard what you filled in?</p>
          <button type="button" className="main-button" autoFocus onClick={stay}>Keep writing</button>
          <button type="button" className="plain-button" onClick={onClose}>Discard</button>
        </> : footer}</footer>
      </form>
    </dialog>
  )
}

export function Field({ label, size = 'half', hint, children }: {
  label: string; size?: 'one' | 'half' | 'all'; hint?: string; children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={'field ' + size}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

/**
 * A day, written the way that is chosen in the settings. The browser's own date field follows the language of
 * Windows, which puts the month first and starts the week on Sunday on many computers.
 */
export function DateField({ id, value, min, max, within, onChange }: {
  id: string; value: string | null; min?: string; max?: string
  /** The days that one without a year is looked for in, when these are not the first and last allowed. */
  within?: [from: string, to: string]
  onChange: (day: string | null) => void
}) {
  const [text, setText] = useState(value ? fullDay(value) : '')
  const [seen, setSeen] = useState(value)
  const { order, mark, hint, words } = dateStyle()
  const field = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  // The form changed the day itself, such as moving the last day along with the first.
  if (seen !== value) {
    setSeen(value)
    if ((value || null) !== readDay(text)) setText(value ? fullDay(value) : '')
  }
  useEffect(() => {
    field.current!.setCustomValidity(!text.trim() || readDay(text) ? '' : `Write the date as ${words}, such as ${fullDay('2027-12-31')}.`)
  }, [text, words])

  const change = (typed: string): void => {
    setText(typed)
    const day = readDay(typed)
    if (day || !typed.trim()) onChange(day)
  }
  const type = (typed: string): void => {
    const grew = typed.length > text.length
    const parts = typed.split(/[\s./-]+/)
    const lengths = order === 'ymd' ? [4, 2] : [2, 2]
    // The next part begins by itself once this one is full.
    const full = parts.length < 3 && parts.every((p, i) => /^\d+$/.test(p) && p.length === lengths[i])
    change((grew && full ? typed + mark : typed).replace(/[\s./-]{2,}/g, mark))
  }
  const tidy = (): void => {
    const from = min ?? today()
    const day = readDay(text, within ?? [from, max ?? addDays(from, 364)])
    if (day) change(fullDay(day))
  }
  return (
    <div className="date-field">
      <input id={id} ref={field} value={text} inputMode="numeric" autoComplete="off" placeholder={hint} onChange={(e) => type(e.target.value)} onBlur={tidy} onKeyDown={(e) => { if (e.key === 'Enter') tidy() }} />
      <button type="button" aria-label="Open a calendar" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5" /></svg>
      </button>
      {open && <MonthPicker field={field.current!} value={value} min={min} max={max} onClose={() => setOpen(false)} onPick={(day) => { change(fullDay(day)); setOpen(false); field.current!.focus() }} />}
    </div>
  )
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const monthOf = (day: string): string => day.slice(0, 7) + '-01'
const nextMonth = (first: string, n: number): string => monthOf(addDays(first, n > 0 ? 32 : -1))

/** One month to pick a day from, with weeks from Monday. It opens over everything, also over the edge of a window. */
function MonthPicker({ field, value, min, max, onPick, onClose }: { field: HTMLElement; value: string | null; min?: string; max?: string; onPick: (day: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const begin = isDay(value) ? value : min && today() < min ? min : max && today() > max ? max : today()
  const [at, setAt] = useState(begin)
  const first = monthOf(at)
  const monday = addDays(first, -((weekdayIndex(first) + 6) % 7))
  const days = dayRange(monday, addDays(monday, 41))
  const allowed = (day: string): boolean => (!min || day >= min) && (!max || day <= max)

  useEffect(() => {
    const el = box.current!
    el.showPopover()
    const f = field.getBoundingClientRect(), size = el.getBoundingClientRect()
    const below = f.bottom + 6 + size.height <= innerHeight || f.top < size.height + 6
    el.style.left = `${Math.max(8, Math.min(f.left, innerWidth - size.width - 8))}px`
    el.style.top = `${Math.max(8, below ? Math.min(f.bottom + 6, innerHeight - size.height - 8) : f.top - 6 - size.height)}px`
  }, [field])
  useEffect(() => { box.current!.querySelector<HTMLElement>('[data-at]')?.focus() }, [at])

  const move = (e: React.KeyboardEvent): void => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!by || !(e.target as HTMLElement).closest('.month-days')) return
    e.preventDefault()
    setAt(addDays(at, by))
  }
  return (
    <div ref={box} popover="auto" className="month-picker" role="group" aria-label="Pick a day" onKeyDown={move} onToggle={(e) => { if (e.newState === 'closed') onClose() }}>
      <div className="row">
        <button type="button" className="plain-button" aria-label="Month before" onClick={() => setAt(nextMonth(first, -1))}>‹</button>
        <b aria-live="polite">{monthName(first)} {first.slice(0, 4)}</b>
        <button type="button" className="plain-button" aria-label="Month after" onClick={() => setAt(nextMonth(first, 1))}>›</button>
      </div>
      <div className="month-week">{WEEK.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="month-days num">
        {days.map((d) => (monthOf(d) !== first ? <span key={d} /> : (
          <button key={d} type="button" tabIndex={d === at ? 0 : -1} data-at={d === at || undefined} aria-label={fullDay(d)} aria-pressed={d === value} aria-disabled={!allowed(d)}
            className={d === today() ? 'today' : undefined} onClick={() => { if (allowed(d)) onPick(d) }}>{dateNumber(d)}</button>
        )))}
      </div>
    </div>
  )
}

/** A time on the 24-hour clock. The browser's own time field shows am and pm when Windows is set to a language that does. */
export function TimeInput({ id, label, value, onChange, onDone }: { id?: string; label?: string; value: string | null; onChange: (time: string | null) => void; onDone?: (time: string | null) => void }) {
  const [text, setText] = useState(value ?? '')
  const [seen, setSeen] = useState(value)
  /** The person left the field with something in it that is no time. */
  const [wrong, setWrong] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  // The form changed the time itself. What is being typed stays as it is.
  if (seen !== value) {
    setSeen(value)
    if ((value || null) !== readTime(text)) { setText(value ?? ''); setWrong(false) }
  }
  useEffect(() => { field.current!.setCustomValidity(!text.trim() || readTime(text) ? '' : TIME_HINT) })
  const type = (typed: string): void => {
    setText(typed)
    setWrong(false)
    // Saved only once it is whole. While typing, it could still become another time.
    if (!onDone) onChange(readTime(typed))
  }
  const tidy = (): void => {
    const time = readTime(text.trim().replace(/[:.]$/, ''))
    setWrong(!time && text.trim() !== '')
    if (time) setText(time)
    if (time || !text.trim()) { onChange(time); onDone?.(time) }
  }
  return <>
    <input id={id} ref={field} className="time-field num" aria-label={label} aria-invalid={wrong || undefined} value={text} inputMode="numeric" autoComplete="off" placeholder="hh:mm"
      onMouseDown={(e) => {
        // Clicking the field selects the time, so typing replaces it.
        if (document.activeElement === field.current) return
        e.preventDefault()
        field.current!.focus()
        field.current!.select()
      }}
      onChange={(e) => type(e.target.value)} onBlur={tidy} onKeyDown={(e) => { if (e.key === 'Enter') tidy() }} />
    {wrong && <small className="wrong" role="alert">{TIME_HINT}</small>}
  </>
}
const TIME_HINT = 'Write the time as 19:30.'

/** A price. A comma and a point both work, and it is written with a comma once the person is done with it. */
export function PriceInput({ id, value, placeholder, onChange }: { id: string; value: string; placeholder?: string; onChange: (typed: string) => void }) {
  const tidy = (): void => { const n = toNumber(value); if (n !== null && Number.isFinite(n) && priceText(n) !== value) onChange(priceText(n)) }
  return <input id={id} inputMode="decimal" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} onBlur={tidy} />
}

const ZONES = Intl.supportedValuesOf('timeZone')
export function ZoneSelect({ id, value, onChange, none }: { id: string; value: string; onChange: (zone: string) => void; none?: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {none && <option value="">{none}</option>}
      {!none && !ZONES.includes(value) && <option value={value}>{value}</option>}
      {ZONES.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
    </select>
  )
}

export const CurrencySelect = ({ id, value, onChange }: { id: string; value: string; onChange: (currency: string) => void }) => (
  <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{CURRENCIES.map((c) => <option key={c} value={c}>{currencyName(c)}</option>)}</select>
)
