'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rb', {
  analyze: text => ipcRenderer.invoke('analyze', text),
  execute: ids => ipcRenderer.invoke('execute', ids)
});
