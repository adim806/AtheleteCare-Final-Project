import type { TriageMeta, TriageResult } from "@/api/triage";
import { extractImageUrlsFromText, mergeUniqueImageUrls } from "@/api/triage";

function stripMd(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*/g, "")
    .trim();
}

function collectImageUrlsFromRaw(raw: unknown): string[] {
  const found: string[] = [];
  const visit = (value: unknown, depth: number) => {
    if (depth > 6 || value == null) return;
    if (typeof value === "string") {
      found.push(...extractImageUrlsFromText(value));
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value === "object") {
      const rec = value as Record<string, unknown>;
      for (const [key, v] of Object.entries(rec)) {
        if (key === "image_url" && typeof v === "string") found.push(v);
        if (key === "image_urls" && Array.isArray(v)) {
          for (const u of v) if (typeof u === "string") found.push(u);
        }
        visit(v, depth + 1);
      }
    }
  };
  visit(raw, 0);
  return found;
}

const DIEGO_DEMO_XRAY = "https://i.imgur.com/2DUKcpQ.png";

function resolveImageUrl(result: TriageResult, stored?: string[]): string | null {
  const merged = mergeUniqueImageUrls(
    stored ?? [],
    extractImageUrlsFromText(result.displayText),
    collectImageUrlsFromRaw(result.raw),
  );
  if (merged[0]) return merged[0];
  // Historical Diego demos stored markdown only (no imageUrls). Keep the PACS pane usable.
  if (/Diego Alvarez/i.test(result.displayText) && /hip/i.test(result.displayText)) {
    return DIEGO_DEMO_XRAY;
  }
  return null;
}

export type ProtocolCitation = {
  id: string;
  summary: string;
};

export type ClinicalBriefView = {
  parseFailed: boolean;
  playerName: string;
  teamLabel: string;
  presentation: {
    mechanism: string | null;
    onset: string | null;
    symptoms: string | null;
    painLevel: number | null;
    functionalPills: string[];
  };
  imaging: {
    showCard: boolean;
    bodyRegion: string | null;
    conditionScore: number | null;
    confidence: number | null;
    interpretation: string | null;
    imagingReliable: boolean;
    imageUrl: string | null;
  };
  likelyDiagnosis: string | null;
  managementItems: string[];
  citations: ProtocolCitation[];
  nextSteps: string[];
  rtpOutline: string | null;
  uncertainty: string | null;
  route: string | null;
  severity: number | null;
  emails: Record<string, string> | undefined;
  pipeline: {
    httpStatus: number;
    ok: boolean;
    toolsReferenced: string[];
    reasoningSteps: string[];
    hasWebhookExtras: boolean;
    guardrailsInput: boolean | null;
    guardrailsOutput: boolean | null;
  };
};

const SECTION_ALIASES: Record<string, string[]> = {
  presentation: ["presentation", "trauma intake"],
  imaging: ["imaging triage", "imaging", "plain x-ray"],
  diagnosis: ["likely diagnosis", "working diagnosis", "diagnosis"],
  management: [
    "immediate management",
    "urgent management",
    "management recommendations",
    "immediate management recommendations",
  ],
  protocols: ["relevant club protocols", "protocols", "precedents", "club protocols"],
  rtp: ["preliminary return-to-play", "return-to-play", "rtp guidance", "rtp outline", "rtp"],
  next: ["next steps"],
  uncertainty: ["uncertainty", "limitations", "uncertainty / limitations"],
};

const PREAMBLE_KEY = "_preamble";

function normalizeHeading(line: string): string {
  return line.replace(/^#+\s*/, "").replace(/\*\*/g, "").replace(/:$/, "").trim().toLowerCase();
}

function boldSectionHeading(line: string): { heading: string; rest: string } | null {
  const m = line.match(/^\*\*([^*]{4,80})\*\*:?\s*(.*)$/);
  if (!m) return null;
  const heading = m[1].replace(/:$/, "").trim().toLowerCase();
  if (/^(urgent|routine|note|warning)$/i.test(heading)) return null;
  return { heading, rest: m[2] ?? "" };
}

function splitSections(md: string): Map<string, string> {
  const sections = new Map<string, string>();
  const lines = md.split(/\r?\n/);
  let currentKey: string | null = PREAMBLE_KEY;
  let buffer: string[] = [];

  const flush = () => {
    if (currentKey) {
      const prev = sections.get(currentKey);
      const next = buffer.join("\n").trim();
      sections.set(currentKey, [prev, next].filter(Boolean).join("\n\n").trim());
    }
    buffer = [];
  };

  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      flush();
      currentKey = normalizeHeading(line);
      continue;
    }
    const bold = boldSectionHeading(line);
    if (bold) {
      flush();
      currentKey = bold.heading;
      if (bold.rest) buffer.push(bold.rest);
      continue;
    }
    if (currentKey) buffer.push(line);
  }
  flush();
  return sections;
}

