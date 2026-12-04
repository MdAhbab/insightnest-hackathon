import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Bookmark, Search } from "lucide-react";
import { useRouter } from "../router";
import { DetailShell, DataList, H2, Para } from "../components/DetailShell";
import { UniversityRecommendations } from "../components/UniversityRecommendations";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { QuartileBadge, ScrollableTabRow } from "../components/AcademicPrimitives";
import {
  fallbackCampusImageBySeed,
  fallbackLabImageBySeed,
  resolveCampusEditorialImage,
  resolveDisciplineEditorialImage,
  sanitizeExternalHttpUrl,
} from "../components/EditorialMedia";
import { useSavedItems } from "../hooks/useSavedItems";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  universitiesGet,
  programsList,
  researchList,
  type UniversityDto,
  type ProgramDto,
  type ResearchProjectDto,
} from "../api/endpoints";
import {
  mlGetSimilarEntities,
  type SimilarEntityItemDto,
} from "../api/mlApi";

const INSTITUTION_STOPWORDS = new Set([
  "university",
  "of",
  "the",
  "institute",
  "college",
  "school",
  "national",
  "state",
  "technology",
  "science",
  "and",
  "in",
  "at",
  "for",
]);

type DetailTab = "overview" | "programs" | "research" | "admissions";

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
    .filter((w) => w.length > 0 && !INSTITUTION_STOPWORDS.has(w.toLowerCase()));
  if (sig.length >= 2) return `${sig[0][0]}${sig[1][0]}`.toUpperCase();
  return (sig[0] ?? "UN").slice(0, 2).toUpperCase();
}

function matchesInstitution(
  projectInstitution: string | null | undefined,
  universityName: string
): boolean {
  if (!projectInstitution) return false;
  const proj = projectInstitution.toLowerCase().trim();
  const univ = universityName.toLowerCase().trim();
  if (!proj || !univ) return false;
  if (proj.includes(univ) || univ.includes(proj)) return true;

  const distinctiveTokens = univ
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !INSTITUTION_STOPWORDS.has(tok));

  if (distinctiveTokens.length === 0) return proj === univ;
  return distinctiveTokens.some((tok) => proj.includes(tok));
}

function DetailSkeleton() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
      <div className="space-y-6 motion-safe:animate-pulse" role="status" aria-label="Loading university profile">
        <div className="h-4 w-32 rounded-full bg-[var(--paper-deep)]" />
        <div className="h-12 w-2/3 max-w-xl rounded-2xl bg-[var(--paper-deep)]" />
        <div className="h-5 w-1/2 max-w-lg rounded-lg bg-[var(--paper-deep)]" />
        <div className="aspect-[21/9] w-full rounded-[24px] bg-[var(--paper-deep)]" />
      </div>
    </main>
  );
}

function CampusHero({
  id,
  imageUrl,
  name,
  location,
  foundedYear,
  ranking,
}: {
  id: number;
  imageUrl?: string | null;
  name: string;
  location: string;
  foundedYear?: number | null;
  ranking?: number | null;
}) {
  const primarySrc = resolveCampusEditorialImage(imageUrl, id);
  const fallbackSrc = fallbackCampusImageBySeed(id);
  const [imgSrc, setImgSrc] = useState(primarySrc);

  useEffect(() => {
    setImgSrc(primarySrc);
  }, [primarySrc]);

  const monogram = getCrestMonogram(name);

  return (
    <BezelCard innerClassName="overflow-hidden p-0">
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[18px] bg-[var(--paper-deep)] sm:aspect-[21/9]">
        <img
          src={imgSrc}
          alt={`${name} campus`}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (imgSrc !== fallbackSrc) setImgSrc(fallbackSrc);
          }}
          className="h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28"
          style={{
            background:
              "linear-gradient(to top, rgba(6, 10, 18, 0.74) 0%, rgba(6, 10, 18, 0.28) 56%, transparent 100%)",
          }}
        />
        <div className="absolute right-4 bottom-3.5 left-4 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/50 px-3 py-1 font-mono text-[11px] font-medium text-[#F8FAFC] backdrop-blur-xs">
            <span className="font-bold">{monogram}</span>
            <span aria-hidden="true">·</span>
            <span>{location || "Research Campus"}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {foundedYear != null && (
              <span className="rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-[11px] font-medium text-[#F8FAFC] backdrop-blur-xs tabular-nums">
                Est. {foundedYear}
              </span>
            )}
            {ranking != null && (
              <span className="rounded-full border border-white/15 bg-black/60 px-3 py-1 font-mono text-[11px] font-semibold text-[#F8FAFC] backdrop-blur-xs tabular-nums">
                World Rank #{ranking}
              </span>
            )}
          </div>
        </div>
      </div>
    </BezelCard>
  );
}

