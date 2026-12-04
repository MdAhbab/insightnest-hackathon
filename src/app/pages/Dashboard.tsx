import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bell,
  Bookmark,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileCheck2,
  LayoutDashboard,
  Settings as SettingsIcon,
  Trash2,
  User,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { AcademicTools, InsightChart } from "../components/AcademicInsights";
import { useRouter } from "../router";
import { SplitFlap } from "../components/SplitFlap";
import { ActionDrawer, Confirm, DField, DSection } from "../components/ActionDrawer";
import { useToast } from "../components/Toast";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useSavedItems } from "../hooks/useSavedItems";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  ScrollableTabRow,
  formatAcademicGreeting,
} from "../components/AcademicPrimitives";
import {
  programApplicationsMe,
  scholarshipApplicationsMe,
  programApplicationUpdate,
  scholarshipApplicationUpdate,
  programApplicationWithdraw,
  scholarshipApplicationWithdraw,
  notificationsList,
  notificationsMarkRead,
  notificationsReadAll,
  agentDigest,
  learnerProfileGet,
  learnerProfilePut,
  usersSettingsGet,
  type ProgramApplicationDto,
  type ScholarshipApplicationDto,
  type SavedItemDto,
  type SavedItemType,
  type NotificationDto,
  type DigestResponse,
  type LearnerProfileDto,
} from "../api/endpoints";

const TABS = [
  { key: "overview", label: "Overview", Icon: LayoutDashboard },
  { key: "applications", label: "Applications", Icon: FileCheck2 },
  { key: "saved", label: "Saved", Icon: Bookmark },
  { key: "notifications", label: "Notifications", Icon: Bell },
  { key: "digest", label: "Digest", Icon: CalendarClock },
  { key: "profile", label: "Profile", Icon: User },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const SAVED_TYPE_META: Record<
  SavedItemType,
  { label: string; plural: string; fallbackRoute: (id: number) => string }
> = {
  UNIVERSITY: {
    label: "University",
    plural: "Universities",
    fallbackRoute: (id) => `#/universities/${id}`,
  },
  PROGRAM: {
    label: "Programme",
    plural: "Programmes",
    fallbackRoute: (id) => `#/programs/${id}`,
  },
  SCHOLARSHIP: {
    label: "Scholarship",
    plural: "Scholarships",
    fallbackRoute: (id) => `#/scholarships/${id}`,
  },
  RESEARCH_PROJECT: {
    label: "Research Project",
    plural: "Research",
    fallbackRoute: (id) => `#/research/${id}`,
  },
  WEBINAR: {
    label: "Webinar",
    plural: "Webinars",
    fallbackRoute: (id) => `#/webinars/${id}`,
  },
  RESOURCE: {
    label: "Library Resource",
    plural: "Resources",
    fallbackRoute: (id) => `#/resources/${id}`,
  },
  BLOG_POST: {
    label: "Field Note",
    plural: "Field Notes",
    fallbackRoute: (id) => `#/blogs/${id}`,
  },
  FUNDING_CAMPAIGN: {
    label: "Funding Campaign",
    plural: "Funding",
    fallbackRoute: (id) => `#/funding/${id}`,
  },
  VENUE: {
    label: "Academic Venue",
    plural: "Venues",
    fallbackRoute: () => "#/publishing?stage=discover",
  },
};

const ALL_SAVED_TYPES = Object.keys(SAVED_TYPE_META) as SavedItemType[];

type AppRow = {
  id: number;
  targetId: number;
  ref: string;
  kind: "program" | "scholarship";
  title: string;
  subtitle?: string;
  submitted: string;
  updated?: string;
  status: string;
  displayStatus: string;
  educationSummary: string;
  statement: string;
  supportingDocumentPath: string;
  notes: string;
};

function safeDate(iso?: string | null): string {
  if (!iso) return "Not listed";
  const formatted = fmtDate(iso);
  return formatted.replace(/[\u2013\u2014]/g, "-");
}

function titleCaseStatus(status: string): string {
  switch (status) {
    case "PENDING":
      return "Under Review";
    case "APPROVED":
      return "Accepted";
    case "NEEDS_INFO":
      return "Needs Info";
    case "REJECTED":
      return "Rejected";
    case "WITHDRAWN":
      return "Withdrawn";
    default:
      if (!status) return "Pending";
      return status
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function buildRows(
  progApps: ProgramApplicationDto[],
  scholApps: ScholarshipApplicationDto[]
): AppRow[] {
  const rows: AppRow[] = [];
  for (const a of progApps) {
    rows.push({
      id: a.id,
      targetId: a.program.id,
      ref: `AP-${String(a.id).padStart(3, "0")}`,
      kind: "program",
      title: a.program.name,
      subtitle: a.program.university?.name,
      submitted: safeDate(a.createdAt),
      updated: a.updatedAt ? safeDate(a.updatedAt) : undefined,
      status: a.status,
      displayStatus: titleCaseStatus(a.status),
      educationSummary: a.educationSummary ?? "",
      statement: a.statementOfPurpose ?? "",
      supportingDocumentPath: a.supportingDocumentPath ?? "",
      notes: (a.notes ?? "").replace(/[\u2013\u2014]/g, "-"),
    });
  }
  for (const a of scholApps) {
    rows.push({
      id: a.id,
      targetId: a.scholarship.id,
      ref: `SC-${String(a.id).padStart(3, "0")}`,
      kind: "scholarship",
      title: a.scholarship.title,
      subtitle: a.scholarship.funder ?? undefined,
      submitted: safeDate(a.createdAt),
      updated: a.updatedAt ? safeDate(a.updatedAt) : undefined,
      status: a.status,
      displayStatus: titleCaseStatus(a.status),
      educationSummary: a.educationSummary ?? "",
      statement: a.personalStatement ?? "",
      supportingDocumentPath: a.supportingDocumentPath ?? "",
      notes: (a.notes ?? "").replace(/[\u2013\u2014]/g, "-"),
    });
  }
  return rows;
}

function resolveSavedTitle(item: SavedItemDto): string {
  const cleaned = (item.title ?? "").replace(/[\u2013\u2014]/g, "-").trim();
  // Guard against legacy raw "University #1" placeholders
  if (cleaned && !/^[A-Za-z\s]+#\d+$/.test(cleaned)) {
    return cleaned;
  }
  const meta = SAVED_TYPE_META[item.itemType];
  return meta ? `Saved ${meta.label}` : "Saved Opportunity";
}

function resolveSavedRoute(item: SavedItemDto): string {
  const rawRoute = (item.route ?? "").trim();
  if (rawRoute) {
    return rawRoute.startsWith("#") ? rawRoute : `#${rawRoute.startsWith("/") ? "" : "/"}${rawRoute}`;
  }
  const meta = SAVED_TYPE_META[item.itemType];
  return meta ? meta.fallbackRoute(item.itemId) : "#/";
}

function Skeleton({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <div className={className}>
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="my-3 h-4 rounded-full motion-safe:animate-pulse"
          style={{ background: "var(--rule-strong)", width: `${85 - i * 12}%`, opacity: 0.55 }}
        />
      ))}
    </div>
  );
}

