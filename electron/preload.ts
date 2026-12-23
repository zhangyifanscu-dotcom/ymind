import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type {
  AiChatMessage,
  AiChatResult,
  AiConfigInput,
  AiPublicConfig,
  AiTestResult,
  DesktopAPI,
  MenuCommand,
  OpenedFile
} from './api'

/** Strip Electron's "Error invoking remote method 'x': Error: " wrapper. */
function ipcErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^(?:Error: )+/, '')
}

async function invokeAi<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return (await ipcRenderer.invoke(channel, ...args)) as T
  } catch (error) {
    throw new Error(ipcErrorMessage(error))
  }
}

const api: DesktopAPI = {
  openFileDialog: () => ipcRenderer.invoke('file:open'),
  readFileByPath: (path) => ipcRenderer.invoke('file:read', path),
  readDroppedFile: (file) => ipcRenderer.invoke('file:dropped', webUtils.getPathForFile(file)),
  saveFile: (path, bytes) => ipcRenderer.invoke('file:save', path, bytes),
  saveFileAs: (name, bytes, filters) => ipcRenderer.invoke('file:saveAs', name, bytes, filters),
  saveBinaryFile: (name, bytes) => ipcRenderer.invoke('file:saveBinary', name, bytes),
  setWindowTitle: (title) => ipcRenderer.send('window:title', title),
  setFullScreen: (flag) => ipcRenderer.invoke('window:fullscreen', flag),
  printImage: (dataUrl, title) => ipcRenderer.invoke('window:print', dataUrl, title),
  openLink: (url) => ipcRenderer.send('window:link', url),
  readRecovery: () => ipcRenderer.invoke('recovery:read'),
  writeRecovery: (json) => ipcRenderer.invoke('recovery:write', json),
  clearRecovery: () => ipcRenderer.invoke('recovery:clear'),
  readCustomTemplates: () => ipcRenderer.invoke('templates:read'),
  writeCustomTemplates: (json) => ipcRenderer.invoke('templates:write', json),
  getRecentFiles: () => ipcRenderer.invoke('recent:get'),
  addRecentFile: (path) => ipcRenderer.invoke('recent:add', path),
  removeRecentFile: (path) => ipcRenderer.invoke('recent:remove', path),
  clearRecentFiles: () => ipcRenderer.invoke('recent:clear'),
  openRecentFile: (path) => ipcRenderer.invoke('recent:open', path),
  consumeLaunchFile: () => ipcRenderer.invoke('file:consumeLaunch'),
  getOnboardingSeen: () => ipcRenderer.invoke('onboarding:get'),
  getUpdatePrefs: () => ipcRenderer.invoke('updates:get'),
  setUpdatePrefs: (patch) => ipcRenderer.invoke('updates:set', patch),
  checkForUpdates: (options) => ipcRenderer.invoke('updates:check', options?.manual === true),
  setOnboardingSeen: (seen) => ipcRenderer.invoke('onboarding:set', seen),
  confirmCloseWindow: () => ipcRenderer.send('window:close-confirm'),
  onCloseRequest: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('window:close-request', handler)
    return () => { ipcRenderer.removeListener('window:close-request', handler) }
  },
  onOpenFile: (listener) => {
    const handler = (_event: IpcRendererEvent, file: OpenedFile) => listener(file)
    ipcRenderer.on('file:opened', handler)
    return () => {
      ipcRenderer.removeListener('file:opened', handler)
    }
  },
  onMenuCommand: (listener) => {
    const handler = (_event: IpcRendererEvent, command: MenuCommand) => listener(command)
    ipcRenderer.on('menu:command', handler)
    return () => {
      ipcRenderer.removeListener('menu:command', handler)
    }
  },
  getAiConfig: () => invokeAi<AiPublicConfig>('ai:get-config'),
  saveAiConfig: (input: AiConfigInput) => invokeAi<AiPublicConfig>('ai:save-config', input),
  testAiConnection: (override?: AiConfigInput) =>
    invokeAi<AiTestResult>('ai:test-connection', override),
  runAiChat: (messages: AiChatMessage[], override?: AiConfigInput) =>
    invokeAi<AiChatResult>('ai:run-chat', messages, override)
}
contextBridge.exposeInMainWorld('electronAPI', api)
