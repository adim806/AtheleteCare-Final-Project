import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, X } from "lucide-react";
import { toast } from "sonner";
import type { TriageResult } from "@/api/triage";
import {
  httpStatusBadgeClass,
  imagingBadgeClass,
  imagingLabel,
  severityBadgeClass,
  severityLabel,
} from "@/lib/triageBadges";
import { renderBriefMarkdown } from "@/lib/renderBrief";
import { applyMedicalHighlights } from "@/lib/medicalHighlight";
import type { SavedReport } from "@/lib/savedTriage";

type MedicalReportProps = {
  reports: SavedReport[];
  statusLabel: string | null;
};

type PanelMode = "closed" | "open" | "minimized";

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function MedicalReport({ reports = [], statusLabel }: MedicalReportProps) {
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
                    {formatWhen(item.savedAt)}
                    {item.result.meta.route ? ` · ${item.result.meta.route}` : ""}
                  </span>
                </div>
                <button type="button" className="report-toggle" onClick={() => show(item.id)}>
                  Open
                </button>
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
  const { result } = report;
  const meta = result.meta;
  const looksLikeJsonDump = result.displayText.trimStart().startsWith("{");

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(result.displayText);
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
    <div className="report-overlay" role="presentation">
      <button type="button" className="report-overlay-backdrop" aria-label="Minimize report" onClick={onMinimize} />
      <article className="medical-report report-window" role="dialog" aria-modal="true" aria-label={report.title}>
        <header className="medical-report-header">
          <div>
            <h3 className="medical-report-title">{report.title}</h3>
            <p className="medical-report-subtitle">Decision-support summary · {formatWhen(report.savedAt)}</p>
          </div>
          <div className="report-window-tools">
            <button type="button" onClick={onMinimize} aria-label="Minimize report">
              <Minus size={16} />
            </button>
            <button type="button" onClick={onClose} aria-label="Close report">
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="report-window-badges">
          <span className={`badge ${httpStatusBadgeClass(result.ok, result.status)}`}>HTTP {result.status}</span>
          {meta.route && <span className={`badge route-${meta.route}`}>Route: {meta.route}</span>}
          {meta.severity && (
            <span className={`badge ${severityBadgeClass(meta.severity)}`}>{severityLabel(meta.severity)}</span>
          )}
          {meta.imagingScore && (
            <span className={`badge ${imagingBadgeClass(meta.imagingScore)}`}>{imagingLabel(meta.imagingScore)}</span>
          )}
        </div>

        <div className="medical-report-body">
          {looksLikeJsonDump ? (
            <pre className="report-body">{result.displayText}</pre>
          ) : (
            <div
              className="report-brief"
              dangerouslySetInnerHTML={{
                __html: applyMedicalHighlights(renderBriefMarkdown(result.displayText)),
              }}
            />
          )}

          {meta.emails && (
            <section className="report-emails">
              <h4 className="medical-report-section-title">Notifications</h4>
              <ul>
                {Object.entries(meta.emails).map(([role, addr]) => (
                  <li key={role}>
                    <span>{role.replace(/_/g, " ")}</span>
                    <span>{addr}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="medical-report-actions">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            Download PDF
          </button>
          <button type="button" className="btn-secondary" onClick={() => void copyReport()}>
            Copy report
          </button>
        </footer>
      </article>
    </div>,
    document.body,
  );
}
