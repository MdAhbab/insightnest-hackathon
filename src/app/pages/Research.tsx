import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Check,
  Coins,
  Compass,
  FileText,
  Filter,
  GraduationCap,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { ApiError, apiGet, type PageResponse } from "../api/client";
import { fmtDate } from "../api/format";
import { researchCreate, type ResearchProjectDto } from "../api/endpoints";
import { InsightChart } from "../components/AcademicInsights";
import {
  InstitutionTag,
  formatAffiliationLine,
  getAcademicInitials,
} from "../components/AcademicPrimitives";
import { ActionDrawer, DField, DGrid, DSection } from "../components/ActionDrawer";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import { PageIntro } from "../components/PageIntro";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

type ResearchSortKey = "recent" | "deadline" | "title";

const SORT_PARAM_MAP: Record<ResearchSortKey, string> = {
  recent: "createdAt,desc",
  deadline: "deadline,asc",
  title: "title,asc",
};

const RESEARCH_DOMAINS = [
  "Computer Science",
  "Machine Learning",
  "Environmental Engineering",
  "Earth Sciences",
  "Life Sciences",
  "Public Health",
  "Engineering",
  "Humanities",
  "Social Sciences",
];

function safeDate(iso?: string | null): string {
  return iso ? fmtDate(iso) : "Rolling";
}

function fetchResearchCatalogue(params: {
  page: number;
  size: number;
  q?: string;
  status?: string;
  field?: string;
  sortKey: ResearchSortKey;
}): Promise<PageResponse<ResearchProjectDto>> {
  const sp = new URLSearchParams();
  sp.set("page", String(params.page));
  sp.set("size", String(params.size));
  if (params.q?.trim()) sp.set("q", params.q.trim());
  if (params.status) sp.set("status", params.status);
  if (params.field) sp.set("field", params.field);
  sp.set("sort", SORT_PARAM_MAP[params.sortKey]);
  return apiGet<PageResponse<ResearchProjectDto>>(`/research/projects?${sp.toString()}`);
}

