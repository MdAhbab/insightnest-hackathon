import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  FlaskConical,
  Lock,
  MessageSquare,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import {
  OrcidBadge,
  ScrollableTabRow,
  formatAffiliationLine,
  getAcademicInitials,
} from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
} from "../components/EditorialMedia";
import { ApiError } from "../api/client";
import { facultyList, type FacultyDirectoryItemDto } from "../api/facultyApi";
import { useRouter } from "../router";
import { useSession, type Role } from "../providers/SessionProvider";

type GateFilter = "ALL" | "ACCEPTING" | "UNLOCKED" | "LOCKED";

function normalizeExternalUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function DirectorySkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" aria-busy="true" aria-label="Loading faculty directory">
      {Array.from({ length: 4 }).map((_, i) => (
        <BezelCard key={i} innerClassName="p-6 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-4 motion-safe:animate-pulse">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-12 w-12 rounded-2xl bg-[var(--paper-deep)] shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-44 rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-3.5 w-32 rounded-lg bg-[var(--paper-deep)]" />
              </div>
            </div>
            <div className="h-7 w-28 rounded-full bg-[var(--paper-deep)] shrink-0" />
          </div>
          <div className="space-y-2 motion-safe:animate-pulse">
            <div className="h-3.5 w-full rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-3.5 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
          </div>
          <div className="flex items-center justify-between pt-2 motion-safe:animate-pulse">
            <div className="h-4 w-32 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-10 w-32 rounded-full bg-[var(--paper-deep)]" />
          </div>
        </BezelCard>
      ))}
    </div>
  );
}

