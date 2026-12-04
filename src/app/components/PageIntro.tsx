import type { ReactNode } from "react";

const PRESERVED_ACRONYMS = new Set([
  "AI",
  "ML",
  "FAQ",
  "Q&A",
  "CV",
  "PDF",
  "DOI",
  "ORCID",
  "ISSN",
  "IRB",
  "NDA",
  "OA",
  "APC",
  "PhD",
  "MSc",
  "BSc",
  "SOP",
  "GPA",
  "IELTS",
  "TOEFL",
  "UK",
  "US",
  "EU",
]);

function toCalmSentenceCase(raw: string): string {
  const cleaned = raw.replace(/[\u2014\u2013]/g, "-").trim();
  if (!cleaned) return "";
  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
  if (!isAllCaps) return cleaned;

  const words = cleaned.split(/\s+/);
  return words
    .map((word, idx) => {
      const stripped = word.replace(/[^A-Za-z&]/g, "");
      if (PRESERVED_ACRONYMS.has(stripped)) return word;
      const lower = word.toLowerCase();
      if (idx === 0) return lower.charAt(0).toUpperCase() + lower.slice(1);
      return lower;
    })
    .join(" ");
}

function formatCategoryPill(kicker: string): string | null {
  const cleaned = kicker
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/\s*·\s*beta\b/gi, "")
    .replace(/\s*·\s*-\s*$/, "")
    .trim();
  if (!cleaned) return null;
  const candidate =
    cleaned.length > 84 && cleaned.includes("·")
      ? cleaned.split("·").slice(0, 2).join(" · ").trim()
      : cleaned;
  if (!candidate) return null;
  return toCalmSentenceCase(candidate);
}

function cleanEditorialHeading(title: ReactNode): ReactNode {
  if (typeof title !== "string") return title;
  const trimmed = title.trim();
  if (!trimmed.endsWith(".") || trimmed.endsWith("...")) return title;
  // Preserve uppercase initialisms ending in a period like "U.S." or "Ph.D."
  if (/(?:\b[A-Z]\.|Ph\.D\.|M\.Sc\.|B\.Sc\.)$/.test(trimmed)) return title;
  return trimmed.slice(0, -1);
}

/** Scholarly page header with Newsreader optical serif display H1 and hairline provenance pill. */
export function PageIntro({
  index: _index,
  kicker: _kicker,
  title,
  lede,
  meta,
}: {
  index?: string;
  kicker: string;
  title: ReactNode;
  lede?: ReactNode;
  meta?: ReactNode;
}) {
  void formatCategoryPill;
  const displayMeta = typeof meta === "string" ? toCalmSentenceCase(meta) : meta;

  return (
    <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-10 sm:px-8">
      <h1 className="editorial-display max-w-[24ch] text-balance text-3xl text-[var(--ink)] sm:text-5xl">
        {cleanEditorialHeading(title)}
      </h1>

      {lede && (
        <p className="mt-3.5 max-w-[62ch] text-base leading-relaxed text-[var(--ink-soft)]">
          {lede}
        </p>
      )}

      {displayMeta && (
        <div className="mt-3 font-mono text-xs font-medium text-[var(--ink-faint)] tabular-nums">
          {displayMeta}
        </div>
      )}
    </section>
  );
}
