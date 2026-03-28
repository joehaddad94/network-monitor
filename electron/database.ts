import Database from "better-sqlite3";
import path from "node:path";
import { app } from "electron";

export type MetricRow = {
  id: number;
  timestamp: string;
  ping_ms: number | null;
  jitter_ms: number | null;
  packet_loss: number;
  download_mbps: number | null;
  upload_mbps: number | null;
  connection_label: string | null;
  ping_success: number;
  speedtest_latency_ms: number | null;
  speedtest_jitter_ms: number | null;
  speedtest_isp: string | null;
  speedtest_server_name: string | null;
  speedtest_server_location: string | null;
  speedtest_result_url: string | null;
  speedtest_external_ip: string | null;
  speedtest_json: string | null;
};

export type DowntimeRow = {
  id: number;
  started_at: string;
  ended_at: string | null;
  reason: string;
};

let db: Database.Database;

function getDbPath(): string {
  const userDataPath = app.getPath("userData");
  return path.join(userDataPath, "network-monitor.db");
}

function migrateMetricsSchema(): void {
  const cols = db.prepare(`PRAGMA table_info(metrics)`).all() as { name: string }[];
  const has = (n: string) => cols.some((c) => c.name === n);

  if (!has("connection_label")) {
    db.exec(`ALTER TABLE metrics ADD COLUMN connection_label TEXT`);
  }
  const additions: [string, string][] = [
    ["speedtest_json", "TEXT"],
    ["speedtest_latency_ms", "REAL"],
    ["speedtest_jitter_ms", "REAL"],
    ["speedtest_isp", "TEXT"],
    ["speedtest_server_name", "TEXT"],
    ["speedtest_server_location", "TEXT"],
    ["speedtest_result_url", "TEXT"],
    ["speedtest_external_ip", "TEXT"],
  ];
  for (const [name, ddl] of additions) {
    if (!has(name)) {
      db.exec(`ALTER TABLE metrics ADD COLUMN ${name} ${ddl}`);
    }
  }
}

