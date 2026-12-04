import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Columns3,
  MapPin,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useSavedItems } from "../hooks/useSavedItems";
import { useToast } from "../components/Toast";
import { ApiError } from "../api/client";
import { universitiesList, type UniversityDto } from "../api/endpoints";
import {
  discoverySearch,
  type DiscoverySearchResponseDto,
  type DiscoverySearchResultDto,
} from "../api/discoveryApi";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  fallbackCampusImageBySeed,
  resolveCampusEditorialImage,
} from "../components/EditorialMedia";
import { useRouter } from "../router";

const SUGGESTED_SEARCHES = [
  "University of Dhaka",
  "climate machine learning",
  "Cambridge",
  "Switzerland",
] as const;

type RankTier = "ALL" | "TOP_25" | "TOP_50" | "TOP_100" | "REGIONAL";
type SortMode = "rank" | "name";

const EASE_FLUID = [0.32, 0.72, 0, 1] as const;
const MONOGRAM_STOP_WORDS = new Set(["of", "the", "and", "for", "in", "at", "de", "la"]);

function getCrestMonogram(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "UN";
  const words = trimmed.split(/\s+/);
  const firstAlpha = words[0].replace(/[^A-Za-z]/g, "");
  if (words.length === 1 && firstAlpha.length >= 2 && firstAlpha === firstAlpha.toUpperCase()) {
    return firstAlpha.slice(0, 4);
  }
  const sig = trimmed
    .split(/[\s,-]+/)
    .map((w) => w.replace(/[^A-Za-z\u00C0-\u024F]/g, ""))
    .filter((w) => w.length > 0 && !MONOGRAM_STOP_WORDS.has(w.toLowerCase()));
  if (sig.length >= 2) return `${sig[0][0]}${sig[1][0]}`.toUpperCase();
  return (sig[0] ?? "UN").slice(0, 2).toUpperCase();
}

type DisplayUniversityRow = {
  university: UniversityDto;
  searchHit?: DiscoverySearchResultDto;
};

function isExactNameMatch(name: string, query: string): boolean {
  const n = name.trim().toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return n === q || n.includes(q);
}

function compareByRankThenName(a: UniversityDto, b: UniversityDto): number {
  const ar = a.ranking ?? Number.MAX_SAFE_INTEGER;
  const br = b.ranking ?? Number.MAX_SAFE_INTEGER;
  if (ar !== br) return ar - br;
  return a.name.localeCompare(b.name);
}

function matchesRankTier(u: UniversityDto, tier: RankTier): boolean {
  if (tier === "ALL") return true;
  const r = u.ranking;
  if (tier === "TOP_25") return r != null && r <= 25;
  if (tier === "TOP_50") return r != null && r <= 50;
  if (tier === "TOP_100") return r != null && r <= 100;
  return r == null || r > 100;
}

