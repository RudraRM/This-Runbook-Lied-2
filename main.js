'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const engine = require('./engine');

if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');

let current = null;

ipcMain.handle('analyze', async (_e, text) => (current = await engine.analyze(String(text || ''))));
ipcMain.handle('execute', async (_e, ids) => {
  if (!current) return [];
  const set = new Set(ids);
  // Only commands from the analyzed plan can run; the UI cannot inject its own.
  return engine.execute(current.steps.filter(s => set.has(s.id) && s.runCmd));
});

function create() {
  const w = new BrowserWindow({
    width: 1000, height: 780, minWidth: 760, minHeight: 560, title: 'This Runbook Lied',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  create();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
