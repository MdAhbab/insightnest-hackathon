import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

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
  "URL",
  "PhD",
  "MSc",
  "BSc",
  "SOP",
  "GPA",
  "IELTS",
  "TOEFL",
  "USD",
  "EUR",
  "GBP",
  "BDT",
  "UK",
  "US",
  "EU",
]);

function toCalmSentenceCase(raw: string): string {
  const cleaned = raw.replace(/[\u2014\u2013]/g, "-").trim();
  if (!cleaned) return "";
  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
  if (!isAllCaps) return cleaned;

  return cleaned
    .split(/\s+/)
    .map((word, idx) => {
      const stripped = word.replace(/[^A-Za-z&]/g, "");
      if (PRESERVED_ACRONYMS.has(stripped)) return word;
      const lower = word.toLowerCase();
      if (idx === 0) return lower.charAt(0).toUpperCase() + lower.slice(1);
      return lower;
    })
    .join(" ");
}

function formatBackLabel(raw: string): string {
  const cleaned = raw.replace(/[\u2014\u2013]/g, "-").trim();
  if (!cleaned) return "Back";
  if (/^back\b/i.test(cleaned)) return cleaned;
  return `Back to ${cleaned}`;
}

function formatCategoryChip(kicker: string): string | null {
  const cleaned = kicker
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/\s*·\s*-\s*$/, "")
    .trim();
  if (!cleaned) return null;
  // Preserve clean multi-part scholarly kickers (e.g. "Funding Campaign · BUET · Water Lab") without destructive slicing
  const candidate =
    cleaned.length > 110 && cleaned.includes("·")
      ? cleaned.split("·").slice(0, 3).join(" · ").trim()
      : cleaned;
  if (!candidate) return null;
  return toCalmSentenceCase(candidate);
}

function cleanEditorialHeading(title: ReactNode): ReactNode {
  if (typeof title !== "string") return title;
  const trimmed = title.trim();
  if (!trimmed.endsWith(".") || trimmed.endsWith("...")) return title;
  if (/(?:\b[A-Z]\.|Ph\.D\.|M\.Sc\.|B\.Sc\.)$/.test(trimmed)) return title;
  return trimmed.slice(0, -1);
}

/** Scholarly reading shell with Newsreader display H1, 8/4 responsive grid, and sticky rail. */
export function DetailShell({
  back,
  kicker,
  index: _index,
  title,
  lede,
  hero,
  meta,
  body,
  rail,
}: {
  back: { href: string; label: string };
  kicker: string;
  index?: string;
  title: ReactNode;
  lede?: ReactNode;
  hero?: ReactNode;
  meta?: ReactNode;
  body: ReactNode;
  rail: ReactNode;
}) {
  const category = formatCategoryChip(kicker);
  const displayMeta = typeof meta === "string" ? toCalmSentenceCase(meta) : meta;

  return (
    <main>
      <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-8 sm:px-8">
        <a
          href={back.href}
          className="group inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--ink-soft)] transition-all duration-300 ease-[var(--ease-fluid)] hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)] active:scale-[0.98] motion-reduce:transition-none"
        >
          <ArrowLeft
            className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)] transition-transform duration-300 ease-[var(--ease-fluid)] group-hover:-translate-x-0.5 motion-reduce:transition-none"
            strokeWidth={1.65}
            aria-hidden="true"
          />
          <span>{formatBackLabel(back.label)}</span>
        </a>

        {(category || displayMeta) && (
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--ink-faint)]">
            {category && <span>{category}</span>}
            {category && displayMeta && <span aria-hidden="true">·</span>}
            {displayMeta && (
              <span className="font-mono tabular-nums">{displayMeta}</span>
            )}
          </div>
        )}

        <h1 className="editorial-display mt-4 max-w-[24ch] text-balance text-3xl text-[var(--ink)] sm:text-5xl">
          {cleanEditorialHeading(title)}
        </h1>

        {lede && (
          <p className="mt-4 max-w-[64ch] text-base leading-relaxed text-[var(--ink-soft)]">
            {lede}
          </p>
        )}
      </section>

      {hero && (
        <section className="mx-auto max-w-[1280px] px-5 pb-8 sm:px-8">
          {hero}
        </section>
      )}

      <section className="mx-auto grid max-w-[1280px] grid-cols-1 gap-8 px-5 pb-20 sm:px-8 md:grid-cols-12 md:gap-10">
        <article className="min-w-0 space-y-8 md:col-span-8">{body}</article>
        <aside className="sticky-rail min-w-0 space-y-5 md:col-span-4">{rail}</aside>
      </section>
    </main>
  );
}

export function DataList({ rows }: { rows: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-[var(--rule)]">
      {rows.map((r) => (
        <div
          key={r.k}
          className="flex items-baseline justify-between gap-4 py-2.5 text-sm"
        >
          <dt className="shrink-0 text-[13px] font-medium text-[var(--ink-faint)]">
            {toCalmSentenceCase(r.k)}
          </dt>
          <dd className="min-w-0 break-words text-right font-medium text-[var(--ink)] tabular">
            {r.v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function H2({ children, index: _index }: { children: ReactNode; index?: string }) {
  return (
    <div className="border-b border-[var(--rule)] pb-3">
      <h2 className="serif text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl">
        {children}
      </h2>
    </div>
  );
}

export function Para({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-[65ch] text-[15.5px] leading-7 text-[var(--ink-soft)]">
      {children}
    </p>
  );
}