function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <CleanEmptyState
      title="Could not load data"
      description={message}
      action={
        <PillButton variant="ghost" onClick={onRetry}>
          Retry
        </PillButton>
      }
    />
  );
}

function statusPillStyle(status: string): { color: string; background: string } {
  if (status === "APPROVED") {
    return {
      color: "var(--moss)",
      background: "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
    };
  }
  if (status === "REJECTED") {
    return {
      color: "var(--oxblood)",
      background: "color-mix(in srgb, var(--oxblood) 12%, var(--paper-raised))",
    };
  }
  if (status === "NEEDS_INFO") {
    return {
      color: "var(--oxford)",
      background: "color-mix(in srgb, var(--oxford) 13%, var(--paper-raised))",
    };
  }
  return {
    color: "var(--ink-soft)",
    background: "var(--paper-deep)",
  };
}

export default function Dashboard() {
  const toast = useToast();
  const { session } = useSession();
  const { subscription, isPro } = useSubscription();
  const { query } = useRouter();
  const {
    items: saved,
    loading: savedLoading,
    removeById: removeSavedById,
    clearAll: clearAllSaved,
    refresh: refreshSaved,
  } = useSavedItems();

  const [tab, setTab] = useState<TabKey>(
    () => TABS.find((t) => t.key === query.get("tab"))?.key ?? "overview"
  );
  const [savedFilter, setSavedFilter] = useState<"ALL" | SavedItemType>("ALL");
  const [confirmClearSaved, setConfirmClearSaved] = useState(false);

  useEffect(() => {
    const requested = TABS.find((t) => t.key === query.get("tab"));
    setTab(requested ? requested.key : "overview");
  }, [query]);

  const selectTab = useCallback((nextTab: TabKey) => {
    setTab(nextTab);
    const targetHash = nextTab === "overview" ? "#/dashboard" : `#/dashboard?tab=${nextTab}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, "", targetHash);
    }
  }, []);

  const [appRows, setAppRows] = useState<AppRow[]>([]);
  const [appsLoading, setAppsLoading] = useState(true);
  const [appsError, setAppsError] = useState("");

  const [notifs, setNotifs] = useState<NotificationDto[]>([]);
  const [notifsLoading, setNotifsLoading] = useState(true);
  const [notifsError, setNotifsError] = useState("");

  const [digest, setDigest] = useState<DigestResponse | null>(null);
  const [digestLoading, setDigestLoading] = useState(true);
  const [digestError, setDigestError] = useState("");

  const [dossierProfile, setDossierProfile] = useState<LearnerProfileDto | null>(null);
  const [orcidId, setOrcidId] = useState<string>("");

  const [viewAppId, setViewAppId] = useState<string | null>(null);
  const [withdrawApp, setWithdrawApp] = useState<AppRow | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  const viewApp = useMemo(
    () => (viewAppId ? appRows.find((r) => r.ref === viewAppId) ?? null : null),
    [appRows, viewAppId]
  );

  const loadApps = useCallback(async () => {
    if (session.role !== "Learner") {
      setAppRows([]);
      setAppsLoading(false);
      return;
    }
    setAppsLoading(true);
    setAppsError("");
    try {
      const [prog, schol] = await Promise.all([
        programApplicationsMe(),
        scholarshipApplicationsMe(),
      ]);
      setAppRows(buildRows(prog, schol));
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        setAppRows([]);
      } else {
        setAppsError(e instanceof ApiError ? e.message : "Failed to load applications.");
      }
    } finally {
      setAppsLoading(false);
    }
  }, [session.role]);

  const loadNotifs = useCallback(async () => {
    setNotifsLoading(true);
    setNotifsError("");
    try {
      const data = await notificationsList({ page: 0, size: 50 });
      setNotifs(data.content);
    } catch (e) {
      setNotifsError(e instanceof ApiError ? e.message : "Failed to load notifications.");
    } finally {
      setNotifsLoading(false);
    }
  }, []);

  const loadDigest = useCallback(async () => {
    setDigestLoading(true);
    setDigestError("");
    try {
      const data = await agentDigest();
      setDigest(data);
    } catch (e) {
      setDigestError(e instanceof ApiError ? e.message : "Failed to load digest.");
    } finally {
      setDigestLoading(false);
    }
  }, []);

  const loadDossierReadiness = useCallback(async () => {
    try {
      const settings = await usersSettingsGet();
      setOrcidId(settings.scholarlyProfile?.orcidId ?? "");
      if (settings.learnerProfile) {
        setDossierProfile(settings.learnerProfile);
        return;
      }
    } catch {}
    if (session.role === "Learner") {
      try {
        const lp = await learnerProfileGet();
        setDossierProfile(lp);
      } catch {}
    }
  }, [session.role]);

  useEffect(() => {
    void loadApps();
    void refreshSaved();
    void loadNotifs();
    void loadDigest();
    void loadDossierReadiness();
  }, [loadApps, refreshSaved, loadNotifs, loadDigest, loadDossierReadiness]);

  const unreadNotifCount = notifs.filter((n) => !n.readAt).length;
  const digestUrgentCount = digest?.urgent.length ?? 0;

  const readiness = useMemo(() => {
    const checks = [
      {
        label: "Education history",
        done: Boolean(dossierProfile?.educationHistory?.trim()),
        actionTab: "profile" as const,
      },
      {
        label: "CGPA / marks",
        done: Boolean(dossierProfile?.cgpa?.trim()),
        actionTab: "profile" as const,
      },
      {
        label: "English / IELTS",
        done: Boolean(dossierProfile?.ieltsScore?.trim()),
        actionTab: "profile" as const,
      },
      {
        label: "Research projects",
        done: Boolean(dossierProfile?.projects?.trim()),
        actionTab: "profile" as const,
      },
      {
        label: "Publications",
        done: Boolean(dossierProfile?.publications?.trim()),
        actionTab: "profile" as const,
      },
      {
        label: "ORCID / Scholarly ID",
        done: Boolean(orcidId.trim()),
        href: "#/settings?s=identifiers",
      },
    ];
    const completed = checks.filter((c) => c.done).length;
    const pct = Math.round((completed / checks.length) * 100);
    return { checks, completed, total: checks.length, pct };
  }, [dossierProfile, orcidId]);

  const filteredSaved = useMemo(
    () => (savedFilter === "ALL" ? saved : saved.filter((s) => s.itemType === savedFilter)),
    [saved, savedFilter]
  );

  const handleWithdraw = async () => {
    if (!withdrawApp) return;
    setWithdrawing(true);
    try {
      if (withdrawApp.kind === "program") {
        await programApplicationWithdraw(withdrawApp.id);
      } else {
        await scholarshipApplicationWithdraw(withdrawApp.id);
      }
      toast("Application withdrawn", "info");
      setWithdrawApp(null);
      await loadApps();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Withdrawal failed.", "err");
    } finally {
      setWithdrawing(false);
    }
  };

  const greeting = (() => {
    const h = new Date().getHours();
    return h < 6 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  })();

  const greetingName = formatAcademicGreeting(session.name);

  const quickActions =
    session.role === "Funder"
      ? [
          {
            label: "Funder Portal",
            to: "#/funder",
            desc: "Inspect active grants, NDA dossiers, and chronological lab reports.",
          },
          {
            label: "Explore Labs & Faculty",
            to: "#/explore",
            desc: "Search universities, laboratories, and principal investigators.",
          },
          {
            label: "Academic Field Notes",
            to: "#/blogs",
            desc: "Read methodological notes and follow research teams.",
          },
        ]
      : [
          {
            label: "Explore & Search",
            to: "#/explore",
            desc: "Search universities, programmes, labs, faculty, and grants.",
          },
          {
            label: "Faculty & Interviews",
            to: "#/faculty",
            desc: "Complete prerequisite readings and rehearse faculty interviews.",
          },
          {
            label: "Publishing & Funding",
            to: "#/publishing",
            desc: "Match journals and conferences or explore 0% F&A research grants.",
          },
        ];

  return (
    <main id="main-content" className="min-w-0">
      <PageIntro
        kicker={`${session.role} Dashboard`}
        title={
          <>
            <span className="text-[var(--ink-soft)]">{greeting},</span> {greetingName}
          </>
        }
        lede="Manage applications, reviewer feedback, saved opportunities across all 9 catalogues, and upcoming Sentinel deadlines."
      />

      <section className="mx-auto grid max-w-[1280px] grid-cols-12 gap-6 px-5 pb-24 sm:px-8 md:gap-8">
        {/* Sidebar */}
        <aside className="sticky-rail col-span-12 space-y-5 lg:col-span-3">
          <BezelCard innerClassName="p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--paper-deep)] font-mono text-base font-bold text-[var(--oxford)]">
                {session.initial}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--ink)]">{session.name}</div>
                <div className="break-all text-[11px] leading-snug text-[var(--ink-faint)]">{session.email}</div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[var(--rule)] pt-3">
              <span className="inline-flex items-center rounded-full bg-[var(--paper-deep)] px-3 py-1 text-xs font-semibold text-[var(--oxford)]">
                {session.role}
              </span>
              <div className="flex items-center gap-3 text-xs font-semibold">
                <a
                  href="#/profile/me"
                  className="text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                >
                  Dossier
                </a>
                <a
                  href="#/settings"
                  className="text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                >
                  Settings
                </a>
              </div>
            </div>
          </BezelCard>

          {/* Mobile pill tabs inside ScrollableTabRow */}
          <div className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1 lg:hidden">
            <ScrollableTabRow ariaLabel="Dashboard sections">
              {TABS.map(({ key, label, Icon }) => {
                const active = key === tab;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTab(key)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                    {key === "notifications" && unreadNotifCount > 0 && (
                      <span className="rounded-full bg-[var(--oxford)] px-1.5 py-0.2 font-mono text-[10px] text-white tabular-nums">
                        {unreadNotifCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>

          {/* Desktop vertical nav */}
          <BezelCard className="hidden lg:block" innerClassName="p-2.5">
            <nav aria-label="Dashboard sections" className="space-y-1">
              {TABS.map(({ key, label, Icon }) => {
                const active = key === tab;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectTab(key)}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all"
                    style={{
                      background: active
                        ? "color-mix(in srgb, var(--oxford) 10%, var(--paper-raised))"
                        : "transparent",
                      color: active ? "var(--oxford)" : "var(--ink-soft)",
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="flex-1">{label}</span>
                    {key === "saved" && saved.length > 0 && (
                      <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                        {saved.length}
                      </span>
                    )}
                    {key === "notifications" && unreadNotifCount > 0 && (
                      <span className="rounded-full bg-[var(--oxford)] px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                        {unreadNotifCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </BezelCard>
        </aside>

        {/* Main Column */}
        <div className="col-span-12 space-y-7 lg:col-span-9">
          {/* Crisp font-mono tabular-nums Stat KPIs */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              {
                l: "Applications",
                n: appRows.length,
                p: 2,
                busy: appsLoading,
                error: appsError,
                targetTab: "applications" as TabKey,
              },
              {
                l: "Saved items",
                n: saved.length,
                p: 2,
                busy: savedLoading,
                error: "",
                targetTab: "saved" as TabKey,
              },
              {
                l: "Unread notices",
                n: unreadNotifCount,
                p: 2,
                busy: notifsLoading,
                error: notifsError,
                targetTab: "notifications" as TabKey,
              },
              {
                l: "Urgent deadlines",
                n: digestUrgentCount,
                p: 2,
                busy: digestLoading,
                error: digestError,
                targetTab: "digest" as TabKey,
              },
            ].map((s) => (
              <button
                key={s.l}
                type="button"
                onClick={() => selectTab(s.targetTab)}
                className="text-left"
              >
                <BezelCard interactive innerClassName="p-5">
                  <div className="text-xs font-medium text-[var(--ink-soft)]">{s.l}</div>
                  <div className="mt-3 font-mono text-3xl font-bold leading-none tracking-tight text-[var(--ink)] tabular-nums sm:text-4xl">
                    {s.busy ? "..." : s.error ? "00" : <SplitFlap value={s.n} pad={s.p} />}
                  </div>
                </BezelCard>
              </button>
            ))}
          </div>

          {/* Plan & Readiness Perks Card */}
          <BezelCard innerClassName="p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
                    <Award className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.8} aria-hidden="true" />
                    <span>Plan &amp; Readiness Perks</span>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold ${
                      isPro
                        ? "bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                        : "bg-[var(--paper-deep)] text-[var(--oxford)]"
                    }`}
                  >
                    {isPro ? "Researcher Pro" : "Free Scholar"}
                  </span>
                  {subscription.pppEligible && (
                    <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)]">
                      {isPro && subscription.billingCycle === "PPP_SCHOLAR"
                        ? "Regional PPP ($3.50/mo)"
                        : "PPP $3.50/mo eligible"}
                    </span>
                  )}
                </div>

                <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                  Embedded AI workflow credits:{" "}
                  <strong className="font-mono text-[var(--ink)] tabular-nums">
                    {isPro || subscription.unlimitedAi
                      ? "Unlimited"
                      : `${subscription.aiCreditsRemaining ?? 5} / ${
                          subscription.aiCreditsLimit ?? 5
                        } remaining`}
                  </strong>{" "}
                  · Includes Logistic Regression readiness scoring
                  {isPro
                    ? ", interactive What-If Simulator, and Reviewer Rebuttal Matrix."
                    : " (upgrade for interactive What-If Simulator and unlimited Viva rehearsals)."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <PillLink href="#/programs" variant="ghost" className="!px-3.5 !py-1.5 !text-xs">
                  What-If Simulator
                </PillLink>
                <PillLink
                  href="#/pricing"
                  variant={isPro ? "ghost" : "accent"}
                  className="!px-3.5 !py-1.5 !text-xs"
                >
                  {isPro ? "Manage plan" : "Upgrade to Pro"}
                </PillLink>
              </div>
            </div>
          </BezelCard>

          {/* Academic Dossier Readiness Bar (for Learners) */}
          {session.role === "Learner" && (
            <BezelCard innerClassName="surface-academic-aura p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--ink)]">
                      Academic Dossier Readiness
                    </h2>
                    <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                      {readiness.pct}% ({readiness.completed}/{readiness.total})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">
                    Powers personalized university matches, AI counsellor citations, and 1-click application pre-fill.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => selectTab("profile")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] transition-colors hover:border-[var(--oxford)]"
                >
                  <span>Complete dossier</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>

              <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--paper-deep)]">
                <div
                  className="h-full rounded-full transition-[width] duration-500 ease-[var(--ease-fluid)]"
                  style={{
                    width: `${Math.max(6, readiness.pct)}%`,
                    background: "linear-gradient(90deg, var(--oxford) 0%, #4F46E5 60%, var(--moss) 100%)",
                  }}
                />
              </div>

              <div className="mt-3.5 flex flex-wrap gap-2">
                {readiness.checks.map((item) =>
                  item.href ? (
                    <a
                      key={item.label}
                      href={item.href}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                        item.done
                          ? "bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] text-[var(--moss)]"
                          : "border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                      }`}
                    >
                      {item.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--oxford)]" />
                      )}
                      <span>{item.label}</span>
                    </a>
                  ) : (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => selectTab(item.actionTab ?? "profile")}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                        item.done
                          ? "bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] text-[var(--moss)]"
                          : "border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                      }`}
                    >
                      {item.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--oxford)]" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  )
                )}
              </div>
            </BezelCard>
          )}

          {/* Overview Tab */}
          {tab === "overview" && (
            <section className="space-y-8">
              <div className="grid min-w-0 gap-5 xl:grid-cols-2">
                <InsightChart
                  title="Your application pipeline"
                  description="Current status of your programme and scholarship submissions."
                  data={["PENDING", "NEEDS_INFO", "APPROVED", "REJECTED", "WITHDRAWN"].map(
                    (status) => ({
                      label: titleCaseStatus(status),
                      value: appRows.filter((a) => a.status === status).length,
                    })
                  )}
                  loading={appsLoading}
                  error={appsError}
                  onRetry={loadApps}
                />
                <InsightChart
                  title="Your opportunity shortlist"
                  description="Saved records grouped across scholarly catalogues."
                  data={[
                    {
                      label: "Universities",
                      value: saved.filter((s) => s.itemType === "UNIVERSITY").length,
                    },
                    {
                      label: "Programmes",
                      value: saved.filter((s) => s.itemType === "PROGRAM").length,
                    },
                    {
                      label: "Scholarships",
                      value: saved.filter((s) => s.itemType === "SCHOLARSHIP").length,
                    },
                    {
                      label: "Research projects",
                      value: saved.filter((s) => s.itemType === "RESEARCH_PROJECT").length,
                    },
                    {
                      label: "Funding & venues",
                      value: saved.filter(
                        (s) => s.itemType === "FUNDING_CAMPAIGN" || s.itemType === "VENUE"
                      ).length,
                    },
                    {
                      label: "Notes, webinars & library",
                      value: saved.filter(
                        (s) =>
                          s.itemType === "BLOG_POST" ||
                          s.itemType === "WEBINAR" ||
                          s.itemType === "RESOURCE"
                      ).length,
                    },
                  ]}
                  loading={savedLoading}
                />
              </div>

              <div>
                <h2 className="serif mb-4 text-xl font-medium text-[var(--ink)] sm:text-2xl">
                  Academic advisory tools
                </h2>
                <AcademicTools />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {quickActions.map((c) => (
                  <a key={c.label} href={c.to} className="block h-full">
                    <BezelCard interactive innerClassName="flex h-full flex-col justify-between p-5">
                      <div>
                        <h3 className="text-base font-semibold text-[var(--ink)]">{c.label}</h3>
                        <p className="mt-2 text-xs leading-relaxed text-[var(--ink-soft)]">{c.desc}</p>
                      </div>
                      <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                        Open <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                    </BezelCard>
                  </a>
                ))}
              </div>

              <BezelCard>
                <header className="flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                  <h2 className="text-lg font-semibold text-[var(--ink)]">Recent applications</h2>
                  <button
                    type="button"
                    onClick={() => selectTab("applications")}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    View all <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </header>
                {appsLoading && <Skeleton lines={3} className="py-4" />}
                {!appsLoading && appsError && (
                  <p className="py-4 text-sm text-[var(--oxblood)]">{appsError}</p>
                )}
                {!appsLoading && !appsError && appRows.length === 0 && (
                  <p className="py-6 text-sm text-[var(--ink-soft)]">
                    No applications submitted yet.{" "}
                    <a href="#/programs" className="font-semibold text-[var(--oxford)] hover:underline">
                      Browse programmes
                    </a>
                  </p>
                )}
                <ul className="divide-y divide-[var(--rule)]">
                  {appRows.slice(0, 4).map((a) => (
                    <li
                      key={a.ref}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setViewAppId(a.ref)}
                          className="block max-w-full truncate text-left text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                        >
                          {a.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-soft)]">
                          <span className="font-mono text-[11px] text-[var(--oxford)]">{a.ref}</span>
                          {a.subtitle && <span>· {a.subtitle}</span>}
                          {a.notes && (
                            <span className="font-medium text-[var(--oxford)]">
                              · Reviewer feedback posted
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold"
                        style={statusPillStyle(a.status)}
                      >
                        {a.displayStatus}
                      </span>
                    </li>
                  ))}
                </ul>
              </BezelCard>
            </section>
          )}

          {/* Applications Tab (Stacked BezelCard Mobile Cards on <768px + Clean Table on md+) */}
          {tab === "applications" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Applications
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                    Track status timelines, read committee feedback, and edit pending or clarification-requested submissions.
                  </p>
                </div>
                <PillLink href="#/programs" variant="accent">
                  Browse programmes
                </PillLink>
              </header>

              {appsLoading && <Skeleton lines={4} className="py-4" />}
              {!appsLoading && appsError && <ErrorRetry message={appsError} onRetry={loadApps} />}
              {!appsLoading && !appsError && appRows.length === 0 && (
                <div className="py-10 text-center">
                  <p className="text-sm text-[var(--ink-soft)]">
                    You have not submitted any applications yet.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    <PillLink href="#/programs" variant="primary">
                      Explore programmes
                    </PillLink>
                    <PillLink href="#/scholarships" variant="ghost">
                      Browse scholarships
                    </PillLink>
                  </div>
                </div>
              )}

              {!appsLoading && !appsError && appRows.length > 0 && (
                <>
                  {/* Mobile <768px Stacked Cards */}
                  <div className="mt-4 space-y-3 md:hidden">
                    {appRows.map((a) => {
                      const canEdit = a.status === "PENDING" || a.status === "NEEDS_INFO";
                      return (
                        <div
                          key={a.ref}
                          className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                              {a.ref}
                            </span>
                            <span
                              className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                              style={statusPillStyle(a.status)}
                            >
                              {a.displayStatus}
                            </span>
                          </div>

                          <div className="mt-2 text-sm font-semibold text-[var(--ink)]">
                            {a.title}
                          </div>
                          {a.subtitle && (
                            <div className="mt-0.5 text-xs text-[var(--ink-soft)]">{a.subtitle}</div>
                          )}
                          <div className="mt-1.5 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                            Submitted {a.submitted}
                          </div>

                          {a.notes && (
                            <div className="mt-2.5 rounded-xl border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper-raised))] px-3 py-2 text-xs text-[var(--ink)]">
                              <span className="font-semibold text-[var(--oxford)]">
                                Reviewer note:{" "}
                              </span>
                              <span className="line-clamp-2">{a.notes}</span>
                            </div>
                          )}

                          <div className="mt-3.5 flex flex-wrap gap-2 border-t border-[var(--rule)] pt-3">
                            <button
                              type="button"
                              onClick={() => setViewAppId(a.ref)}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                            >
                              {a.status === "NEEDS_INFO" ? "Respond & resubmit" : "View dossier"}
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setWithdrawApp(a)}
                                className="rounded-full border border-[var(--rule)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
                              >
                                Withdraw
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop md+ Table */}
                  <div className="mt-4 hidden overflow-x-auto md:block">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-[var(--rule)] text-xs font-semibold text-[var(--ink-faint)]">
                          <th className="py-3 pr-3">Ref</th>
                          <th className="py-3 pr-3">Opportunity</th>
                          <th className="py-3 pr-3">Submitted</th>
                          <th className="py-3 pr-3">Status</th>
                          <th className="py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--rule)] text-sm">
                        {appRows.map((a) => {
                          const canEdit = a.status === "PENDING" || a.status === "NEEDS_INFO";
                          return (
                            <tr key={a.ref}>
                              <td className="py-4 pr-3 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                                {a.ref}
                              </td>
                              <td className="py-4 pr-3">
                                <div className="font-semibold text-[var(--ink)]">{a.title}</div>
                                {a.subtitle && (
                                  <div className="text-xs text-[var(--ink-soft)]">{a.subtitle}</div>
                                )}
                                {a.notes && (
                                  <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[var(--oxford)]">
                                    <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    <span>Committee feedback attached</span>
                                  </div>
                                )}
                              </td>
                              <td className="py-4 pr-3 font-mono text-xs text-[var(--ink-soft)] tabular-nums">
                                {a.submitted}
                              </td>
                              <td className="py-4 pr-3">
                                <span
                                  className="inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold"
                                  style={statusPillStyle(a.status)}
                                >
                                  {a.displayStatus}
                                </span>
                              </td>
                              <td className="py-4 text-right">
                                <div className="flex flex-wrap justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setViewAppId(a.ref)}
                                    className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                                  >
                                    {a.status === "NEEDS_INFO"
                                      ? "Edit & resubmit"
                                      : canEdit
                                      ? "View / Edit"
                                      : "View"}
                                  </button>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => setWithdrawApp(a)}
                                      className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
                                    >
                                      Withdraw
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </BezelCard>
          )}

          {/* Saved Tab (All 9 SavedItemTypes + Category Filter Pills + <Confirm> on Clear all) */}
          {tab === "saved" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Saved shortlist
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                    Bookmarked universities, programmes, scholarships, projects, funding campaigns, venues, webinars, resources, and field notes.
                  </p>
                </div>
                {saved.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearSaved(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Clear all</span>
                  </button>
                )}
              </header>

              {/* Category Filter Pills across all 9 SavedItemTypes */}
              {saved.length > 0 && (
                <div className="mt-4 border-b border-[var(--rule)] pb-3.5">
                  <ScrollableTabRow ariaLabel="Filter saved items by category">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={savedFilter === "ALL"}
                      onClick={() => setSavedFilter("ALL")}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                        savedFilter === "ALL"
                          ? "bg-[var(--paper-elevated)] text-[var(--oxford)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                          : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <span>All</span>
                      <span className="font-mono text-[11px] tabular-nums">{saved.length}</span>
                    </button>
                    {ALL_SAVED_TYPES.map((typeKey) => {
                      const count = saved.filter((s) => s.itemType === typeKey).length;
                      if (count === 0 && savedFilter !== typeKey) return null;
                      const active = savedFilter === typeKey;
                      return (
                        <button
                          key={typeKey}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSavedFilter(typeKey)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                            active
                              ? "bg-[var(--paper-elevated)] text-[var(--oxford)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                              : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          }`}
                        >
                          <span>{SAVED_TYPE_META[typeKey].plural}</span>
                          <span className="font-mono text-[11px] tabular-nums">{count}</span>
                        </button>
                      );
                    })}
                  </ScrollableTabRow>
                </div>
              )}

              {savedLoading && <Skeleton lines={3} className="py-4" />}

              {!savedLoading && saved.length === 0 && (
                <div className="py-10 text-center">
                  <p className="text-sm text-[var(--ink-soft)]">
                    Nothing saved in your shortlist yet.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    <PillLink href="#/explore" variant="primary">
                      Explore catalogue
                    </PillLink>
                    <PillLink href="#/programs" variant="ghost">
                      Browse programmes
                    </PillLink>
                  </div>
                </div>
              )}

              {!savedLoading && saved.length > 0 && filteredSaved.length === 0 && (
                <div className="py-8 text-center">
                  <p className="text-sm text-[var(--ink-soft)]">
                    No saved items in this category.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSavedFilter("ALL")}
                    className="mt-3 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    Show all saved items
                  </button>
                </div>
              )}

              <ul className="divide-y divide-[var(--rule)]">
                {filteredSaved.map((s) => {
                  const meta = SAVED_TYPE_META[s.itemType];
                  const typeLabel = meta ? meta.label : "Opportunity";
                  const href = resolveSavedRoute(s);
                  const displayTitle = resolveSavedTitle(s);
                  const subtitle = (s.subtitle ?? "").replace(/[\u2013\u2014]/g, "-").trim();

                  return (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4"
                    >
                      <div className="min-w-0 flex-1">
                        <a
                          href={href}
                          className="block truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                        >
                          {displayTitle}
                        </a>
                        {subtitle && (
                          <div className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
                            {subtitle}
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-faint)]">
                          <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                            {typeLabel}
                          </span>
                          {s.deadline && (
                            <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              Due {safeDate(s.deadline)}
                            </span>
                          )}
                          {s.createdAt && (
                            <span className="font-mono text-[11px] tabular-nums">
                              Saved {safeDate(s.createdAt)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <a
                          href={href}
                          className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                        >
                          Open
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            await removeSavedById(s.id);
                            toast("Removed from saved shortlist", "info");
                          }}
                          className="rounded-full border border-[var(--rule)] px-3 py-1 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </BezelCard>
          )}

          {/* Notifications Tab */}
          {tab === "notifications" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Notifications
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                    Application status updates, messages, and Sentinel deadline bulletins.
                  </p>
                </div>
                {notifs.some((n) => !n.readAt) && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await notificationsReadAll();
                        setNotifs((prev) =>
                          prev.map((n) => ({ ...n, readAt: new Date().toISOString() }))
                        );
                        toast("Marked all as read", "ok");
                      } catch {
                        toast("Failed to mark all read", "err");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Mark all read</span>
                  </button>
                )}
              </header>

              {notifsLoading && <Skeleton lines={3} className="py-4" />}
              {!notifsLoading && notifsError && (
                <ErrorRetry message={notifsError} onRetry={loadNotifs} />
              )}
              {!notifsLoading && !notifsError && notifs.length === 0 && (
                <p className="py-8 text-center text-sm text-[var(--ink-soft)]">
                  No notifications yet.
                </p>
              )}

              <ul className="divide-y divide-[var(--rule)]">
                {notifs.map((n) => {
                  const unread = !n.readAt;
                  return (
                    <li key={n.id} className="flex items-start gap-3.5 py-4">
                      <span
                        className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          background: unread ? "var(--oxford)" : "var(--rule-strong)",
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        {n.title && (
                          <div className="text-sm font-semibold text-[var(--ink)]">
                            {n.title.replace(/[\u2013\u2014]/g, "-")}
                          </div>
                        )}
                        <button
                          type="button"
                          className="mt-0.5 text-left text-sm text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          onClick={async () => {
                            if (unread) {
                              try {
                                await notificationsMarkRead(n.id);
                                setNotifs((prev) =>
                                  prev.map((x) =>
                                    x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x
                                  )
                                );
                              } catch {}
                            }
                          }}
                        >
                          {n.message.replace(/[\u2013\u2014]/g, "-")}
                        </button>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                        {safeDate(n.createdAt)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </BezelCard>
          )}

          {/* Digest Tab */}
          {tab === "digest" && (
            <BezelCard>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                <div>
                  <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Weekly Deadline Digest
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                    Closing dates across your saved opportunities, submission plans, and registered webinars.
                  </p>
                </div>
                <PillLink href="#/digest" variant="ghost">
                  Open full Sentinel
                </PillLink>
              </header>

              {digestLoading && <Skeleton lines={5} className="py-4" />}
              {!digestLoading && digestError && (
                <ErrorRetry message={digestError} onRetry={loadDigest} />
              )}

              {!digestLoading && !digestError && digest && (
                <div className="mt-5 space-y-6">
                  {digest.urgent.length > 0 && (
                    <div>
                      <div className="mb-2 text-xs font-semibold text-[var(--oxblood)]">
                        Urgent: closing within 30 days
                      </div>
                      <ul className="divide-y divide-[var(--rule)] rounded-2xl border border-[var(--rule)] px-4">
                        {digest.urgent.map((item) => (
                          <li
                            key={`${item.type}-${item.id}`}
                            className="flex items-center justify-between gap-3 py-3.5 text-sm"
                          >
                            <span className="font-semibold text-[var(--ink)]">{item.title}</span>
                            {item.deadline && (
                              <span
                                className="shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                                style={{
                                  color: "var(--oxblood)",
                                  background:
                                    "color-mix(in srgb, var(--oxblood) 10%, var(--paper-raised))",
                                }}
                              >
                                {safeDate(item.deadline)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {digest.approaching.length > 0 && (
                    <div>
                      <div className="mb-2 text-xs font-semibold text-[var(--oxford)]">
                        Approaching: within 90 days
                      </div>
                      <ul className="divide-y divide-[var(--rule)] rounded-2xl border border-[var(--rule)] px-4">
                        {digest.approaching.map((item) => (
                          <li
                            key={`${item.type}-${item.id}`}
                            className="flex items-center justify-between gap-3 py-3.5 text-sm"
                          >
                            <span className="font-semibold text-[var(--ink)]">{item.title}</span>
                            {item.deadline && (
                              <span className="shrink-0 rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                                {safeDate(item.deadline)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {digest.webinars.length > 0 && (
                    <div>
                      <div className="mb-2 text-xs font-semibold text-[var(--ink-faint)]">
                        Upcoming webinars
                      </div>
                      <ul className="divide-y divide-[var(--rule)] rounded-2xl border border-[var(--rule)] px-4">
                        {digest.webinars.map((item) => (
                          <li
                            key={`${item.type}-${item.id}`}
                            className="flex items-center justify-between gap-3 py-3.5 text-sm"
                          >
                            <span className="font-semibold text-[var(--ink)]">{item.title}</span>
                            {item.deadline && (
                              <span className="shrink-0 font-mono text-xs text-[var(--ink-soft)] tabular-nums">
                                {safeDate(item.deadline)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {digest.urgent.length === 0 &&
                    digest.approaching.length === 0 &&
                    digest.webinars.length === 0 && (
                      <p className="py-6 text-center text-sm text-[var(--ink-soft)]">
                        Save programmes, scholarships, or register for webinars to populate your weekly digest.
                      </p>
                    )}
                </div>
              )}

              <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-[var(--rule)] pt-5">
                <PillLink href="#/webinars" variant="ghost">
                  Browse webinars
                </PillLink>
                <PillLink href="#/digest" variant="accent">
                  Open Sentinel &amp; .ics export
                </PillLink>
              </div>
            </BezelCard>
          )}

          {/* Profile Tab */}
          {tab === "profile" &&
            (session.role === "Learner" ? (
              <LearnerProfile onSaved={loadDossierReadiness} />
            ) : (
              <BezelCard>
                <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                  Scholarly profile &amp; account settings
                </h2>
                <p className="mt-2 text-sm text-[var(--ink-soft)]">
                  Manage your academic title, ORCID iD, affiliation, and role-specific dossier in Settings.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <PillLink href="#/settings" variant="accent">
                    Open Settings
                  </PillLink>
                  {session.role === "Funder" && (
                    <PillLink href="#/funder" variant="ghost">
                      Open Funder Portal
                    </PillLink>
                  )}
                </div>
              </BezelCard>
            ))}
        </div>
      </section>

      <ApplicationView
        app={viewApp}
        onClose={() => setViewAppId(null)}
        onUpdated={async () => {
          await loadApps();
        }}
      />

      <Confirm
        open={!!withdrawApp}
        onClose={() => setWithdrawApp(null)}
        onConfirm={handleWithdraw}
        title="Withdraw this application?"
        body="You can submit a new application later, but this submission will be removed from the active admissions review queue."
        confirmLabel={withdrawing ? "Withdrawing..." : "Withdraw"}
        danger
      />

      <Confirm
        open={confirmClearSaved}
        onClose={() => setConfirmClearSaved(false)}
        onConfirm={async () => {
          await clearAllSaved();
          setSavedFilter("ALL");
          toast("Cleared all saved items", "info");
        }}
        title="Clear all saved items?"
        body={`This will remove all ${saved.length} bookmarked records from your shortlist across every catalogue.`}
        confirmLabel="Clear shortlist"
        danger
      />
    </main>
  );
}

function ApplicationView({
  app,
  onClose,
  onUpdated,
}: {
  app: AppRow | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [eduSummary, setEduSummary] = useState("");
  const [statement, setStatement] = useState("");
  const [docPath, setDocPath] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!app) return;
    setEduSummary(app.educationSummary);
    setStatement(app.statement);
    setDocPath(app.supportingDocumentPath);
    setEditing(app.status === "NEEDS_INFO");
    setErr("");
  }, [app]);

  if (!app) return null;

  const canEdit = app.status === "PENDING" || app.status === "NEEDS_INFO";

  const timelineSteps = [
    {
      label: "Submitted",
      detail: app.submitted,
      state: "done" as const,
    },
    {
      label: "Committee Review",
      detail: app.status === "PENDING" ? "In progress" : "Reviewed",
      state:
        app.status === "WITHDRAWN"
          ? ("muted" as const)
          : app.status === "PENDING"
          ? ("active" as const)
          : ("done" as const),
    },
    {
      label: app.status === "NEEDS_INFO" ? "Action Required: Needs Info" : "Clarifications",
      detail:
        app.status === "NEEDS_INFO"
          ? "Awaiting your revised submission"
          : app.notes
          ? "Feedback logged"
          : "None requested",
      state:
        app.status === "NEEDS_INFO"
          ? ("warning" as const)
          : app.status === "APPROVED" || app.status === "REJECTED"
          ? ("done" as const)
          : ("muted" as const),
    },
    {
      label: "Decision",
      detail:
        app.status === "APPROVED"
          ? "Accepted"
          : app.status === "REJECTED"
          ? "Not selected"
          : app.status === "WITHDRAWN"
          ? "Withdrawn"
          : "Pending committee decision",
      state:
        app.status === "APPROVED"
          ? ("done" as const)
          : app.status === "REJECTED"
          ? ("danger" as const)
          : ("muted" as const),
    },
  ];

  const handleResubmit = async () => {
    if (!statement.trim()) {
      setErr("Please include your statement before resubmitting.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      if (app.kind === "program") {
        await programApplicationUpdate(app.id, {
          educationSummary: eduSummary.trim() || statement.trim().slice(0, 200),
          statementOfPurpose: statement.trim(),
          ...(docPath.trim() ? { supportingDocumentPath: docPath.trim() } : {}),
        });
      } else {
        await scholarshipApplicationUpdate(app.id, {
          ...(eduSummary.trim() ? { educationSummary: eduSummary.trim() } : {}),
          personalStatement: statement.trim(),
          ...(docPath.trim() ? { supportingDocumentPath: docPath.trim() } : {}),
        });
      }
      await onUpdated();
      setEditing(false);
      toast("Application updated and resubmitted for review", "ok");
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not update application.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ActionDrawer
      open={!!app}
      onClose={onClose}
      kicker={`Application · ${app.ref}`}
      title={app.title}
      footer={
        <>
          <a
            href={
              app.kind === "program"
                ? `#/programs/${app.targetId}`
                : `#/scholarships/${app.targetId}`
            }
            className="btn-ink btn-ghost"
          >
            <span>Open {app.kind === "program" ? "programme" : "scholarship"}</span>
          </a>
          <a href="#/messages" className="btn-ink btn-ghost">
            <span>Message admissions</span>
          </a>
          <button type="button" onClick={onClose} className="btn-ink btn-gold">
            <span>Close</span>
          </button>
        </>
      }
    >
      {/* Reviewer Feedback Callout */}
      {app.notes && (
        <div
          className="mb-6 rounded-2xl border p-4"
          style={{
            borderColor:
              app.status === "NEEDS_INFO"
                ? "color-mix(in srgb, var(--oxford) 42%, var(--rule))"
                : "var(--rule-strong)",
            background:
              app.status === "NEEDS_INFO"
                ? "color-mix(in srgb, var(--oxford) 9%, var(--paper))"
                : "var(--paper-deep)",
          }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--oxford)]">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.8} />
            <span>Reviewer Feedback &amp; Notes</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink)]">{app.notes}</p>
        </div>
      )}

      {/* 4-Step Status Timeline */}
      <DSection title="4-step review timeline" index="01">
        <ol className="space-y-3">
          {timelineSteps.map((st, idx) => {
            const dotColor =
              st.state === "done"
                ? "var(--moss)"
                : st.state === "active" || st.state === "warning"
                ? "var(--oxford)"
                : st.state === "danger"
                ? "var(--oxblood)"
                : "var(--rule-strong)";
            return (
              <li key={st.label} className="flex items-start gap-3">
                <span
                  className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold text-white tabular-nums"
                  style={{
                    background: dotColor,
                    color: st.state === "muted" ? "var(--ink-faint)" : "#FFFFFF",
                  }}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[var(--ink)]">{st.label}</div>
                  <div className="text-xs text-[var(--ink-soft)]">{st.detail}</div>
                </div>
              </li>
            );
          })}
        </ol>
      </DSection>

      {/* Submission Metadata */}
      <DSection title="Submission record" index="02">
        <dl className="divide-y divide-[var(--rule)] text-sm">
          {(
            [
              ["Reference", app.ref],
              ["Type", app.kind === "program" ? "Programme" : "Scholarship"],
              ["Opportunity", app.title],
              ...(app.subtitle ? [["Institution / Funder", app.subtitle]] : []),
              ["Submitted", app.submitted],
              ...(app.updated ? [["Last updated", app.updated]] : []),
              ["Status", app.displayStatus],
            ] as [string, string][]
          ).map(([k, vv]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-xs font-medium text-[var(--ink-faint)]">{k}</dt>
              <dd className="text-right font-medium text-[var(--ink)]">{vv}</dd>
            </div>
          ))}
        </dl>
      </DSection>

      {/* Submitted Statement + Inline Edit & Resubmit Form */}
      <DSection
        title={canEdit ? "Statement & inline resubmit" : "Submitted statement"}
        index="03"
      >
        {canEdit && !editing && (
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_9%,var(--paper))] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)]"
            >
              <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Edit &amp; resubmit</span>
            </button>
          </div>
        )}

        {editing && canEdit ? (
          <div className="space-y-4">
            <DField
              label="Academic / education summary"
              value={eduSummary}
              onChange={setEduSummary}
              placeholder="Recent degree, institution, GPA, and relevant coursework..."
            />
            <DField
              label={
                app.kind === "program"
                  ? "Statement of purpose & research plan"
                  : "Personal statement & proposed work"
              }
              value={statement}
              onChange={setStatement}
              textarea
              required
              placeholder="Provide your updated statement addressing any committee notes..."
            />
            <DField
              label="Supporting document URL (optional)"
              value={docPath}
              onChange={setDocPath}
              placeholder="https://... (CV, transcript, or institutional PDF)"
            />

            {err && (
              <div
                role="alert"
                className="rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_40%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_9%,var(--paper))] px-3.5 py-2.5 text-xs font-medium text-[var(--oxblood)]"
              >
                {err}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEduSummary(app.educationSummary);
                  setStatement(app.statement);
                  setDocPath(app.supportingDocumentPath);
                  setEditing(false);
                  setErr("");
                }}
                className="btn-ink btn-ghost"
              >
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleResubmit}
                className="btn-ink btn-gold disabled:opacity-60"
              >
                <span>{saving ? "Saving & resubmitting..." : "Save & resubmit"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {app.educationSummary && (
              <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
                <div className="text-[11px] font-semibold text-[var(--ink-faint)]">
                  Education summary
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink-soft)]">
                  {app.educationSummary}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
              <div className="text-[11px] font-semibold text-[var(--ink-faint)]">
                Submitted statement
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink)]">
                {app.statement || "No statement text recorded."}
              </p>
            </div>

            {app.supportingDocumentPath && (
              <a
                href={app.supportingDocumentPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                <span>Open supporting document</span>
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
              </a>
            )}
          </div>
        )}
      </DSection>
    </ActionDrawer>
  );
}

function LearnerProfile({ onSaved }: { onSaved?: () => void }) {
  const toast = useToast();
  const { session } = useSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [v, setV] = useState<LearnerProfileDto>({
    educationHistory: "",
    cgpa: "",
    ieltsScore: "",
    projects: "",
    publications: "",
    hobbies: "",
    nationality: "",
    socialLinks: "",
    bio: "",
  });

  useEffect(() => {
    learnerProfileGet()
      .then((data) => {
        setV({
          educationHistory: data.educationHistory ?? "",
          cgpa: data.cgpa ?? "",
          ieltsScore: data.ieltsScore ?? "",
          projects: data.projects ?? "",
          publications: data.publications ?? "",
          hobbies: data.hobbies ?? "",
          nationality: data.nationality ?? "",
          socialLinks: data.socialLinks ?? "",
          bio: data.bio ?? "",
        });
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Failed to load profile."))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await learnerProfilePut(v);
      onSaved?.();
      toast("Learner dossier saved", "ok");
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
          <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
            Learner academic dossier
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
            Used for personalized university recommendations, AI advisor context, and guided applications.
          </p>
        </div>
        <PillButton
          variant="accent"
          withIcon={false}
          onClick={handleSave}
          disabled={saving || loading}
        >
          {saving ? "Saving..." : "Save dossier"}
        </PillButton>
      </header>

      {loading && <Skeleton lines={5} className="mt-4" />}
      {error && <p className="mt-4 text-sm text-[var(--oxblood)]">{error}</p>}

      {!loading && !error && (
        <div className="mt-6 space-y-6">
          {/* Clean Account & Scholarly Identifiers Link Bar -> #/settings */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/65 px-4 py-3.5">
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-[var(--ink)]">
                {session.name} · <span className="font-normal text-[var(--ink-soft)]">{session.email}</span>
              </div>
              <div className="mt-0.5 text-[var(--ink-faint)]">
                Update your display name, ORCID iD, Google Scholar, GitHub, and privacy settings in Account Settings.
              </div>
            </div>
            <a
              href="#/settings"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
            >
              <SettingsIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Account &amp; ORCID settings</span>
            </a>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <DField
              label="Nationality"
              value={v.nationality ?? ""}
              onChange={(t) => setV({ ...v, nationality: t })}
              placeholder="e.g. Bangladeshi"
            />
            <DField
              label="CGPA / final mark"
              value={v.cgpa ?? ""}
              onChange={(t) => setV({ ...v, cgpa: t })}
              placeholder="e.g. 3.85 / 4.00"
            />
            <DField
              label="IELTS / TOEFL / English score"
              value={v.ieltsScore ?? ""}
              onChange={(t) => setV({ ...v, ieltsScore: t })}
              placeholder="e.g. IELTS 8.0"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <DField
              label="Portfolio & scholarly links"
              value={v.socialLinks ?? ""}
              onChange={(t) => setV({ ...v, socialLinks: t })}
              placeholder="GitHub, Google Scholar, or personal academic site"
            />
            <DField
              label="Research interests & extracurriculars"
              value={v.hobbies ?? ""}
              onChange={(t) => setV({ ...v, hobbies: t })}
              placeholder="Climate ML, hydrology, debate, open-source..."
            />
          </div>

          <DField
            label="Education history"
            value={v.educationHistory ?? ""}
            onChange={(t) => setV({ ...v, educationHistory: t })}
            textarea
            placeholder="Degrees, institutions, graduation years, and honours..."
          />

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <DField
              label="Research & technical projects"
              value={v.projects ?? ""}
              onChange={(t) => setV({ ...v, projects: t })}
              textarea
              placeholder="Key thesis work, capstones, open-source tools, or lab rotations..."
            />
            <DField
              label="Publications, preprints & papers"
              value={v.publications ?? ""}
              onChange={(t) => setV({ ...v, publications: t })}
              textarea
              placeholder="Published papers, arXiv preprints, workshop notes, or DOIs..."
            />
          </div>

          <DField
            label="Short academic bio"
            value={v.bio ?? ""}
            onChange={(t) => setV({ ...v, bio: t })}
            textarea
            placeholder="Summarize your research trajectory and graduate study goals..."
          />
        </div>
      )}
    </BezelCard>
  );
}
