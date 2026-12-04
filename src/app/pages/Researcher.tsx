import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Coins,
  FileText,
  FlaskConical,
  Mail,
  Microscope,
  Newspaper,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { InsightChart } from "../components/AcademicInsights";
import { FacultyMaterialsManager } from "../components/FacultyMaterialsManager";
import { SplitFlap } from "../components/SplitFlap";
import { ActionDrawer, Confirm, DField, DGrid, DSection } from "../components/ActionDrawer";
import {
  OrcidBadge,
  ScrollableTabRow,
  formatAcademicGreeting,
  formatAffiliationLine,
  getAcademicInitials,
} from "../components/AcademicPrimitives";
import { useToast } from "../components/Toast";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";
import { ApiError } from "../api/client";
import { fmtDate, fmtMoney } from "../api/format";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  researchList,
  researchCreate,
  researchUpdate,
  researchPatchStatus,
  researchRequestsOwned,
  researchRequestReview,
  messagesList,
  facultyProfileGet,
  facultyProfilePut,
  usersSettingsGet,
  usersSettingsUpdate,
  type ResearchProjectDto,
  type ResearchRequestDto,
  type ConversationDto,
  type FacultyProfileDto,
  type ScholarlyProfileDto,
} from "../api/endpoints";
import { facultyAvailabilityUpdate } from "../api/facultyApi";
import {
  fundingCreateCampaign,
  fundingListCampaigns,
  fundingPatchCampaignStatus,
  fundingPublishLabUpdate,
  tierLabel,
  type BudgetItemDto,
  type FundingCampaignSummaryDto,
  type MilestoneItemDto,
} from "../api/fundingApi";
import {
  blogCategoryLabel,
  blogsCreate,
  blogsDelete,
  blogsList,
  blogsUpdate,
  type BlogCategory,
  type BlogPostDto,
} from "../api/communityApi";

const EXAM_KEY = "insightnest.researcher.exam";
type ExamSection = { title: string; questions: { q: string; type: string }[] };
const DEFAULT_EXAM: ExamSection[] = [
  {
    title: "Part I: Background",
    questions: [
      { q: "Describe your most relevant prior work.", type: "long" },
      { q: "What is your highest degree, and from which institution?", type: "short" },
    ],
  },
  {
    title: "Part II: Research Intent",
    questions: [
      { q: "What draws you to this particular opening?", type: "long" },
      { q: "Where do you expect to be in five years?", type: "short" },
    ],
  },
];

const BLOG_CATEGORIES: { value: BlogCategory; label: string }[] = [
  { value: "RESEARCH_NOTE", label: "Research Note" },
  { value: "METHODOLOGY", label: "Methodology" },
  { value: "LAB_STORY", label: "Lab Story" },
  { value: "CAREER_GUIDE", label: "Career Guide" },
  { value: "OPEN_SCIENCE", label: "Open Science" },
];

function loadExam(): ExamSection[] {
  try {
    return JSON.parse(localStorage.getItem(EXAM_KEY) ?? "null") ?? DEFAULT_EXAM;
  } catch {
    return DEFAULT_EXAM;
  }
}

function saveExam(e: ExamSection[]) {
  localStorage.setItem(EXAM_KEY, JSON.stringify(e));
}

function safeDate(iso?: string | null): string {
  return iso ? fmtDate(iso) : "Not listed";
}

const TABS = [
  { k: "openings", label: "Research projects", Icon: Microscope },
  { k: "applicants", label: "Collaboration requests", Icon: Users },
  { k: "works", label: "Required readings & gate", Icon: BookOpen },
  { k: "funding", label: "Funding & grants", Icon: Coins },
  { k: "blogs", label: "Lab blogs", Icon: Newspaper },
  { k: "exam", label: "Screening template", Icon: ClipboardList },
  { k: "inbox", label: "Messages", Icon: Mail },
  { k: "profile", label: "Academic profile", Icon: User },
] as const;

type TabKey = (typeof TABS)[number]["k"];

function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="py-4">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="my-3 h-4 rounded-full motion-safe:animate-pulse"
          style={{ background: "var(--rule-strong)", width: `${80 - i * 10}%`, opacity: 0.55 }}
        />
      ))}
    </div>
  );
}

function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <CleanEmptyState
      title="Could not load records"
      description={message}
      action={
        <PillButton variant="ghost" onClick={onRetry}>
          Retry
        </PillButton>
      }
    />
  );
}

function statusPillStyle(status?: string): { color: string; background: string } {
  if (status === "OPEN" || status === "APPROVED" || status === "ACTIVE" || status === "FUNDED") {
    return {
      color: "var(--moss)",
      background: "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
    };
  }
  if (status === "CLOSED" || status === "REJECTED" || status === "PAUSED") {
    return {
      color: "var(--oxblood)",
      background: "color-mix(in srgb, var(--oxblood) 12%, var(--paper-raised))",
    };
  }
  return {
    color: "var(--ink-soft)",
    background: "var(--paper-deep)",
  };
}

