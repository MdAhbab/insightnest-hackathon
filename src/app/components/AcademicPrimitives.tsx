import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ArrowUpRight, Check, Copy, Download } from "lucide-react";
import { useToast } from "./Toast";

// ─── 1. Academic Name, Affiliation & Greeting Helpers ─────────────────────────

const HONORIFIC_TOKENS = new Set([
  "dr",
  "prof",
  "professor",
  "assoc",
  "associate",
  "asst",
  "assistant",
  "mr",
  "ms",
  "mrs",
  "mx",
  "engr",
  "ir",
  "sir",
  "dame",
]);

const DEGREE_SUFFIX_RE =
  /(?:,\s*|\s+)(?:ph\.?d\.?|m\.?sc\.?|b\.?sc\.?|m\.?a\.?|m\.?d\.?|m\.?phil\.?|d\.?phil\.?|f\.?r\.?s\.?|f\.?b\.?a\.?)+$/gi;

function stripRoleAndDegreeSuffixes(raw: string): string {
  return raw
    .split(/\s*[·|—–]\s*/)[0]
    .replace(DEGREE_SUFFIX_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips honorifics (`Dr.`, `Prof.`, `Assoc.`, `Asst.`, `Md.`, `Md`, `Mr.`, `Ms.`, `Mrs.`)
 * and role/degree suffixes (`· ...`, `, PhD`, `Ph.D.`), returning crisp 2-letter uppercase initials.
 */
export function getAcademicInitials(fullName?: string | null): string {
  if (!fullName) return "IN";
  const base = stripRoleAndDegreeSuffixes(fullName);
  if (!base) return "IN";

  const rawTokens = base
    .split(/\s+/)
    .map((t) => t.replace(/^[^A-Za-z0-9\u00C0-\u024F]+|[^A-Za-z0-9\u00C0-\u024F]+$/g, ""))
    .filter(Boolean);

  if (rawTokens.length === 0) return "IN";

  // Strip unconditional academic/courtesy honorifics from the front
  let idx = 0;
  while (idx < rawTokens.length - 1) {
    const lower = rawTokens[idx].toLowerCase();
    if (HONORIFIC_TOKENS.has(lower)) {
      idx++;
      continue;
    }
    break;
  }

  let tokens = rawTokens.slice(idx);

  // Strip leading "Md" / "Md." when 3+ tokens remain (e.g. "Md Ahbab Hamid Khan" -> "AK", "Md Ahbab" -> "MA")
  if (tokens.length > 2 && /^md$/i.test(tokens[0])) {
    tokens = tokens.slice(1);
  }

  if (tokens.length >= 2) {
    const first = tokens[0].charAt(0);
    const last = tokens[tokens.length - 1].charAt(0);
    return `${first}${last}`.toUpperCase();
  }

  const single = tokens[0];
  return single.slice(0, 2).toUpperCase() || "IN";
}

/**
 * Deduplicates overlapping substrings case-insensitively so
 * `["Department of Civil Engineering, RUET", "RUET", "Water Lab"]`
 * -> `"Department of Civil Engineering, RUET · Water Lab"`.
 */
export function formatAffiliationLine(parts: (string | null | undefined)[]): string {
  const cleaned: string[] = [];

  for (const raw of parts) {
    if (!raw) continue;
    const candidate = raw.replace(/\s+/g, " ").trim();
    if (!candidate) continue;

    const candLower = candidate.toLowerCase();
    let subsumed = false;

    for (let i = 0; i < cleaned.length; i++) {
      const existingLower = cleaned[i].toLowerCase();
      if (existingLower === candLower || existingLower.includes(candLower)) {
        subsumed = true;
        break;
      }
      if (candLower.includes(existingLower)) {
        cleaned[i] = candidate;
        subsumed = true;
        break;
      }
    }

    if (!subsumed) {
      cleaned.push(candidate);
    }
  }

  return cleaned.join(" · ");
}

/**
 * Preserves `Dr.` / `Prof.` + surname cleanly without stray spaces
 * (`"Dr. Farhan Rahman"` -> `"Dr. Rahman"`, `"Nusrat Jahan"` -> `"Nusrat"`).
 */
export function formatAcademicGreeting(fullName?: string | null): string {
  if (!fullName) return "Scholar";
  const base = stripRoleAndDegreeSuffixes(fullName);
  if (!base) return "Scholar";

  const tokens = base.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return "Scholar";

  const hasProf = tokens.some((t, i) => i <= 2 && /^prof(\.|essor)?$/i.test(t));
  const hasDr = !hasProf && /^dr\.?$|^doctor$/i.test(tokens[0]);

  const cleanWord = (w: string) => w.replace(/^[^A-Za-z\u00C0-\u024F'-]+|[^A-Za-z\u00C0-\u024F'-]+$/g, "");

  if (hasProf || hasDr) {
    const titlePrefix = hasProf ? "Prof." : "Dr.";
    const nameTokens = tokens
      .filter((t) => !HONORIFIC_TOKENS.has(t.replace(/\./g, "").toLowerCase()))
      .map(cleanWord)
      .filter(Boolean);

    if (nameTokens.length > 0) {
      const surname = nameTokens[nameTokens.length - 1];
      return `${titlePrefix} ${surname}`;
    }
  }

  const givenTokens = tokens
    .filter((t) => !HONORIFIC_TOKENS.has(t.replace(/\./g, "").toLowerCase()))
    .map(cleanWord)
    .filter(Boolean);

  if (givenTokens.length >= 2 && /^md$/i.test(givenTokens[0])) {
    return givenTokens[1];
  }
  return givenTokens[0] || "Scholar";
}

// ─── 2. RFC-5545 .ics Calendar Generator & Downloader ─────────────────────────

export interface IcsEventInput {
  uid?: string;
  title: string;
  startIso: string;
  endIso?: string;
  durationMinutes?: number;
  description?: string;
  location?: string;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIcsUtcDateTime(d: Date): string {
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function parseDateOnlyParts(raw: string): [number, number, number] | null {
  const normalized = raw.trim().replace(/\./g, "-");
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function downloadIcsFile(filename: string, events: IcsEventInput[]): void {
  if (!events || events.length === 0) return;

  const stamp = toIcsUtcDateTime(new Date());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//InsightNest//Academic Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  events.forEach((ev, idx) => {
    if (!ev.startIso) return;
    const uid = ev.uid || `insightnest-${Date.now()}-${idx}@insightnest.org`;
    const dateOnly = parseDateOnlyParts(ev.startIso);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(uid)}`);
    lines.push(`DTSTAMP:${stamp}`);

    if (dateOnly && !ev.endIso && !ev.durationMinutes) {
      const [y, m, d] = dateOnly;
      const startStr = `${y}${pad2(m)}${pad2(d)}`;
      const nextDay = new Date(Date.UTC(y, m - 1, d + 1));
      const endStr = `${nextDay.getUTCFullYear()}${pad2(nextDay.getUTCMonth() + 1)}${pad2(nextDay.getUTCDate())}`;
      lines.push(`DTSTART;VALUE=DATE:${startStr}`);
      lines.push(`DTEND;VALUE=DATE:${endStr}`);
    } else {
      const normalizedStart = ev.startIso.trim().replace(/^(\d{4})\.(\d{2})\.(\d{2})/, "$1-$2-$3");
      const startDate = new Date(
        dateOnly ? `${dateOnly[0]}-${pad2(dateOnly[1])}-${pad2(dateOnly[2])}T09:00:00Z` : normalizedStart
      );
      if (Number.isNaN(startDate.getTime())) {
        lines.pop(); // UID
        lines.pop(); // DTSTAMP
        lines.pop(); // BEGIN:VEVENT
        return;
      }
      const endDate = ev.endIso
        ? new Date(ev.endIso)
        : new Date(startDate.getTime() + (ev.durationMinutes ?? 60) * 60_000);
      const validEnd = Number.isNaN(endDate.getTime())
        ? new Date(startDate.getTime() + 60 * 60_000)
        : endDate;

      lines.push(`DTSTART:${toIcsUtcDateTime(startDate)}`);
      lines.push(`DTEND:${toIcsUtcDateTime(validEnd)}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    }
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    lines.push("END:VEVENT");
  });

  lines.push("END:VCALENDAR");

  const safeName = filename.toLowerCase().endsWith(".ics") ? filename : `${filename}.ics`;
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ─── 3. Safe URI Validation & <AcademicMetaStrip /> ──────────────────────────

const DANGEROUS_URI_SCHEME_RE = /^(?:javascript|data|vbscript|file|blob|filesystem|about|jar|gopher):/i;
const EXPLICIT_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const BARE_DOMAIN_URL_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/?#][^\s<>"'`]*)?$/i;
const SAFE_MAILTO_RE = /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const SAFE_DOI_TOKEN_RE = /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/;

function decodeUriSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function stripControlAndWrapperChars(raw?: string | null): string {
  if (!raw) return "";
  let cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (cleaned.startsWith("<") && cleaned.endsWith(">")) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function hasDangerousSchemeOrBreakout(cleaned: string): boolean {
  if (!cleaned) return true;
  if (/[<>"'`]/.test(cleaned)) return true;
  const compact = cleaned.replace(/\s+/g, "");
  const decodedCompact = decodeUriSafe(compact).replace(/[\u0000-\u001F\u007F\s]+/g, "");
  return (
    DANGEROUS_URI_SCHEME_RE.test(compact) ||
    DANGEROUS_URI_SCHEME_RE.test(decodedCompact) ||
    cleaned.startsWith("//") ||
    cleaned.startsWith("/\\")
  );
}

/**
 * Validates and normalizes external scholarly profile/publisher URLs.
 * Allows valid `http://` and `https://` URLs (or bare domains normalized to `https://`),
 * and strips `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, protocol-relative `//`,
 * embedded credentials, and HTML breakout characters by returning `null`.
 */
export function sanitizeExternalHttpUrl(raw?: string | null): string | null {
  const cleaned = stripControlAndWrapperChars(raw);
  if (!cleaned || hasDangerousSchemeOrBreakout(cleaned) || /\s/.test(cleaned)) {
    return null;
  }

  let candidate: string;
  if (/^https?:\/\//i.test(cleaned)) {
    candidate = cleaned;
  } else if (EXPLICIT_SCHEME_RE.test(cleaned)) {
    return null;
  } else if (BARE_DOMAIN_URL_RE.test(cleaned)) {
    candidate = `https://${cleaned}`;
  } else {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".") && parsed.hostname !== "localhost") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Validates hrefs for scholarly UI links and markdown content.
 * Permits `#/...` routes, `#section` anchors, single-slash internal paths, safe `mailto:`,
 * and validated `http(s)://` URLs. Neutralizes all dangerous schemes by returning `null`.
 */
export function sanitizeScholarlyHref(raw?: string | null): string | null {
  const cleaned = stripControlAndWrapperChars(raw);
  if (!cleaned || hasDangerousSchemeOrBreakout(cleaned)) {
    return null;
  }

  if (cleaned.startsWith("#/") && !/\s/.test(cleaned)) {
    return cleaned;
  }
  if (/^#[A-Za-z0-9_-]+$/.test(cleaned)) {
    return cleaned;
  }
  if (cleaned.startsWith("/") && !cleaned.startsWith("//") && !cleaned.startsWith("/\\") && !/\s/.test(cleaned)) {
    return cleaned;
  }
  if (SAFE_MAILTO_RE.test(cleaned)) {
    return cleaned;
  }
  if (/^https?:\/\//i.test(cleaned)) {
    return sanitizeExternalHttpUrl(cleaned);
  }
  return null;
}

export interface AcademicMetaStripItem {
  label?: string;
  value: ReactNode;
  mono?: boolean;
  href?: string;
}

export function AcademicMetaStrip({
  items,
  className = "",
}: {
  items: AcademicMetaStripItem[];
  className?: string;
}) {
  const visible = items.filter(
    (item) => item.value !== null && item.value !== undefined && item.value !== "" && item.value !== false
  );
  if (visible.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-2.5 text-xs ${className}`}
      style={{ boxShadow: "var(--bezel-inner-highlight)" }}
    >
      {visible.map((item, idx) => {
        const safeHref = sanitizeScholarlyHref(item.href);
        const external = Boolean(safeHref && /^https?:\/\//i.test(safeHref));
        const valNode = (
          <span
            className={`font-medium text-[var(--ink)] ${
              item.mono ? "font-mono tabular-nums tracking-tight" : ""
            } ${safeHref ? "underline-offset-2 group-hover:text-[var(--oxford)] group-hover:underline" : ""}`}
          >
            {item.value}
          </span>
        );

        const content = (
          <span className="inline-flex min-w-0 items-baseline gap-1.5">
            {item.label && (
              <span className="shrink-0 text-[11px] font-medium text-[var(--ink-faint)]">
                {item.label}:
              </span>
            )}
            {valNode}
          </span>
        );

        return safeHref ? (
          <a
            key={idx}
            href={safeHref}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className="group inline-flex min-w-0 items-center gap-1 rounded-md py-0.5 transition-colors hover:text-[var(--oxford)]"
          >
            {content}
            {external && (
              <ArrowUpRight className="h-3 w-3 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            )}
          </a>
        ) : (
          <div key={idx} className="inline-flex min-w-0 items-center py-0.5">
            {content}
          </div>
        );
      })}
    </div>
  );
}

// ─── 4. <OrcidBadge /> ────────────────────────────────────────────────────────

function normalizeOrcidId(raw: string): string {
  const trimmed = raw.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  const match = trimmed.match(/(\d{4}-\d{4}-\d{4}-\d{3}[\dXx])/);
  if (match) {
    return match[1].toUpperCase();
  }
  return trimmed
    .replace(/^https?:\/\/(?:www\.)?orcid\.org\//i, "")
    .replace(/[^0-9A-Za-z-]/g, "")
    .slice(0, 32);
}

export function OrcidBadge({
  orcid,
  verified = true,
  compact = false,
  className = "",
}: {
  orcid: string;
  verified?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  if (!orcid || !orcid.trim()) return null;
  const cleanId = normalizeOrcidId(orcid);
  if (!cleanId) return null;
  const href = `https://orcid.org/${encodeURIComponent(cleanId)}`;

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(cleanId);
      setCopied(true);
      toast(`Copied ORCID iD (${cleanId})`, "info");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(cleanId, "info");
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_9%,var(--paper-raised))] px-2.5 py-1 text-xs text-[var(--ink)] ${className}`}
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={verified ? `Verified ORCID iD: ${cleanId}` : `ORCID iD: ${cleanId}`}
        className="inline-flex items-center gap-1.5 hover:text-[var(--oxford)] transition-colors"
      >
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--moss)] font-mono text-[9.5px] font-bold leading-none text-white"
        >
          iD
        </span>
        <span className="font-mono text-[11.5px] font-medium tabular-nums tracking-tight">
          {compact ? `ORCID · ${cleanId.slice(-9)}` : cleanId}
        </span>
      </a>
      {!compact && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ORCID ${cleanId}`}
          title="Copy ORCID iD"
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)] transition-colors"
        >
          {copied ? (
            <Check className="h-2.5 w-2.5 text-[var(--moss)]" strokeWidth={2.2} />
          ) : (
            <Copy className="h-2.5 w-2.5" strokeWidth={1.75} />
          )}
        </button>
      )}
    </span>
  );
}

