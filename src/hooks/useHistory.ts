import { useEffect, useState } from "react";
import type { DowntimeRow, MetricRow, TimeRange } from "../types";

export function useHistory(range: TimeRange): {
  metrics: MetricRow[];
  downtime: DowntimeRow[];
  loading: boolean;
} {
  const [loading, setLoading] = useState(Boolean(window.networkMonitorApi));
  const [metrics, setMetrics] = useState<MetricRow[]>([]);
  const [downtime, setDowntime] = useState<DowntimeRow[]>([]);

  useEffect(() => {
    if (!window.networkMonitorApi) return;
    window.networkMonitorApi
      .getHistory(range)
      .then((data) => {
        setMetrics(data.metrics);
        setDowntime(data.downtime);
      })
      .finally(() => setLoading(false));
  }, [range]);

  return { metrics, downtime, loading };
}
