import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ChevronDown,
  Copy,
  Download,
  Minus,
  FileText,
  CheckCircle2,
  CircleAlert,
  Info,
  Scan,
  Shield,
  X,
  ZoomIn,
} from "lucide-react";
import { formatReportDate } from "@/lib/formatReportDate";
import {
  formatConfidencePercent,
  parseClinicalBrief,
  type ClinicalBriefView,
} from "@/lib/parseClinicalBrief";
import { cn } from "@/lib/utils";
import type { SavedReport } from "@/lib/savedTriage";
import { BentoCard } from "./BentoCard";

type Props = {
  report: SavedReport;
  onCopy: () => void;
  onMinimize: () => void;
  onClose: () => void;
};

function PainScale({ level }: { level: number | null }) {
  const n = level ?? 0;
  return (
    <div className="mt-2">
      <div className="mb-1 flex justify-between text-xs text-slate-500">
        <span>Pain scale</span>
        <span className="font-semibold text-slate-800">{level != null ? `${level}/10` : "—"}</span>
      </div>
      <div className="flex gap-1">
        {Array.from({ length: 10 }, (_, i) => {
          const idx = i + 1;
          const active = level != null && idx <= n;
          return (
            <div
              key={idx}
              className={cn(
                "h-2 flex-1 rounded-sm",
                active
                  ? idx >= 8
                    ? "bg-red-500"
                    : idx >= 5
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                  : "bg-slate-100",
              )}
              title={`${idx}/10`}
            />
          );
        })}
      </div>
    </div>
  );
}

function KpiStrip({ brief }: { brief: ClinicalBriefView }) {
  const isUrgent = brief.route === "urgent";
  const severity = brief.severity;
  const region =
    brief.imaging.bodyRegion ??
    (brief.presentation.mechanism?.toLowerCase().includes("hip") ? "Hip" : null) ??
    "—";
  const conf = brief.imaging.confidence;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">Route / urgency</p>
        <div className="mt-2 flex items-center gap-2">
          {isUrgent && (
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-pulse rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
          )}
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-bold uppercase",
              isUrgent ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800",
            )}
          >
            {brief.route ?? "—"}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">Clinical severity</p>
        <p className="mt-1 text-2xl font-bold text-slate-900">
          {severity != null ? `${severity}/5` : "—"}
        </p>
        {severity != null && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn(
                "h-full rounded-full",
                severity >= 4 ? "bg-red-500" : severity >= 3 ? "bg-amber-400" : "bg-emerald-500",
              )}
              style={{ width: `${(severity / 5) * 100}%` }}
            />
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">Body region</p>
        <div className="mt-2 flex items-center gap-2">
          <Scan className="h-4 w-4 text-slate-400" aria-hidden />
          <span className="text-sm font-semibold capitalize text-slate-800">{region}</span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">Model confidence</p>
        <InputConfidence conf={conf} />
      </div>
    </div>
  );
}

function InputConfidence({ conf }: { conf: number | null }) {
  const pct = conf != null ? (conf <= 1 ? conf * 100 : conf) : null;
  return (
    <div className="mt-1 flex items-center gap-2">
      <span className="text-2xl font-bold text-slate-900">
        {formatConfidencePercent(conf)}
      </span>
      {pct != null && pct >= 70 && (
        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">
          ✓
        </span>
      )}
    </div>
  );
}