export default function Universities() {
  const { query } = useRouter();
  const reduceMotion = useReducedMotion();
  const toast = useToast();
  const { isSaved, toggle } = useSavedItems();

  const [q, setQ] = useState(query.get("q") ?? "");
  const [countryFilter, setCountryFilter] = useState("ALL");
  const [rankTier, setRankTier] = useState<RankTier>("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("rank");
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const [items, setItems] = useState<UniversityDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchResponse, setSearchResponse] = useState<DiscoverySearchResponseDto | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchFallback, setSearchFallback] = useState(false);

  useEffect(() => {
    setQ(query.get("q") ?? "");
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await universitiesList({ page: 0, size: 100 });
      setItems(data.content);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load universities right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) {
      setSearchResponse(null);
      setSearching(false);
      setSearchFallback(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchFallback(false);

    const timer = window.setTimeout(async () => {
      try {
        const res = await discoverySearch({ q: trimmed, type: "UNIVERSITY", limit: 40 });
        if (!cancelled) {
          setSearchResponse(res);
          setSearchFallback(false);
        }
      } catch {
        if (!cancelled) {
          setSearchResponse(null);
          setSearchFallback(true);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [q]);

  const countries = useMemo(() => {
    const unique = new Set<string>();
    for (const u of items) {
      const c = u.country?.trim();
      if (c) unique.add(c);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const itemsById = useMemo(() => {
    const map = new Map<number, UniversityDto>();
    for (const u of items) map.set(u.id, u);
    return map;
  }, [items]);

  const rows: DisplayUniversityRow[] = useMemo(() => {
    const trimmed = q.trim();
    let list: DisplayUniversityRow[];

    if (!trimmed) {
      const sorted = [...items].sort((a, b) =>
        sortMode === "rank" ? compareByRankThenName(a, b) : a.name.localeCompare(b.name)
      );
      list = sorted.map((university) => ({ university }));
    } else if (searchResponse && !searchFallback) {
      const seen = new Set<number>();
      const ranked: DisplayUniversityRow[] = [];

      for (const hit of searchResponse.results) {
        if (hit.entityType !== "UNIVERSITY") continue;
        seen.add(hit.id);
        const existing = itemsById.get(hit.id);
        const [cityPart = "", countryPart = ""] = (hit.location ?? "")
          .split(",")
          .map((s) => s.trim());
        const university: UniversityDto = existing ?? {
          id: hit.id,
          name: hit.title,
          city: cityPart || hit.subtitle || "",
          country: countryPart || "",
          description: hit.summary,
          tags: hit.tags,
        };
        ranked.push({ university, searchHit: hit });
      }

      for (const u of items) {
        if (!seen.has(u.id) && isExactNameMatch(u.name, trimmed)) {
          ranked.push({ university: u });
        }
      }

      ranked.sort((a, b) => {
        const aExact = Number(
          Boolean(a.searchHit?.exactKeywordMatch || isExactNameMatch(a.university.name, trimmed))
        );
        const bExact = Number(
          Boolean(b.searchHit?.exactKeywordMatch || isExactNameMatch(b.university.name, trimmed))
        );
        if (aExact !== bExact) return bExact - aExact;
        return (b.searchHit?.score ?? 0) - (a.searchHit?.score ?? 0);
      });

      list = ranked;
    } else {
      const lq = trimmed.toLowerCase();
      const tokens = lq.split(/\s+/).filter(Boolean);
      const filtered = items.filter((u) => {
        const hay = `${u.name} ${u.country} ${u.city ?? ""} ${(u.tags ?? []).join(" ")} ${
          u.description ?? ""
        }`.toLowerCase();
        return hay.includes(lq) || tokens.every((tok) => hay.includes(tok));
      });

      list = [...filtered]
        .sort((a, b) =>
          sortMode === "rank" ? compareByRankThenName(a, b) : a.name.localeCompare(b.name)
        )
        .map((university) => ({ university }));
    }

    if (countryFilter !== "ALL") {
      list = list.filter(
        (row) => row.university.country?.trim().toLowerCase() === countryFilter.toLowerCase()
      );
    }

    if (rankTier !== "ALL") {
      list = list.filter((row) => matchesRankTier(row.university, rankTier));
    }

    return list;
  }, [countryFilter, items, itemsById, q, rankTier, searchFallback, searchResponse, sortMode]);

  const toggleCompare = (u: UniversityDto) => {
    setCompareIds((prev) => {
      if (prev.includes(u.id)) {
        return prev.filter((x) => x !== u.id);
      }
      if (prev.length >= 3) {
        toast("Compare up to 3 universities at once. Remove one to add another.", "info");
        return prev;
      }
      return [...prev, u.id];
    });
  };

  const comparedUniversities = useMemo(
    () => compareIds.map((id) => itemsById.get(id)).filter((u): u is UniversityDto => Boolean(u)),
    [compareIds, itemsById]
  );

  const trimmedQ = q.trim();
  const exploreHref = trimmedQ ? `#/explore?q=${encodeURIComponent(trimmedQ)}` : "#/explore";
  const hasActiveFilters = Boolean(trimmedQ || countryFilter !== "ALL" || rankTier !== "ALL");

  return (
    <main className="relative z-[1] min-h-[100dvh] pb-28 text-[var(--ink)]">
      <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-7 sm:px-8">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE_FLUID }}
        >
          <div className="font-mono text-xs font-medium text-[var(--oxford)]">
            Global academic institutions · 16 regions
          </div>
          <h1 className="editorial-display mt-3 text-3xl text-[var(--ink)] sm:text-5xl">
            Universities
          </h1>
          <p className="mt-3 max-w-[56ch] text-base leading-relaxed text-[var(--ink-soft)]">
            Explore ranked research universities by country, tier, or discipline, compare up to three institutions side by side, and inspect personalized faculty matches.
          </p>

          {/* Search + Filters Bar */}
          <BezelCard className="mt-7" innerClassName="p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
              <div className="flex min-w-0 items-center gap-2.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 py-2 focus-within:border-[var(--oxford)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)] lg:col-span-5">
                <Search
                  className="h-4 w-4 shrink-0 text-[var(--ink-faint)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <label htmlFor="universities-search-input" className="sr-only">
                  Search universities by name, country, or research topic
                </label>
                <input
                  id="universities-search-input"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search institution, country, or focus..."
                  className="min-h-8 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none sm:text-sm"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => setQ("")}
                    aria-label="Clear search"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
                <div className="relative">
                  <label htmlFor="universities-country-filter" className="sr-only">
                    Filter by country
                  </label>
                  <select
                    id="universities-country-filter"
                    value={countryFilter}
                    onChange={(e) => setCountryFilter(e.target.value)}
                    className="min-h-11 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] py-2 pr-9 pl-4 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                  >
                    <option value="ALL">All countries</option>
                    {countries.map((country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
                </div>

                <div className="relative">
                  <label htmlFor="universities-tier-filter" className="sr-only">
                    Filter by world rank tier
                  </label>
                  <select
                    id="universities-tier-filter"
                    value={rankTier}
                    onChange={(e) => setRankTier(e.target.value as RankTier)}
                    className="min-h-11 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] py-2 pr-9 pl-4 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                  >
                    <option value="ALL">All rank tiers</option>
                    <option value="TOP_25">World Top 25</option>
                    <option value="TOP_50">World Top 50</option>
                    <option value="TOP_100">World Top 100</option>
                    <option value="REGIONAL">101+ &amp; Regional Flagships</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
                </div>

                <div className="relative">
                  <label htmlFor="universities-sort" className="sr-only">
                    Sort universities
                  </label>
                  <select
                    id="universities-sort"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    className="min-h-11 w-full appearance-none rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] py-2 pr-9 pl-4 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                  >
                    <option value="rank">Sort: World Rank</option>
                    <option value="name">Sort: Name (A-Z)</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[var(--ink-soft)]">
                <span aria-live="polite" className="font-mono font-medium tabular-nums">
                  {loading
                    ? "Loading universities..."
                    : searching
                    ? "Ranking matches..."
                    : `${rows.length} ${rows.length === 1 ? "institution" : "institutions"}`}
                </span>

                {!trimmedQ && !loading && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--ink-faint)]">· Try:</span>
                    {SUGGESTED_SEARCHES.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setQ(sample)}
                        className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setQ("");
                      setCountryFilter("ALL");
                      setRankTier("ALL");
                    }}
                    className="font-semibold text-[var(--oxford)] hover:underline"
                  >
                    Reset filters
                  </button>
                )}
              </div>

              <a
                href={exploreHref}
                className="group inline-flex items-center gap-1 font-semibold text-[var(--oxford)]"
              >
                <span>Search labs &amp; faculty too</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
              </a>
            </div>
          </BezelCard>
        </motion.div>
      </section>

      <section className="mx-auto max-w-[1280px] px-5 pt-1 sm:px-8">
        {loading ? (
          <div
            className="grid grid-cols-1 gap-5 md:grid-cols-2"
            role="status"
            aria-label="Loading universities"
          >
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <BezelCard key={i}>
                <div className="space-y-4 motion-safe:animate-pulse">
                  <div className="aspect-[16/9] w-full rounded-[14px] bg-[var(--paper-deep)]" />
                  <div className="h-6 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="h-4 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="h-10 w-full rounded-lg bg-[var(--paper-deep)]" />
                </div>
              </BezelCard>
            ))}
          </div>
        ) : error ? (
          <CleanEmptyState
            title="Could not load universities"
            description={error}
            action={
              <PillButton onClick={load} variant="ghost">
                Try again
              </PillButton>
            }
          />
        ) : rows.length === 0 ? (
          <CleanEmptyState
            title="No matching universities found"
            description={
              trimmedQ
                ? `We could not find an institution matching "${trimmedQ}". Try adjusting your filters or searching across laboratories and faculty.`
                : "No universities match the selected country and rank tier filters."
            }
            action={
              <div className="flex flex-wrap justify-center gap-3">
                {trimmedQ && (
                  <PillLink href={exploreHref} variant="accent">
                    Search labs &amp; research
                  </PillLink>
                )}
                <PillButton
                  onClick={() => {
                    setQ("");
                    setCountryFilter("ALL");
                    setRankTier("ALL");
                  }}
                  variant="ghost"
                >
                  Reset filters
                </PillButton>
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {rows.map(({ university, searchHit }) => {
              const exact = Boolean(
                trimmedQ &&
                  (searchHit?.exactKeywordMatch || isExactNameMatch(university.name, trimmedQ))
              );
              return (
                <UniversityDirectoryCard
                  key={university.id}
                  university={university}
                  exactMatch={exact}
                  saved={isSaved("UNIVERSITY", university.id)}
                  compared={compareIds.includes(university.id)}
                  onToggleSave={() =>
                    toggle("UNIVERSITY", university.id, {
                      title: university.name,
                      subtitle: [university.city, university.country].filter(Boolean).join(", "),
                      route: `#/universities/${university.id}`,
                    })
                  }
                  onToggleCompare={() => toggleCompare(university)}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Sticky Compare Tray */}
      {comparedUniversities.length > 0 && (
        <div
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-3xl rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)]/95 p-3.5 backdrop-blur-md sm:px-5"
          style={{ boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                <Columns3 className="h-4 w-4" strokeWidth={1.75} />
                <span>Compare ({comparedUniversities.length}/3)</span>
              </span>
              {comparedUniversities.map((u) => (
                <span
                  key={u.id}
                  className="inline-flex max-w-[180px] items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]"
                >
                  <span className="truncate">{u.name}</span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(u)}
                    aria-label={`Remove ${u.name} from comparison`}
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
                onClick={() => setCompareIds([])}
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
                Compare side by side
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {compareOpen && comparedUniversities.length > 0 && (
        <UniversityCompareModal
          universities={comparedUniversities}
          onRemove={(id) => {
            const next = compareIds.filter((x) => x !== id);
            setCompareIds(next);
            if (next.length === 0) setCompareOpen(false);
          }}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </main>
  );
}

function UniversityDirectoryCard({
  university: u,
  exactMatch,
  saved,
  compared,
  onToggleSave,
  onToggleCompare,
}: {
  university: UniversityDto;
  exactMatch: boolean;
  saved: boolean;
  compared: boolean;
  onToggleSave: () => void;
  onToggleCompare: () => void;
}) {
  const primaryImg = resolveCampusEditorialImage(u.imageUrl, u.id);
  const fallbackImg = fallbackCampusImageBySeed(u.id);
  const [imgSrc, setImgSrc] = useState(primaryImg);

  useEffect(() => {
    setImgSrc(primaryImg);
  }, [primaryImg]);

  const location = [u.city, u.country].filter(Boolean).join(", ");
  const monogram = getCrestMonogram(u.name);
  const metaParts = [
    u.foundedYear ? `Founded ${u.foundedYear}` : null,
    u.studentCount != null ? `${u.studentCount.toLocaleString()} students` : null,
  ].filter(Boolean);

  return (
    <article className="h-full">
      <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5 sm:p-6">
        {/* Uniform 16:9 Collegiate Architecture Media with Seeded Editorial Fallback */}
        <a
          href={`#/universities/${u.id}`}
          className="group relative mb-4 block aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
          aria-label={`View ${u.name}`}
        >
          <img
            src={imgSrc}
            alt={`${u.name} campus`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => {
              if (imgSrc !== fallbackImg) setImgSrc(fallbackImg);
            }}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
            style={{
              background:
                "linear-gradient(to top, rgba(6, 10, 18, 0.56) 0%, rgba(6, 10, 18, 0.14) 60%, transparent 100%)",
            }}
          />

          <span className="absolute top-3 left-3 rounded-lg border border-white/15 bg-black/55 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-xs">
            {monogram}
          </span>

          {u.ranking != null && (
            <span className="absolute top-3 right-3 rounded-full border border-white/15 bg-black/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-xs tabular-nums">
              World Rank #{u.ranking}
            </span>
          )}
        </a>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {location && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-faint)]">
                  <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                  <span>{location}</span>
                </span>
              )}
              {u.foundedYear && (
                <span className="font-mono text-[11.5px] text-[var(--ink-faint)] tabular-nums">
                  · Est. {u.foundedYear}
                </span>
              )}
              {exactMatch && (
                <span className="inline-flex items-center rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] px-2.5 py-0.5 text-xs font-semibold text-[var(--moss)]">
                  Exact match
                </span>
              )}
            </div>

            <h2 className="serif mt-2 text-xl font-medium leading-snug tracking-tight text-[var(--ink)]">
              <a href={`#/universities/${u.id}`} className="transition-colors hover:text-[var(--oxford)]">
                {u.name.replace(/\u2014/g, " - ")}
              </a>
            </h2>
          </div>

          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${u.name} from saved universities` : `Save ${u.name}`}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
              saved
                ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] text-[var(--oxford)]"
                : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
            }`}
          >
            <Bookmark
              className="h-4 w-4"
              strokeWidth={1.65}
              fill={saved ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>
        </div>

        <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
          {(u.description || "Explore degree programmes, active labs, and personalized recommendations.").replace(
            /\u2014/g,
            " - "
          )}
        </p>

        {u.tags && u.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {u.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleCompare}
                aria-pressed={compared}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  compared
                    ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
                    : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                }`}
              >
                {compared ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                <span>{compared ? "Comparing" : "Compare"}</span>
              </button>
              {metaParts.length > 0 && (
                <span className="hidden font-mono text-[11px] text-[var(--ink-faint)] tabular-nums sm:inline">
                  {metaParts.join(" · ")}
                </span>
              )}
            </div>

            <a
              href={`#/universities/${u.id}`}
              className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[var(--oxford)]"
            >
              <span>View university</span>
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

function UniversityCompareModal({
  universities,
  onRemove,
  onClose,
}: {
  universities: UniversityDto[];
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
              Side-by-side comparison · {universities.length}{" "}
              {universities.length === 1 ? "institution" : "institutions"}
            </div>
            <h2 id={titleId} className="serif mt-1 text-xl font-medium text-[var(--ink)] sm:text-2xl">
              Compare Universities
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison modal"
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
                  Attribute
                </th>
                {universities.map((u) => {
                  const primary = resolveCampusEditorialImage(u.imageUrl, u.id);
                  const fallback = fallbackCampusImageBySeed(u.id);
                  return (
                    <th key={u.id} className="py-3 pr-4 align-top">
                      <div className="mb-2.5 h-20 w-36 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)]">
                        <img
                          src={primary}
                          alt={`${u.name} campus`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                          }}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <a
                          href={`#/universities/${u.id}`}
                          onClick={onClose}
                          className="serif text-base font-medium text-[var(--ink)] hover:text-[var(--oxford)]"
                        >
                          {u.name}
                        </a>
                        <button
                          type="button"
                          onClick={() => onRemove(u.id)}
                          aria-label={`Remove ${u.name}`}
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
                <td className="py-3.5 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  World Rank
                </td>
                {universities.map((u) => (
                  <td key={u.id} className="py-3.5 pr-4 font-mono font-semibold text-[var(--oxford)] tabular-nums">
                    {u.ranking != null ? `#${u.ranking}` : "Regional / Unranked"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Location
                </td>
                {universities.map((u) => (
                  <td key={u.id} className="py-3.5 pr-4 text-[var(--ink)]">
                    {[u.city, u.country].filter(Boolean).join(", ") || "Not listed"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Founded
                </td>
                {universities.map((u) => (
                  <td key={u.id} className="py-3.5 pr-4 font-mono text-[var(--ink)] tabular-nums">
                    {u.foundedYear ?? "Not listed"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Student Body
                </td>
                {universities.map((u) => (
                  <td key={u.id} className="py-3.5 pr-4 font-mono text-[var(--ink)] tabular-nums">
                    {u.studentCount != null ? u.studentCount.toLocaleString() : "Not listed"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Research Strengths
                </td>
                {universities.map((u) => (
                  <td key={u.id} className="py-3.5 pr-4 text-xs text-[var(--ink-soft)]">
                    {u.tags && u.tags.length > 0 ? u.tags.join(", ") : "General research faculties"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 pr-4 text-xs font-medium text-[var(--ink-faint)]">
                  Links
                </td>
                {universities.map((u) => (
                  <td key={u.id} className="py-3.5 pr-4">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`#/universities/${u.id}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--oxford)] px-3 py-1 text-xs font-semibold text-white"
                      >
                        <span>Profile</span>
                        <ArrowRight className="h-3 w-3" />
                      </a>
                      <a
                        href={`#/programs?universityId=${u.id}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1 text-xs font-semibold text-[var(--ink)]"
                      >
                        <span>Programmes</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    </div>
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
