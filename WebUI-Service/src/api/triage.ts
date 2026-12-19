export type TriageRequest = {
  text: string;
  image_urls: string[];
  agent_name?: string;
};

export type GuardrailsPassed = {
  input?: boolean;
  output?: boolean;
};

export type TriageMeta = {
  route?: string;
  severity?: string;
  imagingScore?: string;
  playerName?: string;
  bodyRegion?: string;
  imagingConfidence?: number;
  likelyDiagnosis?: string;
  rtpOutline?: string;
  uncertainty?: string;
  emails?: Record<string, string>;
  guardrailsPassed?: GuardrailsPassed;
  toolsUsed?: string[];
  reasoningSteps?: string[];
};

export type TriageResult = {
  ok: boolean;
  status: number;
  raw: unknown;
  displayText: string;
  meta: TriageMeta;
};

const TRIAGE_TIMEOUT_MS = 10 * 60 * 1000;

const BRIEF_KEYS = [
  "brief",
  "safe_text",
  "report_markdown",
  "body",
  "message",
  "text",
] as const;

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function pickString(o: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const v = o[key];
    if (typeof v === "string" && v.trim()) return v;
  }
  return null;
}

/** Prefer clinical brief fields; never dump raw JSON as the main view when a brief exists. */
export function pickDisplayText(payload: unknown): string {
  if (payload == null) return "(empty response)";
  if (typeof payload === "string") return payload;

  const o = asRecord(payload);
  if (!o) return String(payload);

  const direct = pickString(o, BRIEF_KEYS);
  if (direct) return direct;

  const nested = asRecord(o.output);
  if (nested) {
    const fromOut = pickString(nested, BRIEF_KEYS);
    if (fromOut) return fromOut;
  }

  return JSON.stringify(payload, null, 2);
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof value === "string" && value.trim()) {
    try {
      return asStringArray(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return [];
}

function parseGuardrailsPassed(value: unknown): GuardrailsPassed | undefined {
  const o = asRecord(value);
  if (!o) return undefined;
  const input = o.input === true || o.input === "true";
  const output = o.output === true || o.output === "true";
  if (o.input === undefined && o.output === undefined) return undefined;
  return { input, output };
}

function nestedRecord(o: Record<string, unknown>): Record<string, unknown> {
  const output = asRecord(o.output);
  return { ...(output ?? {}), ...o };
}

function asOptionalString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function asOptionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number.parseFloat(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function extractMeta(payload: unknown): TriageMeta {
  const root = asRecord(payload);
  if (!root) return {};
  const o = nestedRecord(root);

  const emailsRaw = asRecord(o.emails);
  const emails: Record<string, string> | undefined = emailsRaw
    ? Object.fromEntries(
        Object.entries(emailsRaw).filter(
          (e): e is [string, string] => typeof e[1] === "string",
        ),
      )
    : undefined;

  const toolsUsed = asStringArray(o.tools_used).length
    ? asStringArray(o.tools_used)
    : asStringArray(o.tools_referenced);
  const reasoningSteps = asStringArray(o.reasoning_steps);
  const guardrailsPassed = parseGuardrailsPassed(o.guardrails_passed);

  const imaging = asRecord(o.imaging);
  const imagingScore =
    o.imaging_condition_score ??
    imaging?.condition_score ??
    o.condition_score;
  const imagingConfidence = asOptionalNumber(
    o.imaging_confidence ?? imaging?.confidence ?? o.confidence,
  );

  return {
    route: typeof o.route === "string" ? o.route : undefined,
    severity:
      o.severity_score != null
        ? String(o.severity_score)
        : o.severity != null
          ? String(o.severity)
          : undefined,
    imagingScore: imagingScore != null ? String(imagingScore) : undefined,
    playerName: asOptionalString(o.player_name),
    bodyRegion: asOptionalString(imaging?.body_region ?? o.body_region),
    imagingConfidence,
    likelyDiagnosis: asOptionalString(o.likely_diagnosis),
    rtpOutline: asOptionalString(o.rtp_outline),
    uncertainty: asOptionalString(o.uncertainty_notes),
    emails: emails && Object.keys(emails).length ? emails : undefined,
    guardrailsPassed,
    toolsUsed: toolsUsed.length ? toolsUsed : undefined,
    reasoningSteps: reasoningSteps.length ? reasoningSteps : undefined,
  };
}

export async function submitTriage(req: TriageRequest): Promise<TriageResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRIAGE_TIMEOUT_MS);

  try {
    const res = await fetch("/api/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal: controller.signal,
    });

    const contentType = res.headers.get("content-type") || "";
    let raw: unknown;
    if (contentType.includes("application/json")) {
      raw = await res.json();
    } else {
      raw = await res.text();
    }

    return {
      ok: res.ok,
      status: res.status,
      raw,
      displayText: pickDisplayText(raw),
      meta: extractMeta(raw),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(
        "Triage timed out after 10 minutes. Check n8n execution and service tunnels.",
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function parseImageUrls(input: string): string[] {
  return input
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const HTTP_URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

/** Strip trailing punctuation often pasted after a URL on its own line. */
export function normalizeImageUrl(raw: string): string {
  return raw.replace(/[.,;:!?)]+$/, "").trim();
}

export function isLikelyImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (/\.(png|jpe?g|gif|webp)(\?|#|$)/i.test(u.pathname)) return true;
    if (u.hostname === "i.imgur.com" || u.hostname.endsWith(".imgur.com")) return true;
    if (u.pathname.includes("/demo-images/")) return true;
    return false;
  } catch {
    return false;
  }
}

/** Pull image URLs embedded in the clinical report (e.g. demo blocks with Image URLs:). */
export function extractImageUrlsFromText(text: string): string[] {
  const found = text.match(HTTP_URL_RE) ?? [];
  return found.map(normalizeImageUrl).filter(isLikelyImageUrl);
}

export function mergeUniqueImageUrls(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const url = normalizeImageUrl(raw);
      if (url && !seen.has(url)) {
        seen.add(url);
        out.push(url);
      }
    }
  }
  return out;
}

/** Chips + unpasted URL field + URLs inside report text → payload for n8n. */
export function buildTriageImageUrls(
  chipUrls: string[],
  urlDraft: string,
  reportText: string,
): string[] {
  return mergeUniqueImageUrls(
    chipUrls,
    parseImageUrls(urlDraft),
    extractImageUrlsFromText(reportText),
  );
}
