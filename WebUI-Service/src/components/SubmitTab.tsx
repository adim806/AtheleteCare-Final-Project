import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { ImagePlus, TriangleAlert, X } from "lucide-react";
import { buildTriageImageUrls, parseImageUrls, submitTriage } from "../api/triage";
import { MedicalReport } from "./MedicalReport";
import { SubmitLoadingLabel } from "./SubmitLoadingLabel";
import { TriageSkeleton } from "./TriageSkeleton";
import {
  appendReport,
  readReportHistory,
  removeReport,
  type SavedReport,
} from "../lib/savedTriage";

const PHYSIO_PRESETS = [
  { id: "", label: "No name on the report" },
  { id: "Club physio", label: "Club physio" },
  { id: "Lead physiotherapist", label: "Lead physiotherapist" },
  { id: "Match-day physio", label: "Match-day physio" },
  { id: "Academy physio", label: "Academy physio" },
  { id: "custom", label: "Other name…" },
] as const;

type LocalImage = { url: string; name: string; preview?: string };

async function hostLocalImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });
  const dataBase64 = dataUrl.split(",")[1] ?? "";
  const res = await fetch("/demo-images", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: file.name, dataBase64 }),
  });
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !body.url) throw new Error(body.error || "Could not host the image for analysis.");
  return body.url;
}

export function SubmitTab() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preset, setPreset] = useState("Club physio");
  const [customAgent, setCustomAgent] = useState("");
  const [text, setText] = useState("");
  const [images, setImages] = useState<LocalImage[]>([]);
  const [urlDraft, setUrlDraft] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [reports, setReports] = useState<SavedReport[]>(() => readReportHistory());

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const report = text.trim();
    if (!report) {
      setError("Clinical report text is required.");
      return;
    }

    const image_urls = buildTriageImageUrls(
      images.map((image) => image.url),
      urlDraft,
      report,
    );

    if (/imaging\s+attached:\s*true/i.test(report) && image_urls.length === 0) {
      setError(
        "The report says imaging is attached, but no image URL was found. Upload a file, paste a URL (Add or Submit), or include a direct image link in the note.",
      );
      return;
    }

    const chipSet = new Set(images.map((image) => image.url));
    const autoUrls = image_urls.filter((url) => !chipSet.has(url));
    if (autoUrls.length > 0 || urlDraft.trim()) {
      setImages((current) => {
        const seen = new Set(current.map((image) => image.url));
        const extra = autoUrls
          .filter((url) => !seen.has(url))
          .map((url) => ({ url, name: url }));
        return extra.length ? [...current, ...extra] : current;
      });
      setUrlDraft("");
    }

    setError(null);
    setInfo("Triage running — this can take several minutes…");
    setBusy(true);

    const agentName = (preset === "custom" ? customAgent : preset).trim();

    try {
      const payload = {
        text: report,
        image_urls,
        ...(agentName ? { agent_name: agentName } : {}),
      };
      const res = await submitTriage(payload);
      setReports(appendReport(res, image_urls));
      setInfo(
        res.ok
          ? `Completed (HTTP ${res.status}).`
          : `Pipeline returned HTTP ${res.status} (often a guardrail reject).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setInfo(null);
    } finally {
      setBusy(false);
    }
  }

  const latest = reports[0] ?? null;

  function addUrls(raw: string) {
    const next = parseImageUrls(raw);
    if (!next.length) return;
    setImages((current) => {
      const seen = new Set(current.map((image) => image.url));
      return [
        ...current,
        ...next.filter((url) => !seen.has(url)).map((url) => ({ url, name: url })),
      ];
    });
    setUrlDraft("");
  }

  async function addFiles(files: FileList | File[]) {
    const list = [...files].filter((file) => file.type.startsWith("image/"));
    if (!list.length) {
      setError("Choose an image file (PNG, JPG, WEBP, or GIF).");
      return;
    }
    setError(null);
    for (const file of list) {
      try {
        const url = await hostLocalImage(file);
        setImages((current) =>
          current.some((image) => image.url === url)
            ? current
            : [...current, { url, name: file.name, preview: URL.createObjectURL(file) }],
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragOver(false);
    if (!busy && event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
  }

  return (
    <section className="panel submit-panel" aria-label="Injury submission">
      <aside className="disclaimer" role="note">
        <TriangleAlert className="disclaimer-icon" size={18} aria-hidden="true" />
        <div>
          <strong>Clinical imaging notice.</strong> Use a radiograph. The score (1 or 5) is a
          normal-versus-abnormal proxy, not a diagnosis or a return-to-play estimate.
        </div>
      </aside>

      <form className="submit-layout" onSubmit={onSubmit}>
        <div className="submit-column">
          <h3 className="form-section-header">Clinical note</h3>
          <div className="field">
            <label htmlFor="agent">Physio / agent name</label>
            <select
              id="agent"
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              disabled={busy}
            >
              {PHYSIO_PRESETS.map((option) => (
                <option key={option.id || "none"} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {preset === "custom" && (
            <div className="field">
              <label htmlFor="agent-custom">Name</label>
              <input
                id="agent-custom"
                value={customAgent}
                onChange={(e) => setCustomAgent(e.target.value)}
                placeholder="Type a clinician name"
                disabled={busy}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="report">Clinical report</label>
            <textarea
              id="report"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Player, mechanism, pain, what you need from the club pathway…"
              required
              disabled={busy}
            />
          </div>
        </div>

        <div className="submit-column">
          <h3 className="form-section-header">Imaging</h3>
          <div
            className={`imaging-dropzone${dragOver ? " is-dragover" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
          >
            <ImagePlus size={22} aria-hidden="true" />
            <p>Drop an X-ray here, or choose a file from this computer.</p>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload image
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              hidden
              onChange={(event) => {
                if (event.target.files) void addFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </div>

          <div className="field url-add">
            <label htmlFor="image-url">Or paste a public image URL</label>
            <div className="url-add-row">
              <input
                id="image-url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="https://…"
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addUrls(urlDraft);
                  }
                }}
              />
              <button
                type="button"
                className="btn-secondary"
                disabled={busy || !urlDraft.trim()}
                onClick={() => addUrls(urlDraft)}
              >
                Add
              </button>
            </div>
          </div>

          {images.length > 0 && (
            <ul className="image-chip-list">
              {images.map((image) => (
                <li key={image.url}>
                  {image.preview ? <img src={image.preview} alt="" /> : <span className="image-chip-mark">URL</span>}
                  <span title={image.url}>{image.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${image.name}`}
                    disabled={busy}
                    onClick={() => setImages((current) => current.filter((item) => item.url !== image.url))}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="field-hint">
            Colour photos may be rejected. A file from this computer is hosted locally and sent as a URL.
            A URL left in the field below (or a direct image link in the clinical note) is included when
            you submit.
          </p>
        </div>

        <div className="submit-footer">
          <button className="btn" type="submit" disabled={busy || !text.trim()}>
            {busy ? <SubmitLoadingLabel active={busy} /> : "Submit to AthleteCare"}
          </button>
        </div>
      </form>

      <TriageSkeleton active={busy} />

      {info && !latest && <p className="status info">{info}</p>}
      {busy && info && <p className="status info">{info}</p>}
      {error && <p className="status error">{error}</p>}

      {latest && !busy && (
        <MedicalReport
          reports={reports}
          statusLabel={info ?? (latest.result.ok ? `Completed (HTTP ${latest.result.status}).` : `HTTP ${latest.result.status}`)}
          onDeleteReport={(id) => setReports(removeReport(id))}
        />
      )}
    </section>
  );
}
