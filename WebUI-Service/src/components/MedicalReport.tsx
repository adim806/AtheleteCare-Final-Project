import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { formatReportDate } from "@/lib/formatReportDate";
import type { SavedReport } from "@/lib/savedTriage";
import { ClinicalBriefDashboard } from "./report/ClinicalBriefDashboard";

type MedicalReportProps = {
  reports: SavedReport[];
  statusLabel: string | null;
  onDeleteReport: (id: string) => void;
};

type PanelMode = "closed" | "open" | "minimized";

export function MedicalReport({ reports = [], statusLabel, onDeleteReport }: MedicalReportProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<PanelMode>("closed");
  const active = reports.find((item) => item.id === openId) ?? null;
  const latest = reports[0] ?? null;
  const earlier = reports.slice(1);

  useEffect(() => {
    if (mode === "closed") return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMode("minimized");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);

  function show(id: string) {
    setOpenId(id);
    setMode("open");
  }

  function deleteReport(id: string) {
    if (openId === id) {
      setOpenId(null);
      setMode("closed");
    }
    onDeleteReport(id);
    toast.success("Report removed from history");
  }

  if (!latest) return null;

  return (
    <div className="report-disclosure">
      <div className="report-status-row">
        <p className={`status ${latest.result.ok ? "ok" : "error"}`}>
          {statusLabel ?? (latest.result.ok ? `Completed (HTTP ${latest.result.status}).` : `HTTP ${latest.result.status}`)}
        </p>
        <button type="button" className="report-toggle" onClick={() => show(latest.id)}>
          View report
        </button>
      </div>

      {earlier.length > 0 && (
        <section className="report-history" aria-label="Earlier triage reports">
          <h3>Previous reports</h3>
          <ul>
            {earlier.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <span>
                    {formatReportDate(item.savedAt)}
                    {item.result.meta.route ? ` · ${item.result.meta.route}` : ""}
                  </span>
                </div>
                <div className="report-history-actions">
                  <button type="button" className="report-toggle" onClick={() => show(item.id)}>
                    Open
                  </button>
                  <button
                    type="button"
                    className="report-toggle report-toggle-delete"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => deleteReport(item.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {active && mode !== "closed" && (
        <ReportWindow
          report={active}
          mode={mode}
          onMinimize={() => setMode("minimized")}
          onRestore={() => setMode("open")}
          onClose={() => setMode("closed")}
        />
      )}
    </div>
  );
}

function ReportWindow({
  report,
  mode,
  onMinimize,
  onRestore,
  onClose,
}: {
  report: SavedReport;
  mode: Exclude<PanelMode, "closed">;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
}) {
  const looksLikeJsonDump = report.result.displayText.trimStart().startsWith("{");

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report.result.displayText);
      toast.success("Report copied to clipboard");
    } catch {
      toast.error("Could not copy report");
    }
  }

  if (mode === "minimized") {
    return createPortal(
      <div className="report-dock" role="status">
        <span>{report.title}</span>
        <button type="button" onClick={onRestore}>
          Restore
        </button>
        <button type="button" onClick={onClose} aria-label="Close report">
          <X size={16} />
        </button>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="report-overlay report-overlay-bento" role="presentation">
      <button
        type="button"
        className="report-overlay-backdrop print:hidden"
        aria-label="Minimize report"
        onClick={onMinimize}
      />
      <article
        className="medical-report report-window report-window-bento"
        role="dialog"
        aria-modal="true"
        aria-label={report.title}
      >
        {looksLikeJsonDump ? (
          <JsonDumpFallback
            report={report}
            onCopy={() => void copyReport()}
            onMinimize={onMinimize}
            onClose={onClose}
          />
        ) : (
          <div className="report-bento-scroll">
            <ClinicalBriefDashboard
              report={report}
              onCopy={() => void copyReport()}
              onMinimize={onMinimize}
              onClose={onClose}
            />
          </div>
        )}
      </article>
    </div>,
    document.body,
  );
}

function JsonDumpFallback({
  report,
  onCopy,
  onMinimize,
  onClose,
}: {
  report: SavedReport;
  onCopy: () => void;
  onMinimize: () => void;
  onClose: () => void;
}) {
  return (
    <div className="p-4">
      <div className="mb-3 flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCopy}>
          Copy report
        </button>
        <button type="button" className="report-toggle" onClick={onMinimize} aria-label="Minimize report">
          <Minus size={16} />
        </button>
        <button type="button" className="report-toggle" onClick={onClose} aria-label="Close report">
          <X size={16} />
        </button>
      </div>
      <pre className="report-body">{report.result.displayText}</pre>
    </div>
  );
}