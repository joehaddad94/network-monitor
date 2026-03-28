import { contextBridge, ipcRenderer } from "electron";

type TimeRange = "1h" | "6h" | "24h" | "7d";

const api = {
  getLiveStats: () => ipcRenderer.invoke("stats:get-live"),
  getHistory: (range: TimeRange) => ipcRenderer.invoke("stats:get-history", range),
  exportCsv: () => ipcRenderer.invoke("stats:export-csv"),
  runSpeedTestNow: () => ipcRenderer.invoke("stats:run-speed-test"),
  openDashboard: () => ipcRenderer.invoke("window:open-dashboard"),
  onLiveStats: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => callback(payload);
    ipcRenderer.on("stats:live-update", listener);
    return () => ipcRenderer.removeListener("stats:live-update", listener);
  },
};

contextBridge.exposeInMainWorld("networkMonitorApi", api);
