import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Clock,
  Download,
  Quote,
  Search,
  Trash2,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  agentLibrarian,
  type LibrarianResponse,
  type LibrarianSource,
  resourceDownloadUrl,
} from "../api/endpoints";
import { AcademicToolNav } from "../components/AcademicInsights";
import {
  CitationBlock,
  ScholarlyMarkdown,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { ActionDrawer } from "../components/ActionDrawer";
import { BezelCard, CleanEmptyState, PillButton } from "../components/DesignPrimitives";
import { PageIntro } from "../components/PageIntro";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];
const HISTORY_STORAGE_KEY = "insightnest.librarian.history.v1";

const SAMPLE_QUESTIONS = [
  "How long should a research proposal be for a UK PhD?",
  "What sources do scholarship committees value most?",
  "What is the difference between an MSc and an MRes?",
];

interface LibrarianTurn {
  id: string;
  question: string;
  answer: string;
  sources: LibrarianSource[];
  askedAt: string;
}

function sanitizeText(raw?: string | null): string {
  return (raw ?? "").replace(/[\u2013\u2014]/g, "-").trim();
}

function normalizeSources(raw: unknown): LibrarianSource[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: LibrarianSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const cand = item as Partial<LibrarianSource>;
    const numericId = Number(cand.resourceId);
    if (!Number.isFinite(numericId) || numericId <= 0 || seen.has(numericId)) continue;
    seen.add(numericId);
    out.push({
      resourceId: numericId,
      title: sanitizeText(cand.title) || `Archive Source #${numericId}`,
      author: cand.author ? sanitizeText(cand.author) : undefined,
      year: typeof cand.year === "number" && Number.isFinite(cand.year) ? cand.year : undefined,
      relevance: cand.relevance ? sanitizeText(cand.relevance) : undefined,
    });
  }
  return out;
}

function normalizeTurn(raw: unknown): LibrarianTurn | null {
  if (!raw || typeof raw !== "object") return null;
  const cand = raw as Partial<LibrarianTurn>;
  const question = sanitizeText(cand.question);
  if (!question) return null;
  return {
    id: typeof cand.id === "string" && cand.id ? cand.id : `${Date.now()}`,
    question,
    answer: sanitizeText(cand.answer),
    sources: normalizeSources(cand.sources),
    askedAt: typeof cand.askedAt === "string" && cand.askedAt ? cand.askedAt : "",
  };
}

function loadStoredHistory(): LibrarianTurn[] {
  try {
    const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeTurn)
      .filter((item): item is LibrarianTurn => item !== null)
      .slice(0, 15);
  } catch {
    return [];
  }
}