export default function Researcher() {
  const toast = useToast();
  const { session } = useSession();
  const { query } = useRouter();
  const [tab, setTab] = useState<TabKey>(
    () => TABS.find((t) => t.k === query.get("tab"))?.k ?? "openings"
  );

  useEffect(() => {
    const requested = TABS.find((t) => t.k === query.get("tab"));
    if (requested) setTab(requested.k);
  }, [query]);

  const selectTab = (next: TabKey) => {
    setTab(next);
    const nextHash = next === "openings" ? "#/researcher" : `#/researcher?tab=${next}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  };

  // Instant Availability Sidebar State
  const [acceptingStudents, setAcceptingStudents] = useState(true);
  const [intakeNote, setIntakeNote] = useState("");
  const [availabilityLoaded, setAvailabilityLoaded] = useState(false);
  const [availabilitySaving, setAvailabilitySaving] = useState(false);

  const [openings, setOpenings] = useState<ResearchProjectDto[]>([]);
  const [openingsLoading, setOpeningsLoading] = useState(true);
  const [openingsError, setOpeningsError] = useState("");

  const [applicants, setApplicants] = useState<ResearchRequestDto[]>([]);
  const [applicantsLoading, setApplicantsLoading] = useState(true);
  const [applicantsError, setApplicantsError] = useState("");
  const [expandedBriefIds, setExpandedBriefIds] = useState<Record<number, boolean>>({});

  const [myCampaigns, setMyCampaigns] = useState<FundingCampaignSummaryDto[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [campaignsError, setCampaignsError] = useState("");
  const [pitchOpen, setPitchOpen] = useState(false);
  const [reportTargetCampaign, setReportTargetCampaign] =
    useState<FundingCampaignSummaryDto | null>(null);

  const [myBlogs, setMyBlogs] = useState<BlogPostDto[]>([]);
  const [blogsLoading, setBlogsLoading] = useState(false);
  const [blogsError, setBlogsError] = useState("");
  const [blogDrawer, setBlogDrawer] = useState<{ open: boolean; editing?: BlogPostDto }>({
    open: false,
  });
  const [deleteBlogTarget, setDeleteBlogTarget] = useState<BlogPostDto | null>(null);

  const [inbox, setInbox] = useState<ConversationDto[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);

  const [exam, setExam] = useState<ExamSection[]>(loadExam);

  const [openingDrawer, setOpeningDrawer] = useState<{ open: boolean; editing?: ResearchProjectDto }>({
    open: false,
  });
  const [confirmAction, setConfirmAction] = useState<{
    project: ResearchProjectDto;
    action: "CLOSED" | "OPEN" | "ARCHIVED";
  } | null>(null);
  const [applicantDrawer, setApplicantDrawer] = useState<ResearchRequestDto | null>(null);
  const [confirmReview, setConfirmReview] = useState<{
    req: ResearchRequestDto;
    status: "APPROVED" | "REJECTED";
  } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [editQ, setEditQ] = useState<{ si: number; qi: number; q: string; type: string } | null>(null);
  const [addSection, setAddSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");

  // Load sidebar availability from settings
  useEffect(() => {
    if (!session.signedIn) return;
    let cancelled = false;
    usersSettingsGet()
      .then((s) => {
        if (!cancelled && s.scholarlyProfile) {
          setAcceptingStudents(Boolean(s.scholarlyProfile.acceptingStudents));
          setIntakeNote(s.scholarlyProfile.intakeNote ?? "");
          setAvailabilityLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setAvailabilityLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session.signedIn]);

  const handleAvailabilitySave = async (nextAccepting: boolean, nextNote: string) => {
    setAvailabilitySaving(true);
    const prevAccepting = acceptingStudents;
    setAcceptingStudents(nextAccepting);
    try {
      const updated = await facultyAvailabilityUpdate({
        acceptingStudents: nextAccepting,
        intakeNote: nextNote.trim() || undefined,
      });
      setAcceptingStudents(Boolean(updated.acceptingStudents));
      setIntakeNote(updated.intakeNote ?? nextNote);
      toast(
        updated.acceptingStudents
          ? "Marked as accepting PhD/MSc students on your Faculty Hub"
          : "Updated intake status on your Faculty Hub",
        "ok"
      );
    } catch (e) {
      setAcceptingStudents(prevAccepting);
      toast(e instanceof ApiError ? e.message : "Could not update availability.", "err");
    } finally {
      setAvailabilitySaving(false);
    }
  };

  const loadOpenings = useCallback(async () => {
    setOpeningsLoading(true);
    setOpeningsError("");
    try {
      const data = await researchList({ page: 0, size: 100 });
      const mine = session.user?.id
        ? data.content.filter((r) => r.createdBy?.id === session.user!.id)
        : data.content;
      setOpenings(mine);
    } catch (e) {
      setOpeningsError(e instanceof ApiError ? e.message : "Failed to load openings.");
    } finally {
      setOpeningsLoading(false);
    }
  }, [session.user?.id]);

  const loadApplicants = useCallback(async () => {
    setApplicantsLoading(true);
    setApplicantsError("");
    try {
      const data = await researchRequestsOwned();
      setApplicants(data);
    } catch (e) {
      setApplicantsError(e instanceof ApiError ? e.message : "Failed to load collaboration requests.");
    } finally {
      setApplicantsLoading(false);
    }
  }, []);

  const loadMyCampaigns = useCallback(async () => {
    if (!session.user?.id) return;
    setCampaignsLoading(true);
    setCampaignsError("");
    try {
      const all = await fundingListCampaigns({ sort: "newest" });
      setMyCampaigns(all.filter((c) => c.researcher?.id === session.user!.id));
    } catch (e) {
      setCampaignsError(e instanceof ApiError ? e.message : "Failed to load funding campaigns.");
    } finally {
      setCampaignsLoading(false);
    }
  }, [session.user?.id]);

  const loadMyBlogs = useCallback(async () => {
    if (!session.user?.id) return;
    setBlogsLoading(true);
    setBlogsError("");
    try {
      const posts = await blogsList({ authorId: session.user.id });
      setMyBlogs(posts);
    } catch (e) {
      setBlogsError(e instanceof ApiError ? e.message : "Failed to load lab blog posts.");
    } finally {
      setBlogsLoading(false);
    }
  }, [session.user?.id]);

  const loadInbox = useCallback(async () => {
    setInboxLoading(true);
    try {
      const data = await messagesList({ page: 0, size: 6 });
      setInbox(data.content.slice(0, 6));
    } catch {
      // silent
    } finally {
      setInboxLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOpenings();
    loadApplicants();
    loadMyCampaigns();
    loadMyBlogs();
    loadInbox();
  }, [loadOpenings, loadApplicants, loadMyCampaigns, loadMyBlogs, loadInbox]);

  const doReview = async () => {
    if (!confirmReview) return;
    setReviewing(true);
    try {
      await researchRequestReview(confirmReview.req.id, { status: confirmReview.status });
      toast(
        confirmReview.status === "APPROVED" ? "Collaborator shortlisted" : "Request declined",
        confirmReview.status === "APPROVED" ? "ok" : "info"
      );
      setConfirmReview(null);
      await loadApplicants();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Action failed.", "err");
    } finally {
      setReviewing(false);
    }
  };

  const pendingApplicants = applicants.filter((a) => a.status === "PENDING").length;
  const shortlisted = applicants.filter((a) => a.status === "APPROVED").length;
  const greetingName = formatAcademicGreeting(session.name);
  const monogram = getAcademicInitials(session.name);

  return (
    <main id="main-content" className="min-w-0">
      <PageIntro
        index="Faculty Portal"
        kicker="Researcher Workspace"
        title={
          <>
            <span style={{ color: "var(--ink-soft)" }}>Welcome, </span>
            {greetingName}
          </>
        }
        lede="Manage research openings, review candidate preparation dossiers, curate prerequisite reading gates, run lab grants, and publish scholarly notes."
        meta={session.email}
      />

      <section className="mx-auto grid max-w-[1280px] grid-cols-12 gap-6 px-5 pb-24 sm:px-8 md:gap-8">
        {/* Sidebar */}
        <aside className="sticky-rail col-span-12 space-y-5 lg:col-span-3">
          <BezelCard innerClassName="p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--paper-deep)] font-mono text-base font-bold text-[var(--oxford)]">
                {monogram}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--ink)]">{session.name}</div>
                <div className="truncate text-xs text-[var(--ink-faint)]">Principal Investigator</div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[var(--rule)] pt-3">
              <span className="inline-flex items-center rounded-full bg-[var(--paper-deep)] px-3 py-1 text-xs font-semibold text-[var(--oxford)]">
                Faculty
              </span>
              <a
                href={session.user?.id ? `#/faculty/${session.user.id}` : "#/faculty"}
                className="text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)]"
              >
                Public Hub
              </a>
            </div>
          </BezelCard>

          {/* Instant Availability Card */}
          <BezelCard innerClassName="p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[var(--ink)]">
                  Accepting PhD/MSc Students
                </div>
                <div className="text-[11px] text-[var(--ink-soft)]">
                  Shown live on Faculty Directory &amp; Hub
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={acceptingStudents}
                aria-label="Accepting PhD or MSc students"
                disabled={availabilitySaving || !availabilityLoaded}
                onClick={() => handleAvailabilitySave(!acceptingStudents, intakeNote)}
                className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50"
                style={{
                  background: acceptingStudents ? "var(--moss)" : "var(--rule-strong)",
                }}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    acceptingStudents ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              <label htmlFor="pi-intake-note" className="block text-[11px] font-medium text-[var(--ink-faint)]">
                Intake note (cohort &amp; funding note)
              </label>
              <input
                id="pi-intake-note"
                value={intakeNote}
                onChange={(e) => setIntakeNote(e.target.value)}
                placeholder="e.g. Fall 2027 RA openings in flood ML"
                className="w-full rounded-xl bg-[var(--paper-deep)] px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule)] focus:ring-2 focus:ring-[var(--oxford)] outline-none"
              />
              <PillButton
                variant="ghost"
                withIcon={false}
                disabled={availabilitySaving}
                onClick={() => handleAvailabilitySave(acceptingStudents, intakeNote)}
                className="w-full justify-center !py-1.5 !text-xs"
              >
                {availabilitySaving ? "Updating..." : "Save intake note"}
              </PillButton>
            </div>
          </BezelCard>

          {/* Mobile pills wrapped in ScrollableTabRow */}
          <div className="lg:hidden">
            <ScrollableTabRow ariaLabel="Researcher portal mobile sections">
              {TABS.map(({ k, label, Icon }) => {
                const active = k === tab;
                return (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTab(k)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] shadow-xs"
                        : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                    {k === "applicants" && pendingApplicants > 0 && (
                      <span className="rounded-full bg-[var(--oxford)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                        {pendingApplicants}
                      </span>
                    )}
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>

          {/* Desktop vertical nav */}
          <BezelCard className="hidden lg:block" innerClassName="p-2.5">
            <nav aria-label="Researcher portal sections" className="space-y-1">
              {TABS.map(({ k, label, Icon }) => {
                const active = k === tab;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => selectTab(k)}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all"
                    style={{
                      background: active
                        ? "color-mix(in srgb, var(--oxford) 10%, var(--paper-raised))"
                        : "transparent",
                      color: active ? "var(--oxford)" : "var(--ink-soft)",
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="flex-1 truncate">{label}</span>
                    {k === "applicants" && pendingApplicants > 0 && (
                      <span className="rounded-full bg-[var(--oxford)] px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                        {pendingApplicants}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </BezelCard>

          <BezelCard innerClassName="p-5 space-y-3">
            <div className="text-xs font-semibold text-[var(--ink-faint)]">
              Researcher tools
            </div>
            <div className="divide-y divide-[var(--rule)] text-sm font-medium">
              <a
                href={session.user?.id ? `#/faculty/${session.user.id}` : "#/faculty"}
                className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
              >
                <span className="inline-flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                  Public Faculty Hub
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
              <a
                href="#/funding"
                className="flex items-center justify-between py-2.5 text-[var(--ink)] hover:text-[var(--oxford)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Coins className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                  Funding Catalogue
                </span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </a>
            </div>
          </BezelCard>
        </aside>

        {/* Main Column */}
        <div className="col-span-12 space-y-8 lg:col-span-9">
          {/* Stat tiles */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { l: "Research projects", n: openings.length, p: 2, busy: openingsLoading, error: openingsError },
              { l: "Collaboration requests", n: applicants.length, p: 2, busy: applicantsLoading, error: applicantsError },
              { l: "Approved collaborators", n: shortlisted, p: 2, busy: applicantsLoading, error: applicantsError },
              { l: "Awaiting review", n: pendingApplicants, p: 2, busy: applicantsLoading, error: applicantsError },
            ].map((s) => (
              <BezelCard key={s.l} innerClassName="p-5">
                <div className="text-xs font-medium text-[var(--ink-soft)]">{s.l}</div>
                <div
                  className="tabular mt-3 text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl"
                  style={{ lineHeight: 1 }}
                >
                  {s.busy ? "..." : s.error ? "N/A" : <SplitFlap value={s.n} pad={s.p} />}
                </div>
              </BezelCard>
            ))}
          </div>

          {/* Openings Tab */}
          {tab === "openings" && (
            <section className="space-y-6">
              <div className="grid min-w-0 gap-5 xl:grid-cols-2">
                <InsightChart
                  title="Research portfolio"
                  description="Status of your published research projects."
                  data={["OPEN", "CLOSED", "ARCHIVED"].map((status) => ({
                    label: status.charAt(0) + status.slice(1).toLowerCase(),
                    value: openings.filter((o) => o.status === status).length,
                  }))}
                  loading={openingsLoading}
                  error={openingsError}
                  onRetry={loadOpenings}
                />
                <InsightChart
                  title="Collaboration pipeline"
                  description="Current status of requests to join your lab."
                  data={["PENDING", "APPROVED", "REJECTED"].map((status) => ({
                    label:
                      status === "PENDING"
                        ? "Awaiting review"
                        : status === "APPROVED"
                        ? "Approved"
                        : "Declined",
                    value: applicants.filter((a) => a.status === status).length,
                  }))}
                  loading={applicantsLoading}
                  error={applicantsError}
                  onRetry={loadApplicants}
                />
              </div>

              <BezelCard innerClassName="flex flex-wrap items-center justify-between gap-4 p-6">
                <div>
                  <h2 className="!text-lg !font-bold text-[var(--ink)]">Next steps for your lab</h2>
                  <p className="mt-1 !text-sm text-[var(--ink-soft)]">
                    Upload prerequisite readings, review candidate readiness scores, pitch funded milestones, or publish lab notes.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => selectTab("works")}
                  >
                    Required readings &amp; works
                  </PillButton>
                  <PillButton
                    variant="ghost"
                    withIcon={false}
                    onClick={() => selectTab("applicants")}
                  >
                    Review requests ({applicantsLoading || applicantsError ? "0" : pendingApplicants})
                  </PillButton>
                  <PillButton
                    variant="ghost"
                    withIcon={false}
                    onClick={() => selectTab("funding")}
                  >
                    Lab grants ({myCampaigns.length})
                  </PillButton>
                  <PillButton
                    variant="ghost"
                    withIcon={false}
                    onClick={() => selectTab("blogs")}
                  >
                    Lab blogs ({myBlogs.length})
                  </PillButton>
                </div>
              </BezelCard>

              <BezelCard>
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                  <div>
                    <h2 className="!text-xl !font-bold text-[var(--ink)]">Open positions</h2>
                    <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
                      Publish research projects and update recruitment availability.
                    </p>
                  </div>
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => setOpeningDrawer({ open: true })}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Plus className="h-4 w-4" strokeWidth={1.75} />
                      Open new position
                    </span>
                  </PillButton>
                </header>

                {openingsLoading && <Skeleton lines={4} />}
                {!openingsLoading && openingsError && (
                  <ErrorRetry message={openingsError} onRetry={loadOpenings} />
                )}
                {!openingsLoading && !openingsError && openings.length === 0 && (
                  <p className="py-8 text-center !text-sm text-[var(--ink-soft)]">
                    No research positions published yet.
                  </p>
                )}

                <ul className="divide-y divide-[var(--rule)]">
                  {openings.map((o) => {
                    const tags = o.tags
                      ? o.tags
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean)
                      : [];
                    return (
                      <li
                        key={o.id}
                        className="flex flex-col gap-4 py-5 md:flex-row md:items-center md:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              RX-{String(o.id).padStart(4, "0")}
                            </span>
                            {o.field && (
                              <span className="text-xs text-[var(--ink-faint)]">· {o.field}</span>
                            )}
                          </div>
                          <a
                            href={`#/research/${o.id}`}
                            className="mt-0.5 block truncate text-base font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                          >
                            {o.title}
                          </a>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-soft)]">
                            {formatAffiliationLine([o.institution, o.lab]) && (
                              <span>{formatAffiliationLine([o.institution, o.lab])}</span>
                            )}
                            {o.openings != null && (
                              <span className="font-mono tabular-nums">
                                · {o.openings} opening{o.openings !== 1 ? "s" : ""}
                              </span>
                            )}
                            {o.deadline && (
                              <span className="font-mono tabular-nums">
                                · Deadline {safeDate(o.deadline)}
                              </span>
                            )}
                          </div>
                          {tags.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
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
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-full px-3 py-1 text-xs font-semibold"
                            style={statusPillStyle(o.status ?? "OPEN")}
                          >
                            {o.status ?? "OPEN"}
                          </span>
                          <PillButton
                            variant="ghost"
                            withIcon={false}
                            onClick={() => setOpeningDrawer({ open: true, editing: o })}
                            className="!py-1 !px-3 !text-xs"
                          >
                            Edit
                          </PillButton>
                          {o.status !== "CLOSED" ? (
                            <PillButton
                              variant="ghost"
                              withIcon={false}
                              onClick={() => setConfirmAction({ project: o, action: "CLOSED" })}
                              className="!py-1 !px-3 !text-xs"
                            >
                              Close
                            </PillButton>
                          ) : (
                            <PillButton
                              variant="ghost"
                              withIcon={false}
                              onClick={() => setConfirmAction({ project: o, action: "OPEN" })}
                              className="!py-1 !px-3 !text-xs"
                            >
                              Reopen
                            </PillButton>
                          )}
                          <PillButton
                            variant="ghost"
                            withIcon={false}
                            onClick={() => setConfirmAction({ project: o, action: "ARCHIVED" })}
                            className="!py-1 !px-3 !text-xs !text-[var(--oxblood)]"
                          >
                            Archive
                          </PillButton>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </BezelCard>
            </section>
          )}

          {/* Applicants Tab with Candidate Preparation Dossier Badges */}
          {tab === "applicants" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="!text-xl !font-bold text-[var(--ink)]">Collaboration review queue</h2>
                  <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
                    Inspect prerequisite reading completion, AI mock interview scorecards, and outreach statements before shortlisting.
                  </p>
                </div>
                <span className="rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums">
                  {applicants.length} total
                </span>
              </header>

              {applicantsLoading && <Skeleton lines={4} />}
              {!applicantsLoading && applicantsError && (
                <ErrorRetry message={applicantsError} onRetry={loadApplicants} />
              )}
              {!applicantsLoading && !applicantsError && applicants.length === 0 && (
                <p className="py-8 text-center !text-sm text-[var(--ink-soft)]">
                  No collaboration requests yet.
                </p>
              )}

              <ul className="divide-y divide-[var(--rule)]">
                {applicants.map((a) => {
                  const cr = a.candidateReadiness;
                  const fp =
                    session.role === "Faculty" && a.facultyPriority?.priorityQualified === true
                      ? a.facultyPriority
                      : null;
                  const briefOpen = Boolean(expandedBriefIds[a.id]);
                  const readingsDone = cr ? cr.dmUnlocked || cr.gateReadCount >= cr.gateRequiredCount : false;

                  return (
                    <li
                      key={a.id}
                      className="flex flex-col gap-4 py-5 md:flex-row md:items-start md:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setApplicantDrawer(a)}
                              className="text-left text-base font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                            >
                              {a.requester?.fullName ?? `Applicant #${a.id}`}
                            </button>
                            {fp && (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--moss)]">
                                <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                                <span>
                                  {fp.badgeLabel ||
                                    `Priority · Verified Reviews + Viva (${
                                      fp.vivaScore ?? fp.priorityScore
                                    }/100)`}
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--ink-soft)]">
                            {a.project.title} · Submitted {safeDate(a.createdAt)}
                          </div>
                        </div>

                        {fp && fp.matchedFacultyNeeds && fp.matchedFacultyNeeds.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-[var(--ink-faint)]">
                              Matched lab needs:
                            </span>
                            {fp.matchedFacultyNeeds.map((need) => (
                              <span
                                key={need}
                                className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_26%,var(--rule))] bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--oxford)]"
                              >
                                {need}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Candidate Preparation Dossier Badges */}
                        {cr && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span
                              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums"
                              style={
                                readingsDone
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
                              <BookOpen className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              {cr.gateReadCount}/{cr.gateRequiredCount} Required Readings
                            </span>

                            {cr.bestInterviewScore != null && (
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums"
                                style={{
                                  background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                                  color: "var(--oxford)",
                                }}
                              >
                                <Award className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                AI Viva: {cr.bestInterviewScore}/100
                              </span>
                            )}

                            {cr.readinessBrief && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedBriefIds((prev) => ({ ...prev, [a.id]: !briefOpen }))
                                }
                                aria-expanded={briefOpen}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                              >
                                <span>{briefOpen ? "Hide Readiness Brief" : "Readiness Brief"}</span>
                                <ChevronDown
                                  className={`h-3.5 w-3.5 transition-transform ${
                                    briefOpen ? "rotate-180" : ""
                                  }`}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                          </div>
                        )}

                        {cr?.readinessBrief && briefOpen && (
                          <div className="rounded-xl border border-[color-mix(in_srgb,var(--oxford)_26%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_6%,var(--paper-deep))] p-3.5 text-xs leading-relaxed text-[var(--ink)] whitespace-pre-line">
                            <div className="mb-1 font-semibold text-[var(--oxford)]">
                              Verified Candidate Readiness Brief
                            </div>
                            {cr.readinessBrief}
                          </div>
                        )}

                        {a.message && (
                          <p className="line-clamp-2 !text-sm text-[var(--ink-soft)]">
                            &ldquo;{a.message}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end shrink-0">
                        <span
                          className="rounded-full px-3 py-1 text-xs font-semibold"
                          style={statusPillStyle(a.status ?? "PENDING")}
                        >
                          {a.status ?? "PENDING"}
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <PillButton
                            variant="ghost"
                            withIcon={false}
                            onClick={() => setApplicantDrawer(a)}
                            className="!py-1 !px-3 !text-xs"
                          >
                            Inspect dossier
                          </PillButton>
                          <PillButton
                            variant="ghost"
                            withIcon={false}
                            onClick={() => setConfirmReview({ req: a, status: "APPROVED" })}
                            className="!py-1 !px-3 !text-xs !text-[var(--moss)]"
                          >
                            Shortlist
                          </PillButton>
                          <PillButton
                            variant="ghost"
                            withIcon={false}
                            onClick={() => setConfirmReview({ req: a, status: "REJECTED" })}
                            className="!py-1 !px-3 !text-xs !text-[var(--oxblood)]"
                          >
                            Decline
                          </PillButton>
                        </div>
                        <a
                          href={
                            a.requester?.id
                              ? `#/messages/new?recipientId=${a.requester.id}`
                              : "#/messages"
                          }
                          className="text-xs font-semibold text-[var(--oxford)] hover:underline"
                        >
                          Send message
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </BezelCard>
          )}

          {/* Required Readings & Uploaded Works Tab */}
          {tab === "works" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="!text-xl !font-bold text-[var(--ink)]">
                    Required readings &amp; uploaded works
                  </h2>
                  <p className="mt-1 max-w-[65ch] !text-sm text-[var(--ink-soft)]">
                    Upload papers, preprints, and lab reading guides. Materials marked{" "}
                    <strong>required for contact</strong> must be read by prospective learners before they can send you a direct message, and also ground the Faculty Interview Simulator.
                  </p>
                </div>
                <PillLink
                  href={session.user?.id ? `#/faculty/${session.user.id}` : "#/faculty"}
                  variant="ghost"
                >
                  Preview public hub
                </PillLink>
              </header>
              <div className="mt-6">
                <FacultyMaterialsManager />
              </div>
            </BezelCard>
          )}

          {/* PI Funding & Grants Tab */}
          {tab === "funding" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="!text-xl !font-bold text-[var(--ink)]">Lab funding &amp; grants</h2>
                  <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
                    Manage active lab funding campaigns, track tranche progress, and publish milestone reports to backers.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PillLink href="#/funding" variant="ghost">
                    Catalogue
                  </PillLink>
                  <PillButton variant="accent" withIcon={false} onClick={() => setPitchOpen(true)}>
                    <span className="inline-flex items-center gap-1.5">
                      <Plus className="h-4 w-4" strokeWidth={1.75} />
                      Pitch campaign
                    </span>
                  </PillButton>
                </div>
              </header>

              {campaignsLoading && <Skeleton lines={4} />}
              {!campaignsLoading && campaignsError && (
                <ErrorRetry message={campaignsError} onRetry={loadMyCampaigns} />
              )}
              {!campaignsLoading && !campaignsError && myCampaigns.length === 0 && (
                <div className="py-8">
                  <CleanEmptyState
                    title="No lab funding campaigns yet"
                    description="Launch a disclosure-scored research campaign with itemized budgets and milestone deliverables. 0% platform fee."
                    action={
                      <PillButton variant="accent" onClick={() => setPitchOpen(true)}>
                        Pitch your first campaign
                      </PillButton>
                    }
                  />
                </div>
              )}

              {!campaignsLoading && !campaignsError && myCampaigns.length > 0 && (
                <ul className="divide-y divide-[var(--rule)]">
                  {myCampaigns.map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-col gap-4 py-5 md:flex-row md:items-center md:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                            style={statusPillStyle(c.status)}
                          >
                            {c.status}
                          </span>
                          <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                            {c.disclosureScore}%{" "}
                            {c.ndaRequiredForDeepDetails && c.disclosureTier === "OPEN_SCIENCE"
                              ? "Verified · NDA"
                              : tierLabel(c.disclosureTier)}
                          </span>
                          <span className="font-mono text-xs text-[var(--ink-soft)] tabular-nums">
                            {c.updatesCount} {c.updatesCount === 1 ? "report" : "reports"}
                          </span>
                        </div>

                        <a
                          href={`#/funding/${c.id}`}
                          className="block text-base font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                        >
                          {c.title}
                        </a>

                        <div className="max-w-md space-y-1.5">
                          <div className="h-1.5 w-full rounded-full bg-[var(--paper-deep)] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, c.progressPct)}%`,
                                background: c.status === "FUNDED" ? "var(--moss)" : "var(--oxford)",
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between font-mono text-xs text-[var(--ink-soft)] tabular-nums">
                            <span>
                              <strong className="text-[var(--ink)]">
                                {fmtMoney(c.raisedAmountUsd, "USD")}
                              </strong>{" "}
                              of {fmtMoney(c.goalAmountUsd, "USD")} ({c.progressPct}%)
                            </span>
                            <span>{c.backersCount} backers</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <PillButton
                          variant="accent"
                          withIcon={false}
                          onClick={() => setReportTargetCampaign(c)}
                          className="!py-1.5 !px-3.5 !text-xs"
                        >
                          Post lab report
                        </PillButton>
                        {c.status !== "FUNDED" && (
                          <PillButton
                            variant="ghost"
                            withIcon={false}
                            onClick={async () => {
                              const next = c.status === "PAUSED" ? "ACTIVE" : "PAUSED";
                              try {
                                await fundingPatchCampaignStatus(c.id, next);
                                toast(`Campaign set to ${next}`, "ok");
                                await loadMyCampaigns();
                              } catch (e) {
                                toast(
                                  e instanceof ApiError ? e.message : "Could not update status.",
                                  "err"
                                );
                              }
                            }}
                            className="!py-1.5 !px-3 !text-xs"
                          >
                            {c.status === "PAUSED" ? "Resume" : "Pause"}
                          </PillButton>
                        )}
                        <PillLink href={`#/funding/${c.id}`} variant="ghost" className="!py-1.5 !px-3 !text-xs">
                          Open
                        </PillLink>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </BezelCard>
          )}

          {/* PI Lab Blogs Tab */}
          {tab === "blogs" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="!text-xl !font-bold text-[var(--ink)]">Lab notes &amp; scholarly blogs</h2>
                  <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
                    Publish methodology notes, negative results, and lab stories linked to your projects and funding campaigns.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PillLink href="#/blogs" variant="ghost">
                    All blogs
                  </PillLink>
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => setBlogDrawer({ open: true })}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Plus className="h-4 w-4" strokeWidth={1.75} />
                      Write lab note
                    </span>
                  </PillButton>
                </div>
              </header>

              {blogsLoading && <Skeleton lines={4} />}
              {!blogsLoading && blogsError && (
                <ErrorRetry message={blogsError} onRetry={loadMyBlogs} />
              )}
              {!blogsLoading && !blogsError && myBlogs.length === 0 && (
                <div className="py-8">
                  <CleanEmptyState
                    title="No lab blog posts published yet"
                    description="Share experimental protocols, replication notes, or open lab updates with scholars across InsightNest."
                    action={
                      <PillButton variant="accent" onClick={() => setBlogDrawer({ open: true })}>
                        Write your first lab note
                      </PillButton>
                    }
                  />
                </div>
              )}

              {!blogsLoading && !blogsError && myBlogs.length > 0 && (
                <ul className="divide-y divide-[var(--rule)]">
                  {myBlogs.map((post) => (
                    <li
                      key={post.id}
                      className="flex flex-col gap-4 py-5 md:flex-row md:items-start md:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-semibold text-[var(--oxford)]">
                            {blogCategoryLabel(post.category)}
                          </span>
                          <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                            {post.readMinutes} min read
                          </span>
                          {post.createdAt && (
                            <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                              · {fmtDate(post.createdAt)}
                            </span>
                          )}
                        </div>
                        <a
                          href={`#/blogs/${post.id}`}
                          className="block text-base font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                        >
                          {post.title}
                        </a>
                        <p className="line-clamp-2 !text-sm text-[var(--ink-soft)]">{post.summary}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <PillButton
                          variant="ghost"
                          withIcon={false}
                          onClick={() => setBlogDrawer({ open: true, editing: post })}
                          className="!py-1.5 !px-3 !text-xs"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Edit
                          </span>
                        </PillButton>
                        <PillButton
                          variant="ghost"
                          withIcon={false}
                          onClick={() => setDeleteBlogTarget(post)}
                          className="!py-1.5 !px-3 !text-xs !text-[var(--oxblood)]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Delete
                          </span>
                        </PillButton>
                        <PillLink href={`#/blogs/${post.id}`} variant="ghost" className="!py-1.5 !px-3 !text-xs">
                          Read
                        </PillLink>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </BezelCard>
          )}

          {/* Screening Template Tab */}
          {tab === "exam" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="!text-xl !font-bold text-[var(--ink)]">Screening question template</h2>
                  <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
                    Stored locally on this device. Candidate responses arrive inside collaboration requests.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <PillButton
                    variant="ghost"
                    withIcon={false}
                    onClick={() => toast("Template preview ready", "info")}
                  >
                    Preview
                  </PillButton>
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => {
                      setNewSectionTitle("");
                      setAddSection(true);
                    }}
                  >
                    Add section
                  </PillButton>
                </div>
              </header>

              <div className="mt-6 space-y-5">
                {exam.map((sec, si) => (
                  <div
                    key={si}
                    className="rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper)] p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="!text-base !font-bold text-[var(--ink)]">{sec.title}</h3>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-medium text-[var(--ink-soft)]">
                          Section {si + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = exam.filter((_, k) => k !== si);
                            setExam(updated);
                            saveExam(updated);
                            toast("Section removed", "info");
                          }}
                          className="font-semibold text-[var(--oxblood)] hover:underline"
                        >
                          Remove section
                        </button>
                      </div>
                    </div>
                    <ul className="mt-4 divide-y divide-[var(--rule)]">
                      {sec.questions.map((q, qi) => (
                        <li
                          key={qi}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                        >
                          <div className="flex items-baseline gap-3">
                            <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
                              {si + 1}.{qi + 1}
                            </span>
                            <span className="text-[var(--ink)]">{q.q}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-medium text-[var(--ink-soft)]">
                              {q.type}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditQ({ si, qi, q: q.q, type: q.type })}
                              className="font-semibold text-[var(--oxford)] hover:underline"
                            >
                              Edit
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = exam.map((s, k) =>
                          k === si
                            ? {
                                ...s,
                                questions: [
                                  ...s.questions,
                                  { q: "New screening question (edit prompt).", type: "short" },
                                ],
                              }
                            : s
                        );
                        setExam(updated);
                        saveExam(updated);
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Add question to this section
                    </button>
                  </div>
                ))}
              </div>
            </BezelCard>
          )}

          {/* Inbox Tab */}
          {tab === "inbox" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="!text-xl !font-bold text-[var(--ink)]">Recent messages</h2>
                  <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
                    Latest direct conversations with prospective researchers and grant officers.
                  </p>
                </div>
                <PillLink href="#/messages" variant="ghost">
                  Open inbox
                </PillLink>
              </header>
              {inboxLoading && <Skeleton lines={3} />}
              {!inboxLoading && inbox.length === 0 && (
                <p className="py-8 text-center !text-sm text-[var(--ink-soft)]">
                  No messages yet.{" "}
                  <a href="#/messages" className="font-semibold text-[var(--oxford)] hover:underline">
                    Open inbox
                  </a>
                </p>
              )}
              <ul className="divide-y divide-[var(--rule)]">
                {inbox.map((c) => {
                  const party =
                    c.otherParty ??
                    (c.initiator?.id === session.user?.id ? c.recipient : c.initiator);
                  return (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-semibold text-[var(--ink)]">
                            {party?.fullName ?? "Member"}: {c.subject ?? "(No subject)"}
                          </span>
                          {session.role === "Faculty" &&
                            c.facultyPriority?.priorityQualified === true && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--moss)_32%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--moss)] tabular-nums">
                                <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.85} />
                                {c.facultyPriority.badgeLabel || "Priority"}
                              </span>
                            )}
                        </div>
                        {c.lastPreview && (
                          <div className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
                            &ldquo;{c.lastPreview.slice(0, 75)}
                            {c.lastPreview.length > 75 ? "..." : ""}&rdquo;
                          </div>
                        )}
                      </div>
                      <PillLink
                        href={`#/messages/${c.id}`}
                        variant="ghost"
                        className="!py-1.5 !px-3.5 !text-xs"
                      >
                        Reply
                      </PillLink>
                    </li>
                  );
                })}
              </ul>
            </BezelCard>
          )}

          {/* Profile Tab (Zero data-loss: preserves publications + scholarly fields!) */}
          {tab === "profile" && <FacultyProfileSection />}
        </div>
      </section>

      {/* Drawers & Dialogs */}
      <OpeningDrawer
        open={openingDrawer.open}
        editing={openingDrawer.editing}
        onClose={() => setOpeningDrawer({ open: false })}
        onSave={async (data) => {
          if (!data.title?.trim()) {
            toast("Project title is required.", "err");
            return;
          }
          try {
            const cleanPayload: Partial<ResearchProjectDto> = {
              title: data.title.trim(),
              description: data.description?.trim() || undefined,
              requiredSkills: data.requiredSkills?.trim() || undefined,
              tags: data.tags?.trim() || undefined,
              lab: data.lab?.trim() || undefined,
              institution: data.institution?.trim() || undefined,
              openings: data.openings ?? 1,
              field: data.field?.trim() || undefined,
              deadline: data.deadline?.trim() || undefined,
              imageUrl: data.imageUrl?.trim() || undefined,
            };
            if (openingDrawer.editing) {
              await researchUpdate(openingDrawer.editing.id, cleanPayload);
              toast("Research position updated", "ok");
            } else {
              await researchCreate(cleanPayload);
              toast("Research position published", "ok");
            }
            setOpeningDrawer({ open: false });
            await loadOpenings();
          } catch (e) {
            toast(e instanceof ApiError ? e.message : "Failed to save position.", "err");
          }
        }}
      />

      <PiPitchCampaignDrawer
        open={pitchOpen}
        projects={openings}
        onClose={() => setPitchOpen(false)}
        onCreated={async () => {
          setPitchOpen(false);
          await loadMyCampaigns();
        }}
      />

      <PiLabReportDrawer
        campaign={reportTargetCampaign}
        onClose={() => setReportTargetCampaign(null)}
        onPublished={async () => {
          setReportTargetCampaign(null);
          await loadMyCampaigns();
        }}
      />

      <PiBlogDrawer
        open={blogDrawer.open}
        editing={blogDrawer.editing}
        projects={openings}
        campaigns={myCampaigns}
        onClose={() => setBlogDrawer({ open: false })}
        onSaved={async () => {
          setBlogDrawer({ open: false });
          await loadMyBlogs();
        }}
      />

      <Confirm
        open={!!deleteBlogTarget}
        onClose={() => setDeleteBlogTarget(null)}
        onConfirm={async () => {
          if (!deleteBlogTarget) return;
          try {
            await blogsDelete(deleteBlogTarget.id);
            toast("Lab blog post deleted", "info");
            setDeleteBlogTarget(null);
            await loadMyBlogs();
          } catch (e) {
            toast(e instanceof ApiError ? e.message : "Could not delete post.", "err");
          }
        }}
        title="Delete this lab blog post?"
        body={`This permanently removes "${deleteBlogTarget?.title ?? ""}" and its comments.`}
        confirmLabel="Delete post"
        danger
      />

      <Confirm
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          try {
            await researchPatchStatus(confirmAction.project.id, confirmAction.action);
            toast(`Status updated to ${confirmAction.action}`, "ok");
            setConfirmAction(null);
            await loadOpenings();
          } catch (e) {
            toast(e instanceof ApiError ? e.message : "Status update failed.", "err");
          }
        }}
        title={`Set position to ${confirmAction?.action ?? ""}?`}
        body="This updates the visibility and recruitment state of the project across the catalogue."
        confirmLabel={`Confirm ${confirmAction?.action ?? ""}`}
        danger={confirmAction?.action === "ARCHIVED"}
      />

      {applicantDrawer && (
        <ActionDrawer
          open={!!applicantDrawer}
          onClose={() => setApplicantDrawer(null)}
          kicker={`Request #${applicantDrawer.id}`}
          title={applicantDrawer.requester?.fullName ?? `Applicant #${applicantDrawer.id}`}
          footer={
            <>
              <PillLink
                href={
                  applicantDrawer.requester?.id
                    ? `#/messages/new?recipientId=${applicantDrawer.requester.id}`
                    : "#/messages"
                }
                variant="ghost"
              >
                Message
              </PillLink>
              <PillButton
                variant="ghost"
                withIcon={false}
                onClick={() => {
                  setConfirmReview({ req: applicantDrawer, status: "REJECTED" });
                  setApplicantDrawer(null);
                }}
                className="!text-[var(--oxblood)]"
              >
                Decline
              </PillButton>
              <PillButton
                variant="accent"
                withIcon={false}
                onClick={() => {
                  setConfirmReview({ req: applicantDrawer, status: "APPROVED" });
                  setApplicantDrawer(null);
                }}
              >
                Shortlist
              </PillButton>
            </>
          }
        >
          <DSection title="Project details" index="01">
            <dl className="divide-y divide-[var(--rule)] text-sm">
              {[
                ["Project", applicantDrawer.project.title],
                ["Status", applicantDrawer.status ?? "PENDING"],
                ["Submitted", safeDate(applicantDrawer.createdAt)],
                ...(applicantDrawer.skills ? [["Skills", applicantDrawer.skills]] : []),
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-xs font-medium text-[var(--ink-faint)]">{k}</dt>
                  <dd className="text-right font-medium text-[var(--ink)]">{v}</dd>
                </div>
              ))}
            </dl>
          </DSection>

          {(applicantDrawer.candidateReadiness ||
            (session.role === "Faculty" &&
              applicantDrawer.facultyPriority?.priorityQualified === true)) && (
            <DSection title="Candidate preparation dossier" index="02">
              <div className="space-y-3 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-4">
                {session.role === "Faculty" &&
                  applicantDrawer.facultyPriority?.priorityQualified === true && (
                    <div className="space-y-2 border-b border-[var(--rule)] pb-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-3 py-1 font-mono text-xs font-semibold text-[var(--moss)]">
                        <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.85} />
                        {applicantDrawer.facultyPriority.badgeLabel ||
                          `Priority · Verified Reviews + Viva (${
                            applicantDrawer.facultyPriority.vivaScore ??
                            applicantDrawer.facultyPriority.priorityScore
                          }/100)`}
                      </span>
                      {applicantDrawer.facultyPriority.matchedFacultyNeeds &&
                        applicantDrawer.facultyPriority.matchedFacultyNeeds.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {applicantDrawer.facultyPriority.matchedFacultyNeeds.map((need) => (
                              <span
                                key={need}
                                className="rounded-full bg-[var(--paper-raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--oxford)] ring-1 ring-[var(--rule)]"
                              >
                                {need}
                              </span>
                            ))}
                          </div>
                        )}
                      {applicantDrawer.facultyPriority.taskCompletionSummary && (
                        <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                          {applicantDrawer.facultyPriority.taskCompletionSummary}
                        </p>
                      )}
                    </div>
                  )}

                {applicantDrawer.candidateReadiness && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--paper-raised)] px-3 py-1 font-mono text-xs font-semibold text-[var(--ink)] tabular-nums">
                        <BookOpen className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                        {applicantDrawer.candidateReadiness.gateReadCount}/
                        {applicantDrawer.candidateReadiness.gateRequiredCount} Required Readings
                      </span>
                      {applicantDrawer.candidateReadiness.bestInterviewScore != null && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] px-3 py-1 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                          <Award className="h-3.5 w-3.5" strokeWidth={1.75} />
                          AI Viva: {applicantDrawer.candidateReadiness.bestInterviewScore}/100
                        </span>
                      )}
                    </div>

                    {(applicantDrawer.candidateReadiness.literatureScore != null ||
                      applicantDrawer.candidateReadiness.technicalScore != null ||
                      applicantDrawer.candidateReadiness.alignmentScore != null) && (
                      <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-xs tabular-nums">
                        <div className="rounded-xl bg-[var(--paper-raised)] p-2">
                          <div className="text-[10px] font-sans text-[var(--ink-faint)]">Literature</div>
                          <div className="font-semibold text-[var(--ink)]">
                            {applicantDrawer.candidateReadiness.literatureScore ?? 0}/100
                          </div>
                        </div>
                        <div className="rounded-xl bg-[var(--paper-raised)] p-2">
                          <div className="text-[10px] font-sans text-[var(--ink-faint)]">Technical</div>
                          <div className="font-semibold text-[var(--ink)]">
                            {applicantDrawer.candidateReadiness.technicalScore ?? 0}/100
                          </div>
                        </div>
                        <div className="rounded-xl bg-[var(--paper-raised)] p-2">
                          <div className="text-[10px] font-sans text-[var(--ink-faint)]">Alignment</div>
                          <div className="font-semibold text-[var(--ink)]">
                            {applicantDrawer.candidateReadiness.alignmentScore ?? 0}/100
                          </div>
                        </div>
                      </div>
                    )}

                    {applicantDrawer.candidateReadiness.readinessBrief && (
                      <div className="rounded-xl bg-[var(--paper-raised)] p-3.5 text-xs leading-relaxed text-[var(--ink)] whitespace-pre-line">
                        <div className="mb-1 font-semibold text-[var(--oxford)]">Readiness Brief</div>
                        {applicantDrawer.candidateReadiness.readinessBrief}
                      </div>
                    )}
                  </>
                )}
              </div>
            </DSection>
          )}

          {applicantDrawer.message && (
            <DSection
              title="Candidate statement"
              index={applicantDrawer.candidateReadiness ? "03" : "02"}
            >
              <blockquote
                className="whitespace-pre-wrap border-l-2 pl-4 text-sm leading-relaxed text-[var(--ink-soft)]"
                style={{ borderColor: "var(--oxford)" }}
              >
                {applicantDrawer.message}
              </blockquote>
            </DSection>
          )}
        </ActionDrawer>
      )}

      <Confirm
        open={!!confirmReview}
        onClose={() => setConfirmReview(null)}
        onConfirm={doReview}
        title={
          confirmReview?.status === "APPROVED"
            ? "Shortlist this applicant?"
            : "Decline this applicant?"
        }
        body={
          confirmReview?.status === "APPROVED"
            ? "The applicant will be marked as approved for collaboration."
            : "The applicant will receive a status update that their request was declined."
        }
        confirmLabel={
          reviewing
            ? "Updating..."
            : confirmReview?.status === "APPROVED"
            ? "Confirm shortlist"
            : "Confirm decline"
        }
        danger={confirmReview?.status === "REJECTED"}
      />

      {editQ && (
        <ActionDrawer
          open={!!editQ}
          onClose={() => setEditQ(null)}
          kicker={`Question ${editQ.si + 1}.${editQ.qi + 1}`}
          title="Edit screening question"
          footer={
            <>
              <PillButton variant="ghost" onClick={() => setEditQ(null)}>
                Cancel
              </PillButton>
              <PillButton
                variant="accent"
                withIcon={false}
                onClick={() => {
                  const updated = exam.map((s, k) =>
                    k === editQ.si
                      ? {
                          ...s,
                          questions: s.questions.map((qq, qi) =>
                            qi === editQ.qi ? { q: editQ.q, type: editQ.type } : qq
                          ),
                        }
                      : s
                  );
                  setExam(updated);
                  saveExam(updated);
                  toast("Question updated", "ok");
                  setEditQ(null);
                }}
              >
                Save question
              </PillButton>
            </>
          }
        >
          <DSection title="Prompt" index="01">
            <DField
              label="Question"
              value={editQ.q}
              onChange={(q) => setEditQ({ ...editQ, q })}
              textarea
            />
            <DField
              label="Answer type"
              value={editQ.type}
              onChange={(t) => setEditQ({ ...editQ, type: t })}
              options={["short", "long", "select"]}
            />
          </DSection>
        </ActionDrawer>
      )}

      <ActionDrawer
        open={addSection}
        onClose={() => setAddSection(false)}
        kicker="New Section"
        title="Add a screening section"
        footer={
          <>
            <PillButton variant="ghost" onClick={() => setAddSection(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              onClick={() => {
                const title = newSectionTitle.trim() || "New Section";
                const updated = [...exam, { title, questions: [] }];
                setExam(updated);
                saveExam(updated);
                toast("Section added", "ok");
                setAddSection(false);
              }}
            >
              Add section
            </PillButton>
          </>
        }
      >
        <DSection title="Section title" index="01">
          <DField
            label="Section heading"
            value={newSectionTitle}
            onChange={setNewSectionTitle}
            placeholder="Part III: Methodology"
          />
        </DSection>
      </ActionDrawer>
    </main>
  );
}

