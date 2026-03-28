import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  session,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import { Parser } from "json2csv";
import {
  getAllRowsForExport,
  getDowntimeSince,
  getLatestStats,
  getMetricsSince,
  initDatabase,
} from "./database.js";
import { runManualSpeedProbe, startMonitoring, stopMonitoring } from "./monitor.js";
import { getNetworkSnapshot } from "./networkInfo.js";

type TimeRange = "1h" | "6h" | "24h" | "7d";

/** Passed when Windows starts the app via login item — tray only, no dashboard flash. */
const BACKGROUND_START_ARG = "--background";

let dashboardWindow: BrowserWindow | null = null;
let trayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

// Only enforce single-instance for packaged installs. In dev, a stale Electron process
// would otherwise cause `electron .` to exit immediately (code 0) and you get confusing
// blank windows or no reload from the new dev server.
if (app.isPackaged) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    process.exit(0);
  }
  app.on("second-instance", () => {
    if (dashboardWindow) {
      if (!dashboardWindow.isVisible()) dashboardWindow.show();
      dashboardWindow.focus();
    } else {
      const win = createDashboardWindow();
      win.show();
      win.focus();
    }
  });
}

const isDev = !app.isPackaged;

type AppSettings = {
  openAtLogin: boolean;
};

function settingsPath(): string {
  return path.join(app.getPath("userData"), "settings.json");
}

function readSettings(): AppSettings {
  try {
    const raw = fs.readFileSync(settingsPath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { openAtLogin: true, ...parsed };
  } catch {
    return { openAtLogin: true };
  }
}

function writeSettings(s: AppSettings): void {
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2), "utf8");
}

function applyStartupRegistration(): void {
  if (!app.isPackaged) return;
  const { openAtLogin } = readSettings();
  try {
    app.setLoginItemSettings({
      openAtLogin,
      path: process.execPath,
      args: openAtLogin ? [BACKGROUND_START_ARG] : [],
    });
  } catch (err) {
    console.error("[main] setLoginItemSettings failed", err);
  }
}

function shouldStartInBackground(): boolean {
  return process.argv.includes(BACKGROUND_START_ARG);
}

function buildCsp(): string {
  const connectSources = isDev
    ? ["'self'", "http://localhost:5173", "ws://localhost:5173", "https://fast.com", "https://api.fast.com"]
    : ["'self'", "https://fast.com", "https://api.fast.com"];

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    // Keep styles compatible with Vite/Tailwind in development.
    `style-src 'self' 'unsafe-inline' ${isDev ? "http://localhost:5173" : ""}`.trim(),
    // Vite React dev injects an inline preamble script; allow it only in development.
    `script-src 'self' ${isDev ? "'unsafe-inline' http://localhost:5173" : ""}`.trim(),
  ].join("; ");
}

function registerContentSecurityPolicy(): void {
  // In development the renderer loads from the Vite dev server. Injecting a strict CSP on *every*
  // response breaks module workers, dynamic imports, and sometimes chunk URLs after a hard reload
  // ("Not allowed to load local resource: file:///…", white screen). Production uses loadFile(file://)
  // and still gets this policy.
  if (isDev) return;

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = details.responseHeaders ?? {};
    responseHeaders["Content-Security-Policy"] = [buildCsp()];
    callback({ responseHeaders });
  });
}

function resolveHtml(): string {
  return path.join(app.getAppPath(), "dist", "index.html");
}

function resolvePreload(): string {
  return path.join(app.getAppPath(), "dist-electron", "electron", "preload.cjs");
}

