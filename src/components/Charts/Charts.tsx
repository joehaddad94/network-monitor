import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MetricRow } from "../../types";

function formatTime(ts: string): string {
  return new Date(ts.replace(" ", "T")).toLocaleTimeString();
}

function CustomTooltipLabel(label: ReactNode): ReactNode {
  if (label == null || typeof label === "boolean") return "";
  if (typeof label === "string" || typeof label === "number") {
    return new Date(String(label).replace(" ", "T")).toLocaleString();
  }
  return label;
}

function EmptyChartState({ title }: { title: string }) {
  return (
    <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-900/40 text-sm text-slate-400">
      No {title.toLowerCase()} data for this range yet.
    </div>
  );
}

export function LatencyChart({ data }: { data: MetricRow[] }) {
  const hasLatency = data.some(
    (row) => row.ping_ms != null || row.speedtest_latency_ms != null
  );
  if (!hasLatency) return <EmptyChartState title="Latency" />;

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis dataKey="timestamp" tickFormatter={formatTime} stroke="#94a3b8" />
        <YAxis stroke="#94a3b8" />
        <Tooltip
          labelFormatter={CustomTooltipLabel}
          contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", color: "#e2e8f0" }}
        />
        <Legend />
        <Line
          type="monotone"
          dataKey="ping_ms"
          name="ICMP ping (ms)"
          stroke="#38bdf8"
          dot={false}
          strokeWidth={2}
          connectNulls
        />
        <Line
          type="monotone"
          dataKey="speedtest_latency_ms"
          name="Ookla latency (ms)"
          stroke="#fb923c"
          dot={false}
          strokeWidth={2}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SpeedChart({ data }: { data: MetricRow[] }) {
  const hasSpeed = data.some(
    (row) => row.download_mbps != null || row.upload_mbps != null
  );
  if (!hasSpeed) return <EmptyChartState title="Speed" />;

  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis dataKey="timestamp" tickFormatter={formatTime} stroke="#94a3b8" />
        <YAxis stroke="#94a3b8" />
        <Tooltip
          labelFormatter={CustomTooltipLabel}
          contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", color: "#e2e8f0" }}
        />
        <Legend />
        <Area
          type="monotone"
          dataKey="download_mbps"
          name="Download (Mbps)"
          stroke="#22c55e"
          fill="#14532d"
          strokeWidth={2}
          connectNulls
        />
        <Area
          type="monotone"
          dataKey="upload_mbps"
          name="Upload (Mbps)"
          stroke="#a78bfa"
          fill="#4c1d95"
          strokeWidth={2}
          connectNulls
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
