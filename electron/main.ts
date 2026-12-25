import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, Menu, screen } from 'electron';
import { DiskStateStore } from './store';
import { registerIpcHandlers } from './ipcHandlers';

app.setName('JejakGit');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.jejakgit.app');
}

function extractCliRepoArg(argv: string[]): string | null {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  for (const entry of args) {
    const raw = String(entry || '').trim().replace(/^"+|"+$/g, '');
    if (!raw || raw.startsWith('-')) continue;
    try {
      const resolved = path.resolve(raw);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    } catch {
      // ignore invalid cli arg
    }
  }
  return null;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let store: DiskStateStore | null = null;
let disposeIpcHandlers: (() => void) | null = null;
let pendingOpenRepo: string | null = extractCliRepoArg(process.argv);

function buildSplashHtml(version: string): string {
  const safeVersion = version.replace(/[<>&"]/g, '');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: transparent;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
    user-select: none;
  }
  .card {
    width: 100%; height: 100%;
    border-radius: 14px;
    background: radial-gradient(circle at 50% 18%, rgba(16, 185, 129, 0.16), transparent 62%), #090C0C;
    border: 1px solid rgba(52, 211, 153, 0.34);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    box-shadow: inset 0 1px 0 rgba(236, 243, 240, 0.06);
  }
  .emblem {
    width: 52px; height: 52px;
    border-radius: 14px;
    background: linear-gradient(135deg, #15201D 0%, #090C0C 100%);
    border: 1px solid rgba(52, 211, 153, 0.36);
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 26px rgba(16, 185, 129, 0.22);
  }
  .title {
    color: #ECF3F0;
    font-size: 17px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .title span { color: #34D399; font-weight: 500; }
  .meta {
    display: flex; align-items: center; gap: 8px;
    color: #95A8A1;
    font-size: 11.5px;
  }
  .dot {
    width: 7px; height: 7px; border-radius: 50%;
    background: #10B981;
    box-shadow: 0 0 10px #10B981;
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { transform: scale(0.9); opacity: 0.65; }
    50% { transform: scale(1.2); opacity: 1; }
  }
</style>
</head>
<body>
  <div class="card">
    <div class="emblem">
      <svg width="34" height="34" viewBox="0 0 64 64" fill="none">
        <path d="M42 33 C42 24 22 27 22 17" stroke="#ECF3F0" stroke-opacity="0.88" stroke-width="5" stroke-linecap="round" />
        <path d="M42 17 L42 38 A10 10 0 0 1 22 38" stroke="#10B981" stroke-width="5.5" stroke-linecap="round" />
        <circle cx="22" cy="38" r="5" fill="#10B981" stroke="#0D1110" stroke-width="2" />
        <circle cx="22" cy="17" r="4.8" fill="#0D1110" stroke="#ECF3F0" stroke-width="3.2" />
        <circle cx="42" cy="17" r="5.2" fill="#34D399" stroke="#0D1110" stroke-width="2" />
      </svg>
    </div>
    <div class="title">Jejak<span>Git</span></div>
    <div class="meta">
      <span class="dot"></span>
      <span>v${safeVersion} • Restoring workspace...</span>
    </div>
  </div>
</body>
</html>`;
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
}

function createSplashWindow() {
  if (process.env.JEJAKGIT_NO_SPLASH === '1') return;
  splashWindow = new BrowserWindow({
    width: 340,
    height: 220,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    center: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  void splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildSplashHtml(app.getVersion()))}`);
  splashWindow.once('ready-to-show', () => {
    if (mainWindow && mainWindow.isVisible()) {
      closeSplashWindow();
      return;
    }
    splashWindow?.show();
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
  setTimeout(closeSplashWindow, 6000).unref();
}

function isPositionVisible(x?: number, y?: number): boolean {
  if (typeof x !== 'number' || typeof y !== 'number') return false;
  return screen.getAllDisplays().some((d) => {
    const b = d.workArea;
    return x >= b.x - 100 && x < b.x + b.width && y >= b.y - 50 && y < b.y + b.height;
  });
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../build/icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow() {
  if (!store) return;
  const savedBounds = store.getState().windowBounds;
  const useCoords = isPositionVisible(savedBounds.x, savedBounds.y);
  const appIconPath = resolveAppIconPath();
  const cliRepo = pendingOpenRepo;
  pendingOpenRepo = null;

  mainWindow = new BrowserWindow({
    width: savedBounds.width,
    height: savedBounds.height,
    x: useCoords ? savedBounds.x : undefined,
    y: useCoords ? savedBounds.y : undefined,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#090C0C',
    title: 'JejakGit — Git Client',
    ...(appIconPath ? { icon: appIconPath } : {}),
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: '#090C0C',
            symbolColor: '#95A8A1',
            height: 36,
          },
        }
      : process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const }
      : {}),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    closeSplashWindow();
    if (savedBounds.isMaximized) {
      mainWindow?.maximize();
    }
    mainWindow?.show();
  });

  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('jejakgit:window:focus');
    }
  });

  const persistBounds = () => {
    if (!mainWindow || !store) return;
    const isMaximized = mainWindow.isMaximized();
    const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    store.patchState({
      windowBounds: {
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        isMaximized,
      },
    });
  };

  mainWindow.on('resize', persistBounds);
  mainWindow.on('move', persistBounds);
  mainWindow.on('maximize', persistBounds);
  mainWindow.on('unmaximize', persistBounds);

  // Harden navigation
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    if (!targetUrl.startsWith('file://') && !targetUrl.startsWith(devUrl)) {
      event.preventDefault();
    }
  });

  const devServerUrl =
    process.env.VITE_DEV_SERVER_URL || (!app.isPackaged && process.env.NODE_ENV === 'development' ? 'http://localhost:5173' : '');

  if (devServerUrl) {
    const targetUrl = cliRepo
      ? `${devServerUrl}${devServerUrl.includes('?') ? '&' : '?'}openRepo=${encodeURIComponent(cliRepo)}`
      : devServerUrl;
    void mainWindow.loadURL(targetUrl);
  } else {
    void mainWindow.loadFile(
      path.join(__dirname, '../dist/index.html'),
      cliRepo ? { query: { openRepo: cliRepo } } : undefined
    );
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function installMenu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.reload(),
        },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on('second-instance', (_event, commandLine) => {
  const repoFromSecondInstance = extractCliRepoArg(commandLine);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    if (repoFromSecondInstance) {
      mainWindow.webContents.send('jejakgit:app:openRepo', repoFromSecondInstance);
    }
  } else if (repoFromSecondInstance) {
    pendingOpenRepo = repoFromSecondInstance;
  }
});

app.whenReady().then(() => {
  const userDataDir = app.getPath('userData');
  const statePath = path.join(userDataDir, 'jejakgit-state.json');
  store = new DiskStateStore(statePath);
  disposeIpcHandlers = registerIpcHandlers(store, () => mainWindow);
  installMenu();
  createSplashWindow();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  disposeIpcHandlers?.();
  store?.flushSync();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
