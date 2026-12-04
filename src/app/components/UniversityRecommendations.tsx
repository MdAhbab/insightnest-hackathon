import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Bookmark } from "lucide-react";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  type RecommendedProfessorDto,
  type RecommendedResearchDto,
  type RecommendedSubjectDto,
  universityRecommendations,
  type UniversityRecommendationsDto,
} from "../api/discoveryApi";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "./DesignPrimitives";
import { ScrollableTabRow } from "./AcademicPrimitives";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";

type RecommendationTab = "subjects" | "research" | "professors";

function humanizeReason(raw: string | null | undefined, personalized: boolean): string {
  if (!raw) {
    return personalized
      ? "Matches your research interests."
      : "Highlighted for this university.";
  }
  const cleaned = raw
    .replace(/[\u2013\u2014]/g, " - ")
    .replace(/\s{2,}/g, " ")
    .trim();

  return cleaned || (personalized ? "Based on your interests." : "Featured at this university.");
}

export function UniversityRecommendations({
  universityId,
  universityName,
}: {
  universityId: number;
  universityName: string;
}) {
  const { session } = useSession();
  const [data, setData] = useState<UniversityRecommendationsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<RecommendationTab>("subjects");

  const load = useCallback(async () => {
    if (!universityId || Number.isNaN(universityId)) return;
    setLoading(true);
    setError("");
    try {
      const res = await universityRecommendations(universityId);
      setData(res);
      if (res.subjects.length === 0) {
        if (res.research.length > 0) setActiveTab("research");
        else if (res.professors.length > 0) setActiveTab("professors");
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load recommendations right now.");
    } finally {
      setLoading(false);
    }
  }, [universityId]);

  useEffect(() => {
    void load();
  }, [load, session.signedIn]);

  const subjects = data?.subjects ?? [];
  const research = data?.research ?? [];
  const professors = data?.professors ?? [];
  const personalized = Boolean(data?.personalized);

  const tabs: { id: RecommendationTab; label: string; count: number }[] = [
    { id: "subjects", label: "Subjects", count: subjects.length },
    { id: "research", label: "Ongoing research", count: research.length },
    { id: "professors", label: "Professors", count: professors.length },
  ];

  const subtitle = loading
    ? "Finding matching subjects, ongoing research, and professors..."
    : personalized
    ? "Tailored to your academic dossier, saved items, and research interests."
    : session.signedIn
    ? `Showing top strengths at ${universityName}. Complete your dossier or save items to personalize these picks.`
    : `Showing top strengths at ${universityName}. Sign in to receive picks tailored to your interests.`;

  return (
    <section
      data-university-id={universityId}
      aria-label={`Recommendations for ${universityName}`}
    >
      <BezelCard innerClassName="p-6 sm:p-7">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--rule)] pb-5">
          <div className="min-w-0 flex-1">
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                personalized
                  ? "bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
                  : "bg-[var(--paper-deep)] text-[var(--ink-soft)]"
              }`}
            >
              {personalized ? "Recommended for you" : "Top highlights"}
            </span>

            <h2 className="serif mt-3 text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl">
              {personalized ? `Picked for you at ${universityName}` : `Highlights at ${universityName}`}
            </h2>
            <p className="mt-1.5 max-w-[58ch] text-sm leading-relaxed text-[var(--ink-soft)]">
              {subtitle}
            </p>
          </div>

          {!session.signedIn && (
            <PillLink
              href={`#/login?next=${encodeURIComponent(`/universities/${universityId}`)}`}
              variant="ghost"
              className="shrink-0"
            >
              Sign in to personalize
            </PillLink>
          )}
        </div>

        {/* Clean 3-tab segmented pill switcher inside ScrollableTabRow */}
        <div className="mt-5">
          <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1 inline-block">
            <ScrollableTabRow ariaLabel="Recommendation categories">
              {tabs.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-300 sm:text-sm ${
                      selected
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                      {loading ? "..." : tab.count}
                    </span>
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>
        </div>

        {/* Content */}
        <div className="mt-6">
          {loading ? (
            <div
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
              role="status"
              aria-label="Loading recommendations"
            >
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-[18px] border border-[var(--rule)] bg-[var(--paper)] p-5 motion-safe:animate-pulse"
                >
                  <div className="h-5 w-3/4 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="mt-3 h-4 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="mt-4 h-10 w-full rounded-lg bg-[var(--paper-deep)]" />
                </div>
              ))}
            </div>
          ) : error ? (
            <CleanEmptyState
              title="Could not load recommendations"
              description={error}
              action={
                <PillButton onClick={load} variant="ghost">
                  Try again
                </PillButton>
              }
            />
          ) : activeTab === "subjects" ? (
            subjects.length === 0 ? (
              <CleanEmptyState
                title="No subjects listed yet"
                description={`No active programmes are listed for ${universityName} right now.`}
                action={
                  <PillLink href="#/programs" variant="ghost">
                    Browse all programmes
                  </PillLink>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {subjects.map((item) => (
                  <SubjectCard
                    key={item.programId}
                    item={item}
                    universityName={universityName}
                    personalized={personalized}
                  />
                ))}
              </div>
            )
          ) : activeTab === "research" ? (
            research.length === 0 ? (
              <CleanEmptyState
                title="No ongoing research listed yet"
                description="Explore the wider research directory to discover open lab positions."
                action={
                  <PillLink href="#/research" variant="ghost">
                    Browse open research
                  </PillLink>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {research.map((item) => (
                  <ResearchCard
                    key={item.projectId}
                    item={item}
                    universityName={universityName}
                    personalized={personalized}
                  />
                ))}
              </div>
            )
          ) : professors.length === 0 ? (
            <CleanEmptyState
              title="No professors matched yet"
              description="Browse the faculty directory to find mentors and reading prerequisites."
              action={
                <PillLink href="#/faculty" variant="ghost">
                  Browse faculty
                </PillLink>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {professors.map((item) => (
                <ProfessorCard key={item.userId} item={item} personalized={personalized} />
              ))}
            </div>
          )}
        </div>
      </BezelCard>
    </section>
  );
}

