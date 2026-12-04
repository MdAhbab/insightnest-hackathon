import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Layers,
  Search,
  X,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  agentMatchmaker,
  messagesCreate,
  researchJoin,
  researchList,
  type MatchmakerEntry,
  type ResearchProjectDto,
} from "../api/endpoints";
import {
  mlGetResearchClusters,
  type ResearchClusterDto,
} from "../api/mlApi";
import { fmtDate } from "../api/format";
import { AcademicToolNav } from "../components/AcademicInsights";
import { formatAffiliationLine } from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { PageIntro } from "../components/PageIntro";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useInView } from "../hooks/useScrollProgress";
import { useSession } from "../providers/SessionProvider";

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const SUGGESTED_TOPICS = [
  "Machine Learning",
  "Hydrology & Climate",
  "Computer Vision",
  "Public Health",
  "NLP & Systems",
];

function scoreProjectAgainstQuery(
  project: ResearchProjectDto,
  baseScore: number | null,
  baseRationale: string | null,
  topicQuery: string
): MatchmakerEntry | null {
  const q = topicQuery.trim().toLowerCase();
  const haystack = [
    project.title,
    project.field,
    project.requiredSkills,
    project.tags,
    project.description,
    project.lab,
    project.institution,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (!q) {
    if (baseScore != null) {
      return {
        project,
        score: baseScore,
        rationale:
          baseRationale ||
          `Aligned with your scholarly dossier across ${project.field ?? "interdisciplinary research"}.`,
      };
    }
    return {
      project,
      score: 68,
      rationale: `Open laboratory call in ${project.field ?? "research"} accepting collaborators. Add a topic focus above to refine fit scoring.`,
    };
  }

  const tokens = q
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    return {
      project,
      score: baseScore ?? 70,
      rationale: baseRationale ?? "Ranked against your current topic focus.",
    };
  }

  const matchedTokens = tokens.filter((tok) => haystack.includes(tok));
  if (matchedTokens.length === 0) {
    return null;
  }

  const ratio = matchedTokens.length / tokens.length;
  const titleBonus = tokens.some((tok) => project.title.toLowerCase().includes(tok)) ? 10 : 0;
  const skillBonus = tokens.some((tok) =>
    (project.requiredSkills ?? "").toLowerCase().includes(tok)
  )
    ? 8
    : 0;
  const computed = Math.min(
    98,
    Math.round((baseScore ?? 64) * 0.45 + ratio * 42 + titleBonus + skillBonus)
  );

  return {
    project,
    score: Math.max(baseScore ?? 0, computed),
    rationale: `Matched your focus keywords (${matchedTokens.join(", ")}) across ${
      project.field ?? "project scope"
    }${baseRationale ? `. ${baseRationale}` : "."}`,
  };
}

