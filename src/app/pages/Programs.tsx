import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Columns3,
  Plus,
  Search,
  X,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import { useRouter } from "../router";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useSavedItems } from "../hooks/useSavedItems";
import { useToast } from "../components/Toast";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { ScrollableTabRow } from "../components/AcademicPrimitives";
import {
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import {
  programsFacets,
  universitiesGet,
  programsList,
  type ProgramDto,
} from "../api/endpoints";

const ALL = "All";
const SORT_BY_DEADLINE = "applicationDeadline,asc";

type TuitionFilter = "ALL" | "FUNDED" | "AFFORDABLE";

function safeDate(iso?: string | null): string {
  return iso ? fmtDate(iso).replace(/[\u2013\u2014]/g, "-") : "Rolling";
}

function daysUntil(iso?: string | null): number | null {
  if (!iso) return null;
  const clean = iso.trim().replace(/\./g, "-").split("T")[0];
  const d = new Date(`${clean}T23:59:59Z`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

function matchesTuitionFilter(p: ProgramDto, filter: TuitionFilter): boolean {
  if (filter === "ALL") return true;
  const hay = `${p.tuition ?? ""} ${p.description ?? ""}`.toLowerCase();
  if (filter === "FUNDED") {
    return (
      hay.includes("funded") ||
      hay.includes("stipend") ||
      hay.includes("waiver") ||
      hay.includes("free") ||
      hay.includes("$0") ||
      hay.includes("scholarship") ||
      hay.includes("fellowship") ||
      (p.type ?? "").toLowerCase().includes("phd")
    );
  }
  // AFFORDABLE: funded, BDT/EUR/CHF public rates, or USD < 15,000
  if (
    hay.includes("funded") ||
    hay.includes("waiver") ||
    hay.includes("bdt") ||
    hay.includes("chf") ||
    hay.includes("$0")
  ) {
    return true;
  }
  const numMatch = (p.tuition ?? "").replace(/,/g, "").match(/(\d{3,6})/);
  if (!numMatch) return false;
  return Number(numMatch[1]) <= 15000;
}

function Skeleton() {
  return (
    <BezelCard innerClassName="divide-y divide-[var(--rule)] p-4 sm:p-5">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="flex flex-col gap-4 py-4 first:pt-1 last:pb-1 motion-safe:animate-pulse sm:flex-row sm:items-center"
        >
          <div className="aspect-[16/9] w-full shrink-0 rounded-[12px] bg-[var(--paper-deep)] sm:w-40" />
          <div className="flex-1 space-y-2.5">
            <div className="h-4 w-32 rounded-full bg-[var(--paper-deep)]" />
            <div className="h-5 w-3/4 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-3.5 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
          </div>
        </div>
      ))}
    </BezelCard>
  );
}

