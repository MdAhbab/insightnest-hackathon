import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import { ScrollableTabRow } from "../components/AcademicPrimitives";
import { ApiError } from "../api/client";
import { faqsList, type FaqDto } from "../api/endpoints";

type FaqTopic =
  | "All"
  | "Admissions"
  | "Scholarships & Funding"
  | "Faculty & Labs"
  | "Publishing"
  | "Account";

const TOPICS: FaqTopic[] = [
  "All",
  "Admissions",
  "Scholarships & Funding",
  "Faculty & Labs",
  "Publishing",
  "Account",
];

function sanitizeCopy(raw?: string | null): string {
  return (raw ?? "").replace(/[\u2013\u2014]/g, "-").trim();
}

function normalizeFaqs(raw: unknown): FaqDto[] {
  const source = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { content?: unknown }).content)
      ? (raw as { content: unknown[] }).content
      : [];
  const out: FaqDto[] = [];
  for (const entry of source) {
    if (!entry || typeof entry !== "object") continue;
    const cand = entry as Partial<FaqDto>;
    const numericId = Number(cand.id);
    const question = sanitizeCopy(cand.question);
    const answer = sanitizeCopy(cand.answer);
    if (!Number.isFinite(numericId) || !question || !answer) continue;
    out.push({
      id: numericId,
      question,
      answer,
      active: cand.active,
    });
  }
  return out;
}

function classifyFaqTopic(item: FaqDto): Exclude<FaqTopic, "All"> {
  const hay = `${item.question ?? ""} ${item.answer ?? ""}`.toLowerCase();
  if (
    hay.includes("scholarship") ||
    hay.includes("fund") ||
    hay.includes("grant") ||
    hay.includes("pledge") ||
    hay.includes("stipend") ||
    hay.includes("nda")
  ) {
    return "Scholarships & Funding";
  }
  if (
    hay.includes("journal") ||
    hay.includes("venue") ||
    hay.includes("manuscript") ||
    hay.includes("publish") ||
    hay.includes("apc")
  ) {
    return "Publishing";
  }
  if (
    hay.includes("faculty") ||
    hay.includes("professor") ||
    hay.includes("supervisor") ||
    hay.includes("reading") ||
    hay.includes("lab") ||
    hay.includes("interview")
  ) {
    return "Faculty & Labs";
  }
  if (
    hay.includes("program") ||
    hay.includes("university") ||
    hay.includes("apply") ||
    hay.includes("application") ||
    hay.includes("deadline") ||
    hay.includes("admission")
  ) {
    return "Admissions";
  }
  return "Account";
}

