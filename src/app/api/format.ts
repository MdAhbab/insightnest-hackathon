// Shared formatting helpers (v3)

/** Map backend application / workflow status to clean Title/Sentence-Case display label */
export type AppStatus =
  | "PENDING"
  | "APPROVED"
  | "NEEDS_INFO"
  | "REJECTED"
  | "WITHDRAWN"
  | "NEW"
  | "IN_PROGRESS"
  | "RESOLVED"
  | string;

export function statusLabel(status: AppStatus): string {
  switch (status) {
    case "PENDING":
      return "Under review";
    case "APPROVED":
      return "Accepted";
    case "NEEDS_INFO":
      return "Needs info";
    case "REJECTED":
      return "Rejected";
    case "WITHDRAWN":
      return "Withdrawn";
    case "NEW":
      return "New";
    case "IN_PROGRESS":
      return "In progress";
    case "RESOLVED":
      return "Resolved";
    default:
      if (!status) return "—";
      return status
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/^\w/, (c) => c.toUpperCase());
  }
}

/**
 * Normalize media URLs — repairs legacy broken `thumb.wikimedia.org` hero links
 * to `upload.wikimedia.org`.
 */
export function normalizeMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed.replace(/^https?:\/\/thumb\.wikimedia\.org\//i, "https://upload.wikimedia.org/");
}

/**
 * Format ISO date string to display style "2026.08.01".
 * Safe in Safari (avoids `new Date("2026.08.01")` which is invalid).
 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  if (/^\d{4}\.\d{2}\.\d{2}$/.test(iso)) return iso;
  try {
    const [datePart] = iso.split("T");
    const parts = datePart.split("-");
    if (parts.length === 3) {
      return `${parts[0]}.${parts[1].padStart(2, "0")}.${parts[2].padStart(2, "0")}`;
    }
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}.${m}.${day}`;
  } catch {
    return iso;
  }
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatUtcOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

/**
 * Formats an ISO date or timestamp preserving explicit start–end clock time and timezone,
 * e.g. `"18 Dec 2026 · 15:00–16:00 UTC+6"` or `"18 Dec 2026 · 15:00–16:00 UTC"`.
 */
export function fmtDateTimeRange(
  iso: string | null | undefined,
  durationMinutes?: number | null
): string {
  if (!iso) return "—";
  const raw = iso.trim();
  if (!raw) return "—";

  // Date-only string: "2026-12-18" or "2026.12.18"
  const dateOnlyMatch = raw.match(/^(\d{4})[-.](\d{2})[-.](\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    const monthLabel = SHORT_MONTHS[Math.max(0, Math.min(11, Number(m) - 1))];
    return `${Number(d)} ${monthLabel} ${y}`;
  }

  // Full ISO timestamp with optional Z or ±HH:MM offset
  const isoMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|([+-])(\d{2}):?(\d{2}))?$/i
  );

  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    const tzRaw = isoMatch[6];

    let offsetMinutes = 0;
    if (!tzRaw) {
      const localDate = new Date(year, month - 1, day, hour, minute);
      offsetMinutes = -localDate.getTimezoneOffset();
    } else if (tzRaw.toUpperCase() === "Z") {
      offsetMinutes = 0;
    } else {
      const sign = isoMatch[7] === "-" ? -1 : 1;
      offsetMinutes = sign * (Number(isoMatch[8]) * 60 + Number(isoMatch[9]));
    }

    const pad = (n: number) => String(n).padStart(2, "0");
    const startClock = `${pad(hour)}:${pad(minute)}`;
    const tzLabel = formatUtcOffsetLabel(offsetMinutes);

    // Compute wall-clock in that offset for end time
    const startWallUtcMs = Date.UTC(year, month - 1, day, hour, minute);
    const datePrefix = `${day} ${SHORT_MONTHS[Math.max(0, Math.min(11, month - 1))]} ${year}`;

    if (durationMinutes && durationMinutes > 0) {
      const endWall = new Date(startWallUtcMs + durationMinutes * 60_000);
      const endClock = `${pad(endWall.getUTCHours())}:${pad(endWall.getUTCMinutes())}`;
      return `${datePrefix} · ${startClock}–${endClock} ${tzLabel}`;
    }

    return `${datePrefix} · ${startClock} ${tzLabel}`;
  }

  // Fallback for arbitrary date strings
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;

  const pad = (n: number) => String(n).padStart(2, "0");
  const datePrefix = `${parsed.getUTCDate()} ${SHORT_MONTHS[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
  const startClock = `${pad(parsed.getUTCHours())}:${pad(parsed.getUTCMinutes())}`;

  if (durationMinutes && durationMinutes > 0) {
    const end = new Date(parsed.getTime() + durationMinutes * 60_000);
    const endClock = `${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())}`;
    return `${datePrefix} · ${startClock}–${endClock} UTC`;
  }
  return `${datePrefix} · ${startClock} UTC`;
}

/**
 * Format a monetary amount with currency code.
 * Guards null/undefined currency and amount.
 */
export function fmtMoney(
  amount: number | null | undefined,
  currency: string | null | undefined
): string {
  if (amount == null) return "—";
  if (!currency) return amount.toLocaleString("en-US");
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString("en-US")} ${currency}`;
  }
}