export default function Research() {
  const { query: routeQuery } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const savedItems = useSavedItems();

  const [query, setQuery] = useState(routeQuery.get("q") ?? "");
  const [search, setSearch] = useState(routeQuery.get("q") ?? "");
  const [field, setField] = useState(routeQuery.get("field") ?? "All domains");
  const [status, setStatus] = useState("OPEN");
  const [sort, setSort] = useState<ResearchSortKey>("recent");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<ResearchProjectDto[]>([]);
  const [knownDomains, setKnownDomains] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Post Lab Opening drawer state (Faculty, Learner, Admin)
  const [postDrawerOpen, setPostDrawerOpen] = useState(false);
  const [postSaving, setPostSaving] = useState(false);
  const [newProject, setNewProject] = useState<Partial<ResearchProjectDto>>({
    title: "",
    lab: "",
    institution: "",
    field: "Computer Science",
    openings: 1,
    deadline: "",
    requiredSkills: "",
    tags: "",
    description: "",
  });

  const userRoles = session.user?.roles ?? [];
  const canPostOpening =
    session.signedIn &&
    (userRoles.includes("FACULTY") ||
      userRoles.includes("LEARNER") ||
      userRoles.includes("ADMIN"));

  useEffect(() => {
    const qParam = routeQuery.get("q");
    const fieldParam = routeQuery.get("field");
    if (qParam != null) {
      setQuery(qParam);
      setSearch(qParam);
    }
    if (fieldParam) {
      setField(fieldParam);
    }
  }, [routeQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchResearchCatalogue({
        page,
        size: 12,
        q: search,
        status: status || undefined,
        field: field !== "All domains" ? field : undefined,
        sortKey: sort,
      });
      setItems(data.content);
      setTotal(data.page.totalElements);
      setTotalPages(data.page.totalPages);
      const observed = data.content.map((r) => r.field).filter((v): v is string => Boolean(v));
      if (observed.length > 0) {
        setKnownDomains((prev) => Array.from(new Set([...prev, ...observed])).sort());
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not reach the research catalogue.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status, field, sort]);

  useEffect(() => {
    load();
  }, [load]);

  const domains = knownDomains;
  const investigators = Array.from(
    new Map(items.filter((r) => r.createdBy).map((r) => [r.createdBy!.id, r])).values()
  ).slice(0, 4);

  const reset = () => {
    setQuery("");
    setSearch("");
    setField("All domains");
    setStatus("OPEN");
    setSort("recent");
    setPage(0);
  };

  const handlePublishOpening = async () => {
    if (!newProject.title?.trim()) {
      toast("Project title is required.", "err");
      return;
    }
    setPostSaving(true);
    try {
      const created = await researchCreate({
        title: newProject.title.trim(),
        lab: newProject.lab?.trim() || undefined,
        institution: newProject.institution?.trim() || undefined,
        field: newProject.field || undefined,
        openings: newProject.openings ?? 1,
        deadline: newProject.deadline?.trim() || undefined,
        requiredSkills: newProject.requiredSkills?.trim() || undefined,
        tags: newProject.tags?.trim() || undefined,
        description: newProject.description?.trim() || undefined,
      });
      toast(`Published lab opening RX-${String(created.id).padStart(4, "0")}`, "ok");
      setPostDrawerOpen(false);
      setNewProject({
        title: "",
        lab: "",
        institution: "",
        field: "Computer Science",
        openings: 1,
        deadline: "",
        requiredSkills: "",
        tags: "",
        description: "",
      });
      setPage(0);
      await load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to publish lab opening.", "err");
    } finally {
      setPostSaving(false);
    }
  };

  const selectClass =
    "mt-2 min-h-11 w-full rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none";

  return (
    <main className="pb-24">
      <PageIntro
        index="Research"
        kicker="Research & Collaboration"
        title="Find active lab projects and meet your collaborators"
        lede="Explore verified university laboratory openings, inspect required skills and supervisor prerequisite works, or match your profile against active calls."
        meta={
          loading
            ? "Loading research catalogue..."
            : error
            ? "Catalogue unavailable"
            : `${total} projects indexed · ${items.filter((r) => r.status === "OPEN").length} open on this page`
        }
      />

      <section className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-[var(--rule)]">
          <div className="flex flex-wrap items-center gap-2.5">
            <PillLink href="#/research/matchmaker" variant="accent">
              <span className="inline-flex items-center gap-1.5">
                <Compass className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Match my profile
              </span>
            </PillLink>
            <PillLink href="#/funding" variant="ghost">
              Research Funding
            </PillLink>
            <PillLink href="#/faculty" variant="ghost">
              Faculty Directory
            </PillLink>
          </div>

          {canPostOpening ? (
            <PillButton
              variant="primary"
              withIcon={false}
              onClick={() => setPostDrawerOpen(true)}
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                Post lab opening
              </span>
            </PillButton>
          ) : !session.signedIn ? (
            <PillLink href="#/login?next=/research" variant="ghost">
              Sign in to post opening
            </PillLink>
          ) : null}
        </div>

        {/* Summary metrics */}
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: "Matching projects", value: total },
            { label: "Open on this page", value: items.filter((r) => r.status === "OPEN").length },
            { label: "Research domains", value: domains.length },
          ].map((s) => (
            <BezelCard key={s.label} innerClassName="flex items-center justify-between p-5">
              <span className="text-sm font-medium text-[var(--ink-soft)]">{s.label}</span>
              <span className="font-mono tabular-nums text-3xl font-bold text-[var(--ink)]">
                {loading ? "..." : error ? "N/A" : s.value}
              </span>
            </BezelCard>
          ))}
        </div>

        <div className="mt-9 grid items-start gap-7 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* Sidebar */}
          <aside className="sticky-rail min-w-0 space-y-5">
            <BezelCard innerClassName="p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                  <Filter className="h-4 w-4 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                  Refine projects
                </span>
                <button
                  type="button"
                  onClick={reset}
                  className="text-xs font-semibold text-[var(--oxford)] hover:underline"
                >
                  Reset
                </button>
              </div>

              <label className="mt-4 block text-xs font-semibold text-[var(--ink-soft)]" htmlFor="project-status">
                Availability
              </label>
              <select
                id="project-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
                className={selectClass}
              >
                <option value="OPEN">Open for collaboration</option>
                <option value="">All projects</option>
                <option value="CLOSED">Closed projects</option>
                <option value="ARCHIVED">Archived projects</option>
              </select>

              <label className="mt-5 block text-xs font-semibold text-[var(--ink-soft)]" htmlFor="research-domain">
                Research domain
              </label>
              <select
                id="research-domain"
                value={field}
                onChange={(e) => {
                  setField(e.target.value);
                  setPage(0);
                }}
                className={selectClass}
              >
                <option>All domains</option>
                {field !== "All domains" && !domains.includes(field) && <option>{field}</option>}
                {domains.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </BezelCard>

            <BezelCard innerClassName="p-5">
              <div className="mb-3.5 aspect-[21/9] overflow-hidden rounded-[12px] border border-[var(--rule)] bg-[var(--paper-deep)]">
                <img
                  src={EDITORIAL_GALLERY.supervision}
                  alt="Faculty advisor discussing research papers with graduate collaborator"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = fallbackLabImageBySeed("supervision");
                  }}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2 text-[var(--oxford)]">
                <BookOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono text-[11px] font-semibold">Faculty preparation</span>
              </div>
              <h2 className="mt-1.5 !text-base !font-bold text-[var(--ink)]">Prepare before reaching out</h2>
              <p className="mt-1.5 !text-xs !leading-relaxed text-[var(--ink-soft)]">
                Read each supervisor&apos;s uploaded works to unlock direct messaging and practice with the Interview Simulator.
              </p>
              <a
                href="#/faculty"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                Open Faculty Directory <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </a>
            </BezelCard>

            <BezelCard innerClassName="p-5 space-y-3">
              <h3 className="!text-base !font-bold text-[var(--ink)]">Funding &amp; Publishing</h3>
              <p className="!text-xs !leading-relaxed text-[var(--ink-soft)]">
                Match your manuscript to Q1/A* journals and conferences, or explore disclosure-scored funding campaigns.
              </p>
              <div className="divide-y divide-[var(--rule)] pt-1 text-xs font-semibold">
                <a
                  href="#/publishing"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    Publishing Studio
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
                <a
                  href="#/funding"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Coins className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    Research Funding
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              </div>
            </BezelCard>
          </aside>

          {/* Main listing */}
          <div className="min-w-0">
            <BezelCard innerClassName="p-3 sm:p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSearch(query.trim());
                  setPage(0);
                }}
                className="flex flex-wrap items-center gap-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 py-2.5">
                  <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} />
                  <input
                    aria-label="Search research projects"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search by topic, lab, institution, or required skill..."
                    className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)]"
                  />
                </div>
                <PillButton type="submit" variant="primary" withIcon={false}>
                  Search
                </PillButton>
              </form>
            </BezelCard>

            <div className="my-5 flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums" aria-live="polite">
                {loading
                  ? "Finding projects..."
                  : error
                  ? "Catalogue unavailable"
                  : `${items.length} shown · ${total} total results`}
              </span>
              <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-soft)]">
                <span>Sort by</span>
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as ResearchSortKey);
                    setPage(0);
                  }}
                  className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
                >
                  <option value="recent">Recently added</option>
                  <option value="deadline">Soonest deadline</option>
                  <option value="title">Project title (A-Z)</option>
                </select>
              </label>
            </div>

            {loading ? (
              <div className="grid gap-5 md:grid-cols-2" role="status" aria-label="Loading research projects">
                {[0, 1, 2, 3].map((i) => (
                  <BezelCard key={i} innerClassName="h-64 p-5 motion-safe:animate-pulse">
                    <div className="h-4 w-1/2 rounded-full bg-[var(--paper-deep)]" />
                    <div className="mt-6 h-24 rounded-xl bg-[var(--paper-deep)]" />
                  </BezelCard>
                ))}
              </div>
            ) : error ? (
              <CleanEmptyState
                title="Could not load research projects"
                description={error}
                action={
                  <PillButton variant="ghost" onClick={load}>
                    Retry
                  </PillButton>
                }
              />
            ) : items.length === 0 ? (
              <CleanEmptyState
                title="No projects match these filters"
                description="Try another research interest or broaden your availability and domain filters."
                action={
                  <PillButton variant="ghost" withIcon={false} onClick={reset}>
                    Clear search and filters
                  </PillButton>
                }
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {items.map((r) => (
                  <ProjectCard
                    key={r.id}
                    project={r}
                    saved={savedItems.isSaved("RESEARCH_PROJECT", r.id)}
                    onToggleSave={() => {
                      const wasSaved = savedItems.isSaved("RESEARCH_PROJECT", r.id);
                      void savedItems.toggle("RESEARCH_PROJECT", r.id, {
                        title: r.title,
                        subtitle: formatAffiliationLine([r.institution, r.lab]),
                        deadline: r.deadline,
                        route: `#/research/${r.id}`,
                      });
                      if (session.signedIn) {
                        toast(
                          wasSaved ? "Removed from saved projects" : "Saved project to workspace",
                          wasSaved ? "info" : "ok"
                        );
                      }
                    }}
                  />
                ))}
              </div>
            )}

            {!loading && !error && totalPages > 1 && (
              <nav
                aria-label="Research pagination"
                className="mt-8 flex items-center justify-between gap-3 border-t border-[var(--rule)] pt-5 text-xs font-semibold"
              >
                <PillButton
                  variant="ghost"
                  withIcon={false}
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </PillButton>
                <span className="font-mono text-[var(--ink-soft)] tabular-nums">
                  Page {page + 1} of {totalPages}
                </span>
                <PillButton
                  variant="ghost"
                  withIcon={false}
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </PillButton>
              </nav>
            )}

            <div className="mt-8 grid gap-5 xl:grid-cols-2">
              <InsightChart
                title="Domains in view"
                description="Project distribution on the current page."
                data={Array.from(new Set(items.map((r) => r.field ?? "Other")))
                  .slice(0, 6)
                  .map((label) => ({
                    label,
                    value: items.filter((r) => (r.field ?? "Other") === label).length,
                  }))}
                loading={loading}
                error={error}
                onRetry={load}
              />

              <BezelCard innerClassName="p-6">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="!text-lg !font-bold text-[var(--ink)]">Supervisors on this page</h2>
                </div>
                <p className="mt-1.5 !text-xs text-[var(--ink-soft)]">
                  Open a supervisor&apos;s Faculty Hub to inspect prerequisite readings and practice interviews.
                </p>

                {!loading && !error && investigators.length > 0 ? (
                  <div className="mt-4 divide-y divide-[var(--rule)]">
                    {investigators.map((r) => (
                      <a
                        key={r.createdBy!.id}
                        href={`#/faculty/${r.createdBy!.id}`}
                        className="flex items-center gap-3 py-3.5 transition-colors hover:text-[var(--oxford)]"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-deep)] font-mono text-xs font-bold text-[var(--oxford)]">
                          {getAcademicInitials(r.createdBy!.fullName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[var(--ink)]">
                            {r.createdBy!.fullName}
                          </div>
                          <div className="truncate text-xs text-[var(--ink-soft)]">
                            {formatAffiliationLine([r.institution, r.lab]) || "Faculty Hub"} · Readings &amp; Interview
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} />
                      </a>
                    ))}
                  </div>
                ) : (
                  !loading && (
                    <p className="mt-5 !text-sm text-[var(--ink-soft)]">
                      {error
                        ? "Researcher profiles will appear when the catalogue reconnects."
                        : "No supervisor profiles are attached to these results."}
                    </p>
                  )
                )}
              </BezelCard>
            </div>
          </div>
        </div>
      </section>

      {/* Post Lab Opening ActionDrawer */}
      <ActionDrawer
        open={postDrawerOpen}
        onClose={() => setPostDrawerOpen(false)}
        kicker="New Collaboration Call"
        title="Post a laboratory opening"
        footer={
          <>
            <PillButton variant="ghost" onClick={() => setPostDrawerOpen(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={postSaving}
              onClick={handlePublishOpening}
            >
              {postSaving ? "Publishing..." : "Publish lab opening"}
            </PillButton>
          </>
        }
      >
        <DSection index="01" title="Laboratory & topic">
          <DField
            label="Project title *"
            value={newProject.title ?? ""}
            onChange={(t) => setNewProject({ ...newProject, title: t })}
            placeholder="e.g. Explainable Hydrologic Forecasting over the Brahmaputra Basin"
          />
          <DGrid>
            <DField
              label="Institution"
              value={newProject.institution ?? ""}
              onChange={(t) => setNewProject({ ...newProject, institution: t })}
              placeholder="e.g. BUET, MIT, ETH Zurich"
            />
            <DField
              label="Laboratory / group"
              value={newProject.lab ?? ""}
              onChange={(t) => setNewProject({ ...newProject, lab: t })}
              placeholder="e.g. Water & Climate Lab"
            />
          </DGrid>
          <DGrid>
            <DField
              label="Research domain"
              value={newProject.field ?? "Computer Science"}
              onChange={(t) => setNewProject({ ...newProject, field: t })}
              options={RESEARCH_DOMAINS}
            />
            <DField
              label="Openings count"
              value={String(newProject.openings ?? 1)}
              onChange={(t) => setNewProject({ ...newProject, openings: parseInt(t, 10) || 1 })}
              type="number"
            />
          </DGrid>
          <DField
            label="Application deadline"
            value={newProject.deadline ?? ""}
            onChange={(t) => setNewProject({ ...newProject, deadline: t })}
            type="date"
          />
        </DSection>

        <DSection index="02" title="Scope & required skills">
          <DField
            label="Project description"
            value={newProject.description ?? ""}
            onChange={(t) => setNewProject({ ...newProject, description: t })}
            textarea
            placeholder="Outline research goals, datasets, and expected scholarly deliverables."
          />
          <DField
            label="Required skills (comma-separated)"
            value={newProject.requiredSkills ?? ""}
            onChange={(t) => setNewProject({ ...newProject, requiredSkills: t })}
            placeholder="Python, PyTorch, geospatial analysis"
          />
          <DField
            label="Topic tags (comma-separated)"
            value={newProject.tags ?? ""}
            onChange={(t) => setNewProject({ ...newProject, tags: t })}
            placeholder="hydrology, forecasting, open-data"
          />
        </DSection>
      </ActionDrawer>
    </main>
  );
}