// ─── 5. <QuartileBadge /> ─────────────────────────────────────────────────────

export function QuartileBadge({
  tier,
  className = "",
}: {
  tier: string;
  className?: string;
}) {
  if (!tier || !tier.trim()) return null;
  const label = tier.trim();
  const upper = label.toUpperCase();

  const isElite =
    upper === "Q1" ||
    upper.includes("A*") ||
    upper.startsWith("CORE A*") ||
    /^WORLD RANK #[1-9]\b|^RANK #[1-9]\b/.test(upper);

  const isEmerald =
    upper.includes("OPEN SCIENCE") ||
    upper.includes("DIAMOND") ||
    upper.includes("VERIFIED") ||
    upper.includes("WAIVER") ||
    upper.includes("ACCEPTING");

  const toneClass = isElite
    ? "border-[color-mix(in_srgb,var(--oxford)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] text-[var(--oxford)]"
    : isEmerald
    ? "border-[color-mix(in_srgb,var(--moss)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_10%,var(--paper-raised))] text-[var(--moss)]"
    : "border-[var(--rule-strong)] bg-[var(--paper-deep)] text-[var(--ink-soft)]";

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums tracking-tight ${toneClass} ${className}`}
    >
      {label}
    </span>
  );
}

// ─── 6. <InstitutionTag /> ────────────────────────────────────────────────────

const INSTITUTION_STOP_WORDS = new Set(["of", "the", "and", "for", "in", "at", "de", "la", "du"]);

function getInstitutionMonogram(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "UN";

  // Check if short uppercase acronym already (e.g. "BUET", "MIT", "RUET", "ETH")
  const firstWord = trimmed.split(/\s+/)[0].replace(/[^A-Za-z]/g, "");
  if (trimmed.split(/\s+/).length === 1 && firstWord.length >= 2 && firstWord === firstWord.toUpperCase()) {
    return firstWord.slice(0, 2);
  }

  const significant = trimmed
    .split(/[\s,-]+/)
    .map((w) => w.replace(/[^A-Za-z\u00C0-\u024F]/g, ""))
    .filter((w) => w.length > 0 && !INSTITUTION_STOP_WORDS.has(w.toLowerCase()));

  if (significant.length >= 2) {
    return `${significant[0][0]}${significant[1][0]}`.toUpperCase();
  }
  if (significant.length === 1) {
    return significant[0].slice(0, 2).toUpperCase();
  }
  return "UN";
}

export function InstitutionTag({
  name,
  subtitle,
  universityId,
  href,
  className = "",
}: {
  name: string;
  subtitle?: string;
  universityId?: number | null;
  href?: string;
  className?: string;
}) {
  if (!name || !name.trim()) return null;
  const monogram = getInstitutionMonogram(name);
  const safeHref = sanitizeScholarlyHref(
    href ?? (universityId ? `#/universities/${universityId}` : undefined)
  );

  const inner = (
    <>
      <span
        aria-hidden="true"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_srgb,var(--oxford)_24%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-deep))] font-mono text-[11px] font-semibold tracking-tight text-[var(--oxford)]"
      >
        {monogram}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors">
          {name}
        </span>
        {subtitle && (
          <span className="block truncate text-[11px] text-[var(--ink-faint)]">
            {subtitle}
          </span>
        )}
      </span>
    </>
  );

  if (safeHref) {
    const external = /^https?:\/\//i.test(safeHref);
    return (
      <a
        href={safeHref}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        className={`group inline-flex max-w-full items-center gap-2.5 rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1.5 transition-colors hover:border-[var(--rule-strong)] ${className}`}
      >
        {inner}
      </a>
    );
  }

  return (
    <div
      className={`inline-flex max-w-full items-center gap-2.5 rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1.5 ${className}`}
    >
      {inner}
    </div>
  );
}