function MatchPill({ score }: { score: number }) {
  const high = score >= 75;
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
        high
          ? "bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
          : "bg-[var(--paper-deep)] text-[var(--ink-soft)]"
      }`}
    >
      {score}% fit
    </span>
  );
}

function KeywordPills({ keywords }: { keywords: string[] }) {
  if (!keywords || keywords.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {keywords.slice(0, 3).map((kw) => (
        <span
          key={kw}
          className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs text-[var(--ink-soft)]"
        >
          {kw}
        </span>
      ))}
    </div>
  );
}

function SubjectCard({
  item,
  universityName,
  personalized,
}: {
  item: RecommendedSubjectDto;
  universityName: string;
  personalized: boolean;
}) {
  const { isSaved, toggle } = useSavedItems();
  const saved = isSaved("PROGRAM", item.programId);
  const details = [item.department, item.type].filter(Boolean).join(" · ");

  return (
    <article className="h-full">
      <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-2.5">
          <a
            href={`#/programs/${item.programId}`}
            className="serif text-base font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
          >
            {item.name}
          </a>
          <div className="flex shrink-0 items-center gap-1.5">
            <MatchPill score={item.matchScore} />
            <button
              type="button"
              onClick={() =>
                toggle("PROGRAM", item.programId, {
                  title: item.name,
                  subtitle: `${universityName} · ${item.type}`,
                  deadline: item.deadline ?? undefined,
                  route: `#/programs/${item.programId}`,
                })
              }
              aria-pressed={saved}
              aria-label={saved ? `Remove ${item.name} from saved items` : `Save ${item.name}`}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                saved
                  ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] text-[var(--oxford)]"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
              }`}
            >
              <Bookmark
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                fill={saved ? "currentColor" : "none"}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {details && <div className="mt-1 text-xs font-medium text-[var(--ink-faint)]">{details}</div>}

        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-soft)]">
          {humanizeReason(item.reason, personalized)}
        </p>

        <KeywordPills keywords={item.matchedKeywords} />

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-3 text-xs">
            <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
              {item.deadline
                ? `Due ${fmtDate(item.deadline)}`
                : item.duration ?? item.tuition ?? "Rolling admissions"}
            </span>
            <a
              href={`#/programs/${item.programId}`}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
            >
              <span>View programme</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.65} aria-hidden="true" />
            </a>
          </div>
        </div>
      </BezelCard>
    </article>
  );
}

