import { useEffect, useId, useRef, type ReactNode } from 'react'

/** A row of buttons where one is chosen. */
export function Choices<T extends string | number>({ label, options, value, onPick }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (value: T) => void
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} className={v === value ? 'plank-button' : 'plain-button'} onClick={() => onPick(v)}>{text}</button>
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
      <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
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

/** Turns what was typed into a number. Accepts a decimal comma. Null when empty, NaN when it is not a number. */
export function toNumber(typed: string): number | null {
  const s = typed.trim().replace(/[€\s]/g, '').replace(',', '.')
  return s === '' ? null : Number(s)
}
