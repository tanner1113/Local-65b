import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Tray } from 'electron';
import { DEFAULT_SERVER_PORT } from '@gfs/shared';
import { startServer, type BuiltApp } from '@gfs/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_TITLE = 'Local 65B Grievance File System';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let built: BuiltApp | null = null;
let quitting = false;
let listenPort = Number(process.env.GFS_PORT ?? DEFAULT_SERVER_PORT);

function resolvePort(): number {
  const parsed = Number(process.env.GFS_PORT ?? DEFAULT_SERVER_PORT);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_SERVER_PORT;
}

function resolveClientDist(): string {
  if (process.env.GFS_CLIENT_DIST) {
    return process.env.GFS_CLIENT_DIST;
  }
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'client');
  }
  return path.resolve(__dirname, '../../client/dist');
}

function iconImage() {
  const candidates = [
    path.join(__dirname, '../assets/icon.png'),
    path.join(process.resourcesPath, 'icon.png'),
    path.join(__dirname, 'icon.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return nativeImage.createFromPath(candidate);
    }
  }
  return nativeImage.createEmpty();
}

async function waitForHealth(port: number, timeoutMs = 30_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`The grievance file server did not become ready on port ${port}.`);
}

async function startEmbeddedServer(): Promise<void> {
  listenPort = resolvePort();
  process.env.GFS_ELECTRON = '1';
  process.env.GFS_SERVE_UI = '1';
  process.env.GFS_CLIENT_DIST = resolveClientDist();
  if (app.isPackaged) {
    process.env.GFS_RESOURCES_PATH = process.resourcesPath;
  }

  try {
    built = await startServer({
      host: process.env.GFS_HOST ?? '0.0.0.0',
      port: listenPort,
      logger: !app.isPackaged,
      serveUi: true,
      clientDist: process.env.GFS_CLIENT_DIST,
    });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code !== 'EADDRINUSE') {
      throw error;
    }
  }

  await waitForHealth(listenPort);
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: APP_TITLE,
    icon: iconImage(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  void mainWindow.loadURL(`http://127.0.0.1:${listenPort}`);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray(): void {
  tray = new Tray(iconImage());
  tray.setToolTip(APP_TITLE);
  const startWithWindows = app.getLoginItemSettings().openAtLogin;
  const menu = Menu.buildFromTemplate([
    { label: 'Open', click: () => showMainWindow() },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: startWithWindows,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => showMainWindow());
}

async function shutdownServer(): Promise<void> {
  if (!built) {
    return;
  }
  const current = built;
  built = null;
  await current.app.close();
}

ipcMain.handle('gfs:pickFolder', async () => {
  const options = {
    title: 'Choose a folder',
    properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>,
  };
  const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
  if (result.canceled) {
    return null;
  }
  return result.filePaths[0] ?? null;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    try {
      await startEmbeddedServer();
      createWindow();
      createTray();
    } catch (error) {
      dialog.showErrorBox(APP_TITLE, error instanceof Error ? error.message : 'The program could not start.');
      app.quit();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', (event) => {
  if (quitting && !built) {
    return;
  }
  if (!built) {
    return;
  }
  event.preventDefault();
  quitting = true;
  void shutdownServer().finally(() => {
    app.exit(0);
  });
});
