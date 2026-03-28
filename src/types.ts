export type OtherConnection = {
  name: string;
  status: string;
  description: string;
};

export type LiveStats = {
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
  /** Ookla test — latency (ms). */
  speedtestLatencyMs: number | null;
  /** Ookla test — jitter (ms). */
  speedtestJitterMs: number | null;
  speedtestPacketLossPct: number | null;
  speedtestIsp: string | null;
  speedtestServerName: string | null;
  speedtestServerLocation: string | null;
  speedtestResultUrl: string | null;
  speedtestExternalIp: string | null;
  /** Raw JSON from Ookla CLI (last run). */
  speedtestJson: string | null;
  speedtestUpdatedAt: string | null;
  activeConnectionLabel: string;
  otherConnections: OtherConnection[];
};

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

export type TimeRange = "1h" | "6h" | "24h" | "7d";
