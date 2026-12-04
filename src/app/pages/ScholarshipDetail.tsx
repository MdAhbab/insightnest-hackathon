import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileCheck2,
  Lock,
  SlidersHorizontal,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  type ScholarshipDto,
  type ScholarshipApplicationDto,
  scholarshipApply,
  scholarshipApplicationsMe,
  scholarshipsGet,
} from "../api/endpoints";
import {
  mlEvaluateAdmissionReadiness,
  mlGetSimilarEntities,
  type AdmissionReadinessDto,
  type SimilarEntityItemDto,
} from "../api/mlApi";
import { fmtDate, fmtMoney, statusLabel } from "../api/format";
import { ApplyFlow, hasSavedApplyDraft } from "../components/ApplyFlow";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { DetailShell, H2, Para } from "../components/DetailShell";
import { InstitutionTag } from "../components/AcademicPrimitives";
import {
  fallbackCampusImageBySeed,
  resolveDisciplineEditorialImage,
  sanitizeExternalHttpUrl,
} from "../components/EditorialMedia";
import { useSavedItems } from "../hooks/useSavedItems";
import { useToast } from "../components/Toast";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useRouter } from "../router";

function isExpiredDeadline(iso?: string | null): boolean {
  if (!iso) return false;
  const clean = iso.trim().replace(/\./g, "-").split("T")[0];
  const d = new Date(`${clean}T23:59:59Z`);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() < Date.now();
}

function daysRemaining(iso?: string | null): number | null {
  if (!iso) return null;
  const clean = iso.trim().replace(/\./g, "-").split("T")[0];
  const d = new Date(`${clean}T23:59:59Z`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
      <div
        className="grid grid-cols-12 gap-6 motion-safe:animate-pulse md:gap-10"
        role="status"
        aria-label="Loading scholarship"
      >
        <div className="col-span-12 space-y-5 md:col-span-8">
          <div className="h-4 w-32 rounded-full bg-[var(--paper-deep)]" />
          <div className="h-11 w-4/5 rounded-xl bg-[var(--paper-deep)]" />
          <div className="h-40 w-full rounded-3xl bg-[var(--paper-deep)]" />
          <div className="h-24 w-full rounded-2xl bg-[var(--paper-deep)]" />
        </div>
        <div className="col-span-12 md:col-span-4">
          <BezelCard innerClassName="space-y-4 p-6 sm:p-7">
            <div className="h-10 w-36 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-24 w-full rounded-xl bg-[var(--paper-deep)]" />
            <div className="h-11 w-full rounded-full bg-[var(--paper-deep)]" />
          </BezelCard>
        </div>
      </div>
    </main>
  );
}