export default function Programs() {
  const { query } = useRouter();
  const toast = useToast();
  const { isSaved, toggle } = useSavedItems();
  const universityId = Number(query.get("universityId")) || undefined;
  const [universityName, setUniversityName] = useState("");

  const [disc, setDisc] = useState(ALL);
  const [level, setLevel] = useState(ALL);
  const [country, setCountry] = useState(ALL);
  const [tuitionFilter, setTuitionFilter] = useState<TuitionFilter>("ALL");
  const [openOnly, setOpenOnly] = useState(true);
  const [q, setQ] = useState(query.get("q") ?? "");
  const search = useDebouncedValue(q.trim());

  const [disciplines, setDisciplines] = useState<string[]>([ALL]);
  const [levels, setLevels] = useState<string[]>([ALL]);
  const [countries, setCountries] = useState<string[]>([ALL]);
  const [page, setPage] = useState(0);

  const [items, setItems] = useState<ProgramDto[]>([]);
  const [compareMap, setCompareMap] = useState<Record<number, ProgramDto>>({});
  const [compareOpen, setCompareOpen] = useState(false);

  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setUniversityName("");
    if (universityId == null) return;
    universitiesGet(universityId)
      .then((u) => setUniversityName(u.name))
      .catch(() => {});
  }, [universityId]);

  useEffect(() => {
    programsFacets()
      .then((f) => {
        setDisciplines([ALL, ...(f.departments ?? [])]);
        setLevels([ALL, ...(f.types ?? [])]);
        if (f.countries && f.countries.length > 0) {
          setCountries([ALL, ...f.countries]);
        }
      })
      .catch(() => {});
  }, []);

  const load = useCallback(
    async (
      p: number,
      discipline: string,
      lv: string,
      cntry: string,
      onlyOpen: boolean,
      text: string
    ) => {
      setLoading(true);
      setError("");
      try {
        const data = await programsList({
          page: p,
          size: 20,
          q: text || undefined,
          department: discipline !== ALL ? discipline : undefined,
          type: lv !== ALL ? lv : undefined,
          country: cntry !== ALL ? cntry : undefined,
          openOnly: onlyOpen || undefined,
          universityId,
          sort: SORT_BY_DEADLINE,
        });
        setItems(data.content);
        setTotalPages(data.page.totalPages);
        setTotalElements(data.page.totalElements);

        // Fallback country discovery if facets omitted countries
        const foundCountries = data.content
          .map((item) => item.university?.country?.trim())
          .filter((c): c is string => Boolean(c));
        if (foundCountries.length > 0) {
          setCountries((prev) =>
            prev.length > 1
              ? prev
              : [ALL, ...Array.from(new Set(foundCountries)).sort((a, b) => a.localeCompare(b))]
          );
        }
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Failed to load programmes.");
      } finally {
        setLoading(false);
      }
    },
    [universityId]
  );

  useEffect(() => {
    setPage(0);
    void load(0, disc, level, country, openOnly, search);
  }, [disc, level, country, openOnly, search, load]);

  const displayedItems = useMemo(
    () => items.filter((p) => matchesTuitionFilter(p, tuitionFilter)),
    [items, tuitionFilter]
  );

  const comparedPrograms = useMemo(() => Object.values(compareMap), [compareMap]);

  const toggleCompare = (prog: ProgramDto) => {
    setCompareMap((prev) => {
      if (prev[prog.id]) {
        const copy = { ...prev };
        delete copy[prog.id];
        return copy;
      }
      if (Object.keys(prev).length >= 3) {
        toast("Compare up to 3 programmes at once. Remove one to add another.", "info");
        return prev;
      }
      return { ...prev, [prog.id]: prog };
    });
  };

  const goToPage = useCallback(
    (p: number) => {
      setPage(p);
      void load(p, disc, level, country, openOnly, search);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [disc, level, country, openOnly, search, load]
  );

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    for (let i = 0; i < Math.min(totalPages, 7); i++) pages.push(i);
    return pages;
  }, [totalPages]);

  const resetAllFilters = () => {
    setDisc(ALL);
    setLevel(ALL);
    setCountry(ALL);
    setTuitionFilter("ALL");
    setOpenOnly(true);
    setQ("");
  };

  return (
    <main className="relative z-[1] pb-28 text-[var(--ink)]">
      <PageIntro
        kicker="Graduate & Degree Programmes"
        title="Explore degree programmes by deadline"
        lede="Filter by academic discipline, country, degree level, and funding structure, compare up to three programmes side by side, and submit applications directly."
        meta={loading ? "Loading..." : `${totalElements} programmes`}
      />

      <section className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {universityId != null && (
          <div className="mb-5 flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold text-[var(--ink-soft)]">Filtered by institution:</span>
            <a
              href="#/programs"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--oxford)] bg-[var(--paper-raised)] px-3.5 py-1.5 font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--paper-deep)]"
              aria-label="Clear university filter"
            >
              <span>{universityName || "Selected University"}</span>
              <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        )}

        {/* Filter & Search Shell */}
        <BezelCard className="mb-7" innerClassName="p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
            <div className="flex min-w-0 items-center gap-2.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 py-2 focus-within:border-[var(--oxford)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)] lg:col-span-4">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} />
              <label htmlFor="program-search" className="sr-only">
                Search programmes
              </label>
              <input
                id="program-search"
                type="search"
                placeholder="Search programme, department, or topic..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="min-h-8 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)] sm:text-sm"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  aria-label="Clear search"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-8">
              <div className="relative">
                <label htmlFor="program-level-filter" className="sr-only">
                  Degree level
                </label>
                <select
                  id="program-level-filter"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="min-h-10 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] py-2 pr-8 pl-3.5 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                >
                  {levels.map((l) => (
                    <option key={l} value={l}>
                      {l === ALL ? "All levels" : l}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
              </div>

              <div className="relative">
                <label htmlFor="program-country-filter" className="sr-only">
                  Country
                </label>
                <select
                  id="program-country-filter"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="min-h-10 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] py-2 pr-8 pl-3.5 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                >
                  {countries.map((c) => (
                    <option key={c} value={c}>
                      {c === ALL ? "All countries" : c}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
              </div>

              <div className="relative">
                <label htmlFor="program-tuition-filter" className="sr-only">
                  Tuition and funding filter
                </label>
                <select
                  id="program-tuition-filter"
                  value={tuitionFilter}
                  onChange={(e) => setTuitionFilter(e.target.value as TuitionFilter)}
                  className="min-h-10 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] py-2 pr-8 pl-3.5 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                >
                  <option value="ALL">All tuition</option>
                  <option value="FUNDED">Funded / Stipend / PhD</option>
                  <option value="AFFORDABLE">Public / Under $15k</option>
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
              </div>

              <button
                type="button"
                aria-pressed={openOnly}
                onClick={() => setOpenOnly((prev) => !prev)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-all ${
                  openOnly
                    ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] text-[var(--oxford)]"
                    : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                {openOnly && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
                <span className="truncate">Open deadlines</span>
              </button>
            </div>
          </div>

          <div className="mt-4 border-t border-[var(--rule)] pt-3.5">
            <ScrollableTabRow ariaLabel="Filter programmes by discipline">
              {disciplines.map((d) => {
                const active = disc === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDisc(d)}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--oxford)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                        : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {d === ALL ? "All disciplines" : d}
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>
        </BezelCard>

        {loading && <Skeleton />}

        {!loading && error && (
          <CleanEmptyState
            title="Could not load programmes"
            description={error}
            action={
              <PillButton
                variant="ghost"
                onClick={() => load(page, disc, level, country, openOnly, q)}
              >
                Retry
              </PillButton>
            }
          />
        )}

        {!loading && !error && displayedItems.length === 0 && (
          <CleanEmptyState
            title="No programmes match your filters"
            description={
              openOnly
                ? "Try turning off 'Open deadlines' to inspect past-cycle programmes, or reset your discipline, country, and tuition filters."
                : "Try clearing the discipline filter, switching degree levels, or searching with a broader keyword."
            }
            action={
              <div className="flex flex-wrap justify-center gap-3">
                {openOnly && (
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => setOpenOnly(false)}
                  >
                    Include closed deadlines
                  </PillButton>
                )}
                <PillButton variant="ghost" withIcon={false} onClick={resetAllFilters}>
                  Reset all filters
                </PillButton>
              </div>
            }
          />
        )}

        {!loading && !error && displayedItems.length > 0 && (
          <BezelCard innerClassName="p-3 sm:p-5">
            <ul className="divide-y divide-[var(--rule)]">
              {displayedItems.map((p) => {
                const saved = isSaved("PROGRAM", p.id);
                const compared = Boolean(compareMap[p.id]);
                const days = daysUntil(p.applicationDeadline);
                const uniLine = [p.university?.name ?? "University", p.university?.country]
                  .filter(Boolean)
                  .join(" · ");
                const detailMeta = [p.department, p.duration, p.tuition]
                  .filter(Boolean)
                  .join(" · ");
                const primaryThumb = resolveDisciplineEditorialImage(
                  `${p.department ?? ""} ${p.name}`,
                  p.id,
                  p.imageUrl
                );
                const fallbackThumb = fallbackLabImageBySeed(p.id);

                return (
                  <li key={p.id} className="py-4 first:pt-1 last:pb-1 sm:px-2">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-1 flex-col gap-3.5 sm:flex-row sm:items-center sm:gap-4">
                        <a
                          href={`#/programs/${p.id}`}
                          aria-label={`Inspect ${p.name}`}
                          className="group relative block aspect-[16/9] w-full shrink-0 overflow-hidden rounded-[12px] border border-[var(--rule)] bg-[var(--paper-deep)] sm:w-40"
                        >
                          <img
                            src={primaryThumb}
                            alt={`${p.name} academic discipline`}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              if (e.currentTarget.src !== fallbackThumb) {
                                e.currentTarget.src = fallbackThumb;
                              }
                            }}
                            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.03]"
                          />
                        </a>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
                              {p.type ?? "Degree"}
                            </span>
                            <span className="text-[var(--ink-faint)]" aria-hidden="true">
                              ·
                            </span>
                            {days != null && days < 0 ? (
                              <span className="font-mono text-[11.5px] font-medium text-[var(--ink-faint)]">
                                Closed ({safeDate(p.applicationDeadline)})
                              </span>
                            ) : days != null && days <= 21 ? (
                              <span className="rounded-full bg-[color-mix(in_srgb,var(--oxblood)_11%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxblood)] tabular-nums">
                                Closes in {days}d · {safeDate(p.applicationDeadline)}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                                Due {safeDate(p.applicationDeadline)}
                              </span>
                            )}
                          </div>

                          <h2 className="serif mt-1.5 text-lg font-medium leading-snug text-[var(--ink)] sm:text-xl">
                            <a
                              href={`#/programs/${p.id}`}
                              className="transition-colors hover:text-[var(--oxford)]"
                            >
                              {p.name.replace(/\u2014/g, " - ")}
                            </a>
                          </h2>

                          <div className="mt-1 text-xs font-medium text-[var(--ink-soft)]">
                            {uniLine.replace(/\u2014/g, " - ")}
                            {detailMeta ? ` · ${detailMeta.replace(/\u2014/g, " - ")}` : ""}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCompare(p)}
                          aria-pressed={compared}
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            compared
                              ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
                              : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                          }`}
                        >
                          {compared ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          <span>{compared ? "Comparing" : "Compare"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            toggle("PROGRAM", p.id, {
                              title: p.name,
                              subtitle: uniLine,
                              deadline: p.applicationDeadline ?? undefined,
                              route: `#/programs/${p.id}`,
                            })
                          }
                          aria-pressed={saved}
                          aria-label={saved ? `Unsave ${p.name}` : `Save ${p.name}`}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                            saved
                              ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] text-[var(--oxford)]"
                              : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          }`}
                        >
                          <Bookmark
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            fill={saved ? "currentColor" : "none"}
                          />
                        </button>

                        <a
                          href={`#/programs/${p.id}`}
                          className="group inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--oxford)] hover:text-white"
                        >
                          <span>Details</span>
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </BezelCard>
        )}

        {totalPages > 1 && (
          <nav
            aria-label="Programmes pagination"
            className="mt-8 flex items-center justify-center gap-2 text-xs font-semibold"
          >
            <button
              type="button"
              disabled={page === 0}
              onClick={() => goToPage(page - 1)}
              className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-4 py-2 text-[var(--ink)] disabled:opacity-40"
            >
              Previous
            </button>
            {pageNumbers.map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => goToPage(n)}
                className="h-9 w-9 rounded-full font-mono tabular-nums transition-colors"
                style={{
                  background: n === page ? "var(--oxford)" : "var(--paper-raised)",
                  color: n === page ? "var(--primary-foreground)" : "var(--ink-soft)",
                  boxShadow: n === page ? "none" : "inset 0 0 0 1px var(--rule)",
                }}
              >
                {n + 1}
              </button>
            ))}
            {totalPages > 7 && <span className="px-1 text-[var(--ink-faint)]">...</span>}
            <button
              type="button"
              disabled={page >= totalPages - 1}
              onClick={() => goToPage(page + 1)}
              className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-4 py-2 text-[var(--ink)] disabled:opacity-40"
            >
              Next
            </button>
          </nav>
        )}
      </section>

      {/* Sticky Compare Programmes Bar */}
      {comparedPrograms.length > 0 && (
        <div
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-3xl rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)]/95 p-3.5 backdrop-blur-md sm:px-5"
          style={{ boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                <Columns3 className="h-4 w-4" strokeWidth={1.75} />
                <span>Compare ({comparedPrograms.length}/3)</span>
              </span>
              {comparedPrograms.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex max-w-[180px] items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]"
                >
                  <span className="truncate">{p.name}</span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(p)}
                    aria-label={`Remove ${p.name} from comparison`}
                    className="text-[var(--ink-faint)] hover:text-[var(--oxblood)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCompareMap({})}
                className="px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]"
              >
                Clear
              </button>
              <PillButton
                variant="accent"
                withIcon={false}
                onClick={() => setCompareOpen(true)}
                className="!px-4 !py-2 !text-xs"
              >
                Compare programmes
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {compareOpen && comparedPrograms.length > 0 && (
        <ProgramCompareModal
          programs={comparedPrograms}
          onRemove={(id) => {
            setCompareMap((prev) => {
              const copy = { ...prev };
              delete copy[id];
              if (Object.keys(copy).length === 0) setCompareOpen(false);
              return copy;
            });
          }}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </main>
  );
}

function ProgramCompareModal({
  programs,
  onRemove,
  onClose,
}: {
  programs: ProgramDto[];
  onRemove: (id: number) => void;
  onClose: () => void;
}) {
  const titleId = useId();

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center backdrop-blur-sm sm:items-center sm:p-6"
      style={{ background: "var(--scrim)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[26px] border border-[var(--rule-strong)] bg-[var(--paper-elevated)] sm:rounded-[26px]"
        style={{ boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--rule-strong)]" />
        </div>

        <header className="flex items-center justify-between gap-4 border-b border-[var(--rule)] px-5 pt-4 pb-4 sm:px-7 sm:pt-6">
          <div>
            <div className="font-mono text-xs font-medium text-[var(--oxford)] tabular-nums">
              Programme comparison · {programs.length} selected
            </div>
            <h2 id={titleId} className="serif mt-1 text-xl font-medium text-[var(--ink)] sm:text-2xl">
              Side-by-Side Programme Matrix
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close programme comparison"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        <div className="ledger-scroll overflow-x-auto overflow-y-auto p-5 sm:p-7">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--rule-strong)]">
                <th className="w-36 py-3 pr-4 text-xs font-semibold text-[var(--ink-faint)]">
                  Criterion
                </th>
                {programs.map((p) => {
                  const primary = resolveDisciplineEditorialImage(
                    `${p.department ?? ""} ${p.name}`,
                    p.id,
                    p.imageUrl
                  );
                  const fallback = fallbackLabImageBySeed(p.id);
                  return (
                    <th key={p.id} className="py-3 pr-4 align-top">
                      <div className="mb-2.5 h-20 w-36 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)]">
                        <img
                          src={primary}
                          alt={`${p.name} discipline`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (e.currentTarget.src !== fallback) {
                              e.currentTarget.src = fallback;
                            }
                          }}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={`#/programs/${p.id}`}
                          onClick={onClose}
                          className="serif text-base font-medium text-[var(--ink)] hover:text-[var(--oxford)]"
                        >
                          {p.name}
                        </a>
                        <button
                          type="button"
                          onClick={() => onRemove(p.id)}
                          aria-label={`Remove ${p.name}`}
                          className="rounded-full p-1 text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--oxblood)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)]">
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Institution
                </td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 font-semibold text-[var(--ink)]">
                    {p.university?.name ?? "Not listed"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">Country</td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 text-[var(--ink)]">
                    {p.university?.country ?? "Not listed"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Degree Level
                </td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 text-[var(--oxford)] font-semibold">
                    {p.type ?? "Degree"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Department
                </td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 text-[var(--ink-soft)]">
                    {p.department ?? "Not listed"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">Duration</td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 font-mono text-xs text-[var(--ink)]">
                    {p.duration ?? "Full-time"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Tuition / Funding
                </td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 font-mono text-xs font-semibold text-[var(--ink)]">
                    {p.tuition ?? "See department"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">Deadline</td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4 font-mono text-xs text-[var(--oxford)] tabular-nums">
                    {safeDate(p.applicationDeadline)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 text-xs font-medium text-[var(--ink-faint)]">Action</td>
                {programs.map((p) => (
                  <td key={p.id} className="py-3 pr-4">
                    <a
                      href={`#/programs/${p.id}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--oxford)] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <span>Inspect &amp; apply</span>
                      <ArrowRight className="h-3 w-3" />
                    </a>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