export function initDatabase(): void {
  db = new Database(getDbPath());
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      ping_ms REAL,
      jitter_ms REAL,
      packet_loss REAL NOT NULL DEFAULT 0,
      download_mbps REAL,
      upload_mbps REAL,
      ping_success INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS downtime_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      reason TEXT NOT NULL
    );
  `);
  migrateMetricsSchema();
}

export function insertPingMetric(data: {
  timestamp: string;
  pingMs: number | null;
  jitterMs: number | null;
  pingSuccess: boolean;
  connectionLabel: string;
}): void {
  db.prepare(
    `INSERT INTO metrics (timestamp, ping_ms, jitter_ms, packet_loss, ping_success, connection_label)
     VALUES (@timestamp, @pingMs, @jitterMs, 0, @pingSuccess, @connectionLabel)`
  ).run({
    ...data,
    pingSuccess: data.pingSuccess ? 1 : 0,
  });
}

export function insertSpeedMetric(data: {
  timestamp: string;
  downloadMbps: number;
  uploadMbps: number | null;
  connectionLabel: string;
  packetLossPct: number | null;
  speedtestJson: string;
  speedtestLatencyMs: number;
  speedtestJitterMs: number;
  speedtestIsp: string | null;
  speedtestServerName: string | null;
  speedtestServerLocation: string | null;
  speedtestResultUrl: string | null;
  speedtestExternalIp: string | null;
}): void {
  db.prepare(
    `INSERT INTO metrics (
       timestamp, download_mbps, upload_mbps, packet_loss, ping_success, connection_label,
       speedtest_json, speedtest_latency_ms, speedtest_jitter_ms,
       speedtest_isp, speedtest_server_name, speedtest_server_location,
       speedtest_result_url, speedtest_external_ip
     ) VALUES (
       @timestamp, @downloadMbps, @uploadMbps, @packetLossPct, 1, @connectionLabel,
       @speedtestJson, @speedtestLatencyMs, @speedtestJitterMs,
       @speedtestIsp, @speedtestServerName, @speedtestServerLocation,
       @speedtestResultUrl, @speedtestExternalIp
     )`
  ).run({
    ...data,
    packetLossPct: data.packetLossPct == null ? 0 : data.packetLossPct,
  });
}

export function getLatestStats(): {
  timestamp: string;
  pingMs: number | null;
  jitterMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  pingUpdatedAt: string | null;
  downloadUpdatedAt: string | null;
  uploadUpdatedAt: string | null;
  pingConnectionLabel: string | null;
  downloadConnectionLabel: string | null;
  uploadConnectionLabel: string | null;
  speedtestLatencyMs: number | null;
  speedtestJitterMs: number | null;
  speedtestPacketLossPct: number | null;
  speedtestIsp: string | null;
  speedtestServerName: string | null;
  speedtestServerLocation: string | null;
  speedtestResultUrl: string | null;
  speedtestExternalIp: string | null;
  speedtestJson: string | null;
  speedtestUpdatedAt: string | null;
} {
  const ping = db
    .prepare(
      `SELECT timestamp, ping_ms, jitter_ms, connection_label
       FROM metrics
       WHERE ping_ms IS NOT NULL
       ORDER BY datetime(timestamp) DESC
       LIMIT 1`
    )
    .get() as
    | { timestamp: string; ping_ms: number; jitter_ms: number; connection_label: string | null }
    | undefined;

  const speed = db
    .prepare(
      `SELECT timestamp, download_mbps, upload_mbps, connection_label, packet_loss,
              speedtest_latency_ms, speedtest_jitter_ms, speedtest_isp,
              speedtest_server_name, speedtest_server_location, speedtest_result_url,
              speedtest_external_ip, speedtest_json
       FROM metrics
       WHERE download_mbps IS NOT NULL
       ORDER BY datetime(timestamp) DESC
       LIMIT 1`
    )
    .get() as
    | {
        timestamp: string;
        download_mbps: number;
        upload_mbps: number | null;
        connection_label: string | null;
        packet_loss: number;
        speedtest_latency_ms: number | null;
        speedtest_jitter_ms: number | null;
        speedtest_isp: string | null;
        speedtest_server_name: string | null;
        speedtest_server_location: string | null;
        speedtest_result_url: string | null;
        speedtest_external_ip: string | null;
        speedtest_json: string | null;
      }
    | undefined;

  const timestamp = ping?.timestamp ?? speed?.timestamp ?? new Date().toISOString();
  const speedTs = speed?.timestamp ?? null;
  return {
    timestamp,
    pingMs: ping?.ping_ms ?? null,
    jitterMs: ping?.jitter_ms ?? null,
    downloadMbps: speed?.download_mbps ?? null,
    uploadMbps: speed?.upload_mbps ?? null,
    pingUpdatedAt: ping?.timestamp ?? null,
    downloadUpdatedAt: speedTs,
    uploadUpdatedAt: speed?.upload_mbps != null ? speedTs : null,
    pingConnectionLabel: ping?.connection_label ?? null,
    downloadConnectionLabel: speed?.connection_label ?? null,
    uploadConnectionLabel: speed?.upload_mbps != null ? speed?.connection_label ?? null : null,
    speedtestLatencyMs: speed?.speedtest_latency_ms ?? null,
    speedtestJitterMs: speed?.speedtest_jitter_ms ?? null,
    speedtestPacketLossPct: speed?.packet_loss ?? null,
    speedtestIsp: speed?.speedtest_isp ?? null,
    speedtestServerName: speed?.speedtest_server_name ?? null,
    speedtestServerLocation: speed?.speedtest_server_location ?? null,
    speedtestResultUrl: speed?.speedtest_result_url ?? null,
    speedtestExternalIp: speed?.speedtest_external_ip ?? null,
    speedtestJson: speed?.speedtest_json ?? null,
    speedtestUpdatedAt: speedTs,
  };
}

const METRICS_SELECT = `SELECT id, timestamp, ping_ms, jitter_ms, download_mbps, upload_mbps,
  packet_loss, connection_label, ping_success,
  speedtest_latency_ms, speedtest_jitter_ms, speedtest_isp,
  speedtest_server_name, speedtest_server_location, speedtest_result_url,
  speedtest_external_ip, speedtest_json
  FROM metrics`;

export function getMetricsSince(sinceIso: string): MetricRow[] {
  return db
    .prepare(
      `${METRICS_SELECT}
       WHERE datetime(timestamp) >= datetime(?)
       ORDER BY datetime(timestamp) ASC`
    )
    .all(sinceIso) as MetricRow[];
}

export function getDowntimeSince(sinceIso: string): DowntimeRow[] {
  return db
    .prepare(
      `SELECT id, started_at, ended_at, reason
       FROM downtime_log
       WHERE datetime(started_at) >= datetime(?)
       ORDER BY datetime(started_at) DESC`
    )
    .all(sinceIso) as DowntimeRow[];
}

export function startDowntime(startedAt: string, reason: string): void {
  db.prepare(`INSERT INTO downtime_log (started_at, reason) VALUES (?, ?)`).run(
    startedAt,
    reason
  );
}

export function endLatestOpenDowntime(endedAt: string): void {
  db.prepare(
    `UPDATE downtime_log
     SET ended_at = ?
     WHERE id = (
       SELECT id FROM downtime_log
       WHERE ended_at IS NULL
       ORDER BY datetime(started_at) DESC
       LIMIT 1
     )`
  ).run(endedAt);
}

export function getAllRowsForExport(): {
  metrics: MetricRow[];
  downtime: DowntimeRow[];
} {
  const metrics = db
    .prepare(`${METRICS_SELECT} ORDER BY datetime(timestamp) ASC`)
    .all() as MetricRow[];
  const downtime = db
    .prepare(
      `SELECT id, started_at, ended_at, reason
       FROM downtime_log
       ORDER BY datetime(started_at) ASC`
    )
    .all() as DowntimeRow[];
  return { metrics, downtime };
}
