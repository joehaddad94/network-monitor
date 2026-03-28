import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import os from "node:os";

const execFileAsync = promisify(execFile);

function powershellExecutable(): string {
  if (process.platform === "win32" && process.env.SystemRoot) {
    return path.join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe"
    );
  }
  return "powershell";
}

export type NetAdapterRow = {
  name: string;
  status: string;
  description: string;
  mediaType: string;
};

export type NetworkSnapshot = {
  /** Human-readable label for the connection used for default traffic (best effort). */
  activeLabel: string;
  /** Same as activeLabel; stored on each metric row. */
  connectionLabel: string;
  /** Adapters that are not the inferred active one (or all others for display). */
  otherAdapters: NetAdapterRow[];
  /** Full list for debugging / UI. */
  allAdapters: NetAdapterRow[];
};

let cache: { snapshot: NetworkSnapshot; at: number } | null = null;
const CACHE_MS = 45_000;

function isProbablyVirtual(name: string, desc: string): boolean {
  const s = `${name} ${desc}`.toLowerCase();
  return (
    s.includes("virtual") ||
    s.includes("vethernet") ||
    s.includes("hyper-v") ||
    s.includes("wsl") ||
    s.includes("loopback") ||
    s.includes("bluetooth")
  );
}

async function parseWindowsWlan(): Promise<{ ssid: string | null; state: string | null; ifName: string | null }> {
  try {
    const { stdout } = await execFileAsync("netsh", ["wlan", "show", "interfaces"], {
      encoding: "utf8",
      timeout: 8000,
      windowsHide: true,
    });
    let ssid: string | null = null;
    let state: string | null = null;
    let ifName: string | null = null;
    for (const raw of stdout.split(/\r?\n/)) {
      const line = raw.trim();
      const nameMatch = line.match(/^Name\s*:\s*(.+)$/i);
      if (nameMatch) ifName = nameMatch[1].trim();
      const stateMatch = line.match(/^State\s*:\s*(.+)$/i);
      if (stateMatch) state = stateMatch[1].trim().toLowerCase();
      const ssidMatch = line.match(/^SSID\s*:\s*(.*)$/i);
      if (ssidMatch) {
        const v = ssidMatch[1].trim();
        ssid = v.length > 0 ? v : null;
      }
    }
    return { ssid, state, ifName };
  } catch {
    return { ssid: null, state: null, ifName: null };
  }
}

function stripBom(s: string): string {
  return s.replace(/^\uFEFF/, "").trim();
}

async function getWindowsAdapters(): Promise<NetAdapterRow[]> {
  try {
    const { stdout } = await execFileAsync(
      powershellExecutable(),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-NetAdapter | Select-Object Name,Status,InterfaceDescription,MediaType | ConvertTo-Json -Compress",
      ],
      { encoding: "utf8", timeout: 12_000, windowsHide: true }
    );
    const raw = stripBom(stdout);
    if (!raw) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.error("[networkInfo] Get-NetAdapter JSON parse failed, first bytes:", raw.slice(0, 120));
      return [];
    }
    if (parsed === null || parsed === undefined) return [];
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    return rows
      .filter((r): r is Record<string, unknown> => r !== null && typeof r === "object")
      .map((r) => ({
        name: String(r.Name ?? r.name ?? ""),
        status: String(r.Status ?? r.status ?? ""),
        description: String(r.InterfaceDescription ?? r.interfaceDescription ?? ""),
        mediaType: String(r.MediaType ?? r.mediaType ?? ""),
      }));
  } catch (err) {
    console.error("[networkInfo] Get-NetAdapter failed", err);
    return [];
  }
}

/** Node can report family as "IPv4" | "IPv6" or 4 | 6 (since Node 18). */
function isIpv4Family(family: string | number): boolean {
  return family === "IPv4" || family === 4;
}

function isIpv6Family(family: string | number): boolean {
  return family === "IPv6" || family === 6;
}

function fallbackLabelFromOs(): string {
  const ifaces = os.networkInterfaces();
  const v4: string[] = [];
  const v6: string[] = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    if (name.toLowerCase().includes("loopback")) continue;
    if (addrs.some((a) => !a.internal && isIpv4Family(a.family))) v4.push(name);
    else if (addrs.some((a) => !a.internal && isIpv6Family(a.family))) v6.push(name);
  }
  const pick = v4[0] ?? v6[0];
  if (!pick) return "Unknown connection";
  return `Interface · ${pick}`;
}

function isWifiAdapter(a: NetAdapterRow): boolean {
  const m = a.mediaType.toLowerCase();
  const d = a.description.toLowerCase();
  return m.includes("802.11") || m.includes("wireless") || /wi-?fi|wlan|802\.11/i.test(d);
}

function isEthernetAdapter(a: NetAdapterRow): boolean {
  const m = a.mediaType.toLowerCase();
  const d = a.description.toLowerCase();
  return m.includes("802.3") || m.includes("ethernet") || d.includes("ethernet");
}

function buildWindowsSnapshot(adapters: NetAdapterRow[], wlan: { ssid: string | null; state: string | null }): NetworkSnapshot {
  const physical = adapters.filter((a) => !isProbablyVirtual(a.name, a.description));
  const up = physical.filter((a) => a.status.toLowerCase() === "up");

  let activeLabel = "Unknown connection";
  let selectedName: string | null = null;

  if (wlan.state === "connected" && wlan.ssid) {
    activeLabel = `Wi-Fi · ${wlan.ssid}`;
    const wifiNic = up.find((a) => isWifiAdapter(a));
    selectedName = wifiNic?.name ?? null;
  } else {
    const eth = up.find((a) => isEthernetAdapter(a));
    if (eth) {
      activeLabel = `Ethernet · ${eth.name}`;
      selectedName = eth.name;
    } else {
      const wifi = up.find((a) => isWifiAdapter(a));
      if (wifi) {
        activeLabel = `Wi-Fi · ${wifi.name}`;
        selectedName = wifi.name;
      } else if (up[0]) {
        activeLabel = `Network · ${up[0].name}`;
        selectedName = up[0].name;
      } else {
        activeLabel = fallbackLabelFromOs();
      }
    }
  }

  const others = selectedName
    ? physical.filter((a) => a.name !== selectedName)
    : physical;

  return {
    activeLabel,
    connectionLabel: activeLabel,
    otherAdapters: others,
    allAdapters: physical,
  };
}

/**
 * Best-effort snapshot of network interfaces and a label for the active/default path.
 * Cached briefly to avoid spawning shells on every ping.
 */
function snapshotFromFallback(): NetworkSnapshot {
  const label = fallbackLabelFromOs();
  return {
    activeLabel: label,
    connectionLabel: label,
    otherAdapters: [],
    allAdapters: [],
  };
}

export async function getNetworkSnapshot(): Promise<NetworkSnapshot> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) {
    return cache.snapshot;
  }

  try {
    if (process.platform === "win32") {
      const [adapters, wlan] = await Promise.all([getWindowsAdapters(), parseWindowsWlan()]);
      const snapshot = buildWindowsSnapshot(adapters, wlan);
      cache = { snapshot, at: now };
      return snapshot;
    }

    const snapshot = snapshotFromFallback();
    cache = { snapshot, at: now };
    return snapshot;
  } catch (err) {
    console.error("[networkInfo] getNetworkSnapshot failed", err);
    const snapshot = snapshotFromFallback();
    cache = { snapshot, at: now };
    return snapshot;
  }
}

export function invalidateNetworkCache(): void {
  cache = null;
}
