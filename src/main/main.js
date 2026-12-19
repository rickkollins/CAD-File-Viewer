'use strict';
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const SUPPORTED = ['.stl', '.3mf', '.obj'];
const isSupported = (p) => typeof p === 'string' && SUPPORTED.includes(path.extname(p).toLowerCase());

// Files requested before the app was ready (macOS open-file, argv).
const pendingFiles = [];
const windows = new Set();

function filesFromArgv(argv) {
  // Skip the executable; the app path (unpackaged runs) is not a model file and is filtered out.
  return argv.slice(1)
    .filter((a) => !a.startsWith('-'))
    .map((a) => path.resolve(a))
    .filter((a) => isSupported(a) && fs.existsSync(a));
}

function createWindow(filePath) {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#1e2227',
    title: 'CAD File Viewer',
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  windows.add(win);
  win.on('closed', () => windows.delete(win));
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  if (filePath) {
    win.webContents.once('did-finish-load', () => sendFile(win, filePath));
  }
  // Open external links in the browser rather than in the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  return win;
}

function sendFile(win, filePath) {
  try {
    const data = fs.readFileSync(filePath);
    const stat = fs.statSync(filePath);
    win.webContents.send('file-opened', {
      name: path.basename(filePath),
      path: filePath,
      size: stat.size,
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    });
    app.addRecentDocument(filePath);
  } catch (err) {
    dialog.showErrorBox('Could not open file', `${filePath}\n\n${err.message}`);
  }
}

/** Open a file: reuse an empty focused window, otherwise open a new one. */
function openFile(filePath) {
  if (!app.isReady()) {
    pendingFiles.push(filePath);
    return;
  }
  const focused = BrowserWindow.getFocusedWindow();
  const target = focused && !focused.__hasModel ? focused : null;
  if (target) {
    sendFile(target, filePath);
    target.__hasModel = true;
  } else {
    const win = createWindow(filePath);
    win.__hasModel = true;
  }
}

async function showOpenDialog(win) {
  const res = await dialog.showOpenDialog(win, {
    title: 'Open 3D model',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '3D models', extensions: ['stl', '3mf', 'obj'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (res.canceled) return;
  res.filePaths.forEach((p, i) => {
    if (i === 0 && win && !win.__hasModel) {
      sendFile(win, p);
      win.__hasModel = true;
    } else {
      openFile(p);
    }
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const send = (channel, ...args) => {
    const w = BrowserWindow.getFocusedWindow();
    if (w) w.webContents.send(channel, ...args);
  };
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => showOpenDialog(BrowserWindow.getFocusedWindow()) },
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        { type: 'separator' },
        { label: 'Save Screenshot…', accelerator: 'CmdOrCtrl+S', click: () => send('menu', 'screenshot') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Fit to View', accelerator: 'F', click: () => send('menu', 'fit') },
        { type: 'separator' },
        { label: 'Isometric', accelerator: '0', click: () => send('menu', 'view-iso') },
        { label: 'Front', accelerator: '1', click: () => send('menu', 'view-front') },
        { label: 'Back', accelerator: '2', click: () => send('menu', 'view-back') },
        { label: 'Left', accelerator: '3', click: () => send('menu', 'view-left') },
        { label: 'Right', accelerator: '4', click: () => send('menu', 'view-right') },
        { label: 'Top', accelerator: '5', click: () => send('menu', 'view-top') },
        { label: 'Bottom', accelerator: '6', click: () => send('menu', 'view-bottom') },
        { type: 'separator' },
        { label: 'Toggle Wireframe', accelerator: 'W', click: () => send('menu', 'wireframe') },
        { label: 'Toggle Edges', accelerator: 'E', click: () => send('menu', 'edges') },
        { label: 'Toggle Grid', accelerator: 'G', click: () => send('menu', 'grid') },
        { label: 'Toggle Perspective / Orthographic', accelerator: 'P', click: () => send('menu', 'projection') },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      role: 'help',
      submenu: [
        { label: 'Project on GitHub', click: () => shell.openExternal('https://github.com/rickkollins/cad-file-viewer') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// --- IPC ---------------------------------------------------------------------
ipcMain.handle('open-dialog', (e) => showOpenDialog(BrowserWindow.fromWebContents(e.sender)));
ipcMain.handle('mark-loaded', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) w.__hasModel = true;
});
ipcMain.handle('save-png', async (e, { dataUrl, suggestedName }) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  const res = await dialog.showSaveDialog(w, {
    title: 'Save screenshot',
    defaultPath: suggestedName,
    filters: [{ name: 'PNG image', extensions: ['png'] }],
  });
  if (res.canceled || !res.filePath) return false;
  fs.writeFileSync(res.filePath, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return true;
});

// --- App lifecycle -----------------------------------------------------------
// macOS delivers files from Finder ("Open With") through this event.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  openFile(filePath);
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  // Windows / Linux: a second launch from the right-click menu forwards its argv here.
  app.on('second-instance', (_event, argv) => {
    const files = filesFromArgv(argv);
    if (files.length) files.forEach(openFile);
    else createWindow();
  });

  app.whenReady().then(() => {
    buildMenu();
    const files = [...pendingFiles, ...filesFromArgv(process.argv)];
    pendingFiles.length = 0;
    if (files.length) files.forEach(openFile);
    else createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
