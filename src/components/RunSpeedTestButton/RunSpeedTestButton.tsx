import { useState } from "react";

type Props = {
  onStatus?: (message: string, tone?: "success" | "error") => void;
};

export function RunSpeedTestButton({ onStatus }: Props) {
  const [running, setRunning] = useState(false);

  const onRun = async () => {
    if (!window.networkMonitorApi || running) return;
    setRunning(true);
    try {
      const result = await window.networkMonitorApi.runSpeedTestNow();
      if (!result.ok && result.error) {
        onStatus?.(result.error, "error");
      } else {
        onStatus?.("Speed test completed.", "success");
      }
    } catch {
      onStatus?.("Speed test failed unexpectedly.", "error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <button
      onClick={onRun}
      disabled={running}
      className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {running ? "Running speed test..." : "Run Speed Test Now"}
    </button>
  );
}
