import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, DesktopEvent } from '../shared/bridge'
const api: Bridge = {
  call: (method, input) => ipcRenderer.invoke('request', method, input),
  subscribe: (fn) => {
    const listener = (_: unknown, e: DesktopEvent) => fn(e)
    ipcRenderer.on('event', listener)
    return () => ipcRenderer.off('event', listener)
  },
}
contextBridge.exposeInMainWorld('interlay', api)
