import { extractImageUrlsFromText, mergeUniqueImageUrls, type TriageResult } from "../api/triage";

const HISTORY_KEY = "athletecare-triage-history";
const LEGACY_KEY = "athletecare-last-triage";

export type SavedReport = {
  id: string;
  title: string;
  savedAt: string;
  result: TriageResult;
  /** X-ray URLs from submit — used by imaging viewer (optional for legacy history). */
  imageUrls?: string[];
};

/** Last successful on-screen report, so layout work does not need another n8n run. */
const LAST_RUN: TriageResult = {
  ok: true,
  status: 200,
  raw: null,
  displayText: `# Clinical Triage Brief — Diego Alvarez (first team)

## Presentation

- Mechanism: Heavy tackle with fall onto the right hip during a competitive match.
- Onset: Sudden, immediate.
- Symptoms: **Severe** right hip/proximal femur pain, pain level 9/10.
- Function: Unable to weight-bear; removed by stretcher.

## Imaging triage (plain X-ray — hip/proximal femur)

- Body region: Hip
- Automated triage: Significant abnormality (condition score 5)
- Confidence: 0.9848
- Interpretation (triage): X-ray is suspicious for a displaced proximal femur/hip **fracture** — requires **urgent** specialist review and formal radiology report.

## Likely diagnosis

Likely displaced proximal femur (hip) **fracture** based on clinical features and imaging triage.

## Immediate management recommendations

- **Urgent** orthopaedic/surgical review (time-critical: escalate immediately).
- Maintain strict non–weight-bearing on the affected limb.
- Provide appropriate analgesia and immobilisation per local trauma protocol.
- Arrange expedited advanced imaging (CT or MRI) as advised by orthopaedics to define fracture pattern and plan fixation.
- Admit/transfer as directed by orthopaedics if operative management likely.

(Follow PROT-HIP-01 and CASE-2024-H12 / CASE-2025-H03 pathways for detailed inpatient and operative management.)

## Relevant club protocols / precedents

- CASE-2024-H12: Acute displaced proximal femur fracture — time-critical; early imaging and surgical fixation essential; maximal severity; do not resume sprint/contact until radiographic healing and strength criteria are met.
- CASE-2025-H03: Severe hip contusion pathway — consider occult proximal femur/femoral neck fracture when plain films are suspicious; hold weight-bearing until advanced imaging clears.
- PROT-HIP-01: Red flags requiring urgent management include inability to weight-bear, severe pain (≥8/10), shortened/external rotation of limb, neurovascular concern, and X-ray evidence of displaced proximal femur/hip fracture.

## Preliminary return-to-play (RTP) outline

Do not progress to high-load running, sprinting, or contact until definitive management completed, radiographic fracture healing demonstrated, and strength/functional criteria per surgical and rehabilitation teams are satisfied.

No specific timelines provided in the evidence — RTP milestones must follow orthopaedic and club protocol guidance (CASE-2024-H12, CASE-2025-H03, PROT-HIP-01).

## Next steps

1. Immediate orthopaedic/surgical review (urgent escalation).
2. Formal radiology reporting of current X-ray.
3. Expedite advanced imaging (CT/MRI) as advised by orthopaedics.
4. Admit/prepare for operative fixation if confirmed displaced proximal femur fracture.
5. Initiate staged rehabilitation plan post-op per club protocols.

## Uncertainty / limitations

Triage indicates a high-likelihood significant abnormality but final management depends on formal radiology review and specialist assessment.

Neurovascular exam details, limb alignment (shortening/rotation), and advanced imaging results are not provided in the evidence and may change management urgency and prognosis.

No recovery timelines in the provided evidence; rely on orthopaedic/surgical teams and the cited protocols for detailed RTP timing.`,
  meta: {
    route: "urgent",
    severity: "5",
    imagingScore: "5",
    emails: {
      physio: "physio@athletecare.club",
      team_doctor: "nahiho4225@kierko.com",
      orthopaedics: "ortho.oncall@athletecare.club",
      manager_availability_only: "nahiho4225@kierko.com",
    },
  },
};

function isTriageResult(value: unknown): value is TriageResult {
  if (!value || typeof value !== "object") return false;
  const row = value as TriageResult;
  return typeof row.displayText === "string" && typeof row.status === "number";
}

export function reportTitle(result: TriageResult): string {
  const heading = result.displayText.match(/^#\s+(.+)$/m);
  if (heading) return heading[1].replace(/\*\*/g, "").trim();
  if (result.meta.playerName) return `Clinical triage brief — ${result.meta.playerName}`;
  const prose = result.displayText.match(
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\s+(?:presents|experienced|suffered|has|was)\b/,
  );
  if (prose) return `Clinical triage brief — ${prose[1]}`;
  return "Clinical triage report";
}

function isSavedReport(value: unknown): value is SavedReport {
  if (!value || typeof value !== "object") return false;
  const row = value as SavedReport;
  return typeof row.id === "string" && typeof row.title === "string" && isTriageResult(row.result);
}

function seed(): SavedReport {
  return {
    id: "diego-hip-last-run",
    title: reportTitle(LAST_RUN),
    savedAt: "2026-12-09T11:20:00.000Z",
    result: LAST_RUN,
    imageUrls: ["https://i.imgur.com/2DUKcpQ.png"],
  };
}

function readLegacy(): SavedReport | null {
  try {
    const raw = sessionStorage.getItem(LEGACY_KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isTriageResult(parsed)) return null;
    return {
      id: `legacy-${parsed.status}`,
      title: reportTitle(parsed),
      savedAt: new Date().toISOString(),
      result: parsed,
    };
  } catch {
    return null;
  }
}

export function readReportHistory(): SavedReport[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const reports = parsed.filter(isSavedReport);
        if (reports.length) return reports;
      }
    }
  } catch {
    // Fall through to the last known report.
  }
  const legacy = readLegacy();
  const initial = legacy ? [legacy] : [seed()];
  writeHistory(initial);
  return initial;
}

function writeHistory(reports: SavedReport[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(reports.slice(0, 30)));
  } catch {
    // A full disk should not block the on-screen report.
  }
}

export function appendReport(result: TriageResult, imageUrls?: string[]): SavedReport[] {
  const current = readReportHistory();
  if (current[0]?.result.displayText === result.displayText) return current;
  const storedUrls = mergeUniqueImageUrls(
    imageUrls ?? [],
    extractImageUrlsFromText(result.displayText),
  );
  const next: SavedReport = {
    id: `${Date.now()}`,
    title: reportTitle(result),
    savedAt: new Date().toISOString(),
    result,
    ...(storedUrls.length ? { imageUrls: storedUrls } : {}),
  };
  const reports = [next, ...current].slice(0, 30);
  writeHistory(reports);
  return reports;
}

export function removeReport(id: string): SavedReport[] {
  const reports = readReportHistory().filter((item) => item.id !== id);
  writeHistory(reports);
  return reports;
}
