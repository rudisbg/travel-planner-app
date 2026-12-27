import type { Kind } from '../../../shared/types'

const PATHS = {
  flight: 'M10.5 13.5 3 11.2l1.4-1.6 7 .4L16 5.2c1-1 2.8-1.5 3.6-.8.7.8.2 2.6-.8 3.6L14 12.6l.4 7-1.6 1.4-2.3-7.5-3.4 3.3.2 2-1.2 1-1.2-2.4L2.5 16l1-1.2 2 .2z',
  train: 'M7 3.5h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-9a2 2 0 0 1 2-2zM5 11h14M9 14.3h.01M15 14.3h.01M8.5 17.5 6.500 21M15.500 17.500l2 3.500',
  bus: 'M5 5.500a1.500 1.500 0 0 1 1.500-1.500h11A1.500 1.500 0 0 1 19 5.500V17H5zM5 12h14M8.500 14.500h.01M15.500 14.500h.01M7 17v2.500M17 17v2.500',
  ferry: 'M4 14.500 12 11l8 3.500-2 4.500M6.500 13V8h11v5M10 8V4.500h4V8M3 20.500c1.500-1.300 3-1.300 4.500 0s3 1.300 4.500 0 3-1.300 4.500 0 3 1.300 4.500 0',
  car: 'M4 16.500v-4l2-5.500a1.500 1.500 0 0 1 1.400-1h9.200a1.500 1.500 0 0 1 1.400 1l2 5.500v4zM4 12.500h16M7.500 14.500h.01M16.500 14.500h.01M6 16.500v2M18 16.500v2',
  concert: 'M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z',
  activity: 'M4 8.500h16v3a1.800 1.800 0 0 0 0 3.500v3H4v-3a1.800 1.800 0 0 0 0-3.500zM14 8.500v9.500',
  hike: 'M2.500 19 9 7l4 7 2.500-4 6 9z',
  food: 'M7 3.500v7M4.500 3.500V8a2.500 2.500 0 0 0 5 0V3.500M7 10.500v10M17 20.500v-17c-2 1-3 3.500-3 6.500v3h3',
  bed: 'M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 12.500h.01',
  gap: 'M12 7v6M12 16.500h.01M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z'
}
export type IconName = keyof typeof PATHS
export const iconOf = (kind: Kind): IconName => (kind === 'drive' ? 'car' : kind === 'stay' ? 'bed' : kind === 'other' ? 'activity' : kind)

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