export default function UniversityDetail() {
  const { params } = useRouter();
  const id = Number(params.id);
  const { isSaved, toggle } = useSavedItems();

  const [u, setU] = useState<UniversityDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  const [tab, setTab] = useState<DetailTab>("overview");
  const [inProgs, setInProgs] = useState<ProgramDto[]>([]);
  const [inResearch, setInResearch] = useState<ResearchProjectDto[]>([]);
  const [peerInstitutions, setPeerInstitutions] = useState<SimilarEntityItemDto[]>([]);
  const [deptFilter, setDeptFilter] = useState("");

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid university ID." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setDeptFilter("");
    try {
      const data = await universitiesGet(id);
      setU(data);
      const [progsData, resData, peersData] = await Promise.all([
        programsList({ page: 0, size: 50, universityId: id }),
        researchList({ page: 0, size: 50 }),
        mlGetSimilarEntities("UNIVERSITY", id, 4).catch(() => [] as SimilarEntityItemDto[]),
      ]);
      setInProgs(progsData.content);
      setInResearch(resData.content.filter((r) => matchesInstitution(r.institution, data.name)));
      setPeerInstitutions(peersData ?? []);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Could not load this university right now." });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Derive real dynamic departments from inProgs + inResearch (zero fabricated Medicine/Humanities!)
  const dynamicDepartments = useMemo(() => {
    const counts = new Map<string, { name: string; programs: number; labs: number }>();

    for (const p of inProgs) {
      const dept = p.department?.trim();
      if (!dept) continue;
      const key = dept.toLowerCase();
      const cur = counts.get(key) ?? { name: dept, programs: 0, labs: 0 };
      cur.programs += 1;
      counts.set(key, cur);
    }

    for (const r of inResearch) {
      const field = (r.field ?? r.lab)?.trim();
      if (!field) continue;
      const key = field.toLowerCase();
      const cur = counts.get(key) ?? { name: field, programs: 0, labs: 0 };
      cur.labs += 1;
      counts.set(key, cur);
    }

    return Array.from(counts.values()).sort(
      (a, b) => b.programs + b.labs - (a.programs + a.labs) || a.name.localeCompare(b.name)
    );
  }, [inProgs, inResearch]);

  if (loading) return <DetailSkeleton />;

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
        <a
          href="#/universities"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.65} aria-hidden="true" />
          <span>Back to universities</span>
        </a>
        <div className="mt-10 max-w-xl">
          {error.status === 404 ? (
            <CleanEmptyState
              title="University not found"
              description="This institution may have been moved or removed from the directory."
              action={
                <PillLink href="#/universities" variant="accent">
                  Browse universities
                </PillLink>
              }
            />
          ) : (
            <CleanEmptyState
              title="Could not load university"
              description={error.message}
              action={
                <PillButton onClick={loadDetail} variant="ghost">
                  Try again
                </PillButton>
              }
            />
          )}
        </div>
      </main>
    );
  }

  if (!u) return null;

  const saved = isSaved("UNIVERSITY", u.id);
  const locationLabel = [u.city, u.country].filter(Boolean).join(", ");

  const handleToggleSave = () => {
    void toggle("UNIVERSITY", u.id, {
      title: u.name,
      subtitle: locationLabel,
      route: `#/universities/${u.id}`,
    });
  };

  // Deduplicated tabs: UniversityRecommendations lives cleanly in Overview (no duplicate tab!)
  const tabs: { key: DetailTab; label: string }[] = [
    { key: "overview", label: "Overview & Matches" },
    { key: "programs", label: `Programmes (${inProgs.length})` },
    { key: "research", label: `Open Research (${inResearch.length})` },
    { key: "admissions", label: "Admissions Desk" },
  ];

  const ledeText = [
    `${u.name}${u.foundedYear ? `, founded in ${u.foundedYear}` : ""}${
      locationLabel ? ` in ${locationLabel}` : ""
    }`,
    u.studentCount != null
      ? `serves approximately ${u.studentCount.toLocaleString()} students and admits postgraduate scholars annually.`
      : "welcomes prospective researchers and graduate applicants across its active faculties.",
  ].join(", ");

  const recordRows = [
    ...(u.ranking != null
      ? [{ k: "World Rank", v: <span className="font-mono font-semibold tabular-nums">#{u.ranking}</span> }]
      : []),
    ...(u.foundedYear
      ? [{ k: "Founded", v: <span className="font-mono font-semibold tabular-nums">{u.foundedYear}</span> }]
      : []),
    ...(u.studentCount != null
      ? [
          {
            k: "Students",
            v: <span className="font-mono tabular-nums">{u.studentCount.toLocaleString()}</span>,
          },
        ]
      : []),
    ...(u.city ? [{ k: "City", v: u.city }] : []),
    ...(u.country ? [{ k: "Country", v: u.country }] : []),
    ...(u.tags && u.tags.length > 0 ? [{ k: "Focus", v: u.tags.join(", ") }] : []),
  ];

  const fallbackDescription = `${u.name} carries the academic traditions of ${
    !u.foundedYear
      ? "an established"
      : u.foundedYear < 1700
      ? "an early-modern"
      : u.foundedYear < 1900
      ? "a long-established"
      : "a modern"
  } research university. Faculty committees review graduate applications during scheduled admissions rounds and match admitted scholars with supervisors.`;

  return (
    <DetailShell
      back={{ href: "#/universities", label: "Universities" }}
      kicker="University Profile"
      title={u.name}
      meta={
        <span className="inline-flex flex-wrap items-center gap-2">
          {u.ranking != null && <QuartileBadge tier={`World Rank #${u.ranking}`} />}
          {u.foundedYear && (
            <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
              Founded {u.foundedYear}
            </span>
          )}
          <button
            type="button"
            onClick={handleToggleSave}
            aria-pressed={saved}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-xs font-semibold transition-colors ${
              saved
                ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                : "border-[var(--rule-strong)] bg-[var(--paper-raised)] text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
            }`}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              fill={saved ? "currentColor" : "none"}
              aria-hidden="true"
            />
            <span>{saved ? "Saved university" : "Save university"}</span>
          </button>
        </span>
      }
      lede={ledeText}
      hero={
        <CampusHero
          id={u.id}
          imageUrl={u.imageUrl}
          name={u.name}
          location={locationLabel}
          foundedYear={u.foundedYear}
          ranking={u.ranking}
        />
      }
      body={
        <>
          {/* Rounded Segmented Tab Bar inside ScrollableTabRow */}
          <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
            <ScrollableTabRow ariaLabel="University profile sections">
              {tabs.map((t) => {
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.key)}
                    className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-all duration-300 ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>

          {tab === "overview" && (
            <div className="space-y-10">
              <div className="space-y-4">
                <H2>About {u.name}</H2>
                <Para>{(u.description || fallbackDescription).replace(/\u2014/g, " - ")}</Para>
                {u.tags && u.tags.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {u.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-[var(--paper-deep)] px-3 py-1 text-xs font-medium text-[var(--ink-soft)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Top 20 Catalogued Academic Departments & Faculties from UniversityDto */}
              {u.departments && u.departments.length > 0 && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <H2>Academic departments &amp; faculties</H2>
                      <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                        {u.departments.length} catalogued
                      </span>
                    </div>
                    {u.departments.length > 6 && (
                      <div className="relative w-full sm:max-w-[240px]">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-faint)]"
                          strokeWidth={1.7}
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={deptFilter}
                          onChange={(e) => setDeptFilter(e.target.value)}
                          placeholder="Filter departments..."
                          aria-label="Filter academic departments"
                          className="h-9 w-full rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] pl-8 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:border-[var(--oxford)]"
                        />
                      </div>
                    )}
                  </div>

                  <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {u.departments
                      .filter((dept) =>
                        !deptFilter.trim()
                          ? true
                          : dept.toLowerCase().includes(deptFilter.trim().toLowerCase())
                      )
                      .map((dept, idx) => {
                        const cleanDept = dept.replace(/\u2014/g, " - ").trim();
                        const hasMatchingProgram = inProgs.some(
                          (p) =>
                            (p.department ?? "").toLowerCase().includes(cleanDept.toLowerCase()) ||
                            cleanDept.toLowerCase().includes((p.department ?? "___").toLowerCase())
                        );
                        const targetHref = hasMatchingProgram
                          ? `#/programs?universityId=${u.id}&q=${encodeURIComponent(cleanDept)}`
                          : `#/explore?q=${encodeURIComponent(`${u.name} ${cleanDept}`)}`;

                        return (
                          <li key={`${cleanDept}-${idx}`}>
                            <a
                              href={targetHref}
                              className="group flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3 text-left transition-colors hover:border-[var(--oxford)]"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--ink-faint)] tabular-nums">
                                  {String(idx + 1).padStart(2, "0")}
                                </span>
                                <span className="truncate text-xs font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] sm:text-[13px]">
                                  {cleanDept}
                                </span>
                              </div>
                              <ArrowRight
                                className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--oxford)]"
                                strokeWidth={1.7}
                                aria-hidden="true"
                              />
                            </a>
                          </li>
                        );
                      })}
                  </ul>
                </div>
              )}

              {/* Real Dynamic Departments derived strictly from inProgs + inResearch */}
              {dynamicDepartments.length > 0 && (
                <div className="space-y-4">
                  <H2>Active departments &amp; research groups</H2>
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {dynamicDepartments.map((dept) => {
                      const countsLabel = [
                        dept.programs > 0
                          ? `${dept.programs} ${dept.programs === 1 ? "programme" : "programmes"}`
                          : null,
                        dept.labs > 0
                          ? `${dept.labs} ${dept.labs === 1 ? "project" : "projects"}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");

                      return (
                        <li key={dept.name}>
                          <button
                            type="button"
                            onClick={() => setTab(dept.programs > 0 ? "programs" : "research")}
                            className="flex w-full items-center justify-between gap-3 rounded-[18px] border border-[var(--rule)] bg-[var(--paper-raised)] px-5 py-4 text-left shadow-[var(--bezel-shadow)] transition-colors hover:border-[var(--oxford)]"
                          >
                            <span className="truncate text-sm font-semibold text-[var(--ink)]">
                              {dept.name}
                            </span>
                            <span className="shrink-0 rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--oxford)] tabular-nums">
                              {countsLabel}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Single canonical mount of UniversityRecommendations */}
              <UniversityRecommendations universityId={u.id} universityName={u.name} />

              {/* Cosine k-NN Peer Institutions Strip */}
              {peerInstitutions.length > 0 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <H2>Peer institutions (Cosine k-NN)</H2>
                    <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                      Manifold vector similarity
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {peerInstitutions.map((peer) => (
                      <BezelCard
                        key={`${peer.entityType}-${peer.entityId}`}
                        interactive
                        innerClassName="flex h-full flex-col justify-between gap-3 p-5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[var(--ink-faint)]">
                              Peer University
                            </span>
                            <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              {Math.round(peer.matchPercent)}% match
                            </span>
                          </div>
                          <a
                            href={peer.route || `#/universities/${peer.entityId}`}
                            className="serif mt-2 block text-lg font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                          >
                            {peer.title.replace(/\u2014/g, " - ")}
                          </a>
                          {peer.subtitle && (
                            <p className="mt-1 text-xs text-[var(--ink-soft)]">
                              {peer.subtitle.replace(/\u2014/g, " - ")}
                            </p>
                          )}
                        </div>
                        {peer.sharedConcepts && peer.sharedConcepts.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 border-t border-[var(--rule)] pt-3">
                            {peer.sharedConcepts.slice(0, 4).map((concept) => (
                              <span
                                key={concept}
                                className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] text-[var(--ink-soft)]"
                              >
                                {concept}
                              </span>
                            ))}
                          </div>
                        )}
                      </BezelCard>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "programs" && (
            <div className="space-y-5">
              <H2>Degree programmes at {u.name}</H2>
              {inProgs.length === 0 ? (
                <CleanEmptyState
                  title="No programmes listed yet"
                  description={`No individual programmes are listed under ${u.name} right now.`}
                  action={
                    <PillLink href="#/programs" variant="ghost">
                      Browse all programmes
                    </PillLink>
                  }
                />
              ) : (
                <ul className="space-y-4">
                  {inProgs.map((p) => {
                    const details = [p.department, p.type, p.duration, p.tuition]
                      .filter(Boolean)
                      .join(" · ");
                    const progImg = resolveDisciplineEditorialImage(
                      `${p.department ?? ""} ${p.name}`,
                      p.id,
                      p.imageUrl
                    );
                    const progFallback = fallbackLabImageBySeed(p.id);
                    return (
                      <li key={p.id}>
                        <BezelCard
                          interactive
                          innerClassName="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-4">
                            <a
                              href={`#/programs/${p.id}`}
                              aria-hidden="true"
                              tabIndex={-1}
                              className="hidden h-14 w-24 shrink-0 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] sm:block"
                            >
                              <img
                                src={progImg}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  if (e.currentTarget.src !== progFallback) {
                                    e.currentTarget.src = progFallback;
                                  }
                                }}
                                className="h-full w-full object-cover"
                              />
                            </a>
                            <div className="min-w-0">
                              <a
                                href={`#/programs/${p.id}`}
                                className="serif text-lg font-medium text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                              >
                                {p.name.replace(/\u2014/g, " - ")}
                              </a>
                              {details && (
                                <div className="mt-1 text-xs font-medium text-[var(--ink-soft)]">
                                  {details.replace(/\u2014/g, " - ")}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-4">
                            {p.applicationDeadline && (
                              <span className="rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums">
                                Due {fmtDate(p.applicationDeadline)}
                              </span>
                            )}
                            <a
                              href={`#/programs/${p.id}`}
                              className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--oxford)]"
                            >
                              <span>View</span>
                              <ArrowRight
                                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                                strokeWidth={1.65}
                                aria-hidden="true"
                              />
                            </a>
                          </div>
                        </BezelCard>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === "research" && (
            <div className="space-y-5">
              <H2>Open research</H2>
              {inResearch.length === 0 ? (
                <CleanEmptyState
                  title="No open research listed yet"
                  description="No active research projects are linked to this institution right now."
                  action={
                    <PillLink href="#/research" variant="ghost">
                      Browse all research
                    </PillLink>
                  }
                />
              ) : (
                <ul className="space-y-4">
                  {inResearch.map((r) => {
                    const resImg = resolveDisciplineEditorialImage(
                      r.field || r.title,
                      r.id,
                      r.imageUrl
                    );
                    const resFallback = fallbackLabImageBySeed(r.id);
                    return (
                      <li key={r.id}>
                        <BezelCard
                          interactive
                          innerClassName="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-4">
                            <a
                              href={`#/research/${r.id}`}
                              aria-hidden="true"
                              tabIndex={-1}
                              className="hidden h-14 w-24 shrink-0 overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] sm:block"
                            >
                              <img
                                src={resImg}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  if (e.currentTarget.src !== resFallback) {
                                    e.currentTarget.src = resFallback;
                                  }
                                }}
                                className="h-full w-full object-cover"
                              />
                            </a>
                            <div className="min-w-0">
                              <a
                                href={`#/research/${r.id}`}
                                className="serif text-lg font-medium text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                              >
                                {r.title.replace(/\u2014/g, " - ")}
                              </a>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[var(--ink-soft)]">
                                {r.lab && <span>{r.lab.replace(/\u2014/g, " - ")}</span>}
                                {r.lab && (r.pi || r.createdBy?.fullName) && <span aria-hidden="true">·</span>}
                                {r.createdBy?.id ? (
                                  <a
                                    href={`#/faculty/${r.createdBy.id}`}
                                    className="text-[var(--oxford)] underline-offset-2 hover:underline"
                                  >
                                    {r.pi ?? r.createdBy.fullName}
                                  </a>
                                ) : (
                                  <span>{r.pi ?? "Research team"}</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-4">
                            {r.openings != null && (
                              <span className="rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums">
                                {r.openings} {r.openings === 1 ? "opening" : "openings"}
                              </span>
                            )}
                            <a
                              href={`#/research/${r.id}`}
                              className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--oxford)]"
                            >
                              <span>View</span>
                              <ArrowRight
                                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                                strokeWidth={1.65}
                                aria-hidden="true"
                              />
                            </a>
                          </div>
                        </BezelCard>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === "admissions" && (
            <div className="space-y-5">
              <H2>Admissions office</H2>
              <BezelCard innerClassName="p-6 sm:p-7">
                <div className="flex items-start gap-4">
                  <div
                    aria-hidden="true"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] font-mono text-sm font-bold text-[var(--oxford)]"
                  >
                    {getCrestMonogram(u.name)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold text-[var(--ink)]">
                      Graduate Admissions Desk
                    </h3>
                    <p className="mt-1 text-sm text-[var(--ink-soft)]">{u.name}</p>
                    <p className="mt-1 font-mono text-xs text-[var(--ink-faint)]">
                      Open office hours: Wednesday, 14:00 to 16:00 UTC
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <PillLink href="#/messages" variant="accent">
                    Message admissions
                  </PillLink>
                  <PillLink href="#/webinars" variant="ghost">
                    Browse virtual open days
                  </PillLink>
                </div>
              </BezelCard>
            </div>
          )}
        </>
      }
      rail={
        <>
          {recordRows.length > 0 && (
            <BezelCard innerClassName="p-6">
              <h2 className="pb-3 text-sm font-semibold text-[var(--ink)]">Institution record</h2>
              <DataList rows={recordRows} />
            </BezelCard>
          )}

          <BezelCard innerClassName="p-6">
            <h2 className="pb-4 text-sm font-semibold text-[var(--ink)]">Quick actions</h2>
            <div className="flex flex-col gap-2.5">
              <PillButton
                type="button"
                variant={saved ? "ghost" : "primary"}
                withIcon={false}
                onClick={handleToggleSave}
                className="w-full justify-center"
              >
                <span className="inline-flex items-center gap-2">
                  <Bookmark
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    fill={saved ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                  <span>{saved ? "Saved in shortlist" : "Save university"}</span>
                </span>
              </PillButton>
              <PillLink
                href={`#/explore?q=${encodeURIComponent(u.name)}`}
                variant="accent"
                className="w-full justify-between"
              >
                Explore labs &amp; faculty
              </PillLink>
              <PillLink
                href={`#/programs?universityId=${u.id}`}
                variant="ghost"
                className="w-full justify-center"
              >
                Browse programmes ({inProgs.length})
              </PillLink>
              <PillLink href="#/messages" variant="ghost" className="w-full justify-center">
                Write to admissions
              </PillLink>
              {sanitizeExternalHttpUrl(u.website) && (
                <PillLink
                  href={sanitizeExternalHttpUrl(u.website)!}
                  variant="ghost"
                  external
                  className="w-full justify-center"
                >
                  Official website
                </PillLink>
              )}
            </div>
          </BezelCard>
        </>
      }
    />
  );
}
