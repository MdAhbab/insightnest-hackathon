import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileText,
  GraduationCap,
  Link2,
  X,
} from "lucide-react";
import { useRouter } from "../router";
import { DetailShell, DataList, H2, Para } from "../components/DetailShell";
import {
  AcademicMetaStrip,
  CitationBlock,
  formatAcademicGreeting,
  formatAffiliationLine,
} from "../components/AcademicPrimitives";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  mlGetSimilarEntities,
  type SimilarEntityItemDto,
} from "../api/mlApi";
import { useSession } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import {
  learnerProfileGet,
  researchGet,
  researchJoin,
  type ResearchProjectDto,
} from "../api/endpoints";
import {
  facultyInterviewsMe,
  type InterviewSessionDto,
} from "../api/facultyApi";

function safeDate(iso?: string | null): string {
  return iso ? fmtDate(iso) : "Rolling";
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
      <BezelCard>
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="my-4 h-4 rounded-full motion-safe:animate-pulse"
            style={{ background: "var(--rule-strong)", width: `${80 - i * 10}%`, opacity: 0.55 }}
          />
        ))}
      </BezelCard>
    </main>
  );
}

export default function ResearchDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const savedItems = useSavedItems();
  const id = Number(params.id);

  const [r, setR] = useState<ResearchProjectDto | null>(null);
  const [similarProjects, setSimilarProjects] = useState<SimilarEntityItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  // 2-Step Dark-Mode-Safe Collaboration Request Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStep, setModalStep] = useState<1 | 2 | 3>(1);
  const [skillsInput, setSkillsInput] = useState("");
  const [statementInput, setStatementInput] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [availabilityWindow, setAvailabilityWindow] = useState("Immediate / Next term");
  const [completedInterviews, setCompletedInterviews] = useState<InterviewSessionDto[]>([]);
  const [attachScorecard, setAttachScorecard] = useState(true);
  const [applyPending, setApplyPending] = useState(false);
  const [applyError, setApplyError] = useState("");

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid project ID." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, sims] = await Promise.all([
        researchGet(id),
        mlGetSimilarEntities("RESEARCH", id, 4).catch(() => [] as SimilarEntityItemDto[]),
      ]);
      setR(data);
      setSimilarProjects(sims ?? []);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Failed to load research project." });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // Prefill skills/links from learner profile and load any completed mock interviews for this PI
  useEffect(() => {
    if (!session.signedIn || !r) return;
    let cancelled = false;

    if (session.user?.roles?.includes("LEARNER")) {
      learnerProfileGet()
        .then((lp) => {
          if (cancelled) return;
          if (lp.socialLinks && !portfolioUrl) {
            setPortfolioUrl(lp.socialLinks);
          }
          if (lp.projects && !skillsInput && r.requiredSkills) {
            setSkillsInput(r.requiredSkills);
          }
        })
        .catch(() => {});
    }

    if (r.createdBy?.id) {
      facultyInterviewsMe(r.createdBy.id)
        .then((sessions) => {
          if (!cancelled) {
            setCompletedInterviews(sessions.filter((s) => s.status === "COMPLETED"));
          }
        })
        .catch(() => {
          if (!cancelled) setCompletedInterviews([]);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [session.signedIn, session.user?.roles, r?.id, r?.createdBy?.id]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const bestInterview = useMemo(() => {
    if (completedInterviews.length === 0) return null;
    return completedInterviews.reduce((best, cur) =>
      (cur.overallScore ?? 0) >= (best.overallScore ?? 0) ? cur : best
    );
  }, [completedInterviews]);

  if (loading) return <Skeleton />;

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <CleanEmptyState
          title={error.status === 404 ? "Project not found" : "Could not load research project"}
          description={
            error.status === 404
              ? "The research listing you requested could not be found."
              : error.message
          }
          action={
            error.status === 404 ? (
              <PillLink href="#/research" variant="primary">
                Back to research
              </PillLink>
            ) : (
              <PillButton variant="ghost" onClick={loadDetail}>
                Retry
              </PillButton>
            )
          }
        />
      </main>
    );
  }

  if (!r) return null;

  const refCode = `RX-${String(r.id).padStart(4, "0")}`;
  const isSaved = savedItems.isSaved("RESEARCH_PROJECT", r.id);
  const tags = r.tags
    ? r.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];
  const skillList = r.requiredSkills
    ? r.requiredSkills
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const piName = r.pi ?? r.createdBy?.fullName ?? "Principal Investigator";
  const piShortGreeting = formatAcademicGreeting(piName);
  const piHref = r.createdBy?.roles?.includes("FACULTY")
    ? `#/faculty/${r.createdBy.id}`
    : r.createdBy?.id
    ? `#/profile/${r.createdBy.id}`
    : undefined;

  const isLearner = Boolean(session.signedIn && session.user?.roles?.includes("LEARNER"));
  const isOpen = (r.status ?? "OPEN") === "OPEN";

  const handleToggleSave = () => {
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
  };

  const openCollaborationModal = () => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/research/${r.id}`;
      return;
    }
    setApplyError("");
    setModalStep(1);
    if (!skillsInput && r.requiredSkills) {
      setSkillsInput(r.requiredSkills);
    }
    setModalOpen(true);
  };

  const handleCollaborationSubmit = async () => {
    if (!statementInput.trim()) {
      setApplyError("Please describe your research background and proposed contribution.");
      setModalStep(1);
      return;
    }
    setApplyPending(true);
    setApplyError("");
    try {
      const parts = [
        statementInput.trim(),
        `Availability: ${availabilityWindow}`,
        ...(portfolioUrl.trim() ? [`CV / Portfolio / Repository URL: ${portfolioUrl.trim()}`] : []),
      ];

      await researchJoin(r.id, {
        message: parts.join("\n\n"),
        skills: skillsInput.trim() || undefined,
        ...(attachScorecard && bestInterview?.id
          ? { interviewSessionId: bestInterview.id }
          : {}),
      });
      setModalStep(3);
      toast("Collaboration request sent to the principal investigator.", "ok");
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 409 || e.message.toLowerCase().includes("already")) {
          setApplyError("You have already submitted a collaboration request for this project.");
        } else {
          setApplyError(e.message);
        }
      } else {
        setApplyError("Failed to submit collaboration request.");
      }
    } finally {
      setApplyPending(false);
    }
  };

  return (
    <>
      <DetailShell
        back={{ href: "#/research", label: "Research projects" }}
        kicker={formatAffiliationLine(["Laboratory Call", r.field, r.institution])}
        title={r.title}
        meta={`${refCode} · ${r.status ?? "OPEN"} · ${
          r.openings != null
            ? `${r.openings} ${r.openings === 1 ? "opening" : "openings"}`
            : "Open intake"
        }`}
        lede={
          <>
            Research collaboration call hosted by{" "}
            <strong className="font-semibold text-[var(--ink)]">
              {r.lab ?? "the laboratory"}
            </strong>
            {r.institution ? ` at ${r.institution}` : ""}, supervised by{" "}
            <strong className="font-semibold text-[var(--ink)]">{piName}</strong>.
          </>
        }
        hero={
          <div className="space-y-4">
            {/* Documentary Laboratory Photography Banner */}
            <figure className="relative aspect-[21/9] max-h-[280px] w-full overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
              <img
                src={resolveDisciplineEditorialImage(
                  r.field || r.title,
                  r.id,
                  r.imageUrl
                )}
                alt={`${r.title} at ${r.institution ?? r.lab ?? "the host laboratory"}`}
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = fallbackLabImageBySeed(r.id);
                }}
                className="h-full w-full object-cover"
              />
              <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/72 via-black/26 to-transparent px-4 py-2.5 font-mono text-[11px] text-white/92 tabular-nums">
                <span className="truncate">
                  {refCode} · {formatAffiliationLine([r.lab, r.institution]) || "University Research Laboratory"}
                </span>
                <span className="shrink-0 text-white/85">
                  {r.field ?? "Open collaboration"}
                </span>
              </figcaption>
            </figure>

            {/* Above-the-fold Academic Provenance Strip */}
            <AcademicMetaStrip
              items={[
                { label: "Reference", value: refCode, mono: true },
                ...(r.institution ? [{ label: "Institution", value: r.institution }] : []),
                ...(r.lab ? [{ label: "Laboratory", value: r.lab }] : []),
                { label: "Supervisor", value: piName, href: piHref },
                {
                  label: "Openings",
                  value: r.openings != null ? String(r.openings) : "Open",
                  mono: true,
                },
                { label: "Deadline", value: safeDate(r.deadline), mono: true },
              ]}
            />

            {/* Above-the-fold Primary Collaboration Action Strip */}
            <BezelCard innerClassName="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--ink-soft)]">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold"
                  style={
                    isOpen
                      ? {
                          background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                          color: "var(--moss)",
                        }
                      : {
                          background: "var(--paper-deep)",
                          color: "var(--ink-soft)",
                        }
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                  {isOpen ? "Accepting collaborator applications" : `Status: ${r.status}`}
                </span>
                {r.createdBy?.id && (
                  <a
                    href={`#/faculty/${r.createdBy.id}`}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Read supervisor works &amp; practice interview
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <PillButton
                  variant="ghost"
                  withIcon={false}
                  onClick={handleToggleSave}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {isSaved ? (
                      <Check className="h-4 w-4 text-[var(--moss)]" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{isSaved ? "Saved" : "Save"}</span>
                  </span>
                </PillButton>

                {!session.signedIn ? (
                  <PillLink href={`#/login?next=/research/${r.id}`} variant="accent">
                    Sign in to apply
                  </PillLink>
                ) : isLearner ? (
                  <PillButton
                    variant="accent"
                    disabled={!isOpen}
                    onClick={openCollaborationModal}
                  >
                    {isOpen ? "Apply to collaborate" : "Position closed"}
                  </PillButton>
                ) : (
                  <PillLink
                    href={
                      r.createdBy?.id
                        ? `#/messages/new?recipientId=${r.createdBy.id}&subject=${encodeURIComponent(
                            `Collaboration enquiry (${refCode}): ${r.title}`
                          )}`
                        : "#/messages/new"
                    }
                    variant="accent"
                  >
                    Message {piShortGreeting}
                  </PillLink>
                )}
              </div>
            </BezelCard>
          </div>
        }
        body={
          <>
            <BezelCard>
              <H2 index="01">Research scope &amp; objectives</H2>
              <div className="mt-4">
                <Para>
                  {r.description
                    ? r.description
                    : `${r.title}. Hosted at ${formatAffiliationLine([
                        r.lab,
                        r.institution,
                      ]) || "the research laboratory"} under ${piName}. Prospective collaborators contribute directly to experimental implementation, reproducible evaluation, and co-authored manuscripts.`}
                </Para>
              </div>
            </BezelCard>

            {(skillList.length > 0 || tags.length > 0) && (
              <BezelCard>
                <H2 index="02">Methodological stack &amp; domains</H2>
                {skillList.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <div className="text-xs font-semibold text-[var(--ink-faint)]">
                      Required technical &amp; analytical skills
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {skillList.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-deep)] px-3 py-1 text-xs font-semibold text-[var(--ink)]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {tags.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <div className="text-xs font-semibold text-[var(--ink-faint)]">
                      Research keywords
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-[var(--paper-deep)] px-3 py-1 text-xs font-medium text-[var(--ink-soft)]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </BezelCard>
            )}

            {/* Preparation & Citation Card (replaces fabricated Selection Process boilerplate) */}
            <BezelCard className="space-y-6">
              <div>
                <H2 index="03">Scholarly preparation &amp; citation</H2>
                <div className="mt-4">
                  <Para>
                    Before submitting a collaboration request, inspect {piName}&apos;s uploaded lab guides and foundational papers on their Faculty Hub. Completing a mock interview generates a verified readiness scorecard you can attach directly to your collaboration request.
                  </Para>
                </div>
                {r.createdBy?.id && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    <PillLink href={`#/faculty/${r.createdBy.id}`} variant="primary">
                      Open {piShortGreeting}&apos;s Faculty Hub
                    </PillLink>
                    <PillLink
                      href={`#/faculty/${r.createdBy.id}?tab=interview`}
                      variant="ghost"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Award className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                        Practice AI interview
                      </span>
                    </PillLink>
                  </div>
                )}
              </div>

              <div className="pt-2">
                <CitationBlock
                  title={r.title}
                  authors={[piName]}
                  year={r.createdAt ? new Date(r.createdAt).getFullYear() : new Date().getFullYear()}
                  venue={formatAffiliationLine([r.lab, r.institution]) || "InsightNest Research Registry"}
                  refCode={refCode}
                />
              </div>
            </BezelCard>

            {/* Cosine k-NN Similar Open Labs & Projects */}
            {similarProjects.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <H2>Similar open labs &amp; projects (Cosine k-NN)</H2>
                  <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                    Methodological &amp; topic vector match
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {similarProjects.map((sim) => (
                    <BezelCard
                      key={`${sim.entityType}-${sim.entityId}`}
                      interactive
                      innerClassName="flex h-full flex-col justify-between gap-3 p-5"
                    >
                      <div className="flex items-start gap-3.5">
                        <a
                          href={sim.route || `#/research/${sim.entityId}`}
                          className="h-14 w-20 shrink-0 overflow-hidden rounded-[10px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                          aria-hidden="true"
                          tabIndex={-1}
                        >
                          <img
                            src={resolveDisciplineEditorialImage(
                              sim.subtitle || sim.title,
                              sim.entityId
                            )}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = fallbackLabImageBySeed(sim.entityId);
                            }}
                            className="h-full w-full object-cover"
                          />
                        </a>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              RX-{String(sim.entityId).padStart(4, "0")}
                            </span>
                            <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              {Math.round(sim.matchPercent)}% match
                            </span>
                          </div>
                          <a
                            href={sim.route || `#/research/${sim.entityId}`}
                            className="serif mt-1.5 block text-lg font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                          >
                            {sim.title.replace(/\u2014/g, " - ")}
                          </a>
                          {sim.subtitle && (
                            <p className="mt-1 text-xs text-[var(--ink-soft)]">
                              {sim.subtitle.replace(/\u2014/g, " - ")}
                            </p>
                          )}
                        </div>
                      </div>
                      {sim.sharedConcepts && sim.sharedConcepts.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 border-t border-[var(--rule)] pt-3">
                          {sim.sharedConcepts.slice(0, 4).map((concept) => (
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
          </>
        }
        rail={
          <>
            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--oxford)]">
                Project record
              </div>
              <div className="mt-2">
                <DataList
                  rows={[
                    { k: "Reference", v: <span className="font-mono tabular-nums">{refCode}</span> },
                    { k: "Lab", v: r.lab ?? "Not listed" },
                    { k: "Institution", v: r.institution ?? "Not listed" },
                    {
                      k: "Supervisor",
                      v: piHref ? (
                        <a
                          href={piHref}
                          className="font-semibold text-[var(--oxford)] hover:underline"
                        >
                          {piName}
                        </a>
                      ) : (
                        piName
                      ),
                    },
                    { k: "Field", v: r.field ?? "Not listed" },
                    {
                      k: "Openings",
                      v: (
                        <span className="font-mono tabular-nums font-semibold">
                          {r.openings != null ? r.openings : "Open"}
                        </span>
                      ),
                    },
                    { k: "Status", v: r.status ?? "OPEN" },
                    {
                      k: "Deadline",
                      v: (
                        <span className="font-mono font-semibold text-[var(--oxford)] tabular-nums">
                          {safeDate(r.deadline)}
                        </span>
                      ),
                    },
                  ]}
                />
              </div>
            </BezelCard>

            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--oxford)]">
                Actions
              </div>
              <div className="mt-4 space-y-3">
                {!session.signedIn && (
                  <PillLink
                    href={`#/login?next=/research/${r.id}`}
                    variant="accent"
                    className="w-full justify-center"
                  >
                    Sign in to apply
                  </PillLink>
                )}

                {isLearner && (
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={openCollaborationModal}
                    disabled={!isOpen || applyPending}
                    className="w-full justify-center"
                  >
                    {!isOpen
                      ? "Position closed"
                      : applyPending
                      ? "Submitting..."
                      : "Apply to collaborate"}
                  </PillButton>
                )}

                {session.signedIn && !isLearner && (
                  <div className="rounded-xl bg-[var(--paper-deep)] p-3 text-center text-xs text-[var(--ink-soft)]">
                    Signed in as {session.role}. Use direct messaging below to coordinate with {piShortGreeting}.
                  </div>
                )}

                <PillLink
                  href={
                    r.createdBy?.id
                      ? `#/messages/new?recipientId=${r.createdBy.id}&subject=${encodeURIComponent(
                          `Collaboration enquiry (${refCode}): ${r.title}`
                        )}`
                      : "#/messages/new"
                  }
                  variant="primary"
                  className="w-full justify-center"
                >
                  Message {piShortGreeting}
                </PillLink>

                <PillButton
                  variant="ghost"
                  withIcon={false}
                  onClick={handleToggleSave}
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-2">
                    {isSaved ? (
                      <Check className="h-4 w-4 text-[var(--moss)]" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{isSaved ? "Saved to workspace" : "Save project"}</span>
                  </span>
                </PillButton>
              </div>
            </BezelCard>

            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--ink-faint)]">
                Connected hubs
              </div>
              <div className="mt-2 divide-y divide-[var(--rule)] text-sm font-medium">
                <a
                  href={r.createdBy?.id ? `#/faculty/${r.createdBy.id}` : "#/faculty"}
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    {r.createdBy?.id ? `${piShortGreeting} Faculty Hub` : "Faculty Directory"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
                <a
                  href="#/funding"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Coins className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    Research Funding
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
                <a
                  href="#/publishing"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    Publishing Studio
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              </div>
            </BezelCard>
          </>
        }
      />

      {/* Dark-Mode-Safe 2-Step Collaboration Request Modal (Zero Silent File-Dropping!) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-3 sm:p-6 backdrop-blur-sm"
          style={{ background: "var(--scrim)" }}
          onClick={() => setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="collab-modal-title"
            className="w-full max-w-xl max-h-[92dvh] overflow-y-auto bezel-outer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bezel-inner overflow-hidden">
              {/* Header */}
              <div className="flex items-start justify-between gap-4 border-b border-[var(--rule)] px-6 py-5">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                    {modalStep === 3
                      ? `${refCode} · Request submitted`
                      : `${refCode} · Step ${modalStep} of 2`}
                  </div>
                  <h2
                    id="collab-modal-title"
                    className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-[var(--ink)] truncate"
                  >
                    {r.title}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close collaboration modal"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* 2-Step Progress Strip */}
              {modalStep < 3 && (
                <div className="grid grid-cols-2 gap-2 px-6 pt-4">
                  {[
                    { n: 1, label: "1. Background & proposal" },
                    { n: 2, label: "2. Readiness & portfolio URL" },
                  ].map((s) => (
                    <div key={s.n} className="space-y-1.5">
                      <div
                        className="h-1.5 rounded-full transition-colors"
                        style={{
                          background: modalStep >= s.n ? "var(--oxford)" : "var(--paper-deep)",
                        }}
                      />
                      <div
                        className="text-xs font-medium"
                        style={{
                          color: modalStep === s.n ? "var(--oxford)" : "var(--ink-soft)",
                        }}
                      >
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Body */}
              <div className="p-6 space-y-5">
                {applyError && (
                  <div
                    role="alert"
                    className="rounded-xl px-4 py-3 text-xs font-medium"
                    style={{
                      background: "color-mix(in srgb, var(--oxblood) 10%, var(--paper))",
                      color: "var(--oxblood)",
                    }}
                  >
                    {applyError}
                  </div>
                )}

                {modalStep === 1 && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="collab-skills" className="block text-xs font-semibold text-[var(--ink)]">
                        Relevant methods &amp; technical stack
                      </label>
                      <input
                        id="collab-skills"
                        value={skillsInput}
                        onChange={(e) => setSkillsInput(e.target.value)}
                        placeholder="e.g. Python, PyTorch, time-series calibration, LaTeX"
                        className="w-full rounded-xl bg-[var(--paper)] px-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="collab-statement" className="block text-xs font-semibold text-[var(--ink)]">
                        Research background &amp; proposed contribution *
                      </label>
                      <textarea
                        id="collab-statement"
                        rows={6}
                        value={statementInput}
                        onChange={(e) => setStatementInput(e.target.value)}
                        placeholder={`Summarize your relevant prior work, why this problem interests you, and how you can contribute to ${piName}'s group...`}
                        className="w-full resize-y rounded-xl bg-[var(--paper)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="collab-window" className="block text-xs font-semibold text-[var(--ink)]">
                        Availability window
                      </label>
                      <select
                        id="collab-window"
                        value={availabilityWindow}
                        onChange={(e) => setAvailabilityWindow(e.target.value)}
                        className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-sm text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none"
                      >
                        <option value="Immediate / Next term">Immediate / Next term</option>
                        <option value="Spring 2027 (15-20 hrs/wk)">Spring 2027 (15-20 hrs/wk)</option>
                        <option value="Summer 2027 Full-time Fellowship">
                          Summer 2027 Full-time Fellowship
                        </option>
                        <option value="Fall 2027 Graduate Cohort">Fall 2027 Graduate Cohort</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2">
                      <PillButton variant="ghost" onClick={() => setModalOpen(false)}>
                        Cancel
                      </PillButton>
                      <PillButton
                        variant="accent"
                        onClick={() => {
                          if (!statementInput.trim()) {
                            setApplyError(
                              "Please enter your research background and proposed contribution."
                            );
                            return;
                          }
                          setApplyError("");
                          setModalStep(2);
                        }}
                      >
                        Continue
                      </PillButton>
                    </div>
                  </div>
                )}

                {modalStep === 2 && (
                  <div className="space-y-5">
                    {/* Portfolio / CV / Preprint URL (Honest, persisted in dossier, zero silent file drop) */}
                    <div className="space-y-1.5">
                      <label htmlFor="collab-portfolio" className="block text-xs font-semibold text-[var(--ink)]">
                        CV, Google Scholar, GitHub, or preprint URL (optional)
                      </label>
                      <div className="flex items-center gap-2.5 rounded-xl bg-[var(--paper)] px-3.5 py-2.5 ring-1 ring-[var(--rule-strong)] focus-within:ring-2 focus-within:ring-[var(--oxford)]">
                        <Link2 className="h-4 w-4 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                        <input
                          id="collab-portfolio"
                          type="url"
                          value={portfolioUrl}
                          onChange={(e) => setPortfolioUrl(e.target.value)}
                          placeholder="https://github.com/... or https://arxiv.org/abs/..."
                          className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none"
                        />
                      </div>
                      <p className="text-xs text-[var(--ink-faint)]">
                        Included directly in the collaboration record reviewed by {piName}.
                      </p>
                    </div>

                    {/* Optional Verified Readiness Scorecard Attachment */}
                    {bestInterview ? (
                      <label className="flex items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_7%,var(--paper-deep))] p-4 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={attachScorecard}
                          onChange={(e) => setAttachScorecard(e.target.checked)}
                          className="mt-1 h-4 w-4 rounded accent-[var(--oxford)]"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Award className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                            <span className="text-sm font-semibold text-[var(--ink)]">
                              Attach Verified Readiness Scorecard
                            </span>
                            <span className="rounded-full bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--oxford)] tabular-nums">
                              {bestInterview.overallScore ?? 0}/100
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                            Attaches session #{bestInterview.id} (reading-gate progress + AI mock interview rubric) to your collaboration dossier.
                          </p>
                        </div>
                      </label>
                    ) : r.createdBy?.id ? (
                      <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-xs font-semibold text-[var(--ink)]">
                            Optional: Stand out with a Readiness Scorecard
                          </div>
                          <p className="text-xs text-[var(--ink-soft)]">
                            Complete a 3-turn mock interview on {piShortGreeting}&apos;s Faculty Hub to attach verified scores.
                          </p>
                        </div>
                        <a
                          href={`#/faculty/${r.createdBy.id}?tab=interview`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline shrink-0"
                        >
                          Practice interview
                          <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        </a>
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-3 pt-2">
                      <PillButton variant="ghost" onClick={() => setModalStep(1)}>
                        Back
                      </PillButton>
                      <PillButton
                        variant="accent"
                        withIcon={false}
                        disabled={applyPending}
                        onClick={handleCollaborationSubmit}
                      >
                        {applyPending ? "Submitting request..." : "Submit collaboration request"}
                      </PillButton>
                    </div>
                  </div>
                )}

                {modalStep === 3 && (
                  <div className="py-4 text-center space-y-4">
                    <div
                      className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                      style={{
                        background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                        color: "var(--moss)",
                      }}
                    >
                      <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h3 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                      Collaboration request submitted
                    </h3>
                    <p className="mx-auto max-w-[44ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                      Your dossier for <strong className="text-[var(--ink)]">{r.title}</strong> has been sent to {piName}&apos;s review queue.
                    </p>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      <PillButton
                        variant="accent"
                        withIcon={false}
                        onClick={() => setModalOpen(false)}
                      >
                        Done
                      </PillButton>
                      {r.createdBy?.id && (
                        <PillLink href={`#/faculty/${r.createdBy.id}`} variant="ghost">
                          Open Faculty Hub
                        </PillLink>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
