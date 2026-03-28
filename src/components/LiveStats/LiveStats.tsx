import type { LiveStats } from "../../types";

type Props = {
  stats: LiveStats | null;
  hasIpcBridge?: boolean;
};

function format(value: number | null, unit: string): string {
  return value === null ? "--" : `${value.toFixed(2)} ${unit}`;
}

function formatMetricUpdatedAt(value: string | null | undefined): string {
  if (!value) return "No samples yet";
  return `Updated ${new Date(value.replace(" ", "T")).toLocaleTimeString()}`;
}

function pingTone(value: number | null): string {
  if (value === null) return "text-slate-400";
  if (value <= 60) return "text-emerald-300";
  if (value <= 120) return "text-amber-300";
  return "text-rose-300";
}

function formatLoss(pct: number | null | undefined): string {
  if (pct == null) return "—";
  return `${pct.toFixed(1)}%`;
}

export function LiveStatsCards({ stats, hasIpcBridge = true }: Props) {
  const others = stats?.otherConnections ?? [];
  const activeLabel =
    stats == null ? null : stats.activeConnectionLabel?.trim() || "Unknown connection";

  let connectionHelp: string | null = null;
  if (!hasIpcBridge) {
    connectionHelp =
      "Open this app from the Electron desktop window — a plain browser tab cannot read network adapter names.";
  } else if (stats == null) {
    connectionHelp = "Loading live stats from the desktop…";
  }

  return (
    <div className="space-y-3">
      <div className="text-xs text-slate-400">Live snapshot</div>
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
        <p className="text-xs text-slate-400">Active connection</p>
        <p className="mt-0.5 text-sm font-medium text-slate-100">
          {!hasIpcBridge || stats == null ? "—" : activeLabel}
        </p>
        {connectionHelp ? (
          <p className="mt-2 text-[11px] leading-snug text-slate-500">{connectionHelp}</p>
        ) : null}
      </div>

      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
        ICMP ping (8.8.8.8)
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Ping</p>
          <p className={`text-xl font-semibold ${pingTone(stats?.pingMs ?? null)}`}>
            {format(stats?.pingMs ?? null, "ms")}
          </p>
          <p className="mt-1 text-xs text-slate-400">{formatMetricUpdatedAt(stats?.pingUpdatedAt)}</p>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">
            {stats?.pingConnectionLabel ?? "—"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm sm:col-span-2">
          <p className="text-xs text-slate-400">Sample Δ (ICMP)</p>
          <p className="text-xl font-semibold text-slate-200">
            {format(stats?.jitterMs ?? null, "ms")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Change vs previous successful ICMP sample</p>
        </div>
      </div>

      <div className="rounded-lg border border-indigo-500/25 bg-indigo-950/20 px-3 py-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-300/90">
          Ookla Speedtest CLI
        </p>
        <p className="mt-1 text-[11px] leading-snug text-slate-500">
          {stats?.speedtestUpdatedAt
            ? "Values below come from the last successful CLI run (scheduled ~every 5 min or use Run speed test)."
            : "No Ookla sample yet. Install the official CLI, then click Run speed test in the header or wait for the next scheduled run."}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Download</p>
          <p className="text-xl font-semibold text-emerald-300">
            {format(stats?.downloadMbps ?? null, "Mbps")}
          </p>
          <p className="mt-1 text-xs text-slate-400">{formatMetricUpdatedAt(stats?.downloadUpdatedAt)}</p>
          <p className="mt-1 text-[11px] text-slate-500">{stats?.downloadConnectionLabel ?? "—"}</p>
        </div>
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Upload</p>
          <p className="text-xl font-semibold text-violet-300">
            {format(stats?.uploadMbps ?? null, "Mbps")}
          </p>
          <p className="mt-1 text-xs text-slate-400">{formatMetricUpdatedAt(stats?.uploadUpdatedAt)}</p>
          <p className="mt-1 text-[11px] text-slate-500">{stats?.uploadConnectionLabel ?? "—"}</p>
        </div>
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Ookla latency</p>
          <p className={`text-xl font-semibold ${pingTone(stats?.speedtestLatencyMs ?? null)}`}>
            {format(stats?.speedtestLatencyMs ?? null, "ms")}
          </p>
          <p className="mt-1 text-xs text-slate-400">{formatMetricUpdatedAt(stats?.speedtestUpdatedAt)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Ookla jitter</p>
          <p className="text-xl font-semibold text-slate-200">
            {format(stats?.speedtestJitterMs ?? null, "ms")}
          </p>
        </div>
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Packet loss</p>
          <p className="text-xl font-semibold text-amber-300">
            {formatLoss(stats?.speedtestPacketLossPct ?? null)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Public IP (test)</p>
          <p className="truncate text-sm font-medium text-slate-200" title={stats?.speedtestExternalIp ?? ""}>
            {stats?.speedtestExternalIp ?? "—"}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
        <p className="text-xs text-slate-400">ISP &amp; server</p>
        <p className="mt-1 text-sm text-slate-200">{stats?.speedtestIsp ?? "—"}</p>
        <p className="mt-1 text-[11px] text-slate-400">
          {stats?.speedtestServerName ? (
            <>
              <span className="text-slate-300">{stats.speedtestServerName}</span>
              {stats.speedtestServerLocation ? (
                <span className="text-slate-500"> · {stats.speedtestServerLocation}</span>
              ) : null}
            </>
          ) : (
            "—"
          )}
        </p>
        {stats?.speedtestResultUrl ? (
          <a
            href={stats.speedtestResultUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-[11px] text-indigo-400 hover:text-indigo-300"
          >
            View result on speedtest.net →
          </a>
        ) : null}
      </div>

      {stats?.speedtestJson ? (
        <details className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <summary className="cursor-pointer text-xs font-medium text-slate-300">
            Raw Ookla JSON (last run)
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-slate-950/80 p-2 text-[10px] leading-relaxed text-slate-400">
            {stats.speedtestJson}
          </pre>
        </details>
      ) : null}

      {others.length > 0 ? (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3 shadow-sm">
          <p className="text-xs text-slate-400">Other adapters</p>
          <ul className="mt-2 max-h-32 space-y-1.5 overflow-y-auto text-[11px] text-slate-400">
            {others.map((c) => (
              <li
                key={c.name}
                className="flex flex-col gap-0.5 border-b border-slate-800/80 pb-1.5 last:border-0 last:pb-0"
              >
                <span className="font-medium text-slate-300">{c.name}</span>
                <span>
                  {c.status}
                  {c.description ? ` · ${c.description}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
