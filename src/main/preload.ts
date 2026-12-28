import { contextBridge, ipcRenderer, webUtils } from 'electron'
const names = ['listProjects', 'createProject', 'openProject', 'saveProject', 'importFiles', 'writeAsset', 'peaks', 'lipsync', 'chooseExport', 'exportStart', 'exportFrame', 'exportFinish', 'exportCancel', 'showFile', 'loadMotions', 'saveMotions']
const api: Record<string, unknown> = { pathOf: (f: File) => webUtils.getPathForFile(f) }
for (const n of names) api[n] = (...a: unknown[]) => ipcRenderer.invoke(n, ...a)
contextBridge.exposeInMainWorld('api', api)
