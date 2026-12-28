import type { Worker } from 'node:worker_threads'
import type { findTrack } from './tracks'
import type { Asked, Told } from './tracks-worker'
import startWorker from './tracks-worker?nodeWorker'

/** The same as findTrack, on a thread of its own. The thread ends when the way is found. */
export const findTrackAside: typeof findTrack = (mode, from, to, tiles) => new Promise((resolve, reject) => {
  const worker: Worker = startWorker({})
  const tell = (told: Told): void => worker.postMessage(told)
  const end = (finish: () => void): void => { finish(); void worker.terminate() }
  worker.on('error', (error) => end(() => reject(error)))
  worker.on('message', (asked: Asked) => {
    if ('found' in asked) end(() => resolve(asked.found))
    else if ('error' in asked) end(() => reject(new Error(asked.error)))
    else tiles(...asked.at).then((data) => tell({ tile: asked.tile, data }), (error: unknown) => tell({ failed: String(error) }))
  })
  tell({ mode, from, to })
})