function ResearchCard({
  item,
  universityName,
  personalized,
}: {
  item: RecommendedResearchDto;
  universityName: string;
  personalized: boolean;
}) {
  const { isSaved, toggle } = useSavedItems();
  const saved = isSaved("RESEARCH_PROJECT", item.projectId);
  const details = [item.lab, item.field].filter(Boolean).join(" · ") || "Active research";

  return (
    <article className="h-full">
      <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-2.5">
          <a
            href={`#/research/${item.projectId}`}
            className="serif text-base font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
          >
            {item.title}
          </a>
          <div className="flex shrink-0 items-center gap-1.5">
            <MatchPill score={item.matchScore} />
            <button
              type="button"
              onClick={() =>
                toggle("RESEARCH_PROJECT", item.projectId, {
                  title: item.title,
                  subtitle: [item.lab, universityName].filter(Boolean).join(" · "),
                  deadline: item.deadline ?? undefined,
                  route: `#/research/${item.projectId}`,
                })
              }
              aria-pressed={saved}
              aria-label={saved ? `Remove ${item.title} from saved items` : `Save ${item.title}`}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                saved
                  ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] text-[var(--oxford)]"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
              }`}
            >
              <Bookmark
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                fill={saved ? "currentColor" : "none"}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div className="mt-1 text-xs font-medium text-[var(--ink-faint)]">{details}</div>

        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-soft)]">
          {humanizeReason(item.reason, personalized)}
        </p>

        <KeywordPills keywords={item.matchedKeywords} />

        <div className="mt-auto pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3 text-xs">
            <span className="text-[var(--ink-soft)]">
              {item.piName && item.piUserId ? (
                <a
                  href={`#/faculty/${item.piUserId}`}
                  className="font-medium underline-offset-2 hover:text-[var(--oxford)] hover:underline"
                >
                  {item.piName}
                </a>
              ) : (
                item.piName ?? (item.openings != null ? `${item.openings} openings` : "Open lab")
              )}
            </span>
            <a
              href={`#/research/${item.projectId}`}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
            >
              <span>View project</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.65} aria-hidden="true" />
            </a>
          </div>
        </div>
      </BezelCard>
    </article>
  );
}

function ProfessorCard({
  item,
  personalized,
}: {
  item: RecommendedProfessorDto;
  personalized: boolean;
}) {
  const details =
    [item.department, item.labName].filter(Boolean).join(" · ") || item.expertise || "Faculty mentor";
  return (
    <article className="h-full">
      <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <a
            href={`#/faculty/${item.userId}`}
            className="serif text-base font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
          >
            {item.fullName}
          </a>
          <MatchPill score={item.matchScore} />
        </div>

        <div className="mt-1 text-xs font-medium text-[var(--ink-faint)]">{details}</div>

        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-soft)]">
          {humanizeReason(item.reason, personalized)}
        </p>

        <KeywordPills keywords={item.matchedKeywords} />

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-3 text-xs">
            <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
              {item.activeProjectCount} active {item.activeProjectCount === 1 ? "project" : "projects"}
            </span>
            <a
              href={`#/faculty/${item.userId}`}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
            >
              <span>View dossier</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.65} aria-hidden="true" />
            </a>
          </div>
        </div>
      </BezelCard>
    </article>
  );
}