function createDashboardWindow(): BrowserWindow {
  dashboardWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    show: false,
    title: "Network Monitor Dashboard",
    webPreferences: {
      preload: resolvePreload(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    void dashboardWindow.loadURL("http://localhost:5173/");
  } else {
    void dashboardWindow.loadFile(resolveHtml());
  }

  dashboardWindow.once("ready-to-show", () => {
    if (!shouldStartInBackground()) {
      dashboardWindow?.show();
      dashboardWindow?.focus();
    }
    console.log(
      `[main] Dashboard ready${shouldStartInBackground() ? " (started in background for tray-only)" : " and shown"}`
    );
  });

  dashboardWindow.webContents.on("did-fail-load", (_event, code, description, validatedURL) => {
    console.error("[main] Dashboard failed to load", { code, description, validatedURL });
  });

  dashboardWindow.webContents.on("did-finish-load", () => {
    console.log("[main] Dashboard finished loading");
  });

  dashboardWindow.on("close", (e) => {
    e.preventDefault();
    dashboardWindow?.hide();
  });

  return dashboardWindow;
}

function createTrayWindow(): BrowserWindow {
  trayWindow = new BrowserWindow({
    width: 330,
    height: 420,
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: resolvePreload(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    void trayWindow.loadURL("http://localhost:5173/?view=tray");
  } else {
    void trayWindow.loadFile(resolveHtml(), { query: { view: "tray" } });
  }

  trayWindow.on("blur", () => trayWindow?.hide());
  return trayWindow;
}

function getRangeStart(range: TimeRange): Date {
  const now = new Date();
  const map: Record<TimeRange, number> = {
    "1h": 1,
    "6h": 6,
    "24h": 24,
    "7d": 24 * 7,
  };
  return new Date(now.getTime() - map[range] * 60 * 60 * 1000);
}

function toLocalSqlTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

type EnrichedLiveStats = ReturnType<typeof getLatestStats> & {
  activeConnectionLabel: string;
  otherConnections: { name: string; status: string; description: string }[];
};

async function enrichLiveStats(): Promise<EnrichedLiveStats> {
  const base = getLatestStats();
  try {
    const net = await getNetworkSnapshot();
    const label = net.activeLabel.trim() || "Unknown connection";
    return {
      ...base,
      activeConnectionLabel: label,
      otherConnections: net.otherAdapters.map((a) => ({
        name: a.name,
        status: a.status,
        description: a.description,
      })),
    };
  } catch (err) {
    console.error("[main] enrichLiveStats failed", err);
    return {
      ...base,
      activeConnectionLabel: "Unknown connection",
      otherConnections: [],
    };
  }
}

function registerIpc(): void {
  ipcMain.handle("stats:get-live", () => enrichLiveStats());
  ipcMain.handle("stats:get-history", (_event: IpcMainInvokeEvent, range: TimeRange) => {
    const start = toLocalSqlTimestamp(getRangeStart(range));
    return {
      metrics: getMetricsSince(start),
      downtime: getDowntimeSince(start),
    };
  });
  ipcMain.handle("window:open-dashboard", () => {
    if (!dashboardWindow) createDashboardWindow();
    dashboardWindow?.show();
    dashboardWindow?.focus();
    trayWindow?.hide();
    return true;
  });
  ipcMain.handle("stats:export-csv", () => {
    const all = getAllRowsForExport();
    const parser = new Parser();
    const csvMetrics = parser.parse(all.metrics);
    const csvDowntime = parser.parse(all.downtime);
    const filePath = path.join(app.getPath("documents"), `network-monitor-export-${Date.now()}.csv`);
    fs.writeFileSync(
      filePath,
      `# Metrics\n${csvMetrics}\n\n# Downtime\n${csvDowntime}\n`,
      "utf8"
    );
    return filePath;
  });
  ipcMain.handle("stats:run-speed-test", async () => {
    console.log("[main] Manual speed test requested");
    const ok = await runManualSpeedProbe(async () => {
      const stats = await enrichLiveStats();
      trayWindow?.webContents.send("stats:live-update", stats);
      dashboardWindow?.webContents.send("stats:live-update", stats);
    });
    const stats = await enrichLiveStats();
    if (!ok) {
      console.warn("[main] Manual speed test failed or returned no data");
    } else {
      console.log("[main] Manual speed test succeeded");
    }
    return {
      ok,
      stats,
      error: ok
        ? null
        : "Speed test failed. Install Ookla Speedtest CLI (https://www.speedtest.net/apps/cli), add it to PATH, or set SPEEDTEST_CLI to the executable path. On Windows, place speedtest.exe in resources/speedtest/ when packaging.",
    };
  });
}

function buildTrayContextMenu(): Menu {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "Open Dashboard",
      click: () => {
        dashboardWindow?.show();
        dashboardWindow?.focus();
      },
    },
    { type: "separator" },
  ];

  if (app.isPackaged) {
    template.push({
      label: "Start automatically when you sign in",
      type: "checkbox",
      checked: readSettings().openAtLogin,
      click: (item) => {
        const openAtLogin = item.checked;
        writeSettings({ openAtLogin });
        try {
          app.setLoginItemSettings({
            openAtLogin,
            path: process.execPath,
            args: openAtLogin ? [BACKGROUND_START_ARG] : [],
          });
        } catch (err) {
          console.error("[main] setLoginItemSettings failed", err);
        }
        tray?.setContextMenu(buildTrayContextMenu());
      },
    });
    template.push({ type: "separator" });
  }

  template.push({
    label: "Quit",
    click: () => {
      app.quit();
    },
  });

  return Menu.buildFromTemplate(template);
}

function createTray(): void {
  const empty = nativeImage.createEmpty();
  tray = new Tray(empty);
  tray.setToolTip("Network Monitor");
  tray.setContextMenu(buildTrayContextMenu());
  tray.on("click", () => {
    if (!trayWindow) return;
    if (trayWindow.isVisible()) {
      trayWindow.hide();
      return;
    }
    const trayBounds = tray?.getBounds();
    const windowBounds = trayWindow.getBounds();
    if (trayBounds) {
      const x = Math.round(trayBounds.x + trayBounds.width / 2 - windowBounds.width / 2);
      const y = Math.round(trayBounds.y + trayBounds.height);
      trayWindow.setPosition(x, y, false);
    }
    trayWindow.show();
    trayWindow.focus();
  });
}

app.whenReady().then(() => {
  console.log("[main] App ready, initializing");
  registerContentSecurityPolicy();
  initDatabase();
  applyStartupRegistration();
  registerIpc();
  createDashboardWindow();
  createTrayWindow();
  createTray();

  startMonitoring({
    onUpdate: async () => {
      const stats = await enrichLiveStats();
      const pingText = stats.pingMs === null ? "PING --" : `PING ${Math.round(stats.pingMs)}ms`;
      tray?.setTitle(pingText);
      tray?.setToolTip(`Network Monitor | ${pingText}`);
      trayWindow?.webContents.send("stats:live-update", stats);
      dashboardWindow?.webContents.send("stats:live-update", stats);
    },
  });
});

app.on("window-all-closed", () => {});

app.on("before-quit", () => {
  stopMonitoring();
});
