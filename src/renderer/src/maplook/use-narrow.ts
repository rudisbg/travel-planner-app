import { useSyncExternalStore } from 'react'

// The same width as in map-look.css, where the boxes go below each other.
const query = window.matchMedia('(max-width: 900px)')

/** Whether the window is too narrow for boxes next to the map. */
export const useNarrow = (): boolean => useSyncExternalStore((tell) => { query.addEventListener('change', tell); return () => query.removeEventListener('change', tell) }, () => query.matches)
