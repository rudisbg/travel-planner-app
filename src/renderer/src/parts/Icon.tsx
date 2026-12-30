import type { Way } from '../../../shared/transport'
import type { Kind } from '../../../shared/types'

const PATHS = {
  flight: 'M10.5 13.5 3 11.2l1.4-1.6 7 .4L16 5.2c1-1 2.8-1.5 3.6-.8.7.8.2 2.6-.8 3.6L14 12.6l.4 7-1.6 1.4-2.3-7.5-3.4 3.3.2 2-1.2 1-1.2-2.4L2.5 16l1-1.2 2 .2z',
  train: 'M7 3.5h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-9a2 2 0 0 1 2-2zM5 11h14M9 14.3h.01M15 14.3h.01M8.5 17.5 6.5 21M15.5 17.500l2 3.5',
  bus: 'M5 5.500a1.5 1.5 0 0 1 1.5-1.500h11A1.5 1.5 0 0 1 19 5.500V17H5zM5 12h14M8.5 14.500h.01M15.5 14.500h.01M7 17v2.500M17 17v2.5',
  ferry: 'M4 14.5 12 11l8 3.5-2 4.500M6.5 13V8h11v5M10 8V4.500h4V8M3 20.500c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0',
  car: 'M4 16.500v-4l2-5.500a1.5 1.5 0 0 1 1.4-1h9.200a1.5 1.5 0 0 1 1.4 1l2 5.500v4zM4 12.500h16M7.5 14.500h.01M16.5 14.500h.01M6 16.500v2M18 16.500v2',
  concert: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  activity: 'M4 8.500h16v3a1.8 1.8 0 0 0 0 3.500v3H4v-3a1.8 1.8 0 0 0 0-3.500zM14 8.500v9.5',
  hike: 'M2.5 19 9 7l4 7 2.5-4 6 9z',
  food: 'M7 3.500v7M4.5 3.500V8a2.5 2.5 0 0 0 5 0V3.500M7 10.500v10M17 20.500v-17c-2 1-3 3.5-3 6.500v3h3',
  bed: 'M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 12.500h.01',
  own: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 10a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.400zM3.4 10.500l6.5 1.200M20.6 10.500l-6.5 1.200M12 14.400V21',
  bike: 'M6 12.500a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM18 12.500a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM6 16.500l3.5-7h6M9.5 9.500l3 7H6M12.5 16.500l3-7M18 16.5 15 6.500h2.500M8 7.500h3',
  walk: 'M13 2.800a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.400zM12.5 8.500l-1.5 5.5 3 2.5 1 4.500M11 14l-1 3.500L7.5 21M12.5 8.5 9 10l-1 3.500M12.5 8.500l2 3 3 1',
  moto: 'M5.5 14a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.400zM18.5 14a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.400zM8.7 17.200h4.300l3.2-5.400L14.5 6.500h-3M16 10.500l2.5 3.500M3.5 11.500h6.500l3 5.7',
  hitch: 'M8 11l3.5-7.500a2 2 0 0 1 2 2V9.500h4.800a1.7 1.7 0 0 1 1.7 2l-1.2 6.800a1.7 1.7 0 0 1-1.7 1.400H8zM8 11H4.500v8.700H8',
  transfer: 'M4.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM17.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z',
  chevron: 'M6 9l6 6 6-6',
  grow: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  pen: 'M4 20l1-4.500L16 4.500l3.5 3.500L8.5 19zM13.5 7l3.5 3.5',
  cross: 'M6 6l12 12M18 6 6 18',
  frame: 'M7 3v14h14M3 7h14v14',
  gap: 'M12 7v6M12 16.500h.01M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z'
}
export type IconName = keyof typeof PATHS
export const iconOf = (kind: Kind): IconName => (kind === 'drive' ? 'car' : kind === 'stay' ? 'bed' : kind === 'other' ? 'activity' : kind)
export const iconOfWay = (way: Way | null): IconName => (way === null ? 'gap' : way === 'boat' ? 'ferry' : way === 'other' ? 'transfer' : way)

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
