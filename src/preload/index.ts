import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared/api'
import type { Snapshot, UpdateState } from '../shared/types'

const bridge: Bridge = {
  call: (name, ...args) => ipcRenderer.invoke('call', name, args),
  onChange: (fn) => {
    const listen = (_event: unknown, snapshot: Snapshot, note: string | null): void => fn(snapshot, note)
    ipcRenderer.on('changed', listen)
    return () => ipcRenderer.off('changed', listen)
  },
  onUpdate: (fn) => {
    const listen = (_event: unknown, state: UpdateState): void => fn(state)
    ipcRenderer.on('update', listen)
    return () => ipcRenderer.off('update', listen)
  }
}
contextBridge.exposeInMainWorld('planner', bridge)
