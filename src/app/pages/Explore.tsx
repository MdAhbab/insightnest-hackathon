import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Bookmark, Database, Layers, MapPin, Search, X } from "lucide-react";
import { ApiError } from "../api/client";
import {
  type DiscoveryEntityType,
  discoverySearch,
  type DiscoverySearchResponseDto,
  type DiscoverySearchResultDto,
} from "../api/discoveryApi";
import type { SavedItemType } from "../api/endpoints";
import {
  mlGetResearchClusters,
  mlGetVectorStatus,
  type ResearchClusterDto,
  type VectorStatusDto,
} from "../api/mlApi";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
} from "../components/DesignPrimitives";
import { ScrollableTabRow } from "../components/AcademicPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
  fallbackLabImageBySeed,
  resolveCampusEditorialImage,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import { useSavedItems } from "../hooks/useSavedItems";
import { useRouter } from "../router";

type FilterType = "ALL" | DiscoveryEntityType;

const PAGE_LIMIT = 24;

const FILTER_OPTIONS: { id: FilterType; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "UNIVERSITY", label: "Universities" },
  { id: "PROGRAM", label: "Programmes" },
  { id: "LAB", label: "Labs" },
  { id: "PERSON", label: "Faculty" },
  { id: "RESEARCH", label: "Research" },
  { id: "SCHOLARSHIP", label: "Scholarships" },
  { id: "FUNDING", label: "Funding" },
];

const SUGGESTED_QUERIES = [
  "University of Dhaka",
  "machine learning climate",
  "PhD fellowships",
  "arsenic filtration",
] as const;

const EASE_FLUID = [0.32, 0.72, 0, 1] as const;

function parseFilterType(raw: string | null): FilterType {
  const upper = (raw ?? "ALL").toUpperCase();
  if (
    upper === "UNIVERSITY" ||
    upper === "PROGRAM" ||
    upper === "LAB" ||
    upper === "PERSON" ||
    upper === "RESEARCH" ||
    upper === "SCHOLARSHIP" ||
    upper === "FUNDING"
  ) {
    return upper;
  }
  return "ALL";
}

function entityLabel(entityType: DiscoveryEntityType): string {
  switch (entityType) {
    case "UNIVERSITY":
      return "University";
    case "PROGRAM":
      return "Programme";
    case "LAB":
      return "Laboratory";
    case "PERSON":
      return "Faculty";
    case "RESEARCH":
      return "Research Project";
    case "SCHOLARSHIP":
      return "Scholarship";
    case "FUNDING":
      return "Research Grant";
  }
}

function toSaveableType(entityType: DiscoveryEntityType): SavedItemType | null {
  switch (entityType) {
    case "UNIVERSITY":
      return "UNIVERSITY";
    case "PROGRAM":
      return "PROGRAM";
    case "RESEARCH":
      return "RESEARCH_PROJECT";
    case "SCHOLARSHIP":
      return "SCHOLARSHIP";
    case "FUNDING":
      return "FUNDING_CAMPAIGN";
    default:
      return null;
  }
}

function cleanLine(item: DiscoverySearchResultDto): string {
  if (item.subtitle) {
    const parts = item.subtitle
      .replace(/[\u2013\u2014]/g, "-")
      .split("·")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts.join(" · ");
    }
  }
  if (item.location) return item.location;
  if (item.institution && item.institution !== item.title) return item.institution;
  return "";
}

function cleanReason(raw?: string | null): string {
  if (!raw) return "";
  return raw.replace(/[\u2013\u2014]/g, "-").replace(/\s{2,}/g, " ").trim();
}

function topKeywords(item: DiscoverySearchResultDto): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...(item.matchedKeywords ?? []), ...(item.tags ?? [])]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length === 4) break;
  }
  return out;
}

