import { useEffect, useState } from "react";
import type { LiveStats } from "../types";

export function useWebSocket(): LiveStats | null {
  const [stats, setStats] = useState<LiveStats | null>(null);

  useEffect(() => {
    if (!window.networkMonitorApi) return;
    let removeListener = () => {};
    window.networkMonitorApi
      .getLiveStats()
      .then(setStats)
      .catch((err) => {
        console.error("[useWebSocket] getLiveStats failed", err);
      });
    removeListener = window.networkMonitorApi.onLiveStats((payload) => setStats(payload));
    return () => removeListener();
  }, []);

  return stats;
}
