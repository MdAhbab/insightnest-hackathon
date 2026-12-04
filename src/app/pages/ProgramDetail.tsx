import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  FileCheck2,
  FileText,
  GraduationCap,
  Lock,
  SlidersHorizontal,
} from "lucide-react";
import { useRouter } from "../router";
import { DetailShell, DataList, H2, Para } from "../components/DetailShell";
import {
  ApplyFlow,
  hasSavedApplyDraft,
  type ApplyFlowStep,
} from "../components/ApplyFlow";
import { InstitutionTag } from "../components/AcademicPrimitives";
import {
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
  sanitizeExternalHttpUrl,
} from "../components/EditorialMedia";
import { ApiError } from "../api/client";
import { fmtDate, statusLabel } from "../api/format";
import {
  mlEvaluateAdmissionReadiness,
  mlGetSimilarEntities,
  type AdmissionReadinessDto,
  type SimilarEntityItemDto,
} from "../api/mlApi";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useSavedItems } from "../hooks/useSavedItems";
import { useToast } from "../components/Toast";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  programsGet,
  programApply,
  programApplicationsMe,
  learnerProfileGet,
  type ProgramDto,
  type ProgramApplicationDto,
  type LearnerProfileDto,
} from "../api/endpoints";

const DEPARTMENT_ACRONYMS = new Set([
  "CSE",
  "EEE",
  "CS",
  "AI",
  "ML",
  "NLP",
  "ECE",
  "BBA",
  "MBA",
  "LLM",
  "STEM",
  "HCI",
  "IT",
  "ME",
  "CE",
  "IPE",
  "ARCH",
]);

function safeDate(iso?: string | null): string {
  return iso ? fmtDate(iso).replace(/[\u2013\u2014]/g, "-") : "Rolling";
}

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

/** Formats duration into proper English adjective ("4 years" -> "four-year", "18 months" -> "18-month") */
function formatDurationAdjective(raw?: string | null): { article: "A" | "An"; phrase: string } {
  const cleaned = (raw ?? "").trim();
  if (!cleaned) return { article: "A", phrase: "full-time" };

  const numYears = cleaned.match(/^(\d+)\s*(?:years?|yrs?)$/i);
  if (numYears) {
    const n = Number(numYears[1]);
    const wordMap: Record<number, string> = {
      1: "one-year",
      2: "two-year",
      3: "three-year",
      4: "four-year",
      5: "five-year",
      6: "six-year",
    };
    const phrase = wordMap[n] ?? `${n}-year`;
    const article = n === 8 || n === 11 || n === 18 ? "An" : "A";
    return { article, phrase };
  }

  const numMonths = cleaned.match(/^(\d+)\s*(?:months?|mos?)$/i);
  if (numMonths) {
    const n = Number(numMonths[1]);
    const article = n === 8 || n === 11 || n === 18 ? "An" : "A";
    return { article, phrase: `${n}-month` };
  }

  const lower = cleaned.toLowerCase().replace(/\s+/g, "-");
  const article = /^[aeiou]|^8|^11|^18/i.test(lower) ? "An" : "A";
  return { article, phrase: lower };
}

