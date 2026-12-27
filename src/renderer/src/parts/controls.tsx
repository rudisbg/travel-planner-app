import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { dateStyle, fullDay, readDay } from '../../../shared/dates'
import { CURRENCIES, currencyName } from '../../../shared/money'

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

export function Dialog({ title, onClose, onSubmit, footer, children }: {
  title: string; onClose: () => void; onSubmit: () => void; footer: ReactNode; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const box = ref.current!
    box.showModal()
    return () => box.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <form noValidate onSubmit={(e) => {
        e.preventDefault()
        // A half-typed date is still shown but not passed on, so saving would quietly keep the old one.
        const unfinished = e.currentTarget.querySelector<HTMLInputElement>('.date-field input:invalid')
        if (unfinished) unfinished.reportValidity()
        else onSubmit()
      }}>
        <header><h2 id={id}>{title}</h2></header>
        <div className="fields">{children}</div>
        <footer>{footer}</footer>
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
 * Windows, which puts the month first on many computers, so that one is only used for its calendar.
 */
export function DateField({ id, value, min, max, onChange }: {
  id: string; value: string | null; min?: string; max?: string; onChange: (day: string | null) => void
}) {
  const [text, setText] = useState(value ? fullDay(value) : '')
  const [seen, setSeen] = useState(value)
  const { order, mark, hint, words } = dateStyle()
  const field = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)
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
    const full = order === 'ymd' ? text : text.trim().replace(/^(\d{1,2}\D\d{1,2}\D)(\d{2})$/, (_, start: string, year: string) => `${start}20${year}`)
    const day = readDay(full)
    if (day) change(fullDay(day))
  }
  return (
    <div className="date-field">
      <input id={id} ref={field} value={text} inputMode="numeric" autoComplete="off" placeholder={hint} onChange={(e) => type(e.target.value)} onBlur={tidy} />
      <input ref={picker} className="picker" type="date" tabIndex={-1} aria-hidden="true" min={min} max={max} value={value ?? ''} onChange={(e) => { if (e.target.value) change(fullDay(e.target.value)) }} />
      <button type="button" aria-label="Open a calendar" onClick={() => picker.current!.showPicker()}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5" /></svg>
      </button>
    </div>
  )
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

/** Turns what was typed into a number. Accepts a decimal comma and thousands. Null when empty, NaN when it is not a number. */
export function toNumber(typed: string): number | null {
  const s = typed.replace(/[€$£¥\s'’]/g, '')
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replaceAll(',', ''))
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d{1,3}(\.\d{3}){2,}$/.test(s)) return Number(s.replaceAll('.', '').replace(',', '.'))
  return s === '' ? null : Number(s.replace(',', '.'))
}
