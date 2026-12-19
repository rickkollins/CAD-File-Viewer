'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cadViewer', {
  openDialog: () => ipcRenderer.invoke('open-dialog'),
  markLoaded: () => ipcRenderer.invoke('mark-loaded'),
  savePng: (dataUrl, suggestedName) => ipcRenderer.invoke('save-png', { dataUrl, suggestedName }),
  onFileOpened: (cb) => ipcRenderer.on('file-opened', (_e, file) => cb(file)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action)),
});