/** Preserves acronyms ("cse" -> "CSE") and clean Title Case for department names */
function formatDepartmentPhrase(raw?: string | null): string {
  const cleaned = (raw ?? "").trim();
  if (!cleaned) return "advanced academic studies";
  const upper = cleaned.toUpperCase();
  if (DEPARTMENT_ACRONYMS.has(upper)) return upper;

  return cleaned
    .split(/\s+/)
    .map((word) => {
      const bare = word.replace(/[^A-Za-z]/g, "").toUpperCase();
      if (DEPARTMENT_ACRONYMS.has(bare)) {
        return word.replace(/[A-Za-z]+/, bare);
      }
      if (/^(of|and|in|for|the|&)$/i.test(word)) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

type DegreeTrack = "undergrad" | "masters" | "phd";

function detectDegreeTrack(type?: string | null, name?: string | null): DegreeTrack {
  const hay = `${type ?? ""} ${name ?? ""}`.toLowerCase();
  if (hay.includes("phd") || hay.includes("dphil") || hay.includes("doctor")) {
    return "phd";
  }
  if (
    hay.includes("undergrad") ||
    hay.includes("bachelor") ||
    hay.includes("bsc") ||
    hay.includes("b.sc") ||
    hay.includes("ba ") ||
    hay.includes("bba")
  ) {
    return "undergrad";
  }
  return "masters";
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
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

export default function ProgramDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const { isPro, subscription } = useSubscription();
  const { isSaved, toggle } = useSavedItems();
  const toast = useToast();
  const id = Number(params.id);

  const [p, setP] = useState<ProgramDto | null>(null);
  const [existingApp, setExistingApp] = useState<ProgramApplicationDto | null>(null);
  const [learnerProfile, setLearnerProfile] = useState<LearnerProfileDto | null>(null);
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
  const [simCgpa, setSimCgpa] = useState<number>(3.75);
  const [simIelts, setSimIelts] = useState<number>(7.5);
  const [simExtraPubs, setSimExtraPubs] = useState<number>(1);
  const [simExtraProjects, setSimExtraProjects] = useState<number>(1);
  const [simPending, setSimPending] = useState(false);
  const [similarPrograms, setSimilarPrograms] = useState<SimilarEntityItemDto[]>([]);

  const simulatorUnlocked = Boolean(isPro || subscription.whatIfSimulatorUnlocked);

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid programme ID." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await programsGet(id);
      setP(data);
      const simPromise = mlGetSimilarEntities("PROGRAM", id, 4).catch(
        () => [] as SimilarEntityItemDto[]
      );
      if (session.signedIn && session.role === "Learner") {
        const [appsRes, profRes, simRes] = await Promise.allSettled([
          programApplicationsMe(),
          learnerProfileGet(),
          simPromise,
        ]);
        if (appsRes.status === "fulfilled") {
          const found = appsRes.value.find(
            (a) => a.program.id === id && a.status !== "WITHDRAWN"
          );
          setExistingApp(found ?? null);
        }
        if (profRes.status === "fulfilled") {
          setLearnerProfile(profRes.value);
          const parsedCgpa = parseFloat(profRes.value?.cgpa ?? "");
          if (!Number.isNaN(parsedCgpa) && parsedCgpa >= 2.0 && parsedCgpa <= 4.0) {
            setSimCgpa(Math.min(4.0, Number((parsedCgpa + 0.15).toFixed(2))));
          }
          const parsedIelts = parseFloat(profRes.value?.ieltsScore ?? "");
          if (!Number.isNaN(parsedIelts) && parsedIelts >= 5.0 && parsedIelts <= 9.0) {
            setSimIelts(Math.min(9.0, Number((parsedIelts + 0.5).toFixed(1))));
          }
        }
        if (simRes.status === "fulfilled") {
          setSimilarPrograms(simRes.value ?? []);
        }
      } else {
        setExistingApp(null);
        setSimilarPrograms(await simPromise);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Failed to load programme." });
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
        targetType: "PROGRAM",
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
          targetType: "PROGRAM",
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

  const refCode = `AP-${String(id || 0).padStart(3, "0")}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hasDraft = useMemo(() => hasSavedApplyDraft(refCode), [refCode, apply, draftTick]);

  const handleApplySubmit = async (answers: Record<string, string>) => {
    if (!p) return;
    setApplyPending(true);
    setApplyError("");
    try {
      const educationSummary = [
        answers.degree ? `Prior qualification: ${answers.degree}` : "",
        answers.inst ? `Institution: ${answers.inst}` : "",
        answers.gpa ? `GPA / Mark: ${answers.gpa}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      const sections = [
        `Applicant: ${answers.name ?? ""}${answers.email ? ` (${answers.email})` : ""}${
          answers.nat ? ` · Nationality: ${answers.nat}` : ""
        }`,
        educationSummary,
        answers.title || answers.abstract || answers.sup
          ? [
              answers.title ? `Proposed topic: ${answers.title}` : "",
              answers.sup ? `Preferred supervisor / group: ${answers.sup}` : "",
              answers.abstract ? `Summary: ${answers.abstract}` : "",
            ]
              .filter(Boolean)
              .join("\n")
          : "",
        answers.statement ? `Statement of purpose:\n${answers.statement}` : "",
      ].filter(Boolean);

      const created = await programApply(p.id, {
        statement: sections.join("\n\n"),
        educationSummary: educationSummary || sections[0],
        supportingDocumentPath: answers.supportingDocumentPath,
      });
      setExistingApp(created);
      setDraftTick((n) => n + 1);
      toast("Application submitted to admissions queue", "ok");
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
        <CleanEmptyState
          title={error.status === 404 ? "Programme not found" : "Could not load programme"}
          description={
            error.status === 404
              ? "The degree programme you requested could not be found in the catalogue."
              : error.message
          }
          action={
            error.status === 404 ? (
              <PillLink href="#/programs" variant="primary">
                Back to programmes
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

  if (!p) return null;

  const saved = isSaved("PROGRAM", p.id);
  const expired = isExpiredDeadline(p.applicationDeadline);
  const daysLeft = daysRemaining(p.applicationDeadline);
  const track = detectDegreeTrack(p.type, p.name);
  const { article, phrase: durationAdj } = formatDurationAdjective(p.duration);
  const deptFormatted = formatDepartmentPhrase(p.department);
  const locationText = [p.university?.city, p.university?.country].filter(Boolean).join(", ");

  const curriculumItems =
    track === "undergrad"
      ? [
          {
            t: "Foundational core",
            d: "Core mathematics, theory, and introductory laboratory modules across Years 1 and 2.",
          },
          {
            t: "Design & laboratory studios",
            d: "Hands-on experimental coursework, instrumentation, and collaborative team projects.",
          },
          {
            t: "Technical electives",
            d: "Upper-division specialization tracks selected with your departmental academic advisor.",
          },
          {
            t: "Final-year capstone",
            d: "Supervised senior design project or undergraduate honours thesis in the final year.",
          },
        ]
      : track === "phd"
      ? [
          {
            t: "Doctoral seminars",
            d: "Advanced methodological seminars and literature reviews with your research group.",
          },
          {
            t: "Qualifying candidacy",
            d: "Written research proposal defense and comprehensive candidacy assessment.",
          },
          {
            t: "Original investigation",
            d: "Multi-year experimental, computational, or theoretical research toward peer-reviewed publication.",
          },
          {
            t: "Dissertation & viva",
            d: "Submission of an original doctoral thesis followed by an oral examination before committee.",
          },
        ]
      : [
          {
            t: "Graduate core seminars",
            d: "Advanced disciplinary foundations and analytical methods completed in Term 1.",
          },
          {
            t: "Research methodology",
            d: "Quantitative, computational, or empirical design modules tailored to your concentration.",
          },
          {
            t: "Specialist electives",
            d: "Graduate electives including cross-listed seminars across affiliated faculties.",
          },
          {
            t: "Master's dissertation",
            d: "Supervised research thesis or applied capstone project examined at the end of the degree.",
          },
        ];

  const entryRequirements =
    track === "undergrad"
      ? [
          "Strong higher secondary / high school qualification (HSC, A-Levels, IB Diploma, or equivalent) in relevant subjects.",
          "Official academic transcripts and school leaving examination records.",
          "Concise personal statement outlining your academic interests and motivation for studying " +
            deptFormatted +
            ".",
          "Proof of English-language proficiency where required by institutional regulations.",
        ]
      : track === "phd"
      ? [
          "An honours bachelor's or master's degree in " +
            deptFormatted +
            " or a closely allied quantitative discipline.",
          "A focused research proposal (1,500 to 2,500 words) aligned with a prospective faculty supervisor.",
          "Two academic letters of reference from faculty familiar with your research capability.",
          "Curriculum vitae, transcripts, and proof of language proficiency where applicable.",
        ]
      : [
          "A recognised undergraduate honours degree in " +
            deptFormatted +
            " or an equivalent related field.",
          "Academic transcripts demonstrating strong preparation in core foundational subjects.",
          "Statement of purpose (600 to 1,000 words) detailing your academic goals and intended concentration.",
          "Two academic or professional references plus English proficiency documentation if applicable.",
        ];

  const applySteps: ApplyFlowStep[] =
    track === "undergrad"
      ? [
          {
            title: "Identification",
            fields: [
              { key: "name", label: "Full name", required: true },
              { key: "email", label: "Email address", type: "short", required: true },
              { key: "nat", label: "Nationality", required: true },
            ],
          },
          {
            title: "Secondary & prior education",
            fields: [
              {
                key: "degree",
                label: "Qualification (HSC / A-Levels / IB / Diploma)",
                required: true,
              },
              { key: "inst", label: "School / college name", required: true },
              { key: "gpa", label: "GPA / exam grades", required: true },
            ],
          },
          {
            title: "Supporting documents",
            fields: [
              { key: "transcript", label: "Academic transcripts", type: "file" },
              { key: "cv", label: "Resume or activity record (optional)", type: "file" },
            ],
          },
          {
            title: "Personal statement & declaration",
            fields: [
              {
                key: "statement",
                label: "Personal statement",
                type: "long",
                required: true,
                placeholder:
                  "Share why you want to study this undergraduate programme and any relevant projects or competitions...",
              },
              {
                key: "agree",
                label: "I confirm the details above are accurate",
                type: "select",
                options: ["Yes", "No"],
                required: true,
              },
            ],
          },
        ]
      : track === "phd"
      ? [
          {
            title: "Identification",
            fields: [
              { key: "name", label: "Full name", required: true },
              { key: "email", label: "Email address", type: "short", required: true },
              { key: "nat", label: "Nationality", required: true },
            ],
          },
          {
            title: "Prior degrees",
            fields: [
              { key: "degree", label: "Most recent degree (BSc / MSc)", required: true },
              { key: "inst", label: "Awarding university", required: true },
              { key: "gpa", label: "CGPA / classification", required: true },
            ],
          },
          {
            title: "Doctoral research proposal",
            fields: [
              { key: "title", label: "Proposed thesis direction", required: true },
              { key: "sup", label: "Preferred faculty supervisor(s)" },
              {
                key: "abstract",
                label: "Proposal abstract (250-400 words)",
                type: "long",
                required: true,
              },
            ],
          },
          {
            title: "Supporting dossier",
            fields: [
              { key: "cv", label: "Academic CV & publications", type: "file" },
              { key: "transcript", label: "Degree transcripts", type: "file" },
            ],
          },
          {
            title: "Statement & declaration",
            fields: [
              {
                key: "statement",
                label: "Statement of research purpose",
                type: "long",
                required: true,
              },
              {
                key: "agree",
                label: "I confirm the details above are accurate",
                type: "select",
                options: ["Yes", "No"],
                required: true,
              },
            ],
          },
        ]
      : [
          {
            title: "Identification",
            fields: [
              { key: "name", label: "Full name", required: true },
              { key: "email", label: "Email address", type: "short", required: true },
              { key: "nat", label: "Nationality", required: true },
            ],
          },
          {
            title: "Undergraduate background",
            fields: [
              { key: "degree", label: "Undergraduate degree", required: true },
              { key: "inst", label: "Awarding institution", required: true },
              { key: "gpa", label: "CGPA / final mark", required: true },
            ],
          },
          {
            title: "Academic focus",
            fields: [
              { key: "title", label: "Intended specialization or capstone area" },
              { key: "sup", label: "Faculty group of interest (optional)" },
            ],
          },
          {
            title: "Supporting documents",
            fields: [
              { key: "cv", label: "Curriculum vitae", type: "file" },
              { key: "transcript", label: "Academic transcript", type: "file" },
            ],
          },
          {
            title: "Statement & declaration",
            fields: [
              {
                key: "statement",
                label: "Statement of purpose",
                type: "long",
                required: true,
              },
              {
                key: "agree",
                label: "I confirm the details above are accurate",
                type: "select",
                options: ["Yes", "No"],
                required: true,
              },
            ],
          },
        ];

  const handleToggleSave = () => {
    void toggle("PROGRAM", p.id, {
      title: p.name,
      subtitle: [p.university?.name, p.type].filter(Boolean).join(" · "),
      deadline: p.applicationDeadline ?? undefined,
      route: `#/programs/${p.id}`,
    });
  };

  const readinessItems = [
    {
      label: "Prior education & GPA",
      ready: Boolean(learnerProfile?.educationHistory?.trim() && learnerProfile?.cgpa?.trim()),
    },
    {
      label: "English / test score",
      ready: Boolean(learnerProfile?.ieltsScore?.trim()),
    },
    {
      label: track === "phd" ? "Publications or projects" : "Projects or academic bio",
      ready: Boolean(
        learnerProfile?.projects?.trim() ||
          learnerProfile?.publications?.trim() ||
          learnerProfile?.bio?.trim()
      ),
    },
  ];

  const canApplyRole = !session.signedIn || session.role === "Learner";
  const heroPrimaryImg = resolveDisciplineEditorialImage(
    `${p.department ?? ""} ${p.name}`,
    p.id,
    p.imageUrl
  );
  const heroFallbackImg = fallbackLabImageBySeed(p.id);

  return (
    <div className="pb-24 md:pb-0">
      <DetailShell
        back={{ href: "#/programs", label: "Degree programmes" }}
        kicker={`Programme · ${deptFormatted}`}
        title={p.name.replace(/\u2014/g, " - ")}
        meta={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[var(--oxford)] tabular-nums">{refCode}</span>
            <span>·</span>
            <span className="font-mono text-xs tabular-nums">
              {expired
                ? `Closed ${safeDate(p.applicationDeadline)}`
                : `Deadline ${safeDate(p.applicationDeadline)}`}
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
            {article} {durationAdj} programme in {deptFormatted} at{" "}
            {p.university?.name ?? "the host university"}, combining structured coursework, faculty mentorship, and independent scholarly inquiry.
          </>
        }
        hero={
          /* Documentary Discipline Plate + 6-Cell Academic Key-Facts Specification */
          <BezelCard innerClassName="surface-academic-aura p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
              {p.university?.name ? (
                <InstitutionTag
                  name={p.university.name}
                  subtitle={locationText || undefined}
                  universityId={p.university.id}
                />
              ) : (
                <span className="text-xs font-semibold text-[var(--ink-soft)]">
                  Academic Degree Specification
                </span>
              )}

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
                  <span>Cycle closed</span>
                </span>
              ) : daysLeft != null ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-semibold tabular-nums ${
                    daysLeft <= 21
                      ? "bg-[color-mix(in_srgb,var(--oxblood)_12%,var(--paper-raised))] text-[var(--oxblood)]"
                      : "bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] text-[var(--oxford)]"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>{daysLeft} days remaining</span>
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
              <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:col-span-4 lg:aspect-auto lg:min-h-[156px]">
                <img
                  src={heroPrimaryImg}
                  alt={`${deptFormatted} laboratory and seminar setting`}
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
                  {deptFormatted}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-8">
                {[
                  { k: "Degree Level", v: p.type ?? "Graduate", mono: false },
                  { k: "Department", v: deptFormatted, mono: false },
                  { k: "Duration", v: p.duration ?? "Full-time", mono: true },
                  { k: "Tuition & Fees", v: p.tuition ?? "See department", mono: true },
                  { k: "Location", v: locationText || "International", mono: false },
                  { k: "Deadline", v: safeDate(p.applicationDeadline), mono: true },
                ].map((cell) => (
                  <div
                    key={cell.k}
                    className="flex flex-col justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/90 p-3.5"
                  >
                    <dt className="text-[11px] font-medium text-[var(--ink-faint)]">{cell.k}</dt>
                    <dd
                      className={`mt-1 truncate text-sm font-semibold text-[var(--ink)] ${
                        cell.mono ? "font-mono tabular-nums" : ""
                      }`}
                      title={cell.v}
                    >
                      {cell.v}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </BezelCard>
        }
        body={
          <>
            {/* Calibrated Logistic Regression Admission Readiness + Pro What-If Simulator */}
            <BezelCard innerClassName="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                    Calibrated Logistic Regression Readiness
                  </div>
                  <h2 className="serif mt-1 text-lg font-medium text-[var(--ink)] sm:text-xl">
                    Empirical admission fit &amp; feature attributions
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
                        <span>Profile-to-programme semantic alignment</span>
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
                  Sign in with your scholarly profile to compute your calibrated L2 logistic regression readiness score and feature attributions for this programme.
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
                            Adjust hypothetical milestones to test live readiness lift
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

            {/* Applicant Readiness Check */}
            <BezelCard innerClassName="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                    Applicant Readiness Check
                  </div>
                  <h2 className="serif mt-1 text-lg font-medium text-[var(--ink)] sm:text-xl">
                    Dossier pre-fill &amp; preparation status
                  </h2>
                </div>
                <a
                  href={session.signedIn ? "#/dashboard?tab=profile" : `#/login?next=/programs/${p.id}`}
                  className="text-xs font-semibold text-[var(--oxford)] hover:underline"
                >
                  {session.signedIn ? "Update learner dossier" : "Sign in to check readiness"}
                </a>
              </div>

              {session.signedIn && session.role === "Learner" ? (
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {readinessItems.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center gap-2 rounded-xl border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-xs"
                    >
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          item.ready ? "text-[var(--moss)]" : "text-[var(--ink-faint)]"
                        }`}
                        strokeWidth={1.8}
                      />
                      <span className="font-medium text-[var(--ink)]">{item.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                  Sign in with a Learner account to automatically pre-fill your name, nationality, GPA, and statement template inside the guided application modal.
                </p>
              )}
            </BezelCard>

            <BezelCard>
              <H2 index="01">Programme outline</H2>
              <div className="mt-4 space-y-4">
                {p.description ? (
                  <Para>{p.description.replace(/\u2014/g, " - ")}</Para>
                ) : (
                  <Para>
                    This {durationAdj} programme in {deptFormatted} combines rigorous foundational seminars with supervised research and practical laboratory or thesis milestones led by departmental faculty.
                  </Para>
                )}
                <Para>
                  Teaching and academic mentorship are coordinated by the {deptFormatted} faculty at{" "}
                  {p.university?.name ?? "the host institution"}.
                </Para>
              </div>
            </BezelCard>

            <BezelCard>
              <H2 index="02">Curriculum structure ({p.type ?? "Degree"})</H2>
              <ul className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                {curriculumItems.map((c, i) => (
                  <li
                    key={c.t}
                    className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-5"
                  >
                    <div className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                      {String(i + 1).padStart(2, "0")}
                    </div>
                    <div className="mt-2 text-base font-semibold text-[var(--ink)]">{c.t}</div>
                    <p className="mt-1 text-sm text-[var(--ink-soft)]">{c.d}</p>
                  </li>
                ))}
              </ul>
            </BezelCard>

            <BezelCard>
              <H2 index="03">Entry requirements</H2>
              <ul className="mt-4 divide-y divide-[var(--rule)]">
                {entryRequirements.map((s, i) => (
                  <li key={i} className="flex items-start gap-3 py-3.5 text-sm text-[var(--ink)]">
                    <span className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </BezelCard>

            {/* Step-by-Step Official Application Procedure */}
            {(() => {
              const steps = parseProcedureSteps(p.applicationProcedure);
              const officialHref = sanitizeExternalHttpUrl(p.officialUrl);
              if (steps.length === 0 && !officialHref) return null;
              return (
                <BezelCard>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <H2 index="04">Official application procedure</H2>
                    {officialHref && (
                      <PillLink href={officialHref} variant="ghost" external className="!text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <span>Official admissions portal</span>
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>
                      </PillLink>
                    )}
                  </div>

                  {steps.length > 0 && (
                    <ol className="mt-4 divide-y divide-[var(--rule)]">
                      {steps.map((stepText, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3.5 py-3.5 text-sm leading-relaxed text-[var(--ink)]"
                        >
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span>{stepText}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </BezelCard>
              );
            })()}

            {/* Cosine k-NN Similar Programmes */}
            {similarPrograms.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <H2>Similar programmes (Cosine k-NN)</H2>
                  <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                    Dense curriculum similarity
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {similarPrograms.map((sim) => (
                    <BezelCard
                      key={`${sim.entityType}-${sim.entityId}`}
                      interactive
                      innerClassName="flex h-full flex-col justify-between gap-3 p-5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--ink-faint)]">
                            Degree Programme
                          </span>
                          <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                            {Math.round(sim.matchPercent)}% match
                          </span>
                        </div>
                        <a
                          href={sim.route || `#/programs/${sim.entityId}`}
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
              </div>
            )}
          </>
        }
        rail={
          <>
            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--oxford)]">
                Application &amp; Shortlist
              </div>
              <div className="mt-4 space-y-3">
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
                    Applications closed ({safeDate(p.applicationDeadline)})
                  </PillButton>
                ) : !session.signedIn ? (
                  <PillLink
                    href={`#/login?next=/programs/${p.id}`}
                    variant="accent"
                    className="w-full justify-between"
                  >
                    Sign in to apply
                  </PillLink>
                ) : !canApplyRole ? (
                  <p className="rounded-xl bg-[var(--paper-deep)] p-3 text-xs text-[var(--ink-soft)]">
                    Applications are submitted from Learner accounts. Switch to a Learner persona to test submission.
                  </p>
                ) : (
                  <PillButton
                    variant="accent"
                    onClick={() => {
                      setApplyError("");
                      setApply(true);
                    }}
                    disabled={applyPending}
                    className="w-full justify-between"
                  >
                    {applyPending
                      ? "Submitting..."
                      : hasDraft
                      ? "Resume saved draft"
                      : "Apply now"}
                  </PillButton>
                )}

                <PillButton
                  variant="ghost"
                  withIcon={false}
                  onClick={handleToggleSave}
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bookmark
                      className="h-4 w-4 text-[var(--oxford)]"
                      strokeWidth={1.75}
                      fill={saved ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                    <span>{saved ? "Saved in shortlist" : "Save programme"}</span>
                  </span>
                </PillButton>

                <PillLink href="#/messages" variant="ghost" className="w-full justify-center">
                  Ask admissions desk
                </PillLink>
              </div>
            </BezelCard>

            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--oxford)]">
                Programme record
              </div>
              <div className="mt-2">
                <DataList
                  rows={[
                    { k: "Reference", v: <span className="font-mono">{refCode}</span> },
                    { k: "Level", v: p.type ?? "Not listed" },
                    {
                      k: "Institution",
                      v: (
                        <a
                          href={
                            p.university?.id ? `#/universities/${p.university.id}` : "#/universities"
                          }
                          className="font-semibold text-[var(--oxford)] hover:underline"
                        >
                          {p.university?.name ?? "Not listed"}
                        </a>
                      ),
                    },
                    { k: "Country", v: p.university?.country ?? "Not listed" },
                    { k: "Discipline", v: deptFormatted },
                    { k: "Duration", v: p.duration ?? "Not listed" },
                    { k: "Tuition", v: p.tuition ?? "Not listed" },
                    {
                      k: "Deadline",
                      v: (
                        <span className="font-mono font-semibold text-[var(--oxford)] tabular-nums">
                          {safeDate(p.applicationDeadline)}
                        </span>
                      ),
                    },
                  ]}
                />
              </div>
            </BezelCard>

            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--ink-faint)]">
                Related hubs
              </div>
              <div className="mt-2 divide-y divide-[var(--rule)] text-sm font-medium">
                <a
                  href="#/faculty"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    <span>Faculty supervisors</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
                <a
                  href="#/scholarships"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Coins className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    <span>Degree scholarships</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
                <a
                  href="#/publishing"
                  className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    <span>Publishing studio</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              </div>
            </BezelCard>
          </>
        }
      />

      {/* Sticky 390px Mobile Apply Bar */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-[var(--rule-strong)] bg-[var(--paper-raised)]/95 px-4 pt-3 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className="min-w-0">
          <div className="truncate font-mono text-xs font-semibold text-[var(--ink)] tabular-nums">
            {p.tuition ?? (p.type ?? "Degree Programme")}
          </div>
          <div className="truncate font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
            {expired ? "Cycle closed" : `Due ${safeDate(p.applicationDeadline)}`}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSave}
            aria-pressed={saved}
            aria-label={saved ? "Remove from saved" : "Save programme"}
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
            <PillLink href={`#/login?next=/programs/${p.id}`} variant="accent" className="!text-xs">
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
          title={p.name}
          refCode={refCode}
          targetType="PROGRAM"
          targetId={p.id}
          onClose={() => {
            setApply(false);
            setApplyError("");
            setDraftTick((n) => n + 1);
          }}
          submitError={applyError}
          onSubmit={handleApplySubmit}
          steps={applySteps}
        />
      )}
    </div>
  );
}