export default function Librarian() {
  const { query: routeQuery } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const { isSaved, toggle: toggleSaved } = useSavedItems();

  const prefillParam = routeQuery.get("q") ?? "";
  const [q, setQ] = useState(prefillParam);
  const [history, setHistory] = useState<LibrarianTurn[]>(loadStoredHistory);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(() => {
    const initial = loadStoredHistory();
    return initial[0]?.id ?? null;
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastFailedQuery, setLastFailedQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const [citeSource, setCiteSource] = useState<LibrarianSource | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const autoAskedRef = useRef<string>("");

  useEffect(() => {
    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 15)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const ask = useCallback(
    async (questionOverride?: string) => {
      const finalQ = sanitizeText(questionOverride ?? q);
      if (!finalQ || loading) return;

      setLoading(true);
      setError("");
      setLastFailedQuery("");
      setHighlightedIndex(null);
      try {
        const data: LibrarianResponse = await agentLibrarian({ question: finalQ });
        const turn: LibrarianTurn = {
          id: `${Date.now()}`,
          question: finalQ,
          answer: sanitizeText(data?.answer),
          sources: normalizeSources(data?.sources),
          askedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setHistory((prev) => [turn, ...prev.filter((h) => h.question !== finalQ)].slice(0, 15));
        setActiveTurnId(turn.id);
      } catch (e) {
        setLastFailedQuery(finalQ);
        setError(
          e instanceof ApiError
            ? sanitizeText(e.message) || "The archive could not be consulted. Please try again."
            : "The archive could not be consulted. Please try again."
        );
      } finally {
        setLoading(false);
      }
    },
    [q, loading, session.signedIn, toast]
  );

  // Support ?q= prefill and automatic lookup when arriving from ResourceDetail
  useEffect(() => {
    if (!prefillParam.trim()) return;
    setQ(prefillParam);
    if (session.signedIn && autoAskedRef.current !== prefillParam) {
      autoAskedRef.current = prefillParam;
      void ask(prefillParam);
    }
  }, [prefillParam, session.signedIn, ask]);

  const activeTurn =
    history.find((h) => h.id === activeTurnId) ?? history[0] ?? null;

  const handleCitationClick = (citeNum: number) => {
    setHighlightedIndex(citeNum);
    const el = document.getElementById(`librarian-source-${citeNum}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    window.setTimeout(() => {
      setHighlightedIndex((cur) => (cur === citeNum ? null : cur));
    }, 3200);
  };

  const handleToggleSaveSource = async (src: LibrarianSource) => {
    const wasSaved = isSaved("RESOURCE", src.resourceId);
    await toggleSaved("RESOURCE", src.resourceId, {
      title: src.title,
      subtitle: [src.author, src.year].filter(Boolean).join(" · ") || "Library Source",
      route: `#/resources/${src.resourceId}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed source from saved library" : "Saved source to your library",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    setActiveTurnId(null);
    setHighlightedIndex(null);
    try {
      sessionStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {}
  };

  const activeSources = Array.isArray(activeTurn?.sources) ? activeTurn.sources : [];

  return (
    <main className="pb-28 text-[var(--ink)]">
      <PageIntro
        index="Librarian"
        kicker="Archive Research Advisor"
        title="Find answers grounded in library sources"
        lede="Ask a methodological or admissions question and inspect inline citations linked directly to downloadable archive works."
      />

      <section className="mx-auto max-w-[1280px] space-y-7 px-4 sm:px-8">
        <AcademicToolNav />

        {/* Query Composer Card */}
        <BezelCard innerClassName="surface-academic-aura p-5 sm:p-7">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
            className="space-y-4"
          >
            <label
              htmlFor="librarian-query"
              className="block text-sm font-semibold text-[var(--ink)]"
            >
              Consult the academic archive
            </label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-faint)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="librarian-query"
                  ref={inputRef}
                  aria-label="Ask the academic resource librarian"
                  placeholder="Ask about proposals, methodology guides, datasets, or scholarships..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  disabled={loading}
                  className="min-h-12 w-full rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] pl-11 pr-4 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none transition-[border-color,box-shadow] focus:border-[var(--oxford)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)] disabled:opacity-60 sm:text-sm"
                />
              </div>
              <PillButton
                type="submit"
                disabled={loading || !q.trim()}
                variant="accent"
                className="w-full justify-center sm:w-auto"
              >
                {loading ? "Consulting archive..." : "Search archive"}
              </PillButton>
            </div>

            {!session.signedIn && (
              <p className="text-xs text-[var(--ink-soft)]">
                Sign in is required to run live archive queries.{" "}
                <a
                  href={`#/login?next=${encodeURIComponent(
                    q.trim()
                      ? `/resources/librarian?q=${encodeURIComponent(q.trim())}`
                      : "/resources/librarian"
                  )}`}
                  className="font-semibold text-[var(--oxford)] underline underline-offset-4"
                >
                  Sign in
                </a>
              </p>
            )}

            {!loading && (
              <div className="pt-1">
                <div className="text-xs font-medium text-[var(--ink-faint)]">
                  Sample research enquiries:
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SAMPLE_QUESTIONS.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        setQ(ex);
                        if (session.signedIn) {
                          void ask(ex);
                        } else {
                          inputRef.current?.focus();
                        }
                      }}
                      className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </BezelCard>

        {/* Session Q&A History Bar */}
        {history.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <ScrollableTabRow ariaLabel="Session query history">
                {history.map((item) => {
                  const isCurrent = activeTurn?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={isCurrent}
                      onClick={() => {
                        setActiveTurnId(item.id);
                        setQ(item.question);
                        setHighlightedIndex(null);
                      }}
                      className={`inline-flex max-w-[240px] shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all sm:max-w-[260px] ${
                        isCurrent
                          ? "bg-[var(--paper-elevated)] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_38%,var(--rule-strong))]"
                          : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <Clock className="h-3 w-3 shrink-0 opacity-70" strokeWidth={1.75} />
                      <span className="truncate">{item.question}</span>
                    </button>
                  );
                })}
              </ScrollableTabRow>
            </div>
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--ink-faint)] transition-colors hover:text-[var(--oxblood)]"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Clear history</span>
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div
            className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8"
            role="status"
            aria-label="Searching library archive"
          >
            <BezelCard innerClassName="p-5 sm:p-8">
              <div className="space-y-3 motion-safe:animate-pulse">
                <div className="h-5 w-32 rounded-full bg-[var(--paper-deep)]" />
                <div className="h-4 w-full rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-4 w-11/12 rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-4 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
              </div>
            </BezelCard>
            <BezelCard innerClassName="p-5 sm:p-6">
              <div className="space-y-3 motion-safe:animate-pulse">
                <div className="h-5 w-28 rounded-full bg-[var(--paper-deep)]" />
                <div className="h-20 rounded-2xl bg-[var(--paper-deep)]" />
                <div className="h-20 rounded-2xl bg-[var(--paper-deep)]" />
              </div>
            </BezelCard>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <CleanEmptyState
            title="Could not consult the archive"
            description={error}
            action={
              <PillButton
                variant="ghost"
                withIcon={false}
                onClick={() => void ask(lastFailedQuery || q)}
              >
                Retry search
              </PillButton>
            }
          />
        )}

        {/* Active Answer + Referenced Sources */}
        {!loading && !error && activeTurn && (
          <motion.div
            key={activeTurn.id}
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: FLUID_EASE }}
            className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8"
          >
            <BezelCard innerClassName="min-w-0 p-5 sm:p-8">
              <article className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] pb-4">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[var(--oxford)]">
                      <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Archive synthesis</span>
                    </div>
                    <h2 className="serif mt-1 break-words text-xl font-medium text-[var(--ink)]">
                      {activeTurn.question}
                    </h2>
                  </div>
                  <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--oxford)]">
                    {activeSources.length} {activeSources.length === 1 ? "source" : "sources"}
                  </span>
                </div>

                {activeTurn.answer ? (
                  <div className="max-w-[66ch] break-words">
                    <ScholarlyMarkdown
                      content={activeTurn.answer}
                      onCitationClick={handleCitationClick}
                    />
                  </div>
                ) : (
                  <p className="text-sm text-[var(--ink-soft)]">
                    No matching material was found in the archive for that question. Try phrasing your query with broader disciplinary terms.
                  </p>
                )}
              </article>
            </BezelCard>

            {activeSources.length > 0 && (
              <aside className="min-w-0 sticky-rail">
                <BezelCard innerClassName="p-5 sm:p-6">
                  <div className="flex items-baseline justify-between gap-2 border-b border-[var(--rule)] pb-3">
                    <h2 className="serif text-lg font-medium text-[var(--ink)]">
                      Referenced sources
                    </h2>
                    <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                      Click [n] in text
                    </span>
                  </div>

                  <ol className="mt-4 space-y-3">
                    {activeSources.map((src, i) => {
                      const num = i + 1;
                      const isHighlighted = highlightedIndex === num;
                      const saved = isSaved("RESOURCE", src.resourceId);

                      return (
                        <li
                          key={`${src.resourceId}-${num}`}
                          id={`librarian-source-${num}`}
                          className={`scroll-mt-28 rounded-2xl p-4 transition-all duration-300 ${
                            isHighlighted
                              ? "bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] ring-2 ring-[var(--oxford)]"
                              : "bg-[var(--paper)] ring-1 ring-[var(--rule)]"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              className={`mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-semibold tabular-nums ${
                                isHighlighted
                                  ? "[background:var(--cta-gradient)] text-white"
                                  : "bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] text-[var(--oxford)]"
                              }`}
                            >
                              [{num}]
                            </span>

                            <div className="min-w-0 flex-1">
                              <a
                                href={`#/resources/${src.resourceId}`}
                                className="inline-flex items-start gap-1 break-words text-sm font-semibold leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                              >
                                <span>{src.title}</span>
                                <ArrowUpRight
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]"
                                  strokeWidth={1.75}
                                />
                              </a>

                              {(src.author || src.year) && (
                                <div className="mt-1 text-xs text-[var(--ink-soft)]">
                                  {[src.author, src.year].filter(Boolean).join(" · ")}
                                </div>
                              )}

                              {src.relevance && (
                                <p className="mt-1.5 break-words text-xs leading-relaxed text-[var(--ink-faint)]">
                                  {src.relevance}
                                </p>
                              )}

                              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleSaveSource(src)}
                                  aria-pressed={saved}
                                  className={`inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                                    saved
                                      ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                                      : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                                  }`}
                                >
                                  <Bookmark
                                    className="h-3 w-3"
                                    strokeWidth={1.75}
                                    fill={saved ? "currentColor" : "none"}
                                  />
                                  <span>{saved ? "Saved" : "Save"}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setCiteSource(src)}
                                  className="inline-flex min-h-7 items-center gap-1 rounded-full bg-[var(--paper-raised)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] transition-colors hover:text-[var(--oxford)]"
                                >
                                  <Quote className="h-3 w-3" strokeWidth={1.75} />
                                  <span>Cite</span>
                                </button>

                                <a
                                  href={resourceDownloadUrl(src.resourceId)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-7 items-center gap-1 rounded-full bg-[var(--paper-raised)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--oxford)] ring-1 ring-[var(--rule-strong)] transition-colors hover:bg-[var(--paper-deep)]"
                                >
                                  <Download className="h-3 w-3" strokeWidth={1.75} />
                                  <span>Download</span>
                                </a>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </BezelCard>
              </aside>
            )}
          </motion.div>
        )}
      </section>

      {/* Source Citation Drawer */}
      <ActionDrawer
        open={citeSource != null}
        onClose={() => setCiteSource(null)}
        kicker="Cite Referenced Source"
        title={citeSource?.title ?? "Citation"}
      >
        {citeSource && (
          <CitationBlock
            title={citeSource.title}
            authors={citeSource.author ?? "InsightNest Archive"}
            year={citeSource.year}
            venue="InsightNest Academic Library"
            refCode={`RES-${String(citeSource.resourceId).padStart(4, "0")}`}
            url={
              typeof window !== "undefined"
                ? `${window.location.origin}${window.location.pathname}#/resources/${citeSource.resourceId}`
                : undefined
            }
          />
        )}
      </ActionDrawer>
    </main>
  );
}
