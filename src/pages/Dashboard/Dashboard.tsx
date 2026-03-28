import { useMemo, useState } from "react";
import { LatencyChart, SpeedChart } from "../../components/Charts/Charts";
import { ExportButton } from "../../components/ExportButton/ExportButton";
import { LiveStatsCards } from "../../components/LiveStats/LiveStats";
import { RunSpeedTestButton } from "../../components/RunSpeedTestButton/RunSpeedTestButton";
import { useHistory } from "../../hooks/useHistory";
import { useWebSocket } from "../../hooks/useWebSocket";
import type { TimeRange } from "../../types";

const ranges: TimeRange[] = ["1h", "6h", "24h", "7d"];

export function DashboardPage() {
  const [range, setRange] = useState<TimeRange>("24h");
  const [actionNotice, setActionNotice] = useState<{ tone: "success" | "error"; text: string } | null>(
    null
  );
  const liveStats = useWebSocket();
  const { metrics, downtime, loading } = useHistory(range);
  const isElectronContext = Boolean(window.networkMonitorApi);
  const rangeLabel = useMemo(() => `Last ${range}`, [range]);

  const onActionStatus = (text: string, tone: "success" | "error" = "success") => {
    setActionNotice({ text, tone });
    setTimeout(() => setActionNotice(null), 5000);
  };

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-5 text-slate-100 md:px-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {!isElectronContext ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
            Live monitoring data only appears in the Electron app window. This browser view does not
            have access to the desktop IPC bridge.
          </div>
        ) : null}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/70 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Network Monitor Dashboard</h1>
              <p className="mt-1 text-sm text-slate-400">
                ICMP ping, Ookla Speedtest CLI (download/upload/latency), and downtime
              </p>
              <p className="mt-1 text-[11px] leading-snug text-emerald-400/85">
                <span className="font-mono text-emerald-300/90">[ui-okla-v2]</span> In{" "}
                <span className="font-medium text-slate-300">Live snapshot</span>, scroll below ping — you
                should see the indigo &quot;Ookla Speedtest CLI&quot; block (upload, Ookla latency, ISP, raw
                JSON). If this line or that block is missing, the window is serving a cached bundle: use
                Ctrl+Shift+R or restart <code className="rounded bg-slate-800 px-1">npm run dev</code>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <RunSpeedTestButton onStatus={onActionStatus} />
              <ExportButton onStatus={onActionStatus} />
            </div>
          </div>
          {actionNotice ? (
            <div
              className={`mt-3 rounded-md border px-3 py-2 text-sm ${
                actionNotice.tone === "success"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              {actionNotice.text}
            </div>
          ) : null}
        </div>

        <LiveStatsCards stats={liveStats} hasIpcBridge={isElectronContext} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
          {ranges.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
                aria-pressed={range === r}
              className={`rounded-md border px-3 py-1 text-sm transition ${
                range === r
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              }`}
            >
              Last {r}
            </button>
          ))}
          </div>
          <p className="text-sm text-slate-400">{rangeLabel}</p>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-center text-slate-400">
            Loading historical data...
          </div>
        ) : (
          <>
            <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
              <h2 className="mb-3 text-lg font-semibold">Download &amp; upload speed</h2>
              <SpeedChart data={metrics} />
            </section>

            <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
              <h2 className="mb-3 text-lg font-semibold">Latency over time</h2>
              <p className="mb-3 text-xs text-slate-500">
                ICMP to 8.8.8.8 (frequent) vs Ookla latency from each Speedtest CLI run (~5 min).
              </p>
              <LatencyChart data={metrics} />
            </section>

            <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
              <h2 className="mb-3 text-lg font-semibold">Downtime Log</h2>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="text-slate-400">
                      <th className="pb-2 pr-4">Start</th>
                      <th className="pb-2 pr-4">End</th>
                      <th className="pb-2 pr-4">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {downtime.length === 0 ? (
                      <tr className="border-t border-slate-800">
                        <td colSpan={3} className="py-4 text-center text-slate-400">
                          No downtime events in this range.
                        </td>
                      </tr>
                    ) : (
                      downtime.map((row) => (
                        <tr key={row.id} className="border-t border-slate-800">
                          <td className="py-2 pr-4">
                            {new Date(row.started_at.replace(" ", "T")).toLocaleString()}
                          </td>
                          <td className="py-2 pr-4">
                            {row.ended_at
                              ? new Date(row.ended_at.replace(" ", "T")).toLocaleString()
                              : "Ongoing"}
                          </td>
                          <td className="py-2 pr-4">{row.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