// ─── 7. <CitationBlock /> ─────────────────────────────────────────────────────

type CitationFormat = "APA" | "BibTeX" | "IEEE" | "RIS";

function normalizeAuthorList(authors: string | string[]): string[] {
  if (Array.isArray(authors)) {
    return authors.map((a) => stripRoleAndDegreeSuffixes(a)).filter(Boolean);
  }
  if (!authors || !authors.trim()) return ["InsightNest Archive"];
  return authors
    .split(/\s*(?:;|,\s+and\s+|\s+and\s+|\s*&\s*)\s*|\s*,\s*(?=[A-Z])/g)
    .map((a) => stripRoleAndDegreeSuffixes(a))
    .filter(Boolean);
}

function buildCitationKey(authors: string[], yearStr: string, title: string, refCode?: string): string {
  if (refCode) {
    return refCode.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  }
  const firstAuthor = authors[0] || "scholar";
  const parts = firstAuthor.split(/\s+/).filter(Boolean);
  const surname = (parts[parts.length - 1] || "scholar").toLowerCase().replace(/[^a-z0-9]/g, "");
  const firstTitleWord =
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .find((w) => w.length > 3) || "work";
  return `${surname}${yearStr}${firstTitleWord}`;
}

export function CitationBlock({
  title,
  authors,
  year,
  venue,
  doi,
  url,
  refCode,
  className = "",
}: {
  title: string;
  authors: string | string[];
  year?: string | number;
  venue?: string;
  doi?: string;
  url?: string;
  refCode?: string;
  className?: string;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<CitationFormat>("APA");
  const [copied, setCopied] = useState(false);

  const authorList = useMemo(() => normalizeAuthorList(authors), [authors]);
  const yearStr = String(year || new Date().getFullYear());
  const cleanVenue = venue?.trim() || "InsightNest Academic Archive";
  const rawDoiCandidate = doi
    ?.replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
  const cleanDoi =
    rawDoiCandidate && SAFE_DOI_TOKEN_RE.test(rawDoiCandidate) ? rawDoiCandidate : undefined;
  const resolvedUrl =
    sanitizeScholarlyHref(url) ||
    (typeof window !== "undefined" ? sanitizeScholarlyHref(window.location.href) ?? "" : "");

  const formatted = useMemo<Record<CitationFormat, string>>(() => {
    const authorComma = authorList.join(", ");
    const bibAuthors = authorList.join(" and ");
    const citeKey = buildCitationKey(authorList, yearStr, title, refCode);
    const doiUrl = cleanDoi ? `https://doi.org/${cleanDoi}` : resolvedUrl;

    const apa = `${authorComma} (${yearStr}). ${title}. ${cleanVenue}.${doiUrl ? ` ${doiUrl}` : ""}`;

    const bibLines = [
      `@${venue ? "article" : "misc"}{${citeKey},`,
      `  title = {${title}},`,
      `  author = {${bibAuthors}},`,
      `  year = {${yearStr}},`,
      `  journal = {${cleanVenue}},`,
      ...(cleanDoi ? [`  doi = {${cleanDoi}},`] : []),
      ...(resolvedUrl ? [`  url = {${resolvedUrl}},`] : []),
      ...(refCode ? [`  note = {Reference: ${refCode}},`] : []),
      `}`,
    ];

    const ieee = `[1] ${authorComma}, "${title}," ${cleanVenue}, ${yearStr}${
      cleanDoi ? `, doi: ${cleanDoi}.` : "."
    }`;

    const risLines = [
      `TY  - ${venue ? "JOUR" : "GEN"}`,
      `TI  - ${title}`,
      ...authorList.map((a) => `AU  - ${a}`),
      `PY  - ${yearStr}`,
      `JO  - ${cleanVenue}`,
      ...(cleanDoi ? [`DO  - ${cleanDoi}`] : []),
      ...(resolvedUrl ? [`UR  - ${resolvedUrl}`] : []),
      ...(refCode ? [`ID  - ${refCode}`] : []),
      `ER  - `,
    ];

    return {
      APA: apa,
      BibTeX: bibLines.join("\n"),
      IEEE: ieee,
      RIS: risLines.join("\n"),
    };
  }, [authorList, cleanDoi, cleanVenue, refCode, resolvedUrl, title, venue, yearStr]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatted[tab]);
      setCopied(true);
      toast(`${tab} citation copied to clipboard`, "ok");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Unable to copy automatically. Select the text below to copy.", "err");
    }
  };

  const handleDownload = (ext: "bib" | "ris") => {
    const body = ext === "bib" ? formatted.BibTeX : formatted.RIS;
    const mime = ext === "bib" ? "application/x-bibtex;charset=utf-8" : "application/x-research-info-systems;charset=utf-8";
    const key = buildCitationKey(authorList, yearStr, title, refCode);
    const blob = new Blob([body], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = `${key}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  };

  const formats: CitationFormat[] = ["APA", "BibTeX", "IEEE", "RIS"];

  return (
    <div
      className={`rounded-[20px] border border-[var(--rule)] bg-[var(--paper-raised)] p-4 sm:p-5 ${className}`}
      style={{ boxShadow: "var(--bezel-inner-highlight)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Citation formats"
          className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
        >
          {formats.map((fmt) => {
            const active = tab === fmt;
            return (
              <button
                key={fmt}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(fmt)}
                className={`rounded-full px-3 py-1 font-mono text-[11.5px] font-medium transition-all ${
                  active
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                {fmt}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--paper-elevated)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
            )}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownload("bib")}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
          >
            <Download className="h-3 w-3" strokeWidth={1.75} />
            <span>.bib</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownload("ris")}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
          >
            <Download className="h-3 w-3" strokeWidth={1.75} />
            <span>.ris</span>
          </button>
        </div>
      </div>

      <pre className="ledger-scroll mt-3.5 overflow-x-auto rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] p-3.5 font-mono text-xs leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words">
        {formatted[tab]}
      </pre>
    </div>
  );
}

