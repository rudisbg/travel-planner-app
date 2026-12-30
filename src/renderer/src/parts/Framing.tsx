import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { zoomed, moved } from '../../../shared/frames'
import type { Frame, Photo } from '../../../shared/types'
import { photoUrl } from '../app-context'
import { Choices, Dialog } from './controls'

/** Moves and enlarges an image in its box. The box has to cut off what sticks out. */
const styleOf = ({ x, y, zoom }: Exclude<Frame, 'whole'>): CSSProperties => ({ objectPosition: `${x}% ${y}%`, transform: `scale(${zoom})`, transformOrigin: `${x}% ${y}%` })

/** A photo with what somebody chose to see of it. Without that it is up to the box. */
export const Framed = ({ photo, frame, alt = '', onSize }: { photo: Photo; frame: Frame | undefined; alt?: string; onSize?: (width: number, height: number) => void }) => (
  <img src={photoUrl(photo)} alt={alt} loading="lazy" draggable={false} className={frame === undefined ? undefined : frame === 'whole' ? 'whole' : 'framed'} style={frame === undefined || frame === 'whole' ? undefined : styleOf(frame)}
    onLoad={onSize && ((e) => onSize(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))} />
)

const MIDDLE = { x: 50, y: 50, zoom: 1 }
const MOST = 5

/** Where somebody chooses what shows of a photo. The photo itself is never cut. */
export function Framing({ photo, frame, onSave, onClose }: { photo: Photo; frame: Frame | undefined; onSave: (frame: Frame | null) => void; onClose: () => void }) {
  const [whole, setWhole] = useState(frame === 'whole')
  const [at, setAt] = useState(frame === undefined || frame === 'whole' ? MIDDLE : frame)
  const [size, setSize] = useState({ width: 4, height: 3 })
  const box = useRef<HTMLDivElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const zoom = (to: number): void => setAt((f) => zoomed(f, Math.max(1, Math.min(MOST, to)), size, box.current!.getBoundingClientRect()))
  const move = (x: number, y: number): void => setAt((f) => moved(f, { x, y }, size, box.current!.getBoundingClientRect()))
  const drag = (e: PointerEvent): void => {
    if (!last.current) return
    move(e.clientX - last.current.x, e.clientY - last.current.y)
    last.current = { x: e.clientX, y: e.clientY }
  }
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => { e.preventDefault(); if (!whole) zoom(at.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) }
  // React listens to the wheel in a way that can't keep the window from scrolling.
  useEffect(() => {
    const el = box.current!, turn = (e: WheelEvent): void => wheel.current(e)
    el.addEventListener('wheel', turn, { passive: false })
    return () => el.removeEventListener('wheel', turn)
  }, [])
  const now: Frame = whole ? 'whole' : at
  return (
    <Dialog title="Adjust framing" onClose={onClose} changed={JSON.stringify(now) !== JSON.stringify(frame ?? MIDDLE)} onSubmit={() => { onSave(now); onClose() }} footer={<>
      <button className="main-button">Save</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {frame !== undefined && <button type="button" className="link-button push" onClick={() => { onSave(null); onClose() }}>Remove the framing</button>}
    </>}>
      <div className="field all">
        <Choices label="What shows" options={[['part', 'Choose what shows'], ['whole', 'Show whole photo']]} value={whole ? 'whole' : 'part'} onPick={(v) => setWhole(v === 'whole')} />
      </div>
      <div className="field all">
        <div className={'framing' + (whole ? ' still' : '')} ref={box} role="application" aria-label="Drag the photo, or use the arrow keys" tabIndex={0}
          onPointerDown={(e) => { if (whole) return; e.currentTarget.setPointerCapture(e.pointerId); last.current = { x: e.clientX, y: e.clientY } }} onPointerMove={drag} onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }}
          onKeyDown={(e) => {
            const by = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]
            if (!by || whole) return
            e.preventDefault()
            move(by[0]!, by[1]!)
          }}>
          <Framed photo={photo} frame={now} onSize={(width, height) => setSize({ width, height })} />
        </div>
      </div>
      <div className="field all">
        <label className="framing-zoom">Zoom<input type="range" min={1} max={MOST} step={0.05} value={at.zoom} disabled={whole} onChange={(e) => zoom(Number(e.target.value))} /></label>
      </div>
    </Dialog>
  )
}
