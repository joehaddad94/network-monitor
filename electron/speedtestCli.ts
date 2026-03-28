import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { app } from "electron";

const execFileAsync = promisify(execFile);

/** Only one Ookla process at a time — the CLI uses lock/config files and concurrent runs cause JSON errors like "Cannot read:" / "Cannot write:". */
let speedtestQueue: Promise<OoklaCliResult | null> = Promise.resolve(null);

function getSpeedtestWorkingDir(): string {
  const dir = path.join(app.getPath("userData"), "ookla-speedtest-work");
  try {
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return app.getPath("userData");
  }
}

/** Final JSON object from `speedtest --format=json` (Ookla Speedtest CLI). */
export type OoklaCliResult = {
  type: "result";
  timestamp: string;
  ping: { latency: number; jitter: number };
  download: { bandwidth: number; bytes: number; elapsed: number };
  upload: { bandwidth: number; bytes: number; elapsed: number };
  packetLoss?: number;
  isp?: string;
  interface?: { externalIp?: string };
  server?: { id?: number; name?: string; location?: string; country?: string };
  result?: { id: string; url: string; persisted: boolean };
};

/** Machine-readable JSON uses bytes/sec; Mbps = bandwidth / 125_000 (Ookla). */
export function bandwidthBpsToMbps(bandwidthBps: number): number {
  return Number((bandwidthBps / 125_000).toFixed(2));
}

/** Sanity-check Mbps from total bytes and phase duration (ms); should match `bandwidthBpsToMbps(bandwidth)` on the same phase. */
export function mbpsFromBytesElapsed(bytes: number, elapsedMs: number): number | null {
  if (!Number.isFinite(bytes) || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return null;
  return Number(((bytes * 8) / (elapsedMs / 1000) / 1_000_000).toFixed(2));
}

/**
 * Resolve Ookla Speedtest CLI binary.
 * - `SPEEDTEST_CLI` env = full path (highest priority)
 * - Packaged: `resources/speedtest/speedtest.exe` (Windows) or `speedtest` (macOS/Linux)
 * - Dev: same folder under the project `resources/speedtest/` (so you can drop the binary without PATH)
 * - Else: `speedtest.exe` / `speedtest` on PATH — install from https://www.speedtest.net/apps/cli
 */
export function resolveSpeedtestExecutable(): string {
  const envPath = process.env.SPEEDTEST_CLI?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }
  if (envPath && !fs.existsSync(envPath)) {
    console.warn(
      `[speedtestCli] SPEEDTEST_CLI is set but file not found: ${envPath} — ignoring; check the path.`
    );
  }

  const bundled = (dir: string) => {
    const win = path.join(dir, "speedtest", "speedtest.exe");
    if (fs.existsSync(win)) return win;
    const unix = path.join(dir, "speedtest", "speedtest");
    if (fs.existsSync(unix)) return unix;
    return null;
  };

  if (app.isPackaged) {
    const fromResources = bundled(process.resourcesPath);
    if (fromResources) return fromResources;
  } else {
    const fromProject = bundled(path.join(app.getAppPath(), "resources"));
    if (fromProject) return fromProject;
  }

  return process.platform === "win32" ? "speedtest.exe" : "speedtest";
}

export function parseOoklaJsonOutput(text: string): OoklaCliResult | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
  const results: OoklaCliResult[] = [];
  for (const line of lines) {
    try {
      const o = JSON.parse(line) as { type?: string };
      if (o?.type === "result") results.push(o as OoklaCliResult);
    } catch {
      /* ignore non-JSON lines */
    }
  }
  if (results.length > 0) return results[results.length - 1]!;
  try {
    const o = JSON.parse(trimmed) as { type?: string };
    if (o?.type === "result") return o as OoklaCliResult;
  } catch {
    /* */
  }
  return null;
}

function extractOoklaErrorJson(text: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      const o = JSON.parse(t) as { error?: string };
      if (typeof o?.error === "string" && o.error.length > 0) return o.error;
    } catch {
      /* */
    }
  }
  return null;
}

async function runOoklaSpeedtestOnce(): Promise<OoklaCliResult | null> {
  const exe = resolveSpeedtestExecutable();
  const args = ["--accept-license", "--accept-gdpr", "--format=json"];
  const cwd = getSpeedtestWorkingDir();
  try {
    const { stdout, stderr } = await execFileAsync(exe, args, {
      cwd,
      timeout: 180_000,
      maxBuffer: 20 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env },
    });
    const errMsg = extractOoklaErrorJson(stdout) ?? extractOoklaErrorJson(stderr);
    if (errMsg) {
      console.error(`[speedtestCli] Ookla CLI reported error: ${errMsg} (cwd=${cwd}, exe=${exe})`);
      return null;
    }
    const parsed = parseOoklaJsonOutput(stdout) ?? parseOoklaJsonOutput(`${stdout}\n${stderr}`);
    return parsed;
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String((err as NodeJS.ErrnoException).code) : "";
    const stdout =
      err && typeof err === "object" && "stdout" in err ? String((err as { stdout?: Buffer }).stdout ?? "") : "";
    const stderr =
      err && typeof err === "object" && "stderr" in err ? String((err as { stderr?: Buffer }).stderr ?? "") : "";
    const fromJson = extractOoklaErrorJson(stdout) ?? extractOoklaErrorJson(stderr);
    if (fromJson) {
      console.error(`[speedtestCli] Ookla CLI reported error: ${fromJson} (cwd=${cwd}, exe=${exe})`);
      return null;
    }
    if (code === "ENOENT") {
      console.error(
        "[speedtestCli] Ookla CLI not found. Install from https://www.speedtest.net/apps/cli " +
          "(add to PATH), set SPEEDTEST_CLI to the full path of the executable, " +
          `or place speedtest.exe in resources/speedtest/ (tried: ${exe}).`
      );
    } else {
      console.error("[speedtestCli] run failed", err);
    }
    return null;
  }
}

/**
 * Run official Ookla Speedtest CLI once; returns parsed result or null on failure.
 * Requires the `speedtest` binary (PATH, SPEEDTEST_CLI, or bundled under resources/speedtest/).
 * Calls are serialized so two tests never run at once (avoids CLI lock / I/O errors).
 */
export async function runOoklaSpeedtest(): Promise<OoklaCliResult | null> {
  const next = speedtestQueue.then(() => runOoklaSpeedtestOnce());
  speedtestQueue = next.catch(() => null);
  return next;
}
