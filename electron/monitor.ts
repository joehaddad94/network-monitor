import ping from "ping";
import {
  endLatestOpenDowntime,
  insertPingMetric,
  insertSpeedMetric,
  startDowntime,
} from "./database.js";
import { getNetworkSnapshot } from "./networkInfo.js";
import {
  bandwidthBpsToMbps,
  mbpsFromBytesElapsed,
  runOoklaSpeedtest,
} from "./speedtestCli.js";

type MonitorCallbacks = {
  onUpdate: () => void | Promise<void>;
};

let lastPingMs: number | null = null;
let downtimeOpen = false;
let pingTimer: NodeJS.Timeout | undefined;
let speedTimer: NodeJS.Timeout | undefined;
let consecutivePingFailures = 0;
let consecutivePingSuccesses = 0;

const DOWNTIME_OPEN_FAILURE_THRESHOLD = 2;
const DOWNTIME_CLOSE_SUCCESS_THRESHOLD = 2;

function nowIsoLocalOffset(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function runPingProbe(onUpdate: () => void | Promise<void>): Promise<void> {
  try {
    const probe = await ping.promise.probe("8.8.8.8", {
      timeout: 5,
    });

    const { connectionLabel } = await getNetworkSnapshot();
    const timestamp = nowIsoLocalOffset();
    const isAlive = probe.alive;
    const pingMs = isAlive && typeof probe.time === "number" ? probe.time : null;
    const jitterMs =
      isAlive && lastPingMs !== null && pingMs !== null ? Math.abs(pingMs - lastPingMs) : 0;
    insertPingMetric({
      timestamp,
      pingMs,
      jitterMs,
      pingSuccess: isAlive,
      connectionLabel,
    });

    if (!isAlive) {
      consecutivePingFailures += 1;
      consecutivePingSuccesses = 0;
    } else {
      consecutivePingSuccesses += 1;
      consecutivePingFailures = 0;
    }

    if (!downtimeOpen && consecutivePingFailures >= DOWNTIME_OPEN_FAILURE_THRESHOLD) {
      startDowntime(
        timestamp,
        `Ping failed to 8.8.8.8 (${DOWNTIME_OPEN_FAILURE_THRESHOLD} consecutive failures)`
      );
      downtimeOpen = true;
    }
    if (downtimeOpen && consecutivePingSuccesses >= DOWNTIME_CLOSE_SUCCESS_THRESHOLD) {
      endLatestOpenDowntime(timestamp);
      downtimeOpen = false;
    }

    if (isAlive && pingMs !== null) {
      lastPingMs = pingMs;
    }

    await Promise.resolve(onUpdate());
  } catch {
    // Keep monitor resilient if ping probe fails unexpectedly.
  }
}

async function runSpeedProbe(onUpdate: () => void | Promise<void>): Promise<boolean> {
  try {
    const r = await runOoklaSpeedtest();
    if (!r) return false;
    const dl = bandwidthBpsToMbps(r.download.bandwidth);
    const ul = bandwidthBpsToMbps(r.upload.bandwidth);
    if (!Number.isFinite(dl) || dl <= 0) return false;

    const ulFromTotals = mbpsFromBytesElapsed(r.upload.bytes, r.upload.elapsed);
    const dlFromTotals = mbpsFromBytesElapsed(r.download.bytes, r.download.elapsed);
    if (ulFromTotals != null && ul > 0 && Math.abs(ul - ulFromTotals) / ul > 0.2) {
      console.warn(
        `[monitor] Ookla upload: Mbps from bandwidth field (${ul}) vs bytes/elapsed (${ulFromTotals}) — if this persists, file a bug; usually they match.`
      );
    }
    if (dlFromTotals != null && dl > 0 && Math.abs(dl - dlFromTotals) / dl > 0.2) {
      console.warn(
        `[monitor] Ookla download: Mbps from bandwidth (${dl}) vs bytes/elapsed (${dlFromTotals}).`
      );
    }

    const { connectionLabel } = await getNetworkSnapshot();
    const timestamp = nowIsoLocalOffset();
    const serverLoc = [r.server?.location, r.server?.country].filter(Boolean).join(" · ") || null;

    insertSpeedMetric({
      timestamp,
      downloadMbps: dl,
      uploadMbps: Number.isFinite(ul) && ul > 0 ? ul : null,
      connectionLabel,
      packetLossPct: r.packetLoss ?? null,
      speedtestJson: JSON.stringify(r),
      speedtestLatencyMs: r.ping.latency,
      speedtestJitterMs: r.ping.jitter,
      speedtestIsp: r.isp ?? null,
      speedtestServerName: r.server?.name ?? null,
      speedtestServerLocation: serverLoc,
      speedtestResultUrl: r.result?.url ?? null,
      speedtestExternalIp: r.interface?.externalIp ?? null,
    });
    await Promise.resolve(onUpdate());
    return true;
  } catch {
    return false;
  }
}

export async function runManualSpeedProbe(onUpdate: () => void | Promise<void>): Promise<boolean> {
  return runSpeedProbe(onUpdate);
}

export function startMonitoring(callbacks: MonitorCallbacks): void {
  const emit = callbacks.onUpdate;
  void runPingProbe(emit);
  void runSpeedProbe(emit);

  pingTimer = setInterval(() => {
    void runPingProbe(emit);
  }, 30_000);

  speedTimer = setInterval(() => {
    void runSpeedProbe(emit);
  }, 5 * 60_000);
}

export function stopMonitoring(): void {
  if (pingTimer) clearInterval(pingTimer);
  if (speedTimer) clearInterval(speedTimer);
}
