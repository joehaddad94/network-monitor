import { useState } from "react";

type Props = {
  onStatus?: (message: string, tone?: "success" | "error") => void;
};

export function ExportButton({ onStatus }: Props) {
  const [exporting, setExporting] = useState(false);

  const onExport = async () => {
    if (!window.networkMonitorApi || exporting) return;
    setExporting(true);
    try {
      const filePath = await window.networkMonitorApi.exportCsv();
      onStatus?.(`CSV exported to ${filePath}`, "success");
    } catch {
      onStatus?.("Export failed. Please try again.", "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <button
      onClick={onExport}
      disabled={exporting}
      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {exporting ? "Exporting..." : "Export CSV"}
    </button>
  );
}