function parseProcedureSteps(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const cleaned = raw.replace(/\u2014/g, " - ").trim();
  const byLines = cleaned
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parts =
    byLines.length > 1
      ? byLines
      : cleaned.includes(";")
      ? cleaned
          .split(/;\s+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : cleaned
          .split(/(?=(?:^|\s)(?:Step\s*\d+[:.)]|\(\d+\)|\d+[.)]\s+[A-Za-z"']))/i)
          .map((s) => s.trim())
          .filter(Boolean);

  return parts
    .map((step) => step.replace(/^(?:Step\s*\d+\s*[:.)-]?\s*|\(\d+\)\s*|\d+[.)]\s*)/i, "").trim())
    .filter(Boolean);
}

export default function ScholarshipDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const { isPro, subscription } = useSubscription();
  const { isSaved, toggle } = useSavedItems();
  const toast = useToast();
  const id = Number(params.id);

  const [s, setS] = useState<ScholarshipDto | null>(null);
  const [existingApp, setExistingApp] = useState<ScholarshipApplicationDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [apply, setApply] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [applyPending, setApplyPending] = useState(false);
  const [draftTick, setDraftTick] = useState(0);

  // Calibrated Logistic Regression Readiness + What-If Simulator + Cosine k-NN state
  const [readiness, setReadiness] = useState<AdmissionReadinessDto | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simCgpa, setSimCgpa] = useState<number>(3.8);
  const [simIelts, setSimIelts] = useState<number>(7.5);
  const [simExtraPubs, setSimExtraPubs] = useState<number>(1);
  const [simExtraProjects, setSimExtraProjects] = useState<number>(1);
  const [simPending, setSimPending] = useState(false);
  const [similarScholarships, setSimilarScholarships] = useState<SimilarEntityItemDto[]>([]);

  const simulatorUnlocked = Boolean(isPro || subscription.whatIfSimulatorUnlocked);

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid scholarship ID." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await scholarshipsGet(id);
      setS(data);
      const simPromise = mlGetSimilarEntities("SCHOLARSHIP", id, 4).catch(
        () => [] as SimilarEntityItemDto[]
      );
      if (session.signedIn && session.role === "Learner") {
        try {
          const [apps, sims] = await Promise.all([
            scholarshipApplicationsMe(),
            simPromise,
          ]);
          const found = apps.find(
            (a) => a.scholarship.id === id && a.status !== "WITHDRAWN"
          );
          setExistingApp(found ?? null);
          setSimilarScholarships(sims ?? []);
        } catch {
          setExistingApp(null);
          setSimilarScholarships(await simPromise);
        }
      } else {
        setExistingApp(null);
        setSimilarScholarships(await simPromise);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Failed to load scholarship." });
      }
    } finally {
      setLoading(false);
    }
  }, [id, session.signedIn, session.role]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const loadBaselineReadiness = useCallback(async () => {
    if (!id || Number.isNaN(id)) return;
    setReadinessLoading(true);
    try {
      const res = await mlEvaluateAdmissionReadiness({
        targetType: "SCHOLARSHIP",
        targetId: id,
      });
      setReadiness(res);
    } catch {
      setReadiness(null);
    } finally {
      setReadinessLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadBaselineReadiness();
  }, [loadBaselineReadiness, session.signedIn, session.user?.id]);

  useEffect(() => {
    if (!simulatorOpen || !simulatorUnlocked || !id || Number.isNaN(id)) return;
    const timer = window.setTimeout(async () => {
      setSimPending(true);
      try {
        const res = await mlEvaluateAdmissionReadiness({
          targetType: "SCHOLARSHIP",
          targetId: id,
          hypotheticalCgpa: simCgpa,
          hypotheticalIelts: simIelts,
          extraPublications: simExtraPubs,
          extraProjects: simExtraProjects,
        });
        setReadiness(res);
      } catch {
        // Keep last valid readiness result
      } finally {
        setSimPending(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    simulatorOpen,
    simulatorUnlocked,
    id,
    simCgpa,
    simIelts,
    simExtraPubs,
    simExtraProjects,
  ]);

  const refCode = `SC-${String(id || 0).padStart(4, "0")}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hasDraft = useMemo(() => hasSavedApplyDraft(refCode), [refCode, apply, draftTick]);

  const handleApplySubmit = async (answers: Record<string, string>) => {
    if (!s) return;
    setApplyPending(true);
    setApplyError("");
    try {
      const educationSummary = [
        answers.deg ? `Degree: ${answers.deg}` : "",
        answers.year ? `Award year: ${answers.year}` : "",
        answers.gpa ? `CGPA: ${answers.gpa}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      const statement = [
        `Applicant: ${answers.name ?? ""}, Nationality: ${answers.nat ?? ""}`,
        educationSummary,
        `Personal statement:\n${answers.stmt ?? ""}`,
        answers.proj ? `Proposed research / study plan:\n${answers.proj}` : "",
        answers.ref1 || answers.ref2
          ? `Academic referees: ${[answers.ref1, answers.ref2].filter(Boolean).join("; ")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const created = await scholarshipApply(s.id, {
        statement,
        educationSummary: educationSummary || undefined,
        supportingDocumentPath: answers.supportingDocumentPath,
      });
      setExistingApp(created);
      setDraftTick((n) => n + 1);
      toast("Scholarship application submitted", "ok");
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Submission failed.";
      setApplyError(msg);
      throw new Error(msg);
    } finally {
      setApplyPending(false);
    }
  };

  if (loading) return <Skeleton />;

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
        <a
          href="#/scholarships"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.65} aria-hidden="true" />
          <span>Back to scholarships</span>
        </a>
        <div className="mt-10">
          <CleanEmptyState
            title={error.status === 404 ? "Scholarship not found" : "Unable to load scholarship"}
            description={error.message}
            action={
              error.status === 404 ? (
                <PillLink href="#/scholarships" variant="accent">
                  Back to scholarships
                </PillLink>
              ) : (
                <PillButton onClick={loadDetail} withIcon={false}>
                  Retry
                </PillButton>
              )
            }
          />
        </div>
      </main>
    );
  }

  if (!s) return null;

  const saved = isSaved("SCHOLARSHIP", s.id);
  const expired = isExpiredDeadline(s.deadline);
  const daysLeft = daysRemaining(s.deadline);
  const deadlineText = s.deadline ? fmtDate(s.deadline).replace(/[\u2013\u2014]/g, "-") : "Rolling";
  const amountText = s.amount != null ? fmtMoney(s.amount, s.currency ?? "USD") : "Varies by candidate";
  const funderText = s.funder ?? "Awarding Trust";
  const regionText = s.region ?? "Worldwide";
  const levelText = s.level ?? "All levels";
  const parsedYear = s.deadline
    ? parseInt(s.deadline.split("-")[0] || s.deadline.split(".")[0] || "2026", 10)
    : 2026;
  const deadlineYear = Number.isNaN(parsedYear) ? 2026 : parsedYear;

  const handleToggleSave = () => {
    void toggle("SCHOLARSHIP", s.id, {
      title: s.title,
      subtitle: `${funderText} · ${regionText}`,
      deadline: s.deadline ?? undefined,
      route: `#/scholarships/${s.id}`,
    });
  };

  const handleSaveAndTrackDigest = async () => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/scholarships/${s.id}`;
      return;
    }
    if (!saved) {
      await toggle("SCHOLARSHIP", s.id, {
        title: s.title,
        subtitle: `${funderText} · ${regionText}`,
        deadline: s.deadline ?? undefined,
        route: `#/scholarships/${s.id}`,
      });
      toast("Saved award and added deadline to Sentinel Digest", "ok");
    }
    window.location.hash = "#/digest";
  };

  const eligibilityItems = [
    `Meet nationality or residency criteria${
      s.region && s.region.toLowerCase() !== "worldwide" ? ` (${s.region})` : " (open worldwide)"
    }.`,
    `Hold (or expect to hold) the prerequisite degree for ${levelText} admission prior to ${
      deadlineYear + 1
    } matriculation.`,
    "Meet the host institution's academic entry standards for the target cohort.",
    "Not hold a concurrent full-tuition award covering identical expenses during the same academic year.",
  ];

  const selectionStages = [
    {
      step: "Stage 01",
      title: "Written dossier",
      detail: "Initial review of academic transcripts, personal statement, and formal eligibility.",
    },
    {
      step: "Stage 02",
      title: "Specialist shortlist",
      detail: "Subject assessors evaluate research promise, academic trajectory, and clarity of plan.",
    },
    {
      step: "Stage 03",
      title: "Panel interview",
      detail: "Structured academic interview covering proposed study goals and public or scientific impact.",
    },
    {
      step: "Stage 04",
      title: "Award confirmation",
      detail: "Trust board confirms cohort stipends and issues formal award letters ahead of enrollment.",
    },
  ];

  const canApplyRole = !session.signedIn || session.role === "Learner";
  const heroPrimaryImg = resolveDisciplineEditorialImage(
    `${s.title} ${s.eligibility ?? ""} ${s.description ?? ""}`,
    s.id,
    s.imageUrl
  );
  const heroFallbackImg = fallbackCampusImageBySeed(s.id);

  return (
    <div className="pb-24 md:pb-0">
      <DetailShell
        back={{ href: "#/scholarships", label: "Scholarships" }}
        kicker={`Scholarship · ${refCode}`}
        title={s.title.replace(/\u2014/g, " - ")}
        meta={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs tabular-nums">
              {expired ? `Closed ${deadlineText}` : `Deadline ${deadlineText}`}
            </span>
            {hasDraft && !existingApp && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] px-2.5 py-0.5 font-sans text-[11px] font-semibold text-[var(--oxford)]">
                <FileCheck2 className="h-3 w-3" strokeWidth={1.75} />
                <span>Saved draft ready</span>
              </span>
            )}
          </span>
        }
        lede={
          <>
            An award of {amountText}, offered by {funderText.replace(/\u2014/g, " - ")} to {levelText} candidates{" "}
            {regionText.toLowerCase() === "worldwide" ? "worldwide" : `from ${regionText}`}.
          </>
        }
        hero={
          /* Documentary Fellowship Plate + Above-the-Fold Award Summary */
          <BezelCard innerClassName="surface-academic-aura p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
              <InstitutionTag
                name={funderText.replace(/\u2014/g, " - ")}
                subtitle={`Eligible region: ${regionText.replace(/\u2014/g, " - ")}`}
              />

              <div className="flex flex-wrap items-center gap-2">
                {existingApp ? (
                  <a
                    href="#/dashboard?tab=applications"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--moss)_13%,var(--paper-raised))] px-3.5 py-1.5 text-xs font-semibold text-[var(--moss)]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>Applied · {statusLabel(existingApp.status)}</span>
                  </a>
                ) : expired ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink-faint)]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Award cycle closed</span>
                  </span>
                ) : daysLeft != null ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-semibold tabular-nums ${
                      daysLeft <= 14
                        ? "bg-[color-mix(in_srgb,var(--oxblood)_12%,var(--paper-raised))] text-[var(--oxblood)]"
                        : "bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] text-[var(--oxford)]"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>{daysLeft} days left</span>
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
              <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:col-span-4 lg:aspect-auto lg:min-h-[152px]">
                <img
                  src={heroPrimaryImg}
                  alt={`${s.title} academic fellowship`}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (e.currentTarget.src !== heroFallbackImg) {
                      e.currentTarget.src = heroFallbackImg;
                    }
                  }}
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(6, 10, 18, 0.65) 0%, rgba(6, 10, 18, 0.18) 60%, transparent 100%)",
                  }}
                />
                <span className="absolute bottom-2.5 left-3 rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[#F8FAFC] backdrop-blur-xs">
                  {levelText} · {regionText}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:col-span-8">
                <div className="flex flex-col justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/90 p-4">
                  <div className="text-[11px] font-medium text-[var(--ink-faint)]">Award Value</div>
                  <div className="mt-1 font-mono text-lg font-bold text-[var(--oxford)] tabular-nums sm:text-xl">
                    {amountText}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/90 p-4">
                  <div className="text-[11px] font-medium text-[var(--ink-faint)]">Degree Level</div>
                  <div className="mt-1 text-sm font-semibold text-[var(--ink)] sm:text-base">
                    {levelText}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/90 p-4">
                  <div className="text-[11px] font-medium text-[var(--ink-faint)]">Eligible Region</div>
                  <div className="mt-1 text-sm font-semibold text-[var(--ink)] sm:text-base">
                    {regionText}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/90 p-4">
                  <div className="text-[11px] font-medium text-[var(--ink-faint)]">Closing Date</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[var(--ink)] tabular-nums sm:text-base">
                    {deadlineText}
                  </div>
                </div>
              </div>
            </div>
          </BezelCard>
        }
        body={
          <>
            {/* Calibrated Logistic Regression Scholarship Readiness + Pro What-If Simulator */}
            <BezelCard innerClassName="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                    Calibrated Logistic Regression Readiness
                  </div>
                  <h2 className="serif mt-1 text-lg font-medium text-[var(--ink)] sm:text-xl">
                    Scholarship competitiveness &amp; feature attributions
                  </h2>
                </div>

                {readiness && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-3 py-1 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                      {readiness.readinessBand.replace(/\u2014/g, " - ")}
                    </span>
                    <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--ink-soft)] tabular-nums">
                      Vector cosine {(readiness.vectorCosine * 100).toFixed(0)}%
                    </span>
                  </div>
                )}
              </div>

              {readinessLoading && !readiness ? (
                <div className="space-y-3 motion-safe:animate-pulse" aria-busy="true">
                  <div className="h-8 w-36 rounded-lg bg-[var(--paper-deep)]" />
                  <div className="h-3 w-full rounded-full bg-[var(--paper-deep)]" />
                </div>
              ) : readiness ? (
                <>
                  <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4 sm:grid-cols-3">
                    <div>
                      <div className="text-xs font-medium text-[var(--ink-faint)]">
                        Calibrated readiness probability
                      </div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-3xl font-bold text-[var(--ink)] tabular-nums">
                          {Math.round(readiness.probabilityPercent)}%
                        </span>
                        {readiness.whatIfApplied && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                              readiness.deltaPercent >= 0
                                ? "bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] text-[var(--moss)]"
                                : "bg-[color-mix(in_srgb,var(--oxblood)_12%,transparent)] text-[var(--oxblood)]"
                            }`}
                          >
                            {readiness.deltaPercent >= 0
                              ? `+${Math.round(readiness.deltaPercent)}%`
                              : `${Math.round(readiness.deltaPercent)}%`}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                        Baseline {Math.round(readiness.baselinePercent)}% · {readiness.modelLabel.replace(/\u2014/g, " - ")}
                      </div>
                    </div>

                    <div className="sm:col-span-2 flex flex-col justify-center space-y-2">
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--paper-deep)]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(4, readiness.probabilityPercent))}%`,
                            background:
                              readiness.probabilityPercent >= 70 ? "var(--moss)" : "var(--oxford)",
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-soft)]">
                        <span>Profile-to-award semantic alignment</span>
                        <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                          Cosine {readiness.vectorCosine.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {readiness.featureAttributions.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Logistic regression feature attributions
                      </div>
                      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {readiness.featureAttributions.map((attr, idx) => (
                          <li
                            key={`${attr.feature}-${idx}`}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[var(--ink)]">
                                {attr.feature.replace(/\u2014/g, " - ")}
                              </div>
                              <div className="truncate text-[11px] text-[var(--ink-soft)]">
                                {attr.valueSummary.replace(/\u2014/g, " - ")}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                                attr.positive
                                  ? "bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] text-[var(--moss)]"
                                  : "bg-[color-mix(in_srgb,var(--oxblood)_10%,transparent)] text-[var(--oxblood)]"
                              }`}
                            >
                              {attr.contributionPoints >= 0
                                ? `+${attr.contributionPoints.toFixed(1)}`
                                : attr.contributionPoints.toFixed(1)}{" "}
                              pts
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {readiness.actionableGaps.length > 0 && (
                    <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)]/60 p-3.5 space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Actionable preparation steps
                      </div>
                      <ul className="space-y-1">
                        {readiness.actionableGaps.map((gap, idx) => (
                          <li key={idx} className="text-xs leading-relaxed text-[var(--ink-soft)]">
                            · {gap.replace(/\u2014/g, " - ")}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                  Sign in with your scholarly profile to compute your calibrated L2 logistic regression readiness score and feature attributions for this scholarship.
                </p>
              )}

              {/* Subscriber Perk: Interactive What-If Readiness Simulator */}
              <div className="border-t border-[var(--rule)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={simulatorOpen}
                    onClick={() => setSimulatorOpen((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Interactive What-If Readiness Simulator</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        simulatorOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {!simulatorUnlocked && (
                    <a
                      href="#/pricing"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
                    >
                      <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Unlock Interactive What-If Simulator with Researcher Pro -&gt;</span>
                    </a>
                  )}
                </div>

                {simulatorOpen && (
                  <div className="mt-4 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/70 p-4">
                    {simulatorUnlocked ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--ink)]">
                            Adjust hypothetical milestones to test live scholarship lift
                          </span>
                          <div className="flex items-center gap-3">
                            {simPending && (
                              <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                                Recalculating...
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void loadBaselineReadiness()}
                              className="text-xs font-semibold text-[var(--oxford)] hover:underline"
                            >
                              Reset to baseline
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <label className="space-y-1.5 block">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[var(--ink-soft)]">
                                Hypothetical CGPA
                              </span>
                              <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                                {simCgpa.toFixed(2)} / 4.00
                              </span>
                            </div>
                            <input
                              type="range"
                              min={2.5}
                              max={4.0}
                              step={0.05}
                              value={simCgpa}
                              onChange={(e) => setSimCgpa(Number(e.target.value))}
                              className="w-full accent-[var(--oxford)]"
                            />
                          </label>

                          <label className="space-y-1.5 block">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[var(--ink-soft)]">
                                Hypothetical IELTS
                              </span>
                              <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                                {simIelts.toFixed(1)} / 9.0
                              </span>
                            </div>
                            <input
                              type="range"
                              min={5.5}
                              max={9.0}
                              step={0.5}
                              value={simIelts}
                              onChange={(e) => setSimIelts(Number(e.target.value))}
                              className="w-full accent-[var(--oxford)]"
                            />
                          </label>

                          <div className="flex items-center justify-between rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-2.5 text-xs">
                            <span className="font-medium text-[var(--ink-soft)]">
                              + Extra Publications
                            </span>
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSimExtraPubs((n) => Math.max(0, n - 1))}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] font-mono font-bold text-[var(--ink)]"
                                aria-label="Decrease extra publications"
                              >
                                -
                              </button>
                              <span className="w-6 text-center font-mono font-semibold text-[var(--ink)] tabular-nums">
                                +{simExtraPubs}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSimExtraPubs((n) => Math.min(10, n + 1))}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] font-mono font-bold text-[var(--ink)]"
                                aria-label="Increase extra publications"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-2.5 text-xs">
                            <span className="font-medium text-[var(--ink-soft)]">
                              + Extra Research Projects
                            </span>
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSimExtraProjects((n) => Math.max(0, n - 1))}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] font-mono font-bold text-[var(--ink)]"
                                aria-label="Decrease extra research projects"
                              >
                                -
                              </button>
                              <span className="w-6 text-center font-mono font-semibold text-[var(--ink)] tabular-nums">
                                +{simExtraProjects}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSimExtraProjects((n) => Math.min(10, n + 1))}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] font-mono font-bold text-[var(--ink)]"
                                aria-label="Increase extra research projects"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                          Your real baseline logistic regression score and feature attributions above are always free. Upgrade to simulate hypothetical CGPA, IELTS, publication, and project gains before applying.
                        </p>
                        <PillLink href="#/pricing" variant="accent" className="shrink-0 !text-xs">
                          Unlock Interactive What-If Simulator with Researcher Pro -&gt;
                        </PillLink>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </BezelCard>

            <section className="space-y-4">
              <H2>About the award</H2>
              {s.description ? (
                <Para>{s.description.replace(/\u2014/g, " - ")}</Para>
              ) : (
                <Para>
                  The {s.title.replace(/\u2014/g, " - ")} is awarded annually by {funderText.replace(/\u2014/g, " - ")}. It supports tuition, a living stipend, return travel, and research expenses. Recipients participate in the trust&apos;s scholarly seminar series throughout their tenure.
                </Para>
              )}
            </section>

            <section className="space-y-4">
              <H2>Eligibility criteria</H2>
              {s.eligibility && <Para>{s.eligibility.replace(/\u2014/g, " - ")}</Para>}
              <ul className="divide-y divide-[var(--rule)]">
                {eligibilityItems.map((item, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-3.5 py-3.5 text-sm leading-relaxed text-[var(--ink)]"
                  >
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                      {i + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-4">
              <H2>Selection stages</H2>
              <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {selectionStages.map((stage) => (
                  <li key={stage.step} className="h-full">
                    <BezelCard className="h-full" innerClassName="p-5 sm:p-6">
                      <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                        {stage.step}
                      </div>
                      <div className="mt-1.5 text-base font-bold tracking-tight text-[var(--ink)]">
                        {stage.title}
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-soft)]">
                        {stage.detail}
                      </p>
                    </BezelCard>
                  </li>
                ))}
              </ol>
            </section>

            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <H2>Official application procedure</H2>
                {sanitizeExternalHttpUrl(s.officialUrl) && (
                  <PillLink
                    href={sanitizeExternalHttpUrl(s.officialUrl)!}
                    variant="ghost"
                    external
                    className="!text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>Official scholarship portal</span>
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                  </PillLink>
                )}
              </div>

              {(() => {
                const steps = parseProcedureSteps(s.applicationProcedure);
                if (steps.length > 0) {
                  return (
                    <BezelCard innerClassName="p-5 sm:p-6">
                      <ol className="divide-y divide-[var(--rule)]">
                        {steps.map((stepText, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0 text-sm leading-relaxed text-[var(--ink)]"
                          >
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <span>{stepText}</span>
                          </li>
                        ))}
                      </ol>
                    </BezelCard>
                  );
                }
                return (
                  <Para>
                    Submit a single online application before {deadlineText}. The selection committee requests supplementary materials if you advance to interview, and academic reference letters may follow up to two weeks after the written submission round.
                  </Para>
                );
              })()}
            </section>

            {/* Cosine k-NN Similar Scholarships */}
            {similarScholarships.length > 0 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <H2>Similar scholarships (Cosine k-NN)</H2>
                  <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                    Semantic eligibility &amp; award similarity
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {similarScholarships.map((sim) => (
                    <BezelCard
                      key={`${sim.entityType}-${sim.entityId}`}
                      interactive
                      innerClassName="flex h-full flex-col justify-between gap-3 p-5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--ink-faint)]">
                            Scholarship Award
                          </span>
                          <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                            {Math.round(sim.matchPercent)}% match
                          </span>
                        </div>
                        <a
                          href={sim.route || `#/scholarships/${sim.entityId}`}
                          className="serif mt-2 block text-lg font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                        >
                          {sim.title.replace(/\u2014/g, " - ")}
                        </a>
                        {sim.subtitle && (
                          <p className="mt-1 text-xs text-[var(--ink-soft)]">
                            {sim.subtitle.replace(/\u2014/g, " - ")}
                          </p>
                        )}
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
              </section>
            )}
          </>
        }
        rail={
          <BezelCard innerClassName="p-6 sm:p-7">
            <div>
              <div className="text-xs font-semibold text-[var(--oxford)]">Annual award value</div>
              <div className="mt-1.5 font-mono text-3xl font-bold tracking-tight text-[var(--ink)] tabular-nums sm:text-4xl">
                {amountText}
              </div>
              <div className="mt-1 text-xs text-[var(--ink-soft)]">
                Tuition &amp; stipend support
              </div>
            </div>

            <dl className="mt-6 divide-y divide-[var(--rule)] text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="whitespace-nowrap text-[var(--ink-soft)]">Reference</dt>
                <dd className="font-mono font-semibold whitespace-nowrap text-[var(--ink)] tabular-nums">
                  {refCode}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="whitespace-nowrap text-[var(--ink-soft)]">Funder</dt>
                <dd className="truncate text-right font-semibold text-[var(--ink)]">
                  {funderText}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="whitespace-nowrap text-[var(--ink-soft)]">Region</dt>
                <dd className="font-semibold whitespace-nowrap text-[var(--ink)]">{regionText}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="whitespace-nowrap text-[var(--ink-soft)]">Level</dt>
                <dd className="font-semibold whitespace-nowrap text-[var(--ink)]">{levelText}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="whitespace-nowrap text-[var(--ink-soft)]">Deadline</dt>
                <dd className="font-mono font-semibold whitespace-nowrap text-[var(--oxford)] tabular-nums">
                  {deadlineText}
                </dd>
              </div>
            </dl>

            <div className="mt-6 space-y-2.5 border-t border-[var(--rule)] pt-5">
              {existingApp ? (
                <PillLink
                  href="#/dashboard?tab=applications"
                  variant="primary"
                  className="w-full justify-between"
                >
                  Applied ({statusLabel(existingApp.status)})
                </PillLink>
              ) : expired ? (
                <PillButton
                  variant="ghost"
                  disabled
                  withIcon={false}
                  className="w-full justify-center"
                >
                  Applications closed ({deadlineText})
                </PillButton>
              ) : !session.signedIn ? (
                <PillLink
                  href={`#/login?next=/scholarships/${s.id}`}
                  variant="accent"
                  className="w-full justify-between"
                >
                  Sign in to apply
                </PillLink>
              ) : !canApplyRole ? (
                <p className="rounded-xl bg-[var(--paper-deep)] p-3 text-xs text-[var(--ink-soft)]">
                  Scholarship applications are submitted from Learner accounts.
                </p>
              ) : (
                <PillButton
                  variant="accent"
                  disabled={applyPending}
                  onClick={() => {
                    setApplyError("");
                    setApply(true);
                  }}
                  className="w-full justify-between"
                >
                  {applyPending
                    ? "Submitting..."
                    : hasDraft
                    ? "Resume saved draft"
                    : "Begin application"}
                </PillButton>
              )}

              <PillButton
                variant="ghost"
                withIcon={false}
                onClick={handleToggleSave}
                className="w-full justify-center"
              >
                <span className="inline-flex items-center gap-2">
                  {saved ? (
                    <>
                      <Check className="h-4 w-4 text-[var(--oxford)]" strokeWidth={2} />
                      <span>Saved to shortlist</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                      <span>Save scholarship</span>
                    </>
                  )}
                </span>
              </PillButton>

              <button
                type="button"
                onClick={() => void handleSaveAndTrackDigest()}
                className="flex w-full items-center justify-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] py-2.5 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              >
                <CalendarClock className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                <span>{saved ? "Open in Sentinel Digest" : "Save & track in Digest"}</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </BezelCard>
        }
      />

      {/* Sticky 390px Mobile Apply Bar */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-[var(--rule-strong)] bg-[var(--paper-raised)]/95 px-4 pt-3 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className="min-w-0">
          <div className="truncate font-mono text-sm font-bold text-[var(--ink)] tabular-nums">
            {amountText}
          </div>
          <div className="truncate font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
            {expired ? "Award closed" : `Due ${deadlineText}`}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSave}
            aria-pressed={saved}
            aria-label={saved ? "Remove from saved" : "Save scholarship"}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-full border ${
              saved
                ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] text-[var(--oxford)]"
                : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink)]"
            }`}
          >
            <Bookmark className="h-4 w-4" fill={saved ? "currentColor" : "none"} />
          </button>

          {existingApp ? (
            <PillLink href="#/dashboard?tab=applications" variant="primary" className="!text-xs">
              View application
            </PillLink>
          ) : expired ? (
            <PillButton variant="ghost" disabled withIcon={false} className="!text-xs">
              Closed
            </PillButton>
          ) : !session.signedIn ? (
            <PillLink
              href={`#/login?next=/scholarships/${s.id}`}
              variant="accent"
              className="!text-xs"
            >
              Sign in to apply
            </PillLink>
          ) : canApplyRole ? (
            <PillButton
              variant="accent"
              withIcon={false}
              onClick={() => {
                setApplyError("");
                setApply(true);
              }}
              className="!px-4 !py-2.5 !text-xs"
            >
              {hasDraft ? "Resume draft" : "Apply now"}
            </PillButton>
          ) : null}
        </div>
      </div>

      {apply && (
        <ApplyFlow
          title={s.title}
          refCode={refCode}
          targetType="SCHOLARSHIP"
          targetId={s.id}
          onClose={() => {
            setApply(false);
            setApplyError("");
            setDraftTick((n) => n + 1);
          }}
          submitError={applyError}
          onSubmit={handleApplySubmit}
          steps={[
            {
              title: "Particulars",
              fields: [
                { key: "name", label: "Full name", required: true },
                { key: "email", label: "Email address", required: true },
                { key: "nat", label: "Nationality", required: true },
              ],
            },
            {
              title: "Academic eligibility",
              fields: [
                { key: "deg", label: "Most recent or current degree", required: true },
                { key: "gpa", label: "CGPA / classification", required: true },
                { key: "year", label: "Graduation / expected year", required: true },
              ],
            },
            {
              title: "Written round",
              fields: [
                {
                  key: "stmt",
                  label: "Personal statement (500-1,000 words)",
                  type: "long",
                  required: true,
                },
                {
                  key: "proj",
                  label: "Proposed study or research plan",
                  type: "long",
                },
              ],
            },
            {
              title: "References & dossier",
              fields: [
                { key: "ref1", label: "Academic referee 1 (name & institution)" },
                { key: "ref2", label: "Academic referee 2 (name & institution)" },
                { key: "cv", label: "Curriculum vitae / transcript", type: "file" },
              ],
            },
            {
              title: "Declaration & submit",
              fields: [
                {
                  key: "agree",
                  label: "I confirm the details above are accurate",
                  type: "select",
                  options: ["Yes", "No"],
                  required: true,
                },
              ],
            },
          ]}
        />
      )}
    </div>
  );
}