function findSection(sections: Map<string, string>, keys: string[]): string {
  for (const [heading, body] of sections) {
    if (keys.some((k) => heading.includes(k))) return body;
  }
  return "";
}

function parsePlayerFromTitle(titleOrH1: string): { playerName: string; teamLabel: string } {
  const m = titleOrH1.match(/[—–-]\s*(.+?)(?:\s*\(([^)]+)\))?\s*$/);
  if (m) {
    return {
      playerName: m[1].replace(/\*\*/g, "").trim(),
      teamLabel: (m[2] || "").replace(/\*\*/g, "").trim(),
    };
  }
  return { playerName: titleOrH1.replace(/^#+\s*/, "").replace(/\*\*/g, "").trim(), teamLabel: "" };
}

function parseBulletValue(text: string, label: string): string | null {
  const re = new RegExp(`^[-*]?\\s*${label}:\\s*(.+)$`, "im");
  const m = text.match(re);
  return m ? stripMd(m[1]) : null;
}

function parsePainLevel(text: string): number | null {
  const m =
    text.match(/pain[^\d]{0,40}?(\d{1,2})\s*\/\s*10/i) ||
    text.match(/\((\d{1,2})\s*\/\s*10\)/) ||
    text.match(/\b(\d{1,2})\s*\/\s*10\b/);
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  return n >= 0 && n <= 10 ? n : null;
}

function capitalizePhrase(text: string): string {
  const cleaned = text.replace(/^[.,;:\s]+|[.,;:\s]+$/g, "").trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function parseMechanismFromProse(text: string): string | null {
  const labeled = parseBulletValue(text, "Mechanism");
  if (labeled) return labeled;
  const involved = text.match(/mechanism(?: of injury)?(?: involved|:)\s*([^.]+)/i);
  if (involved) return capitalizePhrase(stripMd(involved[1]));
  const following = text.match(/\bfollowing\s+((?:a |an )?[^.]+?)(?:\.|$)/i);
  if (following) return capitalizePhrase(stripMd(following[1]));
  return null;
}

function parseOnsetFromProse(text: string): string | null {
  const labeled = parseBulletValue(text, "Onset");
  if (labeled) return labeled;
  if (/\bsudden\b/i.test(text)) return "Sudden";
  if (/\bimmediate\b/i.test(text)) return "Immediate";
  if (/\bgradual\b/i.test(text)) return "Gradual";
  if (/\b(tackle|fall onto|collapse|acute)\b/i.test(text)) return "Sudden";
  return null;
}

function parseFunctionalPillsFromProse(text: string): string[] {
  const fromBullet = parseFunctionalPills(text);
  if (fromBullet.length) return fromBullet;
  const pills: string[] = [];
  if (/unable to weight[ -]?bear/i.test(text) || /non[ -]?weight[ -]?bear/i.test(text)) {
    pills.push("Unable to weight-bear");
  }
  if (/stretcher/i.test(text)) pills.push("Removed by stretcher");
  if (/immobilis/i.test(text)) pills.push("Immobilisation");
  return pills;
}

function formatPill(text: string): string {
  const cleaned = text.replace(/[.]+$/g, "").trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function parseFunctionalPills(text: string): string[] {
  const fn = parseBulletValue(text, "Function");
  if (!fn) return [];
  const parts = fn.split(/[;,]/).map(formatPill).filter(Boolean);
  if (parts.length > 1) return parts;
  const single = formatPill(fn);
  return single ? [single] : [];
}

function parseConditionScore(text: string): number | null {
  const m =
    text.match(/condition\s*score(?:\s+of)?\s*(\d)/i) ||
    text.match(/score\s+of\s+(\d)/i) ||
    text.match(/score\s*(\d)\s*\)/i);
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  return n === 1 || n === 5 ? n : null;
}

function normalizeConfidence(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  if (value > 1 && value <= 100) return value / 100;
  if (value >= 0 && value <= 1) return value;
  return null;
}

function parseConfidence(text: string): number | null {
  const m =
    text.match(/confidence(?:\s+of)?[:\s]+([\d.]+)\s*%?/i) ||
    text.match(/([\d.]+)\s*%\s*(?:confidence)?/i);
  if (!m) return null;
  return normalizeConfidence(Number.parseFloat(m[1]));
}

function titleRegion(value: string): string {
  return value
    .split(/[/\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function parseBodyRegion(text: string): string | null {
  const labeled = parseBulletValue(text, "Body region");
  if (labeled) return labeled;
  const regionRe =
    /\b((?:right|left)\s+)?(proximal femur|femoral neck|hip|knee|ankle|shoulder|hamstring|wrist|elbow|foot|thigh|groin|lumbar|cervical)\b/gi;
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(regionRe)) {
    const side = (match[1] || "").trim().toLowerCase();
    const part = match[2].toLowerCase();
    const key = `${side} ${part}`.trim();
    if (seen.has(part) || seen.has(key)) continue;
    seen.add(part);
    parts.push(key);
  }
  if (!parts.length) return null;
  const joined = parts.join(" ").toLowerCase();
  if (joined.includes("hip") && joined.includes("proximal femur")) {
    const side = parts.find((p) => /right|left/i.test(p))?.split(" ")[0];
    return side ? `${titleRegion(side)} hip / proximal femur` : "Hip / proximal femur";
  }
  return titleRegion(parts[0]);
}

function parseLikelyDiagnosisFromProse(text: string): string | null {
  const likely = text.match(/\blikely\s+((?:a |an )?[^.]+)/i);
  if (likely) return capitalizePhrase(stripMd(`likely ${likely[1]}`));
  const m = text.match(
    /((?:probable|potential(?:ly)?|suspected|consistent with|working diagnosis of)\s+[^.]+)/i,
  );
  return m ? capitalizePhrase(stripMd(m[1])) : null;
}

function parseInterpretation(imagingText: string): string | null {
  const interp =
    parseBulletValue(imagingText, "Interpretation") ??
    imagingText.match(/interpretation[^:]*:\s*(.+)/i)?.[1]?.replace(/\*\*/g, "").trim();
  if (interp) return interp;
  const lines = imagingText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*]\s*/, "").trim())
    .filter((l) => l && !/^body region/i.test(l) && !/^automated triage/i.test(l) && !/^confidence/i.test(l));
  return lines.length ? lines.join(" ") : null;
}

const ID_RE = /\b((?:PROT|CASE|POL)-[A-Z0-9-]+)\b/g;

function parseCitations(protocolsText: string, fullMd: string): ProtocolCitation[] {
  const source = protocolsText || fullMd;
  const citations: ProtocolCitation[] = [];
  const seen = new Set<string>();

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.replace(/^[-*]\s*/, "").trim();
    if (!trimmed) continue;
    const match = trimmed.match(/\b((?:PROT|CASE|POL)-[A-Z0-9-]+)\b/);
    if (!match) continue;
    const id = match[1];
    if (seen.has(id)) continue;
    seen.add(id);
    let summary = trimmed.replace(/^\*\*[^*]+\*\*:\s*/, "");
    summary = summary.replace(new RegExp(`^${id}:\\s*`, "i"), "").trim();
    citations.push({ id, summary: summary || id });
  }

  if (!citations.length) {
    const ids = [...fullMd.matchAll(ID_RE)].map((x) => x[1]);
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      citations.push({ id, summary: id });
    }
  }
  return citations;
}

