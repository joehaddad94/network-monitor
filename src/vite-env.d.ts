/// <reference types="vite/client" />

import type { DowntimeRow, LiveStats, MetricRow, TimeRange } from "./types";

declare global {
  interface Window {
    networkMonitorApi: {
      getLiveStats: () => Promise<LiveStats>;
      getHistory: (range: TimeRange) => Promise<{ metrics: MetricRow[]; downtime: DowntimeRow[] }>;
      exportCsv: () => Promise<string>;
      runSpeedTestNow: () => Promise<{ ok: boolean; stats: LiveStats; error: string | null }>;
      openDashboard: () => Promise<boolean>;
      onLiveStats: (callback: (stats: LiveStats) => void) => () => void;
    };
  }
}

export {};
