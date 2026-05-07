/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

const isDev = Boolean(process.env.ELECTRON_START_URL);

function handleSquirrelEvent() {
  if (process.argv.length === 1) {
    return false;
  }

  const appFolder = path.resolve(process.execPath, '..');
  const rootFolder = path.resolve(appFolder, '..');
  const updateExe = path.join(rootFolder, 'Update.exe');
  const exeName = path.basename(process.execPath);
  const event = process.argv[1];

  const runUpdate = (args) => {
    try {
      spawn(updateExe, args, { detached: true });
    } catch {
      // Squirrel events must exit quickly even if shortcut creation fails.
    }
  };

  if (event === '--squirrel-install' || event === '--squirrel-updated') {
    runUpdate(['--createShortcut', exeName]);
    setTimeout(() => app.quit(), 1000);
    return true;
  }

  if (event === '--squirrel-uninstall') {
    runUpdate(['--removeShortcut', exeName]);
    setTimeout(() => app.quit(), 1000);
    return true;
  }

  if (event === '--squirrel-obsolete') {
    app.quit();
    return true;
  }

  return false;
}

if (handleSquirrelEvent()) {
  return;
}

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    title: 'TRPG 跑团桌面',
    backgroundColor: '#020617',
    icon: path.join(__dirname, '..', 'src', 'app', 'favicon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    mainWindow.loadURL(process.env.ELECTRON_START_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
    return;
  }

  mainWindow.loadFile(path.join(__dirname, '..', 'out', 'index.html'));
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