export default function FacultyDirectory() {
  const { query } = useRouter();
  const { session } = useSession();

  const [q, setQ] = useState(query.get("q") ?? "");
  const [gateFilter, setGateFilter] = useState<GateFilter>("ALL");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");
  const [items, setItems] = useState<FacultyDirectoryItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isRoleExempt =
    session.signedIn &&
    (session.role === "Faculty" ||
      session.role === "Funder" ||
      session.role === "Rep" ||
      session.role === "Admin");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await facultyList();
      setItems(data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load faculty directory.");
    } finally {
      setLoading(false);
    }
  }, [session.signedIn]);

  useEffect(() => {
    load();
  }, [load]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const f of items) {
      const dept = (f.profile?.department ?? f.scholarlyProfile?.department ?? "").trim();
      if (dept) set.add(dept);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const acceptingCount = useMemo(
    () => items.filter((f) => f.scholarlyProfile?.acceptingStudents).length,
    [items]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((f) => {
      const dept = (f.profile?.department ?? f.scholarlyProfile?.department ?? "").trim();
      if (departmentFilter !== "ALL" && dept !== departmentFilter) {
        return false;
      }
      const effectiveUnlocked = f.dmUnlocked || isRoleExempt;
      if (gateFilter === "ACCEPTING" && !f.scholarlyProfile?.acceptingStudents) return false;
      if (gateFilter === "UNLOCKED" && !effectiveUnlocked) return false;
      if (gateFilter === "LOCKED" && effectiveUnlocked) return false;
      if (!needle) return true;

      const haystack = [
        f.fullName,
        f.scholarlyProfile?.academicTitle,
        f.institution,
        f.scholarlyProfile?.institution,
        ...f.labs,
        dept,
        f.profile?.expertise,
        f.profile?.researchInterests,
        f.profile?.bio,
        f.scholarlyProfile?.orcidId,
        ...f.projects.map((p) => `${p.title} ${p.field ?? ""} ${p.tags ?? ""}`),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(needle);
    });
  }, [items, q, gateFilter, departmentFilter, isRoleExempt]);

  const hasFilters = Boolean(q.trim() || gateFilter !== "ALL" || departmentFilter !== "ALL");

  const resetFilters = () => {
    setQ("");
    setGateFilter("ALL");
    setDepartmentFilter("ALL");
  };

  return (
    <main className="min-h-[100dvh]">
      <PageIntro
        index="Faculty"
        kicker="Academic Directory"
        title="Connect with faculty & principal investigators"
        lede="Inspect verified scholarly profiles, ORCID records, active graduate intake status, and foundational readings that unlock direct outreach and mock interviews."
        meta={
          loading
            ? "Loading..."
            : `${filtered.length} of ${items.length} professors · ${acceptingCount} accepting students`
        }
      />

      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 pb-28 space-y-8">
        {/* Documentary Supervision & Reading-Gate Editorial Banner */}
        <BezelCard innerClassName="surface-academic-aura p-5 sm:p-6">
          <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-2 lg:col-span-8">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Prepared Scholarly Outreach</span>
              </div>
              <h2 className="serif text-lg font-medium text-[var(--ink)] sm:text-xl">
                Read foundational lab papers before initiating supervisor contact
              </h2>
              <p className="max-w-[62ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                Each faculty hub lists curated prerequisite works and a 3-turn academic viva simulator so prospective graduate students arrive prepared and qualified dossiers surface first in the professor&apos;s inbox.
              </p>
            </div>
            <div className="lg:col-span-4">
              <div className="relative aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/9]">
                <img
                  src={EDITORIAL_GALLERY.supervision}
                  alt="Faculty supervisor reviewing research manuscripts with graduate scholar"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = fallbackCampusImageBySeed("faculty-supervision");
                  }}
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
                >
                  <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                    ORCID verified · Reading gate &amp; viva rubric
                  </span>
                </div>
              </div>
            </div>
          </div>
        </BezelCard>

        {/* Search & Filter Toolbar */}
        <BezelCard innerClassName="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            {/* Search */}
            <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-xl bg-[var(--paper)] px-3.5 py-2.5 ring-1 ring-[var(--rule)] focus-within:ring-2 focus-within:ring-[var(--oxford)] transition-shadow duration-300">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} aria-hidden="true" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by professor, ORCID, lab, institution, or topic..."
                aria-label="Search faculty directory"
                className="w-full min-w-0 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  aria-label="Clear search"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)] transition-colors"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {/* Department dropdown */}
            <div className="lg:w-64 shrink-0">
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                aria-label="Filter by department"
                className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-sm text-[var(--ink)] ring-1 ring-[var(--rule)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
              >
                <option value="ALL">All departments ({departments.length})</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Scrollable Segmented Filter Strip */}
          <ScrollableTabRow ariaLabel="Filter faculty by intake and messaging status">
            <div
              role="group"
              aria-label="Filter by intake and messaging status"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] p-1 ring-1 ring-[var(--rule)]"
            >
              {(
                [
                  { k: "ALL" as const, label: `All faculty (${items.length})` },
                  {
                    k: "ACCEPTING" as const,
                    label: `Accepting students (${acceptingCount})`,
                  },
                  { k: "UNLOCKED" as const, label: "DM unlocked" },
                  { k: "LOCKED" as const, label: "Reading required" },
                ] as const
              ).map((f) => {
                const active = gateFilter === f.k;
                return (
                  <button
                    key={f.k}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGateFilter(f.k)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-300 active:scale-[0.98] ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] shadow-2xs"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </ScrollableTabRow>
        </BezelCard>

        {/* Directory Listing */}
        {loading && <DirectorySkeleton />}

        {!loading && error && (
          <CleanEmptyState
            title="Could not load faculty directory"
            description={error}
            action={
              <PillButton variant="ghost" onClick={load}>
                Try again
              </PillButton>
            }
          />
        )}

        {!loading && !error && filtered.length === 0 && (
          <CleanEmptyState
            title="No matching faculty found"
            description="Try a different search keyword or reset your active department, intake, and reading filters."
            action={
              hasFilters ? (
                <PillButton variant="ghost" onClick={resetFilters}>
                  Reset filters
                </PillButton>
              ) : undefined
            }
          />
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {filtered.map((f) => (
              <FacultyCard
                key={f.userId}
                faculty={f}
                signedIn={session.signedIn}
                viewerRole={session.role}
                isRoleExempt={isRoleExempt}
                isOwnCard={session.signedIn && session.user?.id === f.userId}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function FacultyCard({
  faculty,
  signedIn,
  viewerRole,
  isRoleExempt,
  isOwnCard,
}: {
  faculty: FacultyDirectoryItemDto;
  signedIn: boolean;
  viewerRole: Role;
  isRoleExempt: boolean;
  isOwnCard: boolean;
}) {
  const initials = getAcademicInitials(faculty.fullName);
  const reqTotal = faculty.requiredMaterialsCount;
  const reqRead = faculty.readRequiredCount;
  const remaining = Math.max(0, reqTotal - reqRead);
  const sp = faculty.scholarlyProfile;

  // Deduplicated affiliation line ("Department of Civil Engineering, RUET · RUET" -> single clean string)
  const affiliation = formatAffiliationLine([
    sp?.academicTitle,
    faculty.profile?.department ?? sp?.department,
    faculty.institution ?? sp?.institution,
  ]);

  const focusSummary =
    faculty.profile?.bio?.trim() ||
    sp?.bio?.trim() ||
    faculty.profile?.expertise?.trim() ||
    faculty.profile?.researchInterests?.trim() ||
    "Explore research papers, lab guides, and mock interview practice in this faculty hub.";

  const scholarHref = sp?.googleScholarUrl ? normalizeExternalUrl(sp.googleScholarUrl) : "";

  const metaParts = [
    faculty.labs.length > 0 ? faculty.labs[0] : null,
    faculty.totalMaterialsCount > 0
      ? `${faculty.totalMaterialsCount} ${faculty.totalMaterialsCount === 1 ? "work" : "works"}`
      : null,
    faculty.projects.length > 0
      ? `${faculty.projects.length} open ${faculty.projects.length === 1 ? "project" : "projects"}`
      : null,
  ].filter(Boolean);

  const effectiveUnlocked = faculty.dmUnlocked || isRoleExempt || isOwnCard;

  return (
    <article className="h-full">
      <BezelCard
        interactive
        className="h-full"
        innerClassName="p-6 sm:p-7 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          {/* Identity + Status Pill */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-mono text-sm font-bold tracking-tight"
                style={{
                  background: "color-mix(in srgb, var(--oxford) 10%, var(--paper))",
                  color: "var(--oxford)",
                  boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--oxford) 18%, transparent)",
                }}
              >
                {initials}
              </div>

              <div className="min-w-0">
                <a
                  href={`#/faculty/${faculty.userId}`}
                  className="block truncate text-lg font-semibold tracking-tight text-[var(--ink)] hover:text-[var(--oxford)] transition-colors"
                >
                  {faculty.fullName}
                </a>
                {affiliation && (
                  <p className="mt-0.5 line-clamp-2 text-xs sm:text-sm text-[var(--ink-soft)]">
                    {affiliation}
                  </p>
                )}
              </div>
            </div>

            {isOwnCard ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] whitespace-nowrap">
                Your Hub
              </span>
            ) : effectiveUnlocked ? (
              <span
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
                style={{
                  background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                  color: "var(--moss)",
                }}
                title={
                  isRoleExempt && !faculty.dmUnlocked
                    ? `Direct messaging open for ${viewerRole} accounts`
                    : undefined
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                DM open
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums whitespace-nowrap">
                <Lock className="h-3.5 w-3.5 text-[var(--ink-faint)]" strokeWidth={1.75} aria-hidden="true" />
                {signedIn
                  ? `${remaining} ${remaining === 1 ? "reading" : "readings"} left`
                  : `${reqTotal} ${reqTotal === 1 ? "reading" : "readings"} required`}
              </span>
            )}
          </div>

          {/* Calm Scholarly Provenance & Bibliometric Strip (no badge soup) */}
          {(sp?.acceptingStudents ||
            sp?.orcidId ||
            sp?.hIndex != null ||
            sp?.citationsCount != null ||
            scholarHref) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              {sp?.acceptingStudents && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_10%,var(--paper-raised))] px-2.5 py-0.5 font-semibold text-[var(--moss)]"
                  title={sp.intakeNote ?? "Accepting graduate research students"}
                >
                  <UserCheck className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
                  Accepting students
                </span>
              )}

              {sp?.orcidId && <OrcidBadge orcid={sp.orcidId} compact />}

              {(sp?.hIndex != null || sp?.citationsCount != null || scholarHref) && (
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] text-[var(--ink-soft)] tabular-nums">
                  {sp?.hIndex != null && (
                    <span className="font-medium text-[var(--ink)]">h-index {sp.hIndex}</span>
                  )}
                  {sp?.hIndex != null && sp?.citationsCount != null && (
                    <span className="text-[var(--ink-faint)]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {sp?.citationsCount != null && (
                    <span>{sp.citationsCount.toLocaleString()} citations</span>
                  )}
                  {(sp?.hIndex != null || sp?.citationsCount != null) && scholarHref && (
                    <span className="text-[var(--ink-faint)]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {scholarHref && (
                    <a
                      href={scholarHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-sans font-semibold text-[var(--oxford)] hover:underline"
                    >
                      <span>Google Scholar</span>
                      <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  )}
                </span>
              )}
            </div>
          )}

          {/* Concise 2-line research focus */}
          <p className="line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
            {focusSummary}
          </p>

          {/* Subtle single-line lab & activity meta */}
          {metaParts.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-[var(--ink-faint)]">
              <FlaskConical className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{metaParts.join(" · ")}</span>
            </div>
          )}
        </div>

        {/* Clean Footer CTAs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--rule)]">
          <a
            href={`#/faculty/${faculty.userId}?tab=interview`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors whitespace-nowrap"
          >
            <MessageSquare className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            Practice interview
          </a>

          <PillLink href={`#/faculty/${faculty.userId}`} variant="primary">
            Open hub
          </PillLink>
        </div>
      </BezelCard>
    </article>
  );
}