// ─── 8. <ScrollableTabRow /> ──────────────────────────────────────────────────

export function ScrollableTabRow({
  ariaLabel,
  className = "",
  innerClassName = "",
  children,
}: {
  ariaLabel?: string;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [fadeLeft, setFadeLeft] = useState(false);
  const [fadeRight, setFadeRight] = useState(false);

  const updateFades = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 2) {
      setFadeLeft(false);
      setFadeRight(false);
      return;
    }
    setFadeLeft(el.scrollLeft > 4);
    setFadeRight(el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateFades();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateFades) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);

    el.addEventListener("scroll", updateFades, { passive: true });
    window.addEventListener("resize", updateFades);
    return () => {
      ro?.disconnect();
      el.removeEventListener("scroll", updateFades);
      window.removeEventListener("resize", updateFades);
    };
  }, [updateFades, children]);

  // Center active tab horizontally inside the scroll container without hijacking window vertical scroll
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;
    const active = el.querySelector<HTMLElement>(
      '[aria-selected="true"], [aria-current="page"], [data-active="true"]'
    );
    if (!active) return;

    const containerRect = el.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const currentCenter = activeRect.left - containerRect.left + activeRect.width / 2;
    const targetLeft = el.scrollLeft + currentCenter - containerRect.width / 2;
    const clamped = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, targetLeft));

    if (Math.abs(clamped - el.scrollLeft) > 8) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: clamped, behavior: reduced ? "auto" : "smooth" });
    }
  }, [children]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const el = scrollerRef.current;
    if (!el) return;
    const items = Array.from(
      el.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [role="tab"]')
    );
    if (items.length < 2) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (idx === -1) return;
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowRight"
        ? (idx + 1) % items.length
        : (idx - 1 + items.length) % items.length;
    items[nextIdx]?.focus();
  };

  const maskImage =
    fadeLeft && fadeRight
      ? "linear-gradient(to right, transparent 0px, black 22px, black calc(100% - 24px), transparent 100%)"
      : fadeLeft
      ? "linear-gradient(to right, transparent 0px, black 22px, black 100%)"
      : fadeRight
      ? "linear-gradient(to right, black 0px, black calc(100% - 24px), transparent 100%)"
      : undefined;

  const overflowPad = fadeLeft || fadeRight ? "pr-6" : "";

  return (
    <div
      ref={scrollerRef}
      role={ariaLabel ? "navigation" : undefined}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`no-scrollbar max-w-full overflow-x-auto ${className}`}
      style={
        maskImage
          ? {
              maskImage,
              WebkitMaskImage: maskImage,
            }
          : undefined
      }
    >
      <div className={`inline-flex min-w-max items-center gap-1.5 whitespace-nowrap ${overflowPad} ${innerClassName}`}>
        {children}
      </div>
    </div>
  );
}

