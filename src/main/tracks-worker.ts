import { parentPort } from 'node:worker_threads'
import type { Point } from '../shared/spots'
import type { PathMode } from '../shared/types'
import { findTrack } from './tracks'

// Runs findTrack away from the rest of the app, which would stand still while a long way is worked out. It has no
// internet of its own, so it asks for every tile.

export interface Search { mode: PathMode; from: Point; to: Point }
export type Told = { tile: number; data: Uint8Array | null } | { failed: string } | Search
export type Asked = { tile: number; at: [z: number, x: number, y: number] } | { found: Awaited<ReturnType<typeof findTrack>> } | { error: string }

const waiting = new Map<number, { resolve: (data: Uint8Array | null) => void; reject: (error: Error) => void }>()
let tiles = 0
const say = (message: Asked): void => parentPort!.postMessage(message)

parentPort!.on('message', (told: Told) => {
  if ('tile' in told) {
    waiting.get(told.tile)?.resolve(told.data)
    waiting.delete(told.tile)
  } else if ('failed' in told) {
    for (const { reject } of waiting.values()) reject(new Error(told.failed))
    waiting.clear()
  } else {
    findTrack(told.mode, told.from, told.to, (...at) => new Promise((resolve, reject) => {
      waiting.set(++tiles, { resolve, reject })
      say({ tile: tiles, at })
    })).then((found) => say({ found }), (error: unknown) => say({ error: String(error) }))
  }
})