function OpeningDrawer({
  open,
  editing,
  onClose,
  onSave,
}: {
  open: boolean;
  editing?: ResearchProjectDto;
  onClose: () => void;
  onSave: (data: Partial<ResearchProjectDto>) => void;
}) {
  const [v, setV] = useState<Partial<ResearchProjectDto>>({
    title: "",
    description: "",
    requiredSkills: "",
    tags: "",
    lab: "",
    institution: "",
    openings: 1,
    field: "Computer Science",
    deadline: "",
    imageUrl: "",
  });

  useEffect(() => {
    if (editing) {
      setV({
        title: editing.title ?? "",
        description: editing.description ?? "",
        requiredSkills: editing.requiredSkills ?? "",
        tags: editing.tags ?? "",
        lab: editing.lab ?? "",
        institution: editing.institution ?? "",
        openings: editing.openings ?? 1,
        field: editing.field ?? "Computer Science",
        deadline: editing.deadline ?? "",
        imageUrl: editing.imageUrl ?? "",
      });
    } else {
      setV({
        title: "",
        description: "",
        requiredSkills: "",
        tags: "",
        lab: "",
        institution: "",
        openings: 1,
        field: "Computer Science",
        deadline: "",
        imageUrl: "",
      });
    }
  }, [open, editing?.id]);

  return (
    <ActionDrawer
      open={open}
      onClose={onClose}
      kicker={editing ? "Edit Position" : "New Position"}
      title={editing ? "Edit research position" : "Open a new research position"}
      footer={
        <>
          <PillButton variant="ghost" onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton variant="accent" withIcon={false} onClick={() => onSave(v)}>
            {editing ? "Save changes" : "Publish position"}
          </PillButton>
        </>
      }
    >
      <DSection title="Identity" index="01">
        <DField
          label="Project title *"
          value={v.title ?? ""}
          onChange={(t) => setV({ ...v, title: t })}
          placeholder="Single-cell atlas of cortical organoids"
        />
        <DGrid>
          <DField label="Lab" value={v.lab ?? ""} onChange={(t) => setV({ ...v, lab: t })} />
          <DField
            label="Field"
            value={v.field ?? ""}
            onChange={(t) => setV({ ...v, field: t })}
            options={[
              "Computer Science",
              "Machine Learning",
              "Environmental Engineering",
              "Earth Sciences",
              "Life Sciences",
              "Public Health",
              "Engineering",
              "Humanities",
              "Social Sciences",
            ]}
          />
        </DGrid>
        <DField
          label="Institution"
          value={v.institution ?? ""}
          onChange={(t) => setV({ ...v, institution: t })}
        />
      </DSection>
      <DSection title="Terms" index="02">
        <DGrid>
          <DField
            label="Openings"
            value={String(v.openings ?? 1)}
            onChange={(t) => setV({ ...v, openings: parseInt(t, 10) || 1 })}
            type="number"
          />
          <DField
            label="Deadline"
            value={v.deadline ?? ""}
            onChange={(t) => setV({ ...v, deadline: t })}
            type="date"
          />
        </DGrid>
      </DSection>
      <DSection title="Details" index="03">
        <DField
          label="Description"
          value={v.description ?? ""}
          onChange={(t) => setV({ ...v, description: t })}
          textarea
        />
        <DField
          label="Required skills"
          value={v.requiredSkills ?? ""}
          onChange={(t) => setV({ ...v, requiredSkills: t })}
          placeholder="Python, PyTorch, hydrologic modeling"
        />
        <DField
          label="Tags (comma-separated)"
          value={v.tags ?? ""}
          onChange={(t) => setV({ ...v, tags: t })}
        />
      </DSection>
    </ActionDrawer>
  );
}