// ─── 9. <ScholarlyMarkdown /> & extractMarkdownHeadings() ─────────────────────

export interface MarkdownHeadingItem {
  id: string;
  text: string;
  level: number;
}

function stripInlineMarkdownSyntax(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\((?:[^()\r\n]*(?:\([^()\r\n]*\)[^()\r\n]*)*)\)/g, "$1")
    .trim();
}

function createHeadingSlugger() {
  const counts = new Map<string, number>();
  return (rawText: string): string => {
    const clean = stripInlineMarkdownSyntax(rawText)
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-");
    const base = clean || "section";
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };
}

export function extractMarkdownHeadings(content: string): MarkdownHeadingItem[] {
  if (!content) return [];
  const slugify = createHeadingSlugger();
  const headings: MarkdownHeadingItem[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = trimmed.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (match) {
      const level = match[1].length;
      const text = stripInlineMarkdownSyntax(match[2]);
      if (text) {
        headings.push({ id: slugify(match[2]), text, level });
      }
    }
  }

  return headings;
}

function extractMarkdownLinkHref(rawDestination: string): string | null {
  let cleaned = stripControlAndWrapperChars(rawDestination);
  if (!cleaned) return null;
  if (DANGEROUS_URI_SCHEME_RE.test(cleaned.replace(/\s+/g, ""))) {
    return null;
  }
  // Strip optional markdown link title: `[label](https://example.org "Optional Title")`
  const titleMatch = cleaned.match(/^(\S+)\s+(?:"[^"]*"|'[^']*')$/);
  if (titleMatch) {
    cleaned = stripControlAndWrapperChars(titleMatch[1]);
  }
  return sanitizeScholarlyHref(cleaned);
}

/**
 * Renders inline markdown strictly into React nodes (NEVER `dangerouslySetInnerHTML`).
 * Raw HTML tags remain escaped plain text, dangerous link schemes (`javascript:`, `data:`,
 * `vbscript:`, `file:`, `//`) are neutralized to plain text, and external links enforce
 * `target="_blank"` + `rel="noopener noreferrer"`.
 */
function renderInlineMarkdown(
  text: string,
  onCitationClick?: (index: number) => void,
  keyPrefix = "in"
): ReactNode[] {
  if (!text) return [];

  // Combined inline tokenizer: `code` | [label](url with optional balanced parens) | [12] | **bold** | *italic*
  const tokenRegex =
    /(`[^`]+`)|(\[([^\]]+)\]\(([^()\r\n]*(?:\([^()\r\n]*\)[^()\r\n]*)*)\))|(\[(\d{1,3})\])|(\*\*([^*]+)\*\*)|(\*([^*\n]+)\*)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${k++}`;

    if (match[1]) {
      // Inline code
      const codeText = match[1].slice(1, -1);
      nodes.push(
        <code
          key={key}
          className="rounded-md border border-[var(--rule)] bg-[var(--paper-deep)] px-1.5 py-0.5 font-mono text-[0.84em] text-[var(--ink)]"
        >
          {codeText}
        </code>
      );
    } else if (match[2]) {
      // Markdown link [label](url)
      const label = match[3];
      const safeHref = extractMarkdownLinkHref(match[4]);
      if (safeHref) {
        const external = /^https?:\/\//i.test(safeHref);
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className="font-medium text-[var(--oxford)] underline decoration-[color-mix(in_srgb,var(--oxford)_40%,transparent)] underline-offset-3 hover:decoration-[var(--oxford)]"
          >
            {renderInlineMarkdown(label, onCitationClick, `${key}-l`)}
          </a>
        );
      } else {
        nodes.push(
          <Fragment key={key}>
            {renderInlineMarkdown(label, onCitationClick, `${key}-nl`)}
          </Fragment>
        );
      }
    } else if (match[5]) {
      // Numeric citation [1]
      const citeNum = Number(match[6]);
      if (onCitationClick) {
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => onCitationClick(citeNum)}
            aria-label={`Jump to citation ${citeNum}`}
            className="mx-0.5 inline-flex items-center justify-center rounded-md border border-[color-mix(in_srgb,var(--oxford)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-1.5 py-0.2 font-mono text-[11px] font-semibold tabular-nums text-[var(--oxford)] align-super leading-tight hover:bg-[var(--oxford)] hover:text-white transition-colors"
          >
            [{citeNum}]
          </button>
        );
      } else {
        nodes.push(
          <sup
            key={key}
            className="mx-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--oxford)]"
          >
            [{citeNum}]
          </sup>
        );
      }
    } else if (match[7]) {
      // **bold**
      nodes.push(
        <strong key={key} className="font-semibold text-[var(--ink)]">
          {renderInlineMarkdown(match[8], onCitationClick, `${key}-b`)}
        </strong>
      );
    } else if (match[9]) {
      // *italic*
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(match[10], onCitationClick, `${key}-i`)}
        </em>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function CodeBlockFrame({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  return (
    <div className="my-4 overflow-hidden rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-deep)]">
      <div className="flex items-center justify-between border-b border-[var(--rule)] bg-[var(--paper-raised)]/60 px-4 py-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)]">
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--moss)]" strokeWidth={2} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" strokeWidth={1.75} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="ledger-scroll overflow-x-auto p-4 font-mono text-xs leading-relaxed text-[var(--ink)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function parseTableCells(rowLine: string): string[] {
  const trimmed = rowLine.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = parseTableCells(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function ScholarlyMarkdown({
  content,
  onCitationClick,
  className = "",
}: {
  content: string;
  onCitationClick?: (index: number) => void;
  className?: string;
}) {
  const blocks = useMemo(() => {
    if (!content) return null;
    const slugify = createHeadingSlugger();
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const out: ReactNode[] = [];
    let i = 0;
    let bKey = 0;

    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Fenced code block
      if (trimmed.startsWith("```")) {
        const lang = trimmed.slice(3).trim();
        i++;
        const codeLines: string[] = [];
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++; // skip closing fence
        out.push(<CodeBlockFrame key={`cb-${bKey++}`} lang={lang} code={codeLines.join("\n")} />);
        continue;
      }

      // Horizontal rule
      if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
        out.push(<hr key={`hr-${bKey++}`} className="my-6 border-0 border-t border-[var(--rule)]" />);
        i++;
        continue;
      }

      // Heading (#..####)
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+?)\s*#*$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const rawHeading = headingMatch[2];
        const id = slugify(rawHeading);
        const inline = renderInlineMarkdown(rawHeading, onCitationClick, `hd-${bKey}`);
        if (level === 1) {
          out.push(
            <h2
              key={`h1-${bKey++}`}
              id={id}
              className="serif scroll-mt-28 mt-8 mb-3 text-2xl font-medium tracking-tight text-[var(--ink)] sm:text-3xl"
            >
              {inline}
            </h2>
          );
        } else if (level === 2) {
          out.push(
            <h2
              key={`h2-${bKey++}`}
              id={id}
              className="serif scroll-mt-28 mt-7 mb-2.5 border-b border-[var(--rule)] pb-2 text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl"
            >
              {inline}
            </h2>
          );
        } else if (level === 3) {
          out.push(
            <h3
              key={`h3-${bKey++}`}
              id={id}
              className="scroll-mt-28 mt-6 mb-2 text-base font-semibold tracking-tight text-[var(--ink)] sm:text-lg"
            >
              {inline}
            </h3>
          );
        } else {
          out.push(
            <h4
              key={`h4-${bKey++}`}
              id={id}
              className="scroll-mt-28 mt-4 mb-1.5 text-sm font-semibold text-[var(--ink)]"
            >
              {inline}
            </h4>
          );
        }
        i++;
        continue;
      }

      // Markdown Table
      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparatorLine(lines[i + 1])
      ) {
        const headers = parseTableCells(lines[i]);
        i += 2; // skip header + separator
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
          rows.push(parseTableCells(lines[i]));
          i++;
        }
        const tableKey = `tbl-${bKey++}`;
        out.push(
          <div
            key={tableKey}
            className="ledger-scroll my-5 overflow-x-auto rounded-2xl border border-[var(--rule)] bg-[var(--paper-raised)]"
          >
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--rule-strong)] bg-[var(--paper-deep)]">
                  {headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      className="px-3.5 py-2.5 font-semibold text-[var(--ink)] whitespace-nowrap"
                    >
                      {renderInlineMarkdown(h, onCitationClick, `${tableKey}-th-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rule)]">
                {rows.map((r, rIdx) => (
                  <tr key={rIdx} className="hover:bg-[var(--paper-deep)]/45 transition-colors">
                    {headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2.5 text-[var(--ink-soft)] align-top">
                        {renderInlineMarkdown(
                          r[cIdx] ?? "",
                          onCitationClick,
                          `${tableKey}-r${rIdx}-c${cIdx}`
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Blockquote (> ...)
      if (trimmed.startsWith(">")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        const qKey = `bq-${bKey++}`;
        out.push(
          <blockquote
            key={qKey}
            className="my-4 rounded-r-xl border-l-2 border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_5%,var(--paper-deep))] px-4 py-3 text-[15px] leading-relaxed text-[var(--ink-soft)]"
          >
            {renderInlineMarkdown(quoteLines.join(" "), onCitationClick, qKey)}
          </blockquote>
        );
        continue;
      }

      // Unordered list (- / * / •)
      if (/^[-*•]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
          i++;
        }
        const ulKey = `ul-${bKey++}`;
        out.push(
          <ul key={ulKey} className="my-3.5 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-[var(--ink-soft)] marker:text-[var(--oxford)]">
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item, onCitationClick, `${ulKey}-${idx}`)}</li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered list (1. ...)
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
          i++;
        }
        const olKey = `ol-${bKey++}`;
        out.push(
          <ol key={olKey} className="my-3.5 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-[var(--ink-soft)] marker:font-mono marker:text-xs marker:font-semibold marker:text-[var(--oxford)]">
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item, onCitationClick, `${olKey}-${idx}`)}</li>
            ))}
          </ol>
        );
        continue;
      }

      // Standard paragraph (collect contiguous plain lines)
      const paraLines: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (
          !cur ||
          cur.startsWith("```") ||
          cur.startsWith(">") ||
          /^(#{1,4})\s+/.test(cur) ||
          /^(?:---|\*\*\*|___)\s*$/.test(cur) ||
          /^[-*•]\s+/.test(cur) ||
          /^\d+\.\s+/.test(cur) ||
          (cur.includes("|") && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
        ) {
          break;
        }
        paraLines.push(cur);
        i++;
      }

      if (paraLines.length > 0) {
        const pKey = `p-${bKey++}`;
        out.push(
          <p key={pKey} className="my-3 max-w-[68ch] text-[15.5px] leading-7 text-[var(--ink-soft)]">
            {paraLines.map((line, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && " "}
                {renderInlineMarkdown(line, onCitationClick, `${pKey}-${lIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      } else {
        i++;
      }
    }

    return out;
  }, [content, onCitationClick]);

  if (!blocks || blocks.length === 0) return null;

  return <div className={`scholarly-markdown min-w-0 ${className}`}>{blocks}</div>;
}