function findClosestCluster(
  project: ResearchProjectDto,
  clusters: ResearchClusterDto[]
): ResearchClusterDto | null {
  if (clusters.length === 0) return null;
  const hay = [
    project.title,
    project.field,
    project.requiredSkills,
    project.tags,
    project.description,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  let best: ResearchClusterDto | null = null;
  let bestScore = 0;

  for (const c of clusters) {
    let score = 0;
    const labelTokens = c.label
      .toLowerCase()
      .split(/[\s,&/]+/)
      .filter((t) => t.length >= 3);
    for (const tok of labelTokens) {
      if (hay.includes(tok)) score += 2;
    }
    for (const kw of c.topKeywords) {
      const k = kw.trim().toLowerCase();
      if (k && hay.includes(k)) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best ?? clusters[project.id % clusters.length] ?? null;
}

export default function Matchmaker() {
  const { session } = useSession();
  const toast = useToast();
  const savedItems = useSavedItems();
  const reduceMotion = useReducedMotion();

  const [agentMatches, setAgentMatches] = useState<MatchmakerEntry[]>([]);
  const [openCatalogue, setOpenCatalogue] = useState<ResearchProjectDto[]>([]);
  const [clusters, setClusters] = useState<ResearchClusterDto[]>([]);
  const [viewMode, setViewMode] = useState<"ranked" | "clustered">("ranked");
  const [activeClusterId, setActiveClusterId] = useState<number | null>(null);
  const [topicQuery, setTopicQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draftFor, setDraftFor] = useState<MatchmakerEntry | null>(null);

  const load = useCallback(async () => {
    if (!session.signedIn) {
      setAgentMatches([]);
      setOpenCatalogue([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [matched, openRes, clustRes] = await Promise.all([
        agentMatchmaker().catch((err) => {
          // Graceful fallback across all roles if agent endpoint returns sparse/empty
          if (err instanceof ApiError && err.status === 403) return [] as MatchmakerEntry[];
          throw err;
        }),
        researchList({ status: "OPEN", page: 0, size: 30 }).catch(() => null),
        mlGetResearchClusters(4).catch(() => [] as ResearchClusterDto[]),
      ]);
      setAgentMatches(matched);
      setOpenCatalogue(openRes?.content ?? []);
      setClusters(clustRes ?? []);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load project matches right now.");
    } finally {
      setLoading(false);
    }
  }, [session.signedIn]);

  useEffect(() => {
    load();
  }, [load]);

  const rankedEntries = useMemo<MatchmakerEntry[]>(() => {
    const byId = new Map<number, { project: ResearchProjectDto; score: number | null; rationale: string | null }>();

    for (const m of agentMatches) {
      byId.set(m.project.id, {
        project: m.project,
        score: m.score,
        rationale: m.rationale,
      });
    }

    // If profile matches are sparse (< 4) or user entered an explicit topic query, include open catalogue projects
    if (agentMatches.length < 4 || topicQuery.trim().length > 0) {
      for (const p of openCatalogue) {
        if (!byId.has(p.id)) {
          byId.set(p.id, { project: p, score: null, rationale: null });
        }
      }
    }

    const out: MatchmakerEntry[] = [];
    for (const item of byId.values()) {
      const scored = scoreProjectAgainstQuery(
        item.project,
        item.score,
        item.rationale,
        topicQuery
      );
      if (scored) out.push(scored);
    }

    return out.sort((a, b) => b.score - a.score);
  }, [agentMatches, openCatalogue, topicQuery]);

  const isLearner = Boolean(session.user?.roles?.includes("LEARNER"));

  return (
    <main className="pb-28">
      <PageIntro
        index="Matchmaker"
        kicker="Research Fit"
        title="Open projects ranked for your profile"
        lede="Each laboratory opening is scored against your scholarly dossier and optional topic focus with an inspectable match rationale."
        meta={
          session.signedIn
            ? loading
              ? "Scoring projects..."
              : `${rankedEntries.length} ranked ${rankedEntries.length === 1 ? "match" : "matches"}`
            : undefined
        }
      />

      <section className="mx-auto max-w-[1280px] px-5 sm:px-8 space-y-6">
        <AcademicToolNav />

        {!session.signedIn ? (
          <CleanEmptyState
            title="Sign in to view your ranked research matches"
            description="Research Matchmaker scores open projects against your academic profile or topic query and prepares tailored outreach drafts."
            action={
              <PillLink
                href={`#/login?next=${encodeURIComponent("/research/matchmaker")}`}
                variant="primary"
              >
                Sign in to Matchmaker
              </PillLink>
            }
          />
        ) : (
          <>
            {/* Optional Topic / Methodology Query Bar (Works even when profile is sparse & across all 5 roles) */}
            <BezelCard innerClassName="p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--oxford)]">
                  <Layers className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    Active dossier: {session.name} ({session.role})
                  </span>
                </div>
                <a
                  href="#/settings?s=profile"
                  className="text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)] hover:underline"
                >
                  Refine scholarly dossier
                </a>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 ring-1 ring-[var(--rule)] focus-within:ring-2 focus-within:ring-[var(--oxford)]">
                <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} aria-hidden="true" />
                <input
                  value={topicQuery}
                  onChange={(e) => {
                    setTopicQuery(e.target.value);
                    setActiveClusterId(null);
                  }}
                  aria-label="Optional research topic or skill query"
                  placeholder="Optional: boost or filter by research topic, methodology, or skill (e.g. PyTorch, flood forecasting, genomics)..."
                  className="w-full min-w-0 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none"
                />
                {topicQuery && (
                  <button
                    type="button"
                    aria-label="Clear topic query"
                    onClick={() => {
                      setTopicQuery("");
                      setActiveClusterId(null);
                    }}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[var(--ink-faint)] mr-1">
                  Quick topics:
                </span>
                {SUGGESTED_TOPICS.map((chip) => {
                  const active = topicQuery.toLowerCase() === chip.toLowerCase();
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setActiveClusterId(null);
                        setTopicQuery(active ? "" : chip);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? "bg-[var(--oxford)] text-white"
                          : "border border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </BezelCard>

            {/* K-Means++ Thematic Clusters Panel */}
            {clusters.length > 0 && (
              <BezelCard innerClassName="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                      K-Means++ Thematic Clusters
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      Inspect emergent interdisciplinary research clusters across open laboratory calls or group your ranked matches by theme.
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Matchmaker display mode"
                    className="inline-flex self-start rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1 sm:self-center"
                  >
                    <button
                      type="button"
                      aria-pressed={viewMode === "ranked"}
                      onClick={() => setViewMode("ranked")}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        viewMode === "ranked"
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      Ranked list
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === "clustered"}
                      onClick={() => setViewMode("clustered")}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        viewMode === "clustered"
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      Group by cluster
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {clusters.map((cluster) => {
                    const isSelected = activeClusterId === cluster.clusterId;
                    return (
                      <div
                        key={cluster.clusterId}
                        className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                          isSelected
                            ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper-raised))]"
                            : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--rule-strong)]"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              Cluster #{cluster.clusterId + 1}
                            </span>
                            <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--ink-soft)] tabular-nums">
                              {cluster.memberCount} records
                            </span>
                          </div>
                          <div className="mt-1.5 text-sm font-semibold leading-snug text-[var(--ink)]">
                            {cluster.label.replace(/\u2014/g, " - ")}
                          </div>
                          {cluster.topKeywords.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1">
                              {cluster.topKeywords.slice(0, 4).map((kw) => (
                                <span
                                  key={kw}
                                  className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 text-[10.5px] text-[var(--ink-soft)]"
                                >
                                  {kw}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="mt-3.5 border-t border-[var(--rule)] pt-2.5 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isSelected) {
                                setActiveClusterId(null);
                                setTopicQuery("");
                              } else {
                                setActiveClusterId(cluster.clusterId);
                                setTopicQuery(cluster.sampleQuery);
                              }
                            }}
                            className="text-xs font-semibold text-[var(--oxford)] hover:underline"
                          >
                            {isSelected ? "Clear cluster focus" : "Focus matches"}
                          </button>
                          {cluster.exemplars[0] && (
                            <a
                              href={cluster.exemplars[0].route}
                              className="inline-flex items-center gap-0.5 font-mono text-[11px] text-[var(--ink-faint)] hover:text-[var(--oxford)]"
                              title={cluster.exemplars[0].title}
                            >
                              <span>Exemplar</span>
                              <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </BezelCard>
            )}

            {loading ? (
              <div className="space-y-4">
                {[0, 1, 2].map((i) => (
                  <BezelCard key={i} innerClassName="p-6">
                    <div className="flex items-start gap-5 motion-safe:animate-pulse">
                      <div className="h-16 w-16 shrink-0 rounded-full bg-[var(--paper-deep)]" />
                      <div className="flex-1 space-y-3">
                        <div className="h-4 w-28 rounded-full bg-[var(--paper-deep)]" />
                        <div className="h-6 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
                        <div className="h-4 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
                      </div>
                    </div>
                  </BezelCard>
                ))}
              </div>
            ) : error ? (
              <CleanEmptyState
                title="Could not load project matches"
                description={error}
                action={
                  <div className="flex flex-wrap justify-center gap-3">
                    <PillButton variant="ghost" onClick={load}>
                      Retry
                    </PillButton>
                    <PillLink href="#/research" variant="primary">
                      Browse all research
                    </PillLink>
                  </div>
                }
              />
            ) : rankedEntries.length === 0 ? (
              <CleanEmptyState
                title={topicQuery.trim() ? "No open projects matched that topic" : "No matches found yet"}
                description={
                  topicQuery.trim()
                    ? "Try a broader keyword or clear your topic filter to see profile-ranked research calls."
                    : "Enter a research topic above or update your academic profile to score open laboratory calls."
                }
                action={
                  topicQuery.trim() ? (
                    <PillButton variant="ghost" onClick={() => setTopicQuery("")}>
                      Clear topic filter
                    </PillButton>
                  ) : (
                    <PillLink href="#/settings?s=profile" variant="primary">
                      Update profile
                    </PillLink>
                  )
                }
              />
            ) : viewMode === "clustered" && clusters.length > 0 ? (
              <div className="space-y-8">
                {clusters.map((cluster) => {
                  const groupEntries = rankedEntries.filter(
                    (e) => findClosestCluster(e.project, clusters)?.clusterId === cluster.clusterId
                  );
                  if (groupEntries.length === 0) return null;
                  return (
                    <div key={cluster.clusterId} className="space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--rule)] pb-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                            Cluster #{cluster.clusterId + 1}
                          </span>
                          <h2 className="serif text-lg font-medium text-[var(--ink)] sm:text-xl">
                            {cluster.label.replace(/\u2014/g, " - ")}
                          </h2>
                        </div>
                        <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                          {groupEntries.length} {groupEntries.length === 1 ? "project" : "projects"}
                        </span>
                      </div>
                      <ul className="space-y-4">
                        {groupEntries.map((entry) => {
                          const r = entry.project;
                          const saved = savedItems.isSaved("RESEARCH_PROJECT", r.id);
                          return (
                            <MatchRow
                              key={r.id}
                              entry={entry}
                              clusterLabel={cluster.label.replace(/\u2014/g, " - ")}
                              isLearner={isLearner}
                              saved={saved}
                              onDraft={() => setDraftFor(entry)}
                              onToggleSave={() => {
                                const wasSaved = savedItems.isSaved("RESEARCH_PROJECT", r.id);
                                void savedItems.toggle("RESEARCH_PROJECT", r.id, {
                                  title: r.title,
                                  subtitle: formatAffiliationLine([r.institution, r.lab]),
                                  deadline: r.deadline,
                                  route: `#/research/${r.id}`,
                                });
                                toast(
                                  wasSaved
                                    ? "Removed project from shortlist"
                                    : "Saved project to your shortlist",
                                  wasSaved ? "info" : "ok"
                                );
                              }}
                            />
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            ) : (
              <motion.ul
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: FLUID_EASE }}
                className="space-y-5"
              >
                {rankedEntries.map((entry) => {
                  const r = entry.project;
                  const saved = savedItems.isSaved("RESEARCH_PROJECT", r.id);
                  const matchedCluster = findClosestCluster(r, clusters);
                  return (
                    <MatchRow
                      key={r.id}
                      entry={entry}
                      clusterLabel={
                        matchedCluster ? matchedCluster.label.replace(/\u2014/g, " - ") : null
                      }
                      isLearner={isLearner}
                      saved={saved}
                      onDraft={() => setDraftFor(entry)}
                      onToggleSave={() => {
                        const wasSaved = savedItems.isSaved("RESEARCH_PROJECT", r.id);
                        void savedItems.toggle("RESEARCH_PROJECT", r.id, {
                          title: r.title,
                          subtitle: formatAffiliationLine([r.institution, r.lab]),
                          deadline: r.deadline,
                          route: `#/research/${r.id}`,
                        });
                        toast(
                          wasSaved
                            ? "Removed project from shortlist"
                            : "Saved project to your shortlist",
                          wasSaved ? "info" : "ok"
                        );
                      }}
                    />
                  );
                })}
              </motion.ul>
            )}
          </>
        )}
      </section>

      {draftFor && (
        <JoinModal
          entry={draftFor}
          isLearner={isLearner}
          senderName={session.name}
          onClose={() => setDraftFor(null)}
          onSent={(label) => {
            toast(label, "ok");
            setDraftFor(null);
          }}
        />
      )}
    </main>
  );
}

function MatchRow({
  entry,
  clusterLabel,
  isLearner,
  saved,
  onDraft,
  onToggleSave,
}: {
  entry: MatchmakerEntry;
  clusterLabel?: string | null;
  isLearner: boolean;
  saved: boolean;
  onDraft: () => void;
  onToggleSave: () => void;
}) {
  const { ref, inView } = useInView<HTMLLIElement>(0.2);
  const [open, setOpen] = useState(false);

  const r = entry.project;
  const score = entry.score;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dash = inView ? circumference * (Math.min(100, Math.max(0, score)) / 100) : 0;

  const tags = Array.from(
    new Set(
      `${r.requiredSkills ?? ""},${r.tags ?? ""}`
        .split(/[,;]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    )
  ).slice(0, 5);

  const aff = formatAffiliationLine([
    r.lab,
    r.institution,
    r.pi ?? r.createdBy?.fullName,
  ]);

  return (
    <li ref={ref}>
      <BezelCard interactive innerClassName="p-6">
        <div className="grid items-start gap-6 md:grid-cols-[72px_minmax(0,1fr)_auto]">
          {/* Score ring */}
          <div className="flex items-center gap-3 md:block">
            <svg width="68" height="68" viewBox="0 0 68 68" aria-label={`Match score ${score} percent`}>
              <circle cx="34" cy="34" r={radius} fill="none" stroke="var(--rule-strong)" strokeWidth="4" />
              <circle
                cx="34"
                cy="34"
                r={radius}
                fill="none"
                stroke={score >= 75 ? "var(--moss)" : "var(--oxford)"}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${dash} ${circumference}`}
                transform="rotate(-90 34 34)"
                style={{ transition: "stroke-dasharray 0.9s cubic-bezier(0.32,0.72,0,1)" }}
              />
              <text
                x="34"
                y="38"
                textAnchor="middle"
                fontSize="14"
                fontWeight="700"
                fontFamily="var(--font-mono)"
                fill="var(--ink)"
              >
                {score}%
              </text>
            </svg>
          </div>

          {/* Project summary */}
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                RX-{String(r.id).padStart(4, "0")}
              </span>
              <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] px-2.5 py-0.5 text-xs font-semibold text-[var(--oxford)]">
                {r.status ? r.status.charAt(0) + r.status.slice(1).toLowerCase() : "Open"}
              </span>
              {clusterLabel && (
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                  Theme: {clusterLabel}
                </span>
              )}
              {r.deadline && (
                <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                  Deadline {fmtDate(r.deadline)}
                  {r.openings != null ? ` · ${r.openings} opening${r.openings !== 1 ? "s" : ""}` : ""}
                </span>
              )}
            </div>

            <h3 className="!text-xl font-semibold leading-snug text-[var(--ink)]">
              <a
                href={`#/research/${r.id}`}
                className="inline-flex items-baseline gap-1.5 transition-colors hover:text-[var(--oxford)]"
              >
                <span>{r.title}</span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} aria-hidden="true" />
              </a>
            </h3>

            {aff && <p className="!text-xs text-[var(--ink-soft)]">{aff}</p>}

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] transition-opacity hover:underline"
              >
                <span>{open ? "Hide match rationale" : "Why this matches"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    open ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {open && (
                <blockquote className="mt-3 rounded-2xl border-l-2 border-[var(--oxford)] bg-[var(--paper)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-soft)]">
                  {entry.rationale}
                </blockquote>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2.5 md:flex-col md:items-stretch">
            <PillButton variant="accent" onClick={onDraft} withIcon={false} className="!px-4 !py-2.5 !text-xs">
              {isLearner ? "Draft join request" : "Draft outreach"}
            </PillButton>
            <PillButton
              variant="ghost"
              onClick={onToggleSave}
              withIcon={false}
              className="!px-4 !py-2.5 !text-xs"
            >
              <span className="inline-flex items-center gap-1.5">
                {saved ? (
                  <Check className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{saved ? "Saved" : "Save"}</span>
              </span>
            </PillButton>
          </div>
        </div>
      </BezelCard>
    </li>
  );
}

function JoinModal({
  entry,
  isLearner,
  senderName,
  onClose,
  onSent,
}: {
  entry: MatchmakerEntry;
  isLearner: boolean;
  senderName: string;
  onClose: () => void;
  onSent: (toastMessage: string) => void;
}) {
  const r = entry.project;
  const piName = (r.pi ?? r.createdBy?.fullName)?.trim() || "Principal Investigator";

  const defaultLetter = `Dear ${piName},\n\nI am writing regarding your laboratory's open research call on "${r.title}". My recent work aligns closely with the methods and objectives outlined for this project, and I would welcome the opportunity to contribute to your group.\n\nWould you have twenty minutes for an introductory discussion at your convenience?\n\nKind regards,\n${senderName || "Scholar"}`;

  const [letter, setLetter] = useState(defaultLetter);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSend = async () => {
    if (!letter.trim()) {
      setError("Please write a brief note before submitting.");
      return;
    }
    setSending(true);
    setError("");
    try {
      if (isLearner) {
        await researchJoin(r.id, { message: letter.trim() });
        onSent("Collaboration join request submitted.");
      } else if (r.createdBy?.id) {
        await messagesCreate({
          recipientId: r.createdBy.id,
          subject: `Research collaboration enquiry: ${r.title}`,
          body: letter.trim(),
        });
        onSent(`Direct outreach sent to ${piName}.`);
      } else {
        window.location.hash = `#/messages/new?subject=${encodeURIComponent(
          `Research collaboration enquiry: ${r.title}`
        )}`;
        onClose();
      }
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 409 || e.message?.toLowerCase().includes("already")) {
          setError("You have already submitted a join request for this project.");
        } else {
          setError(e.message);
        }
      } else {
        setError("Failed to send collaboration outreach.");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-modal-title"
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-3 sm:p-6 backdrop-blur-sm"
      style={{ background: "var(--scrim)" }}
      onClick={onClose}
    >
      <div className="w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
        <BezelCard innerClassName="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="join-modal-title" className="!text-xl font-semibold text-[var(--ink)]">
                {isLearner ? "Draft join request" : "Draft research outreach"}
              </h2>
              <p className="mt-1 !text-xs text-[var(--ink-soft)]">
                To {piName} · Subject: Enquiry about {r.title}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5">
            <label htmlFor="join-letter" className="block text-xs font-semibold text-[var(--ink-soft)]">
              Message
            </label>
            <textarea
              id="join-letter"
              rows={9}
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
              className="mt-2 w-full rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper)] p-4 text-sm leading-relaxed text-[var(--ink)] outline-none transition-[border-color,box-shadow] focus:border-[var(--oxford)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-[color-mix(in_srgb,var(--oxblood)_8%,transparent)] px-3.5 py-2.5 text-xs font-medium text-[var(--oxblood)]"
            >
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <PillButton variant="ghost" onClick={onClose}>
              Discard
            </PillButton>
            <PillButton variant="accent" withIcon={false} disabled={sending} onClick={handleSend}>
              {sending
                ? "Sending..."
                : isLearner
                ? "Send join request"
                : "Send outreach message"}
            </PillButton>
          </div>
        </BezelCard>
      </div>
    </div>
  );
}
