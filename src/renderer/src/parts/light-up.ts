/** Brings a plan in the calendar into view and lights it up for a moment, so it is easy to see where it went. */
export function lightUp(id: string): void {
  const until = performance.now() + 1500
  const look = (): void => {
    const box = document.querySelector<HTMLElement>(`[data-box="${CSS.escape(id)}"], [data-ride="${CSS.escape(id)}"]`)
    // What was just added is on the page a moment later.
    if (!box) { if (performance.now() < until) requestAnimationFrame(look); return }
    box.scrollIntoView({ block: 'nearest' })
    const glow = (size: number, strength: number): Keyframe => ({ outline: `${size}px solid color-mix(in srgb, var(--route) ${strength}%, transparent)`, outlineOffset: '2px' })
    box.animate([glow(5, 100), glow(5, 100), glow(5, 0)], { duration: 1800, easing: 'ease-out' })
  }
  requestAnimationFrame(look)
}