function PiPitchCampaignDrawer({
  open,
  projects,
  onClose,
  onCreated,
}: {
  open: boolean;
  projects: ResearchProjectDto[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [field, setField] = useState("Computer Science");
  const [institution, setInstitution] = useState("");
  const [lab, setLab] = useState("");
  const [linkedProjectId, setLinkedProjectId] = useState("");
  const [goalAmount, setGoalAmount] = useState("15000");
  const [deadline, setDeadline] = useState("");
  const [publicSummary, setPublicSummary] = useState("");
  const [methodology, setMethodology] = useState("");
  const [ethics, setEthics] = useState("");
  const [findings, setFindings] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [ndaRequired, setNdaRequired] = useState(false);
  const [budgetItems] = useState<BudgetItemDto[]>([
    { category: "Instrumentation & compute", amountUsd: 9000, rationale: "Core lab assays and hardware" },
    { category: "Graduate RA stipends", amountUsd: 6000, rationale: "Student researcher support" },
  ]);
  const [milestones] = useState<MilestoneItemDto[]>([
    {
      phase: "Phase 1",
      title: "Protocol calibration & benchmark",
      targetAmountUsd: 7500,
      deliverable: "Validated pilot dataset",
      completed: false,
    },
    {
      phase: "Phase 2",
      title: "Open verification release",
      targetAmountUsd: 15000,
      deliverable: "Open repository and manuscript",
      completed: false,
    },
  ]);

  const handleSubmit = async () => {
    const goal = Number(goalAmount);
    if (!title.trim() || !goal || goal < 50) {
      toast("Enter a campaign title and a goal of at least $50.", "err");
      return;
    }
    setSaving(true);
    try {
      await fundingCreateCampaign({
        title: title.trim(),
        tagline: tagline.trim() || undefined,
        field,
        institution: institution.trim() || undefined,
        lab: lab.trim() || undefined,
        linkedProjectId: linkedProjectId ? Number(linkedProjectId) : null,
        goalAmountUsd: goal,
        deadline: deadline || undefined,
        publicSummary: publicSummary.trim() || undefined,
        budgetItems,
        milestones,
        methodologyDisclosure: methodology.trim() || undefined,
        ethicsAndRisksDisclosure: ethics.trim() || undefined,
        preliminaryFindings: findings.trim() || undefined,
        dataRepoUrl: repoUrl.trim() || undefined,
        ndaRequiredForDeepDetails: ndaRequired,
      });
      toast("Lab funding campaign published", "ok");
      setTitle("");
      setTagline("");
      setPublicSummary("");
      onCreated();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to publish campaign.", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ActionDrawer
      open={open}
      onClose={onClose}
      kicker="Lab Grant Proposal"
      title="Pitch a research funding campaign"
      footer={
        <>
          <PillButton variant="ghost" onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton variant="accent" withIcon={false} disabled={saving} onClick={handleSubmit}>
            {saving ? "Publishing..." : "Publish campaign"}
          </PillButton>
        </>
      }
    >
      <DSection index="01" title="Campaign essentials">
        <DField label="Campaign title *" value={title} onChange={setTitle} />
        <DField label="Tagline" value={tagline} onChange={setTagline} />
        <DGrid>
          <DField
            label="Field"
            value={field}
            onChange={setField}
            options={[
              "Computer Science",
              "Environmental Engineering",
              "Earth Sciences",
              "Machine Learning",
              "Public Health",
              "Life Sciences",
            ]}
          />
          <DField label="Goal amount (USD) *" value={goalAmount} onChange={setGoalAmount} type="number" />
        </DGrid>
        <DGrid>
          <DField label="Institution" value={institution} onChange={setInstitution} />
          <DField label="Lab" value={lab} onChange={setLab} />
        </DGrid>
        <DField label="Target deadline" value={deadline} onChange={setDeadline} type="date" />
        {projects.length > 0 && (
          <div className="space-y-1.5 pt-2">
            <label htmlFor="pi-linked-proj" className="block text-xs font-semibold text-[var(--ink-soft)]">
              Link to open research project (optional)
            </label>
            <select
              id="pi-linked-proj"
              value={linkedProjectId}
              onChange={(e) => setLinkedProjectId(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none"
            >
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </DSection>

      <DSection index="02" title="Scientific disclosure">
        <DField label="Public summary" value={publicSummary} onChange={setPublicSummary} textarea />
        <DField label="Experimental methodology" value={methodology} onChange={setMethodology} textarea />
        <DField label="Ethics, IRB & risks" value={ethics} onChange={setEthics} textarea />
        <DField label="Preliminary pilot findings" value={findings} onChange={setFindings} textarea />
        <DField label="Open repository URL" value={repoUrl} onChange={setRepoUrl} />
        <label className="flex items-center gap-2.5 pt-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
          <input
            type="checkbox"
            checked={ndaRequired}
            onChange={(e) => setNdaRequired(e.target.checked)}
            className="accent-[var(--oxford)]"
          />
          <span>Require 1-click non-commercial evaluation NDA for deep methodology &amp; pilot data</span>
        </label>
      </DSection>
    </ActionDrawer>
  );
}

function PiLabReportDrawer({
  campaign,
  onClose,
  onPublished,
}: {
  campaign: FundingCampaignSummaryDto | null;
  onClose: () => void;
  onPublished: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [whatWeDid, setWhatWeDid] = useState("");
  const [findings, setFindings] = useState("");
  const [spendSummary, setSpendSummary] = useState("");
  const [nextMilestone, setNextMilestone] = useState("");

  useEffect(() => {
    if (campaign) {
      setTitle("");
      setWhatWeDid("");
      setFindings("");
      setSpendSummary("");
      setNextMilestone("");
    }
  }, [campaign?.id]);

  const handlePublish = async () => {
    if (!campaign) return;
    if (!title.trim() || !whatWeDid.trim()) {
      toast("Report title and progress summary are required.", "err");
      return;
    }
    setSaving(true);
    try {
      await fundingPublishLabUpdate(campaign.id, {
        title: title.trim(),
        whatWeDid: whatWeDid.trim(),
        findings: findings.trim() || undefined,
        spendSummary: spendSummary.trim() || undefined,
        nextMilestone: nextMilestone.trim() || undefined,
      });
      toast("Lab report published to backers", "ok");
      onPublished();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to publish lab report.", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ActionDrawer
      open={!!campaign}
      onClose={onClose}
      kicker="Backer Progress Update"
      title={campaign ? `Post report: ${campaign.title}` : "Post lab report"}
      footer={
        <>
          <PillButton variant="ghost" onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton variant="accent" withIcon={false} disabled={saving} onClick={handlePublish}>
            {saving ? "Publishing..." : "Publish lab report"}
          </PillButton>
        </>
      }
    >
      <DSection index="01" title="Field run & milestone summary">
        <DField label="Report title *" value={title} onChange={setTitle} />
        <DField label="What the lab completed *" value={whatWeDid} onChange={setWhatWeDid} textarea />
        <DField label="Quantitative findings (optional)" value={findings} onChange={setFindings} textarea />
        <DGrid>
          <DField label="Spend summary" value={spendSummary} onChange={setSpendSummary} />
          <DField label="Next milestone" value={nextMilestone} onChange={setNextMilestone} />
        </DGrid>
      </DSection>
    </ActionDrawer>
  );
}

function PiBlogDrawer({
  open,
  editing,
  projects,
  campaigns,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing?: BlogPostDto;
  projects: ResearchProjectDto[];
  campaigns: FundingCampaignSummaryDto[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [category, setCategory] = useState<BlogCategory>("RESEARCH_NOTE");
  const [tags, setTags] = useState("");
  const [institution, setInstitution] = useState("");
  const [linkedProjectId, setLinkedProjectId] = useState("");
  const [linkedCampaignId, setLinkedCampaignId] = useState("");

  useEffect(() => {
    if (editing) {
      setTitle(editing.title ?? "");
      setSummary(editing.summary ?? "");
      setBodyMarkdown(editing.bodyMarkdown ?? "");
      setCategory(editing.category ?? "RESEARCH_NOTE");
      setTags((editing.tags ?? []).join(", "));
      setInstitution(editing.institution ?? "");
      setLinkedProjectId(editing.linkedProjectId != null ? String(editing.linkedProjectId) : "");
      setLinkedCampaignId(editing.linkedCampaignId != null ? String(editing.linkedCampaignId) : "");
    } else {
      setTitle("");
      setSummary("");
      setBodyMarkdown("");
      setCategory("RESEARCH_NOTE");
      setTags("");
      setInstitution("");
      setLinkedProjectId("");
      setLinkedCampaignId("");
    }
  }, [open, editing?.id]);

  const handleSave = async () => {
    if (!title.trim() || !summary.trim() || !bodyMarkdown.trim()) {
      toast("Title, summary, and Markdown body are required.", "err");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        summary: summary.trim(),
        bodyMarkdown: bodyMarkdown.trim(),
        category,
        tags: tags.trim() || undefined,
        institution: institution.trim() || undefined,
        linkedProjectId: linkedProjectId ? Number(linkedProjectId) : null,
        linkedCampaignId: linkedCampaignId ? Number(linkedCampaignId) : null,
      };
      if (editing) {
        await blogsUpdate(editing.id, payload);
        toast("Lab blog post updated", "ok");
      } else {
        await blogsCreate(payload);
        toast("Lab blog post published", "ok");
      }
      onSaved();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not save blog post.", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ActionDrawer
      open={open}
      onClose={onClose}
      kicker={editing ? "Edit Lab Note" : "New Lab Note"}
      title={editing ? "Edit scholarly blog post" : "Publish a lab blog post"}
      footer={
        <>
          <PillButton variant="ghost" onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton variant="accent" withIcon={false} disabled={saving} onClick={handleSave}>
            {saving ? "Saving..." : editing ? "Save changes" : "Publish post"}
          </PillButton>
        </>
      }
    >
      <DSection index="01" title="Article metadata">
        <DField label="Title *" value={title} onChange={setTitle} />
        <DField label="Abstract / summary *" value={summary} onChange={setSummary} textarea />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pi-blog-cat" className="block text-xs font-semibold text-[var(--ink-soft)]">
              Category
            </label>
            <select
              id="pi-blog-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as BlogCategory)}
              className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none"
            >
              {BLOG_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <DField label="Institution" value={institution} onChange={setInstitution} />
        </div>
        <DField label="Tags (comma-separated)" value={tags} onChange={setTags} />
      </DSection>

      <DSection index="02" title="Markdown body & lab links">
        <DField
          label="Body (Markdown supported) *"
          value={bodyMarkdown}
          onChange={setBodyMarkdown}
          textarea
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="space-y-1.5">
            <label htmlFor="pi-blog-proj" className="block text-xs font-semibold text-[var(--ink-soft)]">
              Linked lab project
            </label>
            <select
              id="pi-blog-proj"
              value={linkedProjectId}
              onChange={(e) => setLinkedProjectId(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none"
            >
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pi-blog-camp" className="block text-xs font-semibold text-[var(--ink-soft)]">
              Linked funding campaign
            </label>
            <select
              id="pi-blog-camp"
              value={linkedCampaignId}
              onChange={(e) => setLinkedCampaignId(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none"
            >
              <option value="">None</option>
              {campaigns.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </DSection>
    </ActionDrawer>
  );
}

function FacultyProfileSection() {
  const toast = useToast();
  const [fp, setFp] = useState<FacultyProfileDto>({
    expertise: "",
    department: "",
    researchInterests: "",
    website: "",
    linkedIn: "",
    taughtCourses: "",
    publications: "",
    bio: "",
  });
  const [sp, setSp] = useState<{
    academicTitle: string;
    institution: string;
    orcidId: string;
    googleScholarUrl: string;
    officeHours: string;
    hIndex: string;
    citationsCount: string;
  }>({
    academicTitle: "",
    institution: "",
    orcidId: "",
    googleScholarUrl: "",
    officeHours: "",
    hIndex: "",
    citationsCount: "",
  });
  const [preservedScholarly, setPreservedScholarly] = useState<ScholarlyProfileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      usersSettingsGet().catch(() => null),
      facultyProfileGet().catch(() => null),
    ])
      .then(([settings, fac]) => {
        if (cancelled) return;
        const resolvedFp = fac ?? settings?.facultyProfile ?? {};
        const resolvedSp = settings?.scholarlyProfile ?? null;
        setPreservedScholarly(resolvedSp);

        setFp({
          expertise: resolvedFp.expertise ?? "",
          department: resolvedFp.department ?? resolvedSp?.department ?? "",
          researchInterests: resolvedFp.researchInterests ?? "",
          website: resolvedFp.website ?? resolvedSp?.websiteUrl ?? "",
          linkedIn: resolvedFp.linkedIn ?? resolvedSp?.linkedInUrl ?? "",
          taughtCourses: resolvedFp.taughtCourses ?? "",
          publications: resolvedFp.publications ?? "",
          bio: resolvedFp.bio ?? resolvedSp?.bio ?? "",
        });

        setSp({
          academicTitle: resolvedSp?.academicTitle ?? "",
          institution: resolvedSp?.institution ?? "",
          orcidId: resolvedSp?.orcidId ?? "",
          googleScholarUrl: resolvedSp?.googleScholarUrl ?? "",
          officeHours: resolvedSp?.officeHours ?? "",
          hIndex: resolvedSp?.hIndex != null ? String(resolvedSp.hIndex) : "",
          citationsCount:
            resolvedSp?.citationsCount != null ? String(resolvedSp.citationsCount) : "",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const parsedH = sp.hIndex.trim() !== "" ? parseInt(sp.hIndex, 10) : null;
      const parsedCit =
        sp.citationsCount.trim() !== "" ? parseInt(sp.citationsCount, 10) : null;

      // Save both FacultyProfile (explicitly preserving publications!) and ScholarlyProfile
      await Promise.all([
        facultyProfilePut({
          expertise: fp.expertise,
          department: fp.department,
          researchInterests: fp.researchInterests,
          website: fp.website,
          linkedIn: fp.linkedIn,
          taughtCourses: fp.taughtCourses,
          publications: fp.publications ?? "",
          bio: fp.bio,
        }),
        usersSettingsUpdate({
          facultyProfile: {
            expertise: fp.expertise,
            department: fp.department,
            researchInterests: fp.researchInterests,
            website: fp.website,
            linkedIn: fp.linkedIn,
            taughtCourses: fp.taughtCourses,
            publications: fp.publications ?? "",
            bio: fp.bio,
          },
          scholarlyProfile: {
            ...preservedScholarly,
            academicTitle: sp.academicTitle.trim() || null,
            institution: sp.institution.trim() || null,
            department: fp.department?.trim() || null,
            orcidId: sp.orcidId.trim() || null,
            googleScholarUrl: sp.googleScholarUrl.trim() || null,
            websiteUrl: fp.website?.trim() || null,
            linkedInUrl: fp.linkedIn?.trim() || null,
            officeHours: sp.officeHours.trim() || null,
            hIndex: parsedH != null && !Number.isNaN(parsedH) ? parsedH : null,
            citationsCount:
              parsedCit != null && !Number.isNaN(parsedCit) ? parsedCit : null,
            bio: fp.bio?.trim() || null,
          },
        }),
      ]);
      toast("Academic profile & scholarly identifiers saved", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Save failed.", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="!text-xl !font-bold text-[var(--ink)]">Public academic profile &amp; CV</h2>
          <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
            Displayed on your public Faculty Hub, ORCID badge strip, and research discovery cards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {sp.orcidId.trim() && <OrcidBadge orcid={sp.orcidId} compact />}
          <PillButton
            variant="accent"
            withIcon={false}
            onClick={handleSave}
            disabled={saving || loading}
          >
            {saving ? "Saving..." : "Save profile"}
          </PillButton>
        </div>
      </header>

      {loading && <Skeleton lines={5} />}
      {!loading && (
        <div className="mt-6 space-y-6">
          <DGrid>
            <DField
              label="Academic title"
              value={sp.academicTitle}
              onChange={(t) => setSp({ ...sp, academicTitle: t })}
              placeholder="e.g. Professor of Civil & Water Engineering"
            />
            <DField
              label="Institution"
              value={sp.institution}
              onChange={(t) => setSp({ ...sp, institution: t })}
              placeholder="e.g. BUET"
            />
          </DGrid>

          <DGrid>
            <DField
              label="Department"
              value={fp.department ?? ""}
              onChange={(t) => setFp({ ...fp, department: t })}
            />
            <DField
              label="Area of expertise"
              value={fp.expertise ?? ""}
              onChange={(t) => setFp({ ...fp, expertise: t })}
            />
          </DGrid>

          <DGrid>
            <DField
              label="ORCID iD"
              value={sp.orcidId}
              onChange={(t) => setSp({ ...sp, orcidId: t })}
              placeholder="0000-0002-1825-0097"
            />
            <DField
              label="Google Scholar URL"
              value={sp.googleScholarUrl}
              onChange={(t) => setSp({ ...sp, googleScholarUrl: t })}
              placeholder="https://scholar.google.com/citations?user=..."
            />
          </DGrid>

          <DGrid>
            <DField
              label="h-index"
              value={sp.hIndex}
              onChange={(t) => setSp({ ...sp, hIndex: t })}
              type="number"
              placeholder="e.g. 24"
            />
            <DField
              label="Total citations"
              value={sp.citationsCount}
              onChange={(t) => setSp({ ...sp, citationsCount: t })}
              type="number"
              placeholder="e.g. 1840"
            />
          </DGrid>

          <DGrid>
            <DField
              label="Office hours & timezone"
              value={sp.officeHours}
              onChange={(t) => setSp({ ...sp, officeHours: t })}
              placeholder="e.g. Tue & Thu 15:00-16:30 UTC+6"
            />
            <DField
              label="Lab website"
              value={fp.website ?? ""}
              onChange={(t) => setFp({ ...fp, website: t })}
            />
          </DGrid>

          <DGrid>
            <DField
              label="Research interests"
              value={fp.researchInterests ?? ""}
              onChange={(t) => setFp({ ...fp, researchInterests: t })}
              placeholder="Hydrologic forecasting, sensor networks, interpretable ML"
            />
            <DField
              label="LinkedIn URL"
              value={fp.linkedIn ?? ""}
              onChange={(t) => setFp({ ...fp, linkedIn: t })}
            />
          </DGrid>

          <DField
            label="Courses taught"
            value={fp.taughtCourses ?? ""}
            onChange={(t) => setFp({ ...fp, taughtCourses: t })}
          />

          <DField
            label="Selected publications (preserved across all profile saves)"
            value={fp.publications ?? ""}
            onChange={(t) => setFp({ ...fp, publications: t })}
            textarea
            placeholder="List key peer-reviewed articles, DOIs, or conference papers (one per line)."
          />

          <DField
            label="Short scholarly biography"
            value={fp.bio ?? ""}
            onChange={(t) => setFp({ ...fp, bio: t })}
            textarea
          />
        </div>
      )}
    </BezelCard>
  );
}
