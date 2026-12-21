import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from './shared'

contextBridge.exposeInMainWorld('mail', {
  list: (limit) => ipcRenderer.invoke('list', limit),
  warm: (refs) => ipcRenderer.invoke('warm', refs),
  body: (ref) => ipcRenderer.invoke('body', ref),
  act: (ref, action) => ipcRenderer.invoke('act', ref, action),
  compose: (accountId) => ipcRenderer.invoke('compose', accountId),
  prioritize: (refs) => ipcRenderer.invoke('prioritize', refs),
  settings: () => ipcRenderer.invoke('settings'),
} satisfies Bridge)