export default function FAQ() {
  const [openId, setOpenId] = useState<number | null>(null);
  const [items, setItems] = useState<FaqDto[]>([]);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<FaqTopic>("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await faqsList();
      const normalized = normalizeFaqs(data);
      setItems(normalized);
      setOpenId(normalized.length > 0 ? normalized[0].id : null);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? sanitizeCopy(e.message) || "Failed to load frequently asked questions."
          : "Failed to load frequently asked questions."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const enriched = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        question: sanitizeCopy(item.question),
        answer: sanitizeCopy(item.answer),
        topic: classifyFaqTopic(item),
      })),
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched.filter((item) => {
      if (topic !== "All" && item.topic !== topic) return false;
      if (q && !`${item.question} ${item.answer} ${item.topic}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [enriched, query, topic]);

  return (
    <main className="relative z-[1] pb-28 text-[var(--ink)]">
      <PageIntro
        kicker="Frequently Asked Questions"
        title="Questions and documented answers"
        lede="Guidance on degree applications, faculty reading prerequisites, scholarship eligibility, research funding disclosures, and manuscript workflows."
        meta={loading ? "Loading..." : `${items.length} documented answers`}
      />

      <section className="mx-auto max-w-[1280px] space-y-6 px-4 sm:px-8">
        {/* Search + Topic Filter Chips */}
        <BezelCard innerClassName="p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-2 focus-within:border-[var(--oxford)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)] sm:px-4">
              <Search
                className="h-4 w-4 shrink-0 text-[var(--ink-faint)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <label htmlFor="faq-search-input" className="sr-only">
                Search frequently asked questions
              </label>
              <input
                id="faq-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search admissions, reading gates, scholarships, or grants..."
                className="min-h-8 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none sm:text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear FAQ search"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
              {loading ? "..." : `${filtered.length} shown`}
            </div>
          </div>

          <div className="mt-4 border-t border-[var(--rule)] pt-3.5">
            <ScrollableTabRow ariaLabel="Filter FAQ topics">
              {TOPICS.map((t) => {
                const active = topic === t;
                const count =
                  t === "All" ? enriched.length : enriched.filter((x) => x.topic === t).length;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTopic(t)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--oxford)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                        : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span>{t}</span>
                    <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                      {loading ? "·" : count}
                    </span>
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>
        </BezelCard>

        {loading && (
          <div className="space-y-3" role="status" aria-label="Loading FAQs">
            {[0, 1, 2, 3, 4].map((i) => (
              <BezelCard key={i} innerClassName="p-5 sm:p-6">
                <div className="h-5 w-3/4 rounded-lg bg-[var(--paper-deep)] motion-safe:animate-pulse" />
              </BezelCard>
            ))}
          </div>
        )}

        {!loading && error && (
          <CleanEmptyState
            title="Could not load frequently asked questions"
            description={error}
            action={
              <PillButton variant="ghost" onClick={() => void load()}>
                Try again
              </PillButton>
            }
          />
        )}

        {!loading && !error && filtered.length === 0 && (
          <CleanEmptyState
            title="No matching questions found"
            description={
              query || topic !== "All"
                ? "Try clearing your search filter or switching back to All topics."
                : "No FAQ entries are published right now."
            }
            action={
              query || topic !== "All" ? (
                <PillButton
                  variant="ghost"
                  withIcon={false}
                  onClick={() => {
                    setQuery("");
                    setTopic("All");
                  }}
                >
                  Reset filters
                </PillButton>
              ) : (
                <PillButton variant="ghost" withIcon={false} onClick={() => void load()}>
                  Reload FAQs
                </PillButton>
              )
            }
          />
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="space-y-3">
            {filtered.map((item, idx) => {
              const expanded = openId === item.id;
              const panelId = `faq-panel-${item.id}`;
              const triggerId = `faq-trigger-${item.id}`;

              return (
                <BezelCard key={item.id} innerClassName="overflow-hidden p-0">
                  <h2 className="m-0 text-base">
                    <button
                      id={triggerId}
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      onClick={() => setOpenId(expanded ? null : item.id)}
                      className="flex w-full items-start justify-between gap-3.5 px-4 py-4 text-left transition-colors hover:bg-[var(--paper-deep)]/40 sm:gap-4 sm:px-7 sm:py-6"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <span className="serif block break-words text-lg font-medium leading-snug text-[var(--ink)] sm:text-xl">
                            {item.question}
                          </span>
                          <span className="mt-1.5 inline-flex rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-faint)]">
                            {item.topic}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] transition-transform duration-300 ${
                          expanded ? "rotate-180 text-[var(--oxford)]" : ""
                        }`}
                        aria-hidden="true"
                      >
                        <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                    </button>
                  </h2>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    hidden={!expanded}
                    className="border-t border-[var(--rule)] bg-[var(--paper)]/55 px-4 py-4 sm:px-7 sm:py-5 sm:pl-14"
                  >
                    <p className="max-w-[65ch] break-words text-sm leading-7 text-[var(--ink-soft)] sm:text-[15px]">
                      {item.answer}
                    </p>
                  </div>
                </BezelCard>
              );
            })}
          </div>
        )}

        {/* Still need help CTA */}
        <BezelCard innerClassName="surface-academic-aura flex flex-col justify-between gap-5 p-5 sm:p-8 md:flex-row md:items-center">
          <div className="min-w-0">
            <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
              Have a specific application or partnership question?
            </h2>
            <p className="mt-1.5 max-w-[54ch] text-sm text-[var(--ink-soft)]">
              Write directly to our admissions, scholarship, or institutional partnerships desk and receive a response within one working day.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <PillLink href="#/contact" variant="accent">
              Contact our desk
            </PillLink>
            <PillLink href="#/counsellor" variant="ghost">
              Ask Academic Counsellor
            </PillLink>
          </div>
        </BezelCard>
      </section>
    </main>
  );
}
