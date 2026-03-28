import { lazy, Suspense } from "react";
import { useWebSocket } from "./hooks/useWebSocket";

const DashboardPage = lazy(() =>
  import("./pages/Dashboard/Dashboard").then((m) => ({ default: m.DashboardPage }))
);

function TrayPopup() {
  const stats = useWebSocket();
  const updatedAt = stats?.timestamp
    ? new Date(stats.timestamp.replace(" ", "T")).toLocaleTimeString()
    : null;
  return (
    <main className="h-screen bg-slate-950 p-3 text-slate-100">
      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold">Live Network Stats</h1>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
            {updatedAt ? `Updated ${updatedAt}` : "Waiting..."}
          </span>
        </div>
        <p
          className="truncate text-xs text-slate-400"
          title={stats?.activeConnectionLabel ?? undefined}
        >
          {stats == null
            ? "Loading connection…"
            : stats.activeConnectionLabel?.trim() || "Unknown connection"}
        </p>
        <div className="grid grid-cols-2 gap-2 text-[13px] leading-tight">
          <div className="rounded-md border border-slate-700 bg-slate-800/60 p-2">
            <span className="text-[10px] text-slate-500">ICMP ping</span>
            <br />
            {stats?.pingMs?.toFixed(0) ?? "--"} ms
          </div>
          <div className="rounded-md border border-indigo-500/30 bg-indigo-950/30 p-2">
            <span className="text-[10px] text-indigo-300/80">Ookla (CLI)</span>
            <br />
            {stats?.speedtestLatencyMs?.toFixed(0) ?? "--"} ms lat
          </div>
          <div className="rounded-md border border-slate-700 bg-slate-800/60 p-2">
            <span className="text-[10px] text-slate-500">Down</span>{" "}
            {stats?.downloadMbps?.toFixed(1) ?? "--"} Mbps
          </div>
          <div className="rounded-md border border-slate-700 bg-slate-800/60 p-2">
            <span className="text-[10px] text-slate-500">Up</span>{" "}
            {stats?.uploadMbps?.toFixed(1) ?? "--"} Mbps
          </div>
        </div>
        {stats && stats.speedtestLatencyMs == null && stats.downloadMbps == null ? (
          <p className="text-[10px] leading-snug text-slate-500">
            Open dashboard → Run speed test (needs Ookla CLI on PATH or in resources/speedtest).
          </p>
        ) : null}
        <button
          onClick={() => {
            if (window.networkMonitorApi) void window.networkMonitorApi.openDashboard();
          }}
          className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Open Dashboard
        </button>
      </div>
    </main>
  );
}

function App() {
  const params = new URLSearchParams(window.location.search);
  const isTray = params.get("view") === "tray";
  if (isTray) return <TrayPopup />;
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
          Loading dashboard…
        </div>
      }
    >
      <DashboardPage />
    </Suspense>
  );
}

export default App;