function ImagingTriageCard({ brief }: { brief: ClinicalBriefView }) {
  const [lightbox, setLightbox] = useState(false);
  if (!brief.imaging.showCard) return null;

  const score = brief.imaging.conditionScore;
  const abnormal = score === 5;

  return (
    <BentoCard title="Imaging triage · computer vision">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-lg bg-slate-950 p-3">
          {brief.imaging.imageUrl ? (
            <button
              type="button"
              className="group relative block w-full"
              onClick={() => setLightbox(true)}
            >
              <img
                src={brief.imaging.imageUrl}
                alt="Submitted clinical radiograph"
                className="mx-auto max-h-56 w-full object-contain"
              />
              <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded bg-black/60 px-2 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100">
                <ZoomIn className="h-3 w-3" /> Zoom
              </span>
            </button>
          ) : (
            <div className="flex min-h-[12rem] items-center justify-center text-sm text-slate-500">
              No image URL stored for this run
            </div>
          )}
          <span className="absolute left-3 top-3 rounded bg-white/10 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-sm">
            ResNet-50
            {brief.imaging.imagingReliable ? " · Verified X-Ray ✓" : " · Triage proxy"}
          </span>
        </div>

        <div className="space-y-3">
          <div className="text-sm text-slate-700">
            <p>
              <span className="text-slate-500">Detected region: </span>
              <span className="font-semibold capitalize">
                {brief.imaging.bodyRegion ?? "—"}
              </span>
            </p>
            <p className="mt-2">
              <span
                className={cn(
                  "inline-flex rounded-full px-2.5 py-1 text-xs font-bold",
                  abnormal
                    ? "bg-red-100 text-red-800"
                    : score === 1
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600",
                )}
              >
                {score != null ? `${score}/5` : "—"}
                {score === 5 ? " · Abnormal proxy" : score === 1 ? " · Normal proxy" : ""}
              </span>
            </p>
            <p className="mt-3 text-xs text-slate-500">Inference confidence</p>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{
                  width: `${Math.min(100, (brief.imaging.confidence ?? 0) * ((brief.imaging.confidence ?? 0) <= 1 ? 100 : 1))}%`,
                }}
              />
            </div>
            <p className="mt-1 text-right text-xs font-medium text-slate-700">
              {formatConfidencePercent(brief.imaging.confidence)}
            </p>
          </div>

          {brief.imaging.interpretation && (
            <div className="border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-950">
              {brief.imaging.interpretation}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {lightbox && brief.imaging.imageUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-6"
            role="dialog"
            aria-label="Image lightbox"
          >
            <button
              type="button"
              className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white"
              onClick={() => setLightbox(false)}
              aria-label="Close lightbox"
            >
              <X className="h-6 w-6" />
            </button>
            <img
              src={brief.imaging.imageUrl}
              alt="Radiograph full view"
              className="max-h-[90vh] max-w-full object-contain"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </BentoCard>
  );
}

function DiagnosisCard({
  brief,
  reportId,
}: {
  brief: ClinicalBriefView;
  reportId: string;
}) {
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  const toggle = (idx: number) => {
    setChecked((c) => ({ ...c, [idx]: !c[idx] }));
  };

  return (
    <BentoCard title="Likely diagnosis & immediate management">
      {brief.likelyDiagnosis && (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900">
          {brief.likelyDiagnosis}
        </div>
      )}
      {brief.managementItems.length > 0 ? (
        <ul className="space-y-2">
          {brief.managementItems.map((item, idx) => (
            <li key={`${reportId}-mgmt-${idx}`}>
              <label
                className={cn(
                  "flex cursor-pointer gap-3 rounded-lg border px-3 py-2.5 text-sm transition",
                  idx === 0 && brief.route === "urgent"
                    ? "border-amber-200 bg-amber-50/80"
                    : "border-slate-100 bg-white hover:bg-slate-50",
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={Boolean(checked[idx])}
                  onChange={() => toggle(idx)}
                />
                <span className={checked[idx] ? "text-slate-400 line-through" : "text-slate-800"}>
                  {item}
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No structured management list in this brief.</p>
      )}
    </BentoCard>
  );
}

function ProtocolCitationsCard({ brief }: { brief: ClinicalBriefView }) {
  const [open, setOpen] = useState<string | null>(null);

  if (!brief.citations.length) return null;

  return (
    <BentoCard title="Club protocols & precedents (RAG)">
      <ul className="space-y-2">
        {brief.citations.map((c) => {
          const isOpen = open === c.id;
          return (
            <li key={c.id} className="rounded-lg border border-slate-200">
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
                onClick={() => setOpen(isOpen ? null : c.id)}
              >
                <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                  {c.id}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{c.summary}</span>
                <ChevronDown
                  className={cn("h-4 w-4 text-slate-400 transition", isOpen && "rotate-180")}
                />
              </button>
              <AnimatePresence>
                {isOpen && (
                  <motion.p
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden border-t border-slate-100 px-3 py-2 text-sm text-slate-600"
                  >
                    {c.summary}
                  </motion.p>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
    </BentoCard>
  );
}

function NextStepsCard({ brief }: { brief: ClinicalBriefView }) {
  return (
    <BentoCard title="Next steps & return-to-play">
      {brief.nextSteps.length > 0 && (
        <ol className="relative">
          {brief.nextSteps.length > 1 && (
            <span
              className="absolute left-[11px] top-3 bottom-3 w-px bg-slate-300"
              aria-hidden
            />
          )}
          {brief.nextSteps.map((step, i) => (
            <li key={i} className="relative flex gap-4 pb-5 last:pb-0">
              <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white ring-2 ring-white">
                {i + 1}
              </span>
              <p className="pt-0.5 text-sm text-slate-800">{step}</p>
            </li>
          ))}
        </ol>
      )}
      {brief.rtpOutline && (
        <motion.div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
            Preliminary return-to-play (RTP) gate
          </p>
          <p className="mt-2 text-sm text-amber-950">{brief.rtpOutline}</p>
        </motion.div>
      )}
    </BentoCard>
  );
}

const TOOL_LABELS: Record<string, string> = {
  image_analyser: "Image Analyser (8002)",
  RAG: "RAG (8001)",
  rag: "RAG (8001)",
  RAG_Service: "RAG (8001)",
  rag_service: "RAG (8001)",
  langgraph: "LangGraph (8003)",
  langgraph_service: "LangGraph (8003)",
};

function toolLabel(id: string): string {
  return TOOL_LABELS[id] ?? id.replace(/_/g, " ");
}

function GuardrailRow({ label, passed }: { label: string; passed: boolean | null }) {
  if (passed == null) return null;
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-slate-600">{label}</span>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
          passed ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800",
        )}
      >
        {passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
        {passed ? "Passed" : "Blocked"}
      </span>
    </div>
  );
}

function LimitationsCard({ brief }: { brief: ClinicalBriefView }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pipeline } = brief;

  return (
    <BentoCard>
      {brief.uncertainty && (
        <div className="mb-4 flex gap-3 rounded-lg bg-slate-50/80 p-4">
          <Shield className="h-5 w-5 shrink-0 text-slate-500" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Clinical limitations
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{brief.uncertainty}</p>
          </div>
        </div>
      )}

      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-slate-800"
        onClick={() => setDrawerOpen((o) => !o)}
      >
        <span className="flex items-center gap-2">
          <Activity className="h-4 w-4" />
          AI pipeline &amp; safety checks
        </span>
        <ChevronDown className={cn("h-4 w-4 transition", drawerOpen && "rotate-180")} />
      </button>

      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-3 rounded-lg border border-slate-100 bg-white p-4 text-sm text-slate-700">
              <p className="text-xs text-slate-500">
                HTTP {pipeline.httpStatus}
                {brief.route ? ` · Route ${brief.route}` : ""}
              </p>

              {pipeline.hasWebhookExtras ? (
                <>
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Guardrails
                    </p>
                    <GuardrailRow label="Input check" passed={pipeline.guardrailsInput} />
                    <GuardrailRow label="Output check" passed={pipeline.guardrailsOutput} />
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Tools used
                    </p>
                    {pipeline.toolsReferenced.length > 0 ? (
                      <ul className="mt-1.5 flex flex-wrap gap-1.5">
                        {pipeline.toolsReferenced.map((id) => (
                          <li
                            key={id}
                            className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800"
                          >
                            {toolLabel(id)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">No tool flags on this run.</p>
                    )}
                  </div>

                  {pipeline.reasoningSteps.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        LangGraph reasoning
                      </p>
                      <ol className="mt-2 space-y-1.5 border-l border-slate-200 pl-3">
                        {pipeline.reasoningSteps.map((step, i) => (
                          <li key={i} className="text-xs leading-relaxed text-slate-600">
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </>
              ) : (
                <p className="flex items-start gap-2 text-xs text-slate-500">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Pipeline fields are missing on this saved report. Submit a new injury note after
                  updating Prepare Triage Route in n8n.
                </p>
              )}
              {brief.emails && (
                <p className="text-xs text-slate-500">
                  Notifications: {Object.keys(brief.emails).join(", ")}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </BentoCard>
  );
}

export function ClinicalBriefDashboard({ report, onCopy, onMinimize, onClose }: Props) {
  const brief = useMemo(
    () =>
      parseClinicalBrief(report.result, {
        imageUrls: report.imageUrls,
        title: report.title,
      }),
    [report],
  );

  const headerLine = [brief.playerName, brief.teamLabel].filter(Boolean).join(" · ");

  return (
    <div className="clinical-bento-print flex h-full min-h-0 flex-col bg-slate-50">
      <header className="shrink-0 border-b border-slate-200 bg-white px-5 py-4 print:static">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              {headerLine || report.title}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Clinical triage brief · {formatReportDate(report.savedAt)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              onClick={() => window.print()}
            >
              <Download className="h-4 w-4" />
              Download PDF
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              onClick={onCopy}
            >
              <Copy className="h-4 w-4" />
              Copy report
            </button>
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50"
              onClick={onMinimize}
              aria-label="Minimize report"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50"
              onClick={onClose}
              aria-label="Close report"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
        <KpiStrip brief={brief} />

        <BentoCard title="Presentation & trauma intake">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Mechanism</dt>
              <dd className="font-medium text-slate-900">
                {brief.presentation.mechanism ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Onset</dt>
              <dd className="font-medium text-slate-900">{brief.presentation.onset ?? "—"}</dd>
            </div>
          </dl>
          {brief.presentation.symptoms && (
            <p className="mt-3 text-sm text-slate-700">{brief.presentation.symptoms}</p>
          )}
          <PainScale level={brief.presentation.painLevel} />
          {brief.presentation.functionalPills.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {brief.presentation.functionalPills.map((pill) => (
                <span
                  key={pill}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800"
                >
                  {pill}
                </span>
              ))}
            </div>
          )}
        </BentoCard>

        <ImagingTriageCard brief={brief} />

        <DiagnosisCard brief={brief} reportId={report.id} />

        <ProtocolCitationsCard brief={brief} />

        {(brief.nextSteps.length > 0 || brief.rtpOutline) && <NextStepsCard brief={brief} />}

        <LimitationsCard brief={brief} />
      </div>

      <footer className="shrink-0 border-t border-slate-200 bg-slate-100 px-5 py-3 text-center text-xs text-slate-500">
        AI decision-support proxy only — requires formal radiology &amp; physician sign-off.
      </footer>
    </div>
  );
}