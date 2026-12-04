import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Bookmark, Check, ChevronDown, Clock, Search, X } from "lucide-react";
import { ApiError } from "../api/client";
import {
  type ScholarshipDto,
  scholarshipsFacets,
  scholarshipsList,
} from "../api/endpoints";
import { fmtDate, fmtMoney } from "../api/format";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import { PageIntro } from "../components/PageIntro";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useSavedItems } from "../hooks/useSavedItems";
import { useRouter } from "../router";

const FALLBACK_REGIONS = [
  "Worldwide",
  "United Kingdom",
  "United States",
  "Europe",
  "Canada",
  "Germany",
  "Asia",
];

const FALLBACK_LEVELS = ["Undergraduate", "Master's", "PhD"];

function daysUntilDeadline(iso?: string | null): number | null {
  if (!iso) return null;
  const clean = iso.trim().replace(/\./g, "-").split("T")[0];
  const d = new Date(`${clean}T23:59:59Z`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

function UrgencyPill({ deadline }: { deadline?: string | null }) {
  if (!deadline) {
    return (
      <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)]">
        Rolling deadline
      </span>
    );
  }
  const days = daysUntilDeadline(deadline);
  const formatted = fmtDate(deadline).replace(/[\u2013\u2014]/g, "-");

  if (days != null && days < 0) {
    return (
      <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-faint)] tabular-nums">
        Closed · {formatted}
      </span>
    );
  }
  if (days != null && days <= 14) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--oxblood)_12%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxblood)] tabular-nums">
        <Clock className="h-3 w-3" strokeWidth={1.75} />
        <span>Closes in {days}d</span>
      </span>
    );
  }
  if (days != null && days <= 45) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
        <Clock className="h-3 w-3" strokeWidth={1.75} />
        <span>{days}d left · {formatted}</span>
      </span>
    );
  }
  return (
    <span className="font-mono text-xs text-[var(--ink-soft)] tabular-nums">
      Due {formatted}
    </span>
  );
}

export default function Scholarships() {
  const { query } = useRouter();
  const { isSaved, toggle } = useSavedItems();
  const reduceMotion = useReducedMotion();

  const [text, setText] = useState(query.get("q") ?? "");
  const debouncedSearch = useDebouncedValue(text.trim(), 250);
  const [region, setRegion] = useState("");
  const [level, setLevel] = useState("");
  const [openOnly, setOpenOnly] = useState(true);
  const [sort, setSort] = useState<"deadline" | "title">("deadline");

  const [items, setItems] = useState<ScholarshipDto[]>([]);
  const [knownRegions, setKnownRegions] = useState<string[]>(FALLBACK_REGIONS);
  const [knownLevels, setKnownLevels] = useState<string[]>(FALLBACK_LEVELS);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    scholarshipsFacets()
      .then((f) => {
        if (f.regions && f.regions.length > 0) setKnownRegions(f.regions);
        if (f.levels && f.levels.length > 0) setKnownLevels(f.levels);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await scholarshipsList({
        page,
        size: 12,
        q: debouncedSearch || undefined,
        region: region || undefined,
        level: level || undefined,
        openOnly: openOnly || undefined,
        sort: sort === "title" ? "title,asc" : "deadline,asc",
      });
      setItems(data.content);
      setTotal(data.page.totalElements);
      setPages(data.page.totalPages);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the scholarship catalogue.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, region, level, openOnly, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasActiveFilters = Boolean(text.trim() || region || level || !openOnly);

  const reset = () => {
    setText("");
    setRegion("");
    setLevel("");
    setOpenOnly(true);
    setPage(0);
  };

  return (
    <main className="relative z-[1] overflow-x-hidden pb-24 text-[var(--ink)]">
      <PageIntro
        kicker="Scholarships & Fellowships"
        title="Scholarships for your next degree"
        lede="Discover international fellowships, filter server-side across normalized degree levels and regions, and track closing deadlines in Sentinel."
        meta={loading ? "Loading awards..." : error ? "Catalogue unavailable" : `${total} awards`}
      />

      <section className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Server-Side Filter Bar */}
        <BezelCard innerClassName="p-4 sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(0);
            }}
            className="grid grid-cols-1 items-center gap-3 lg:grid-cols-12"
          >
            <div className="lg:col-span-5">
              <label htmlFor="scholarship-search" className="sr-only">
                Search scholarships
              </label>
              <div className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 focus-within:border-[var(--oxford)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)]">
                <Search
                  className="h-4 w-4 shrink-0 text-[var(--ink-faint)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="scholarship-search"
                  type="search"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Search fellowships, funders, or fields..."
                  className="w-full min-w-0 bg-transparent py-2 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none sm:text-sm"
                />
                {text && (
                  <button
                    type="button"
                    onClick={() => {
                      setText("");
                      setPage(0);
                    }}
                    aria-label="Clear search"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="relative lg:col-span-3">
              <label htmlFor="scholarship-region" className="sr-only">
                Filter by region
              </label>
              <select
                id="scholarship-region"
                value={region}
                onChange={(e) => {
                  setRegion(e.target.value);
                  setPage(0);
                }}
                className="min-h-11 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 pr-9 text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
              >
                <option value="">All regions</option>
                {knownRegions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
            </div>

            <div className="relative lg:col-span-2">
              <label htmlFor="scholarship-level" className="sr-only">
                Filter by degree level
              </label>
              <select
                id="scholarship-level"
                value={level}
                onChange={(e) => {
                  setLevel(e.target.value);
                  setPage(0);
                }}
                className="min-h-11 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 pr-9 text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
              >
                <option value="">All levels</option>
                {knownLevels.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
            </div>

            <div className="lg:col-span-2">
              <button
                type="button"
                aria-pressed={openOnly}
                onClick={() => {
                  setOpenOnly((prev) => !prev);
                  setPage(0);
                }}
                className={`inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all ${
                  openOnly
                    ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] text-[var(--oxford)]"
                    : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                {openOnly && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
                <span>Open awards only</span>
              </button>
            </div>
          </form>
        </BezelCard>

        {/* Results Meta & Sort Row */}
        <div className="my-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-sm text-[var(--ink-soft)]">
            <span aria-live="polite" className="font-mono text-xs tabular-nums sm:text-sm">
              {loading
                ? "Finding scholarships..."
                : error
                ? "Scholarship data unavailable"
                : `${items.length} shown of ${total} awards`}
            </span>
            <a
              href="#/dashboard?tab=applications"
              className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-[var(--oxford)] hover:underline"
            >
              My applications
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>

          <div className="flex items-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={reset}
                className="text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                Reset filters
              </button>
            )}
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-soft)]">
              <span>Sort</span>
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as "deadline" | "title");
                  setPage(0);
                }}
                className="min-h-9 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 text-xs font-semibold text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
              >
                <option value="deadline">Soonest deadline</option>
                <option value="title">Award title (A-Z)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Scholarship Cards Grid */}
        {loading ? (
          <div
            className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            role="status"
            aria-label="Loading scholarships"
          >
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <BezelCard key={i} innerClassName="space-y-4 p-5 sm:p-6 motion-safe:animate-pulse">
                <div className="aspect-[16/9] w-full rounded-[14px] bg-[var(--paper-deep)]" />
                <div className="flex items-center justify-between">
                  <div className="h-5 w-24 rounded-full bg-[var(--paper-deep)]" />
                  <div className="h-9 w-9 rounded-full bg-[var(--paper-deep)]" />
                </div>
                <div className="h-6 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-4 w-3/5 rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-8 w-36 rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-10 w-full rounded-lg bg-[var(--paper-deep)]" />
              </BezelCard>
            ))}
          </div>
        ) : error ? (
          <div role="alert">
            <CleanEmptyState
              title="Could not load scholarships"
              description={error}
              action={
                <PillButton onClick={load} withIcon={false}>
                  Retry connection
                </PillButton>
              }
            />
          </div>
        ) : items.length === 0 ? (
          <CleanEmptyState
            title="No scholarships match your filters"
            description={
              openOnly
                ? "Try turning off 'Open awards only' to inspect past-cycle fellowships, or broaden your region and degree level filters."
                : "Try a broader keyword, choose another region, or clear your degree level filter."
            }
            action={
              <div className="flex flex-wrap justify-center gap-3">
                {openOnly && (
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => setOpenOnly(false)}
                  >
                    Include closed awards
                  </PillButton>
                )}
                <PillButton variant="ghost" onClick={reset} withIcon={false}>
                  Clear all filters
                </PillButton>
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((s, idx) => {
              const saved = isSaved("SCHOLARSHIP", s.id);
              const amountText =
                s.amount != null ? fmtMoney(s.amount, s.currency ?? "USD") : "Full / partial stipend";
              const primaryImg = resolveDisciplineEditorialImage(
                `${s.title} ${s.eligibility ?? ""} ${s.description ?? ""}`,
                s.id,
                s.imageUrl
              );
              const fallbackImg = fallbackCampusImageBySeed(s.id);

              return (
                <motion.article
                  key={s.id}
                  className="h-full"
                  initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.42,
                    delay: Math.min(idx * 0.03, 0.18),
                    ease: [0.32, 0.72, 0, 1],
                  }}
                >
                  <BezelCard interactive className="h-full" innerClassName="flex flex-col p-5 sm:p-6">
                    {/* Documentary Award Thumbnail */}
                    <a
                      href={`#/scholarships/${s.id}`}
                      aria-label={`Inspect ${s.title}`}
                      className="group relative mb-4 block aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                    >
                      <img
                        src={primaryImg}
                        alt={`${s.title} fellowship`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.src !== fallbackImg) {
                            e.currentTarget.src = fallbackImg;
                          }
                        }}
                        className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                      />
                    </a>

                    {/* Top Row: Level + Bookmark */}
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
                        {s.level ?? "Scholarship"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          toggle("SCHOLARSHIP", s.id, {
                            title: s.title,
                            subtitle: [s.funder, s.region].filter(Boolean).join(" · "),
                            deadline: s.deadline ?? undefined,
                            route: `#/scholarships/${s.id}`,
                          })
                        }
                        aria-label={`${saved ? "Remove bookmark for" : "Bookmark"} ${s.title}`}
                        aria-pressed={saved}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          saved
                            ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
                            : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <Bookmark
                          className={`h-4 w-4 ${saved ? "fill-current" : ""}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    {/* Title & Funder */}
                    <h2 className="serif mt-3 text-xl font-medium leading-snug tracking-tight text-[var(--ink)]">
                      <a
                        href={`#/scholarships/${s.id}`}
                        className="transition-colors hover:text-[var(--oxford)]"
                      >
                        {s.title.replace(/\u2014/g, " - ")}
                      </a>
                    </h2>

                    <div className="mt-1.5 truncate text-xs font-medium text-[var(--ink-soft)]">
                      {(s.funder ?? "Awarding Trust").replace(/\u2014/g, " - ")}
                      {s.region ? ` · ${s.region.replace(/\u2014/g, " - ")}` : ""}
                    </div>

                    {/* Mono Award Value */}
                    <div className="mt-3.5 font-mono text-2xl font-bold tracking-tight text-[var(--ink)] tabular-nums">
                      {amountText}
                    </div>

                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                      {(
                        s.eligibility ??
                        s.description ??
                        "Review full eligibility criteria and application timeline."
                      ).replace(/\u2014/g, " - ")}
                    </p>

                    {/* Footer: Urgency Countdown Pill & View details */}
                    <div className="mt-auto pt-5">
                      <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-4">
                        <UrgencyPill deadline={s.deadline} />
                        <PillLink href={`#/scholarships/${s.id}`} variant="ghost" className="!px-3.5 !py-1.5 !text-xs">
                          View details
                        </PillLink>
                      </div>
                    </div>
                  </BezelCard>
                </motion.article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && pages > 1 && (
          <nav
            aria-label="Scholarship pagination"
            className="mt-8 flex items-center justify-between gap-4"
          >
            <PillButton
              variant="ghost"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </PillButton>
            <span className="font-mono text-sm text-[var(--ink-soft)] tabular-nums">
              Page {page + 1} of {pages}
            </span>
            <PillButton
              variant="ghost"
              disabled={page + 1 >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </PillButton>
          </nav>
        )}

        {/* Cross-Link Banner to Research Funding */}
        <aside className="mt-12" aria-label="Research funding marketplace">
          <BezelCard innerClassName="surface-academic-aura p-6 sm:p-8">
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <div className="aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]">
                  <img
                    src={EDITORIAL_GALLERY.grantLab}
                    alt="Experimental research laboratory equipment"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
              <div className="lg:col-span-8">
                <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                  Research Grant Marketplace
                </div>
                <h2 className="serif mt-1.5 text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl">
                  Looking to back or fund active laboratory projects?
                </h2>
                <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                  Explore InsightNest&apos;s disclosure-driven funding marketplace to compare lab transparency scores, itemized budgets, NDA technical dossiers, and milestone tranches alongside degree fellowships.
                </p>
                <div className="mt-5">
                  <PillLink href="#/funding" variant="accent">
                    Explore research funding
                  </PillLink>
                </div>
              </div>
            </div>
          </BezelCard>
        </aside>
      </section>
    </main>
  );
}