export default function Explore() {
  const { query: routeQuery } = useRouter();
  const reduceMotion = useReducedMotion();

  const initialQ = routeQuery.get("q") ?? "";
  const initialType = parseFilterType(routeQuery.get("type"));

  const [inputValue, setInputValue] = useState(initialQ);
  const [activeQuery, setActiveQuery] = useState(initialQ);
  const [activeType, setActiveType] = useState<FilterType>(initialType);
  const [response, setResponse] = useState<DiscoverySearchResponseDto | null>(null);
  const [results, setResults] = useState<DiscoverySearchResultDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [vectorStatus, setVectorStatus] = useState<VectorStatusDto | null>(null);
  const [clusters, setClusters] = useState<ResearchClusterDto[]>([]);
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([mlGetVectorStatus(), mlGetResearchClusters(4)]).then(
      ([vecRes, clustRes]) => {
        if (cancelled) return;
        if (vecRes.status === "fulfilled") setVectorStatus(vecRes.value);
        if (clustRes.status === "fulfilled") setClusters(clustRes.value ?? []);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const qParam = routeQuery.get("q") ?? "";
    const tParam = parseFilterType(routeQuery.get("type"));
    setInputValue(qParam);
    setActiveQuery(qParam);
    setActiveType(tParam);
  }, [routeQuery]);

  const updateUrlHash = useCallback((nextQ: string, nextType: FilterType) => {
    const sp = new URLSearchParams();
    if (nextQ.trim()) sp.set("q", nextQ.trim());
    if (nextType !== "ALL") sp.set("type", nextType);
    const qs = sp.toString();
    const targetHash = `#/explore${qs ? `?${qs}` : ""}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, "", targetHash);
    }
  }, []);

  const executeSearch = useCallback(async (q: string, type: FilterType) => {
    setLoading(true);
    setError("");
    try {
      const data = await discoverySearch({ q: q.trim(), type, limit: PAGE_LIMIT, offset: 0 });
      setResponse(data);
      setResults(data.results ?? []);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load search results right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    executeSearch(activeQuery, activeType);
  }, [activeQuery, activeType, executeSearch]);

  const handleLoadMore = async () => {
    if (loadingMore || loading) return;
    setLoadingMore(true);
    try {
      const nextOffset = results.length;
      const data = await discoverySearch({
        q: activeQuery.trim(),
        type: activeType,
        limit: PAGE_LIMIT,
        offset: nextOffset,
      });
      setResponse(data);
      setResults((prev) => {
        const seen = new Set(prev.map((r) => `${r.entityType}:${r.id}`));
        const extra = (data.results ?? []).filter((r) => !seen.has(`${r.entityType}:${r.id}`));
        return [...prev, ...extra];
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load additional results.");
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputValue.trim();
    setActiveQuery(cleaned);
    updateUrlHash(cleaned, activeType);
  };

  const applyQuickQuery = (q: string) => {
    setInputValue(q);
    setActiveQuery(q);
    updateUrlHash(q, activeType);
  };

  const applyType = (nextType: FilterType) => {
    setActiveType(nextType);
    updateUrlHash(activeQuery, nextType);
  };

  const clearAll = () => {
    setInputValue("");
    setActiveQuery("");
    setActiveType("ALL");
    setSelectedClusterId(null);
    updateUrlHash("", "ALL");
  };

  const selectedCluster =
    selectedClusterId != null
      ? clusters.find((c) => c.clusterId === selectedClusterId) ?? null
      : null;

  const counts = response?.countsByType ?? {};
  const allCount =
    (counts.UNIVERSITY ?? 0) +
    (counts.PROGRAM ?? 0) +
    (counts.LAB ?? 0) +
    (counts.PERSON ?? 0) +
    (counts.RESEARCH ?? 0) +
    (counts.SCHOLARSHIP ?? 0) +
    (counts.FUNDING ?? 0);

  const totalForActive = response?.totalResults ?? results.length;
  const hasMore = results.length < totalForActive;

  return (
    <main className="relative z-[1] min-h-[100dvh] pb-24 text-[var(--ink)]">
      {/* Scholarly Search Header with .surface-academic-aura */}
      <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-6 sm:px-8">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE_FLUID }}
        >
          <BezelCard innerClassName="surface-academic-aura p-5 sm:p-8 lg:p-10">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8">
                {vectorStatus && (
                  <div className="mb-3 inline-flex max-w-full flex-wrap items-center gap-2 font-mono text-[11.5px] font-medium text-[var(--ink-soft)] tabular-nums">
                    <Database
                      className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]"
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      Hybrid Vector Index · {vectorStatus.totalVectors.toLocaleString()} embeddings ({vectorStatus.provider}) + BM25 RRF
                    </span>
                  </div>
                )}

                <h1 className="editorial-display max-w-[20ch] text-3xl text-[var(--ink)] sm:text-5xl">
                  Explore InsightNest
                </h1>
                <p className="mt-3 max-w-[56ch] text-base leading-relaxed text-[var(--ink-soft)]">
                  Search universities, degree programmes, laboratories, faculty, projects, scholarships, and research funding in one ranked view.
                </p>

                <form
                  onSubmit={handleSubmit}
                  className="mt-6 max-w-2xl rounded-2xl bg-[var(--bezel-shell)] p-1.5 shadow-[inset_0_0_0_1px_var(--rule)] transition-shadow duration-300 focus-within:shadow-[inset_0_0_0_1.5px_var(--oxford)] sm:rounded-full"
                >
                  <div className="flex items-center gap-2 rounded-xl bg-[var(--paper-raised)] py-1 pl-3.5 pr-1 shadow-[var(--bezel-shadow)] sm:rounded-full sm:py-1.5 sm:pl-4 sm:pr-1.5">
                    <Search
                      className="h-4 w-4 shrink-0 text-[var(--ink-faint)]"
                      strokeWidth={1.65}
                      aria-hidden="true"
                    />
                    <label htmlFor="explore-search-input" className="sr-only">
                      Search universities, programmes, labs, faculty, research, scholarships, and funding
                    </label>
                    <input
                      id="explore-search-input"
                      type="search"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      placeholder="Search institution, topic, lab, PI, or grant..."
                      className="min-h-10 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none sm:text-base"
                    />
                    {inputValue && (
                      <button
                        type="button"
                        onClick={clearAll}
                        aria-label="Clear search"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                      >
                        <X className="h-4 w-4" strokeWidth={1.65} aria-hidden="true" />
                      </button>
                    )}
                    <PillButton
                      type="submit"
                      variant="accent"
                      withIcon={false}
                      className="shrink-0 !px-4 !py-2.5 !text-xs sm:!px-5 sm:!text-sm"
                    >
                      Search
                    </PillButton>
                  </div>
                </form>

                {/* Quick scholarly suggestions */}
                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[11px] font-medium text-[var(--ink-faint)]">Try:</span>
                  {SUGGESTED_QUERIES.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setSelectedClusterId(null);
                        applyQuickQuery(sample);
                      }}
                      className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hidden lg:block lg:col-span-4">
                <figure className="overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
                  <div className="aspect-[16/10] w-full overflow-hidden">
                    <img
                      src={EDITORIAL_GALLERY.archive}
                      alt="Scholarly reading room and catalogued academic records"
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <figcaption className="flex items-center justify-between gap-2 border-t border-[var(--rule)] bg-[var(--paper)]/90 px-3.5 py-2 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                    <span>Unified Discovery</span>
                    <span>{allCount > 0 ? `${allCount.toLocaleString()} records` : "7 catalogues"}</span>
                  </figcaption>
                </figure>
              </div>
            </div>

            {/* Interactive K-Means++ Research Themes Row */}
            {clusters.length > 0 && (
              <div className="mt-6 rounded-2xl border border-[var(--rule)] bg-[var(--paper-raised)]/85 p-3.5 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--oxford)]">
                    <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                    <span>K-Means++ Research Themes</span>
                  </div>
                  {selectedCluster && (
                    <button
                      type="button"
                      onClick={() => setSelectedClusterId(null)}
                      className="text-[11px] font-medium text-[var(--ink-faint)] hover:text-[var(--oxford)]"
                    >
                      Close preview
                    </button>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {clusters.map((cluster) => {
                    const active = selectedClusterId === cluster.clusterId;
                    return (
                      <button
                        key={cluster.clusterId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedClusterId(active ? null : cluster.clusterId);
                          applyQuickQuery(cluster.sampleQuery);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                            : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <span>{cluster.label.replace(/\u2014/g, " - ")}</span>
                        <span className="font-mono text-[10.5px] text-[var(--ink-faint)] tabular-nums">
                          {cluster.memberCount}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedCluster && (
                  <div className="mt-3 flex flex-col gap-2.5 border-t border-[var(--rule)] pt-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                        Top keywords:
                      </span>
                      {selectedCluster.topKeywords.map((kw) => (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => applyQuickQuery(kw)}
                          className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                        >
                          {kw}
                        </button>
                      ))}
                    </div>
                    {selectedCluster.exemplars.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedCluster.exemplars.slice(0, 2).map((ex) => (
                          <a
                            key={`${ex.entityType}-${ex.entityId}`}
                            href={ex.route}
                            className="inline-flex items-center gap-1 font-medium text-[var(--oxford)] hover:underline"
                          >
                            <span className="max-w-[180px] truncate">
                              {ex.title.replace(/\u2014/g, " - ")}
                            </span>
                            <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* All 7 entity filters inside ScrollableTabRow */}
            <div className="mt-6 flex">
              <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
                <ScrollableTabRow ariaLabel="Filter results by category">
                  {FILTER_OPTIONS.map((opt) => {
                    const isSelected = activeType === opt.id;
                    const badgeCount = opt.id === "ALL" ? allCount : (counts[opt.id] ?? 0);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => applyType(opt.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-300 sm:text-sm ${
                          isSelected
                            ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                            : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                          {loading ? "..." : badgeCount}
                        </span>
                      </button>
                    );
                  })}
                </ScrollableTabRow>
              </div>
            </div>
          </BezelCard>
        </motion.div>
      </section>

      {/* Results Area */}
      <section className="mx-auto max-w-[1280px] px-5 pt-2 sm:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
          <p className="text-sm text-[var(--ink-soft)]" aria-live="polite">
            {loading
              ? "Ranking scholarly matches..."
              : error
              ? "Search is temporarily unavailable"
              : activeQuery
              ? `Showing ${results.length} of ${totalForActive} ${
                  totalForActive === 1 ? "match" : "matches"
                } for "${activeQuery}"`
              : `Showing ${results.length} of ${totalForActive} indexed records across all academic catalogues`}
          </p>

          {(activeQuery || activeType !== "ALL") && (
            <button
              type="button"
              onClick={clearAll}
              className="text-sm font-medium text-[var(--oxford)] underline-offset-4 hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {loading ? (
          <div
            className="grid grid-cols-1 gap-5 md:grid-cols-2"
            role="status"
            aria-label="Loading search results"
          >
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <BezelCard key={i}>
                <div className="space-y-3.5 motion-safe:animate-pulse">
                  <div className="h-5 w-28 rounded-full bg-[var(--paper-deep)]" />
                  <div className="h-6 w-3/4 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="h-4 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="h-10 w-full rounded-lg bg-[var(--paper-deep)]" />
                </div>
              </BezelCard>
            ))}
          </div>
        ) : error ? (
          <CleanEmptyState
            title="Could not run your search"
            description={error}
            action={
              <PillButton onClick={() => executeSearch(activeQuery, activeType)} variant="ghost">
                Try again
              </PillButton>
            }
          />
        ) : results.length === 0 ? (
          <CleanEmptyState
            title="No matching results found"
            description="Try broader keywords, switch back to All categories, or select one of the suggested research queries above."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                {activeType !== "ALL" && (
                  <PillButton onClick={() => applyType("ALL")} variant="accent" withIcon={false}>
                    Search all categories
                  </PillButton>
                )}
                <PillButton onClick={clearAll} variant="ghost">
                  Reset search
                </PillButton>
              </div>
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {results.map((item) => (
                <DiscoveryCard key={`${item.entityType}-${item.id}`} item={item} />
              ))}
            </div>

            {hasMore && (
              <div className="mt-10 flex flex-col items-center gap-2">
                <PillButton
                  type="button"
                  variant="ghost"
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                >
                  {loadingMore
                    ? "Loading more results..."
                    : `Load more results (${results.length} of ${totalForActive})`}
                </PillButton>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function resolveDiscoveryThumb(item: DiscoverySearchResultDto): {
  primary: string;
  fallback: string;
} {
  if (item.entityType === "UNIVERSITY") {
    return {
      primary: resolveCampusEditorialImage(null, item.id),
      fallback: fallbackCampusImageBySeed(item.id),
    };
  }
  if (item.entityType === "PERSON") {
    return {
      primary: EDITORIAL_GALLERY.supervision,
      fallback: fallbackCampusImageBySeed(item.id),
    };
  }
  const descriptor = `${item.title} ${item.subtitle ?? ""} ${(item.tags ?? []).join(" ")}`;
  return {
    primary: resolveDisciplineEditorialImage(descriptor, item.id),
    fallback: fallbackLabImageBySeed(item.id),
  };
}

function DiscoveryCard({ item }: { item: DiscoverySearchResultDto }) {
  const { isSaved, toggle } = useSavedItems();
  const subtitle = cleanLine(item);
  const reason = cleanReason(item.matchReason);
  const keywords = topKeywords(item);
  const saveType = toSaveableType(item.entityType);
  const saved = saveType ? isSaved(saveType, item.id) : false;
  const scorePct = item.score > 0 ? Math.min(99, Math.max(1, Math.round(item.score))) : null;

  const { primary, fallback } = resolveDiscoveryThumb(item);
  const [thumbSrc, setThumbSrc] = useState(primary);

  useEffect(() => {
    setThumbSrc(primary);
  }, [primary]);

  return (
    <article className="h-full">
      <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <a
            href={item.route}
            aria-label={`Open ${item.title}`}
            className="group relative block aspect-[16/9] w-full shrink-0 overflow-hidden rounded-[12px] border border-[var(--rule)] bg-[var(--paper-deep)] sm:w-36 sm:aspect-[16/10]"
          >
            <img
              src={thumbSrc}
              alt={`${item.title} ${entityLabel(item.entityType).toLowerCase()}`}
              loading="lazy"
              decoding="async"
              onError={() => {
                if (thumbSrc !== fallback) setThumbSrc(fallback);
              }}
              className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.03]"
            />
          </a>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-mono font-semibold text-[var(--oxford)]">
                  {entityLabel(item.entityType)}
                </span>
                {scorePct != null && (
                  <>
                    <span className="text-[var(--ink-faint)]" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-[11.5px] font-medium text-[var(--ink-soft)] tabular-nums">
                      {scorePct}% match
                    </span>
                  </>
                )}
                {item.exactKeywordMatch && (
                  <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--moss)]">
                    Exact match
                  </span>
                )}
              </div>

              {saveType && (
                <button
                  type="button"
                  onClick={() =>
                    toggle(saveType, item.id, {
                      title: item.title,
                      subtitle,
                      route: item.route,
                    })
                  }
                  aria-pressed={saved}
                  aria-label={saved ? `Remove ${item.title} from saved items` : `Save ${item.title}`}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    saved
                      ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
                      : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
                  }`}
                >
                  <Bookmark
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    fill={saved ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            <h2 className="serif mt-2 text-lg font-medium leading-snug tracking-tight text-[var(--ink)] sm:text-xl">
              <a href={item.route} className="transition-colors hover:text-[var(--oxford)]">
                {item.title.replace(/\u2014/g, " - ")}
              </a>
            </h2>

            {subtitle && (
              <div className="mt-1 flex items-start gap-1.5 text-xs font-medium text-[var(--ink-faint)]">
                {item.entityType === "UNIVERSITY" && item.location && (
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                )}
                <span className="leading-relaxed break-words">{subtitle}</span>
              </div>
            )}
          </div>
        </div>

        {item.summary && (
          <p className="mt-3.5 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
            {item.summary.replace(/\u2014/g, " - ")}
          </p>
        )}

        {reason && (
          <p className="mt-2.5 rounded-xl border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-xs leading-relaxed text-[var(--ink-soft)]">
            <span className="font-semibold text-[var(--oxford)]">Match note: </span>
            {reason}
          </p>
        )}

        {keywords.length > 0 && (
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {keywords.map((kw) => (
              <span
                key={kw}
                className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs text-[var(--ink-soft)]"
              >
                {kw}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-5">
          <div className="flex items-center justify-between border-t border-[var(--rule)] pt-4">
            <span className="truncate pr-3 font-mono text-[11px] text-[var(--ink-faint)]">
              {item.institution && item.institution !== item.title
                ? item.institution.replace(/\u2014/g, " - ")
                : entityLabel(item.entityType)}
            </span>
            <a
              href={item.route}
              className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[var(--oxford)]"
            >
              <span>Open record</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                strokeWidth={1.65}
                aria-hidden="true"
              />
            </a>
          </div>
        </div>
      </BezelCard>
    </article>
  );
}