function ProjectCard({
  project: r,
  saved,
  onToggleSave,
}: {
  project: ResearchProjectDto;
  saved: boolean;
  onToggleSave: () => void;
}) {
  const refCode = `RX-${String(r.id).padStart(4, "0")}`;
  const piName = r.pi ?? r.createdBy?.fullName ?? "Research Team";
  const piHref = r.createdBy?.roles?.includes("FACULTY")
    ? `#/faculty/${r.createdBy.id}`
    : r.createdBy?.id
    ? `#/profile/${r.createdBy.id}`
    : undefined;

  const skillChips = Array.from(
    new Set(
      `${r.requiredSkills ?? ""},${r.tags ?? ""}`
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 4);

  const labPhotoSrc = resolveDisciplineEditorialImage(
    r.field || r.title,
    r.id,
    r.imageUrl
  );

  return (
    <article className="group h-full">
      <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5 sm:p-6">
        {/* Documentary Laboratory Photography Plate */}
        <a
          href={`#/research/${r.id}`}
          className="relative mb-4 block aspect-[16/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
          aria-label={`Inspect laboratory opening ${r.title}`}
        >
          <img
            src={labPhotoSrc}
            alt={`${r.title} at ${r.institution ?? r.lab ?? "the research laboratory"}`}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = fallbackLabImageBySeed(r.id);
            }}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3 py-2"
          >
            <span className="font-mono text-[11px] font-semibold text-white/95 tabular-nums">
              {refCode}
            </span>
            {r.field && (
              <span className="truncate font-mono text-[11px] text-white/88">
                {r.field}
              </span>
            )}
          </div>
        </a>

        {/* Top Provenance Row: Institution/Lab + Openings Pill + Bookmark */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <InstitutionTag
              name={r.institution ?? r.lab ?? "Research Laboratory"}
              subtitle={r.institution && r.lab ? r.lab : undefined}
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap"
              style={{
                color: r.status === "OPEN" ? "var(--moss)" : "var(--ink-soft)",
                background:
                  r.status === "OPEN"
                    ? "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))"
                    : "var(--paper-deep)",
              }}
            >
              {r.status === "OPEN"
                ? r.openings != null
                  ? `${r.openings} ${r.openings === 1 ? "opening" : "openings"}`
                  : "Open"
                : r.status ?? "Active"}
            </span>

            <button
              type="button"
              onClick={onToggleSave}
              aria-pressed={saved}
              aria-label={saved ? `Remove ${r.title} from saved` : `Save ${r.title}`}
              title={saved ? "Saved in workspace" : "Save project"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                saved
                  ? "border-[color-mix(in_srgb,var(--oxford)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
              }`}
            >
              {saved ? (
                <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Title */}
        <h2 className="mt-3 !text-lg !font-bold !leading-snug text-[var(--ink)]">
          <a
            href={`#/research/${r.id}`}
            className="transition-colors hover:text-[var(--oxford)]"
          >
            {r.title}
          </a>
        </h2>

        {/* Concise Description */}
        <p className="mt-2 line-clamp-3 !text-sm text-[var(--ink-soft)]">
          {r.description ??
            "Inspect methodological requirements, datasets, and supervisor readings in the project record."}
        </p>

        {/* Skill & Topic Chips */}
        {skillChips.length > 0 && (
          <div className="my-4 flex flex-wrap gap-1.5">
            {skillChips.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]"
              >
                {chip}
              </span>
            ))}
          </div>
        )}

        {/* Footer: Clickable PI + Deadline + Inspect Link */}
        <div className="mt-auto space-y-3 border-t border-[var(--rule)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--paper-deep)] font-mono text-[10px] font-bold text-[var(--oxford)]">
                {getAcademicInitials(piName)}
              </span>
              {piHref ? (
                <a
                  href={piHref}
                  className="truncate font-semibold text-[var(--ink)] hover:text-[var(--oxford)] hover:underline"
                >
                  {piName}
                </a>
              ) : (
                <span className="truncate font-semibold text-[var(--ink)]">{piName}</span>
              )}
            </div>

            <span className="font-mono text-[11.5px] text-[var(--ink-soft)] tabular-nums shrink-0">
              {r.deadline ? `Due ${safeDate(r.deadline)}` : "Rolling intake"}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-3 text-xs font-semibold">
            {r.createdBy?.id ? (
              <a
                href={`#/faculty/${r.createdBy.id}`}
                className="inline-flex items-center gap-1 text-[var(--ink-soft)] hover:text-[var(--oxford)]"
              >
                <GraduationCap className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                Faculty Hub
              </a>
            ) : (
              <span />
            )}

            <a
              href={`#/research/${r.id}`}
              className="inline-flex items-center gap-1 text-[var(--oxford)] hover:underline"
            >
              <span>Inspect &amp; apply</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>
      </BezelCard>
    </article>
  );
}