function parseNumberedList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.match(/^\d+\.\s+(.+)/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => stripMd(m[1]));
}

function parseManagementItems(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const bulletLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l) || /^\d+\.\s+/.test(l));
  if (bulletLines.length) {
    return bulletLines
      .map((l) => stripMd(l.replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "")))
      .filter((l) => l.length > 3 && !/^\(follow/i.test(l));
  }
  return trimmed
    .split(/(?<=[.;])\s+/)
    .map((part) => capitalizePhrase(stripMd(part).replace(/[.;]$/, "")))
    .filter((part) => part.length > 12 && !/^\(follow/i.test(part));
}

function firstPlayerName(md: string, fallback: string): { playerName: string; teamLabel: string } {
  const h1 = md.match(/^#\s+(.+)$/m)?.[1];
  if (h1) return parsePlayerFromTitle(h1);
  const prose = md.match(
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\s+(?:presents|experienced|suffered|has|was)\b/,
  );
  if (prose) return { playerName: prose[1], teamLabel: "" };
  if (fallback && !/clinical triage/i.test(fallback)) return parsePlayerFromTitle(fallback);
  return { playerName: fallback || "Report", teamLabel: "" };
}

function parseSeverity(meta: TriageMeta): number | null {
  if (meta.severity != null) {
    const n = Number.parseInt(meta.severity, 10);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  return [];
}

function extractPipeline(result: TriageResult): {
  toolsReferenced: string[];
  reasoningSteps: string[];
  hasWebhookExtras: boolean;
  guardrailsInput: boolean | null;
  guardrailsOutput: boolean | null;
} {
  const o = asRecord(result.raw);
  const writer = o ? (asRecord(o.output) ?? o) : null;

  const toolsFinal =
    (result.meta.toolsUsed && result.meta.toolsUsed.length ? result.meta.toolsUsed : null) ||
    stringList(o?.tools_used) ||
    stringList(writer?.tools_referenced);

  let steps =
    (result.meta.reasoningSteps && result.meta.reasoningSteps.length
      ? result.meta.reasoningSteps
      : null) ||
    stringList(o?.reasoning_steps) ||
    stringList(writer?.reasoning_steps);

  const answer = o ? asRecord(o.answer) : null;
  if (!steps.length && answer?.reasoning_steps) {
    steps = stringList(answer.reasoning_steps);
  }

  const g = result.meta.guardrailsPassed;
  const gRaw = o ? asRecord(o.guardrails_passed) : null;
  const guardrailsInput =
    g?.input ?? (gRaw ? gRaw.input === true || gRaw.input === "true" : null);
  const guardrailsOutput =
    g?.output ?? (gRaw ? gRaw.output === true || gRaw.output === "true" : null);

  const hasWebhookExtras =
    guardrailsInput != null ||
    guardrailsOutput != null ||
    toolsFinal.length > 0 ||
    steps.length > 0;

  return {
    toolsReferenced: toolsFinal,
    reasoningSteps: steps,
    hasWebhookExtras,
    guardrailsInput: typeof guardrailsInput === "boolean" ? guardrailsInput : null,
    guardrailsOutput: typeof guardrailsOutput === "boolean" ? guardrailsOutput : null,
  };
}

export function formatConfidencePercent(confidence: number | null): string {
  if (confidence == null) return "—";
  const pct = confidence <= 1 ? confidence * 100 : confidence;
  return `${pct.toFixed(1)}%`;
}

export function parseClinicalBrief(
  result: TriageResult,
  options?: { imageUrls?: string[]; title?: string },
): ClinicalBriefView {
  const md = result.displayText.trim();
  const meta = result.meta;
  const pipeline = extractPipeline(result);
  const imageUrl = resolveImageUrl(result, options?.imageUrls);

  if (md.startsWith("{")) {
    return {
      parseFailed: true,
      playerName: meta.playerName || "Report",
      teamLabel: "",
      presentation: { mechanism: null, onset: null, symptoms: null, painLevel: null, functionalPills: [] },
      imaging: {
        showCard: Boolean(imageUrl || meta.imagingScore || meta.bodyRegion),
        bodyRegion: meta.bodyRegion ?? null,
        conditionScore: parseSeverity({ severity: meta.imagingScore }),
        confidence: normalizeConfidence(meta.imagingConfidence ?? Number.NaN),
        interpretation: null,
        imagingReliable: false,
        imageUrl,
      },
      likelyDiagnosis: meta.likelyDiagnosis ?? null,
      managementItems: [],
      citations: [],
      nextSteps: [],
      rtpOutline: meta.rtpOutline ?? null,
      uncertainty: meta.uncertainty ?? null,
      route: meta.route ?? null,
      severity: parseSeverity(meta),
      emails: meta.emails,
      pipeline: {
        httpStatus: result.status,
        ok: result.ok,
        ...pipeline,
      },
    };
  }

  const sections = splitSections(md);
  const named = firstPlayerName(md, meta.playerName || options?.title || "");
  const playerName = meta.playerName || named.playerName;
  const teamLabel = named.teamLabel;

  const preamble = sections.get(PREAMBLE_KEY) || "";
  const presentationText = findSection(sections, SECTION_ALIASES.presentation) || preamble;
  const imagingText = findSection(sections, SECTION_ALIASES.imaging);
  const diagnosisText = findSection(sections, SECTION_ALIASES.diagnosis);
  const managementText = findSection(sections, SECTION_ALIASES.management);
  const protocolsText = findSection(sections, SECTION_ALIASES.protocols);
  const rtpText = findSection(sections, SECTION_ALIASES.rtp);
  const nextText = findSection(sections, SECTION_ALIASES.next);
  const uncertaintyText = findSection(sections, SECTION_ALIASES.uncertainty);

  const imagingScoreMeta = meta.imagingScore ? Number.parseInt(meta.imagingScore, 10) : null;
  const conditionFromMd = parseConditionScore(imagingText) ?? parseConditionScore(md);
  const conditionScore =
    conditionFromMd ?? (imagingScoreMeta === 0 ? null : imagingScoreMeta);

  const confidence =
    parseConfidence(imagingText) ??
    parseConfidence(md) ??
    normalizeConfidence(meta.imagingConfidence ?? Number.NaN);

  const bodyRegion =
    parseBodyRegion(imagingText) ??
    parseBodyRegion(md) ??
    meta.bodyRegion ??
    null;

  const hasImagingContent =
    Boolean(imagingText.trim()) ||
    conditionScore != null ||
    Boolean(bodyRegion) ||
    Boolean(imageUrl);

  const imagingReliable =
    confidence != null &&
    confidence >= 0.65 &&
    bodyRegion != null &&
    !/^other$/i.test(bodyRegion) &&
    conditionScore != null;

  const likelyDiagnosis =
    stripMd(diagnosisText) ||
    meta.likelyDiagnosis ||
    parseLikelyDiagnosisFromProse(imagingText) ||
    parseLikelyDiagnosisFromProse(md) ||
    null;

  const managementItems = parseManagementItems(managementText);
  const numberedNext = parseNumberedList(nextText);
  const includeNext = md.match(/next steps include[:\s]+([^.]+)/i);
  const nextSteps = numberedNext.length
    ? numberedNext
    : includeNext
      ? includeNext[1]
          .split(/\s*,\s*|\s+and\s+/)
          .map((part) => stripMd(part))
          .filter((part) => part.length > 8)
      : [];

  const rtpOutline = stripMd(rtpText) || meta.rtpOutline || null;
  const uncertainty = stripMd(uncertaintyText) || meta.uncertainty || null;

  return {
    parseFailed: false,
    playerName,
    teamLabel,
    presentation: {
      mechanism: parseMechanismFromProse(presentationText) ?? parseMechanismFromProse(md),
      onset: parseOnsetFromProse(presentationText) ?? parseOnsetFromProse(md),
      symptoms: parseBulletValue(presentationText, "Symptoms") || (preamble ? stripMd(preamble) : null),
      painLevel: parsePainLevel(presentationText) ?? parsePainLevel(md),
      functionalPills: parseFunctionalPillsFromProse(presentationText).length
        ? parseFunctionalPillsFromProse(presentationText)
        : parseFunctionalPillsFromProse(md),
    },
    imaging: {
      showCard: hasImagingContent,
      bodyRegion,
      conditionScore: conditionScore && conditionScore > 0 ? conditionScore : conditionScore,
      confidence,
      interpretation: parseInterpretation(imagingText) ?? parseLikelyDiagnosisFromProse(imagingText),
      imagingReliable,
      imageUrl,
    },
    likelyDiagnosis,
    managementItems,
    citations: parseCitations(protocolsText, md),
    nextSteps,
    rtpOutline,
    uncertainty,
    route: meta.route ?? null,
    severity: parseSeverity(meta),
    emails: meta.emails,
    pipeline: {
      httpStatus: result.status,
      ok: result.ok,
      ...pipeline,
    },
  };
}