import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Award,
  Building2,
  Calendar,
  ClipboardCheck,
  ExternalLink,
  FileText,
  GraduationCap,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  UserCheck,
} from "lucide-react";
import { ActionDrawer, Confirm, DField, DGrid, DSection } from "../components/ActionDrawer";
import {
  getAcademicInitials,
  InstitutionTag,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { BezelCard, CleanEmptyState, PillButton } from "../components/DesignPrimitives";
import { useToast } from "../components/Toast";
import { useSession } from "../providers/SessionProvider";
import { ApiError } from "../api/client";
import { fmtDate, fmtDateTimeRange, fmtMoney, statusLabel } from "../api/format";
import {
  programsList,
  programsCreate,
  programsUpdate,
  programsArchive,
  scholarshipsList,
  scholarshipsCreate,
  scholarshipsUpdate,
  scholarshipsArchive,
  webinarsList,
  webinarsCreate,
  webinarsUpdate,
  messagesList,
  messagesGet,
  messagesReply,
  universitiesList,
  universitiesGet,
  universitiesUpdate,
  usersPatchMyInstitution,
  programApplicationsAll,
  programApplicationReview,
  scholarshipApplicationsAll,
  scholarshipApplicationReview,
  type ProgramDto,
  type ScholarshipDto,
  type WebinarDto,
  type ConversationDto,
  type ConversationDetailDto,
  type UniversityDto,
  type ProgramApplicationDto,
  type ScholarshipApplicationDto,
} from "../api/endpoints";

const TABS = [
  { k: "programs", label: "Programmes", Icon: GraduationCap },
  { k: "scholarships", label: "Scholarships", Icon: Award },
  { k: "applications", label: "Applications", Icon: ClipboardCheck },
  { k: "events", label: "Webinars & office hours", Icon: Calendar },
  { k: "enquiries", label: "Enquiries", Icon: Mail },
  { k: "profile", label: "Institution", Icon: Building2 },
] as const;

type TabKey = (typeof TABS)[number]["k"];

const DEGREE_TYPE_OPTIONS = [
  "Undergraduate",
  "Graduate",
  "BSc",
  "BA",
  "BBA",
  "BEng",
  "MSc",
  "MA",
  "MEng",
  "MBA",
  "MPH",
  "MPhil",
  "LLM",
  "PhD",
  "Postdoctoral",
];

const CURRENCY_OPTIONS = ["USD", "BDT", "GBP", "EUR", "CHF", "CAD", "AUD", "JPY", "SGD"];

const SCHOLARSHIP_LEVEL_OPTIONS = [
  "Undergraduate",
  "Graduate",
  "Master's",
  "Masters",
  "MBA",
  "MPH",
  "PhD",
  "Postdoctoral",
  "All",
];

const COUNTRY_OPTIONS = [
  "Bangladesh",
  "United Kingdom",
  "United States",
  "Switzerland",
  "Germany",
  "Netherlands",
  "Sweden",
  "Japan",
  "Canada",
  "Australia",
  "France",
  "Belgium",
  "Ireland",
  "Singapore",
];

function withOption(base: string[], current?: string | null): string[] {
  const trimmed = current?.trim();
  if (!trimmed || base.includes(trimmed)) return base;
  return [trimmed, ...base];
}

function safeDate(iso?: string | null): string {
  return iso ? fmtDate(iso) : "Not listed";
}

function safeMoney(amount?: number | null, currency?: string | null): string {
  return amount != null ? fmtMoney(amount, currency) : "Not listed";
}

function toDateInput(iso?: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function toDateTimeLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const trimmed = iso.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/);
  if (match) return `${match[1]}T${match[2]}`;
  return "";
}

function toBackendLocalDateTime(localVal?: string | null): string | undefined {
  if (!localVal || !localVal.trim()) return undefined;
  const cleaned = localVal.trim().replace(/Z$/i, "");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(cleaned)) {
    return `${cleaned}:00`;
  }
  return cleaned;
}

function formatDeskHeading(uniName?: string | null): string {
  if (!uniName || !uniName.trim()) return "Institutional Admissions Desk";
  const lower = uniName.toLowerCase();
  if (lower.includes("bangladesh university of engineering and technology") || lower === "buet") {
    return "BUET Admissions Desk";
  }
  if (lower.includes("rajshahi university of engineering") || lower === "ruet") {
    return "RUET Admissions Desk";
  }
  if (lower.includes("khulna university of engineering") || lower === "kuet") {
    return "KUET Admissions Desk";
  }
  if (lower.includes("chittagong university of engineering") || lower === "cuet") {
    return "CUET Admissions Desk";
  }
  return `${uniName} Admissions Desk`;
}

function resolveOtherParty(c: ConversationDto, myUserId?: number): { id: number; fullName: string } | null {
  if (c.otherParty) return c.otherParty;
  if (myUserId != null) {
    if (c.initiator && c.initiator.id !== myUserId) return c.initiator;
    if (c.recipient && c.recipient.id !== myUserId) return c.recipient;
  }
  return c.initiator ?? c.recipient ?? null;
}

function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="py-4">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="my-3 h-4 rounded-full motion-safe:animate-pulse"
          style={{ background: "var(--rule-strong)", width: `${82 - i * 10}%`, opacity: 0.55 }}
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

function statusPillStyle(status: string): { color: string; background: string } {
  if (status === "APPROVED") {
    return {
      color: "var(--moss)",
      background: "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
    };
  }
  if (status === "REJECTED" || status === "WITHDRAWN") {
    return {
      color: "var(--oxblood)",
      background: "color-mix(in srgb, var(--oxblood) 12%, var(--paper-raised))",
    };
  }
  if (status === "NEEDS_INFO") {
    return {
      color: "var(--oxford)",
      background: "color-mix(in srgb, var(--oxford) 12%, var(--paper-raised))",
    };
  }
  return {
    color: "var(--ink-soft)",
    background: "var(--paper-deep)",
  };
}

export default function UniversityRep() {
  const toast = useToast();
  const { session, refreshSession } = useSession();
  const [tab, setTab] = useState<TabKey>("programs");

  const assignedUniId = session.user?.representedUniversityId ?? null;
  const assignedUniName = session.user?.representedUniversityName ?? null;
  const isAdmin = session.role === "Admin";

  const [unis, setUnis] = useState<UniversityDto[]>([]);
  const [scopeUniId, setScopeUniId] = useState<number | null>(assignedUniId);
  const [assignPickId, setAssignPickId] = useState<string>("");
  const [assigning, setAssigning] = useState(false);

  const [programTotal, setProgramTotal] = useState(0);
  const [scholarshipTotal, setScholarshipTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveApps, setLiveApps] = useState<number | null>(null);

  // Keep scope synced when session loads/changes representedUniversityId
  useEffect(() => {
    setScopeUniId(assignedUniId);
  }, [assignedUniId]);

  // Load university catalogue for scope bar, programme drawers, and institution assignment
  useEffect(() => {
    universitiesList({ size: 100, includeArchived: true })
      .then((d) => setUnis(d.content))
      .catch(() => {});
  }, []);

  const scopedUniversity = useMemo(
    () => (scopeUniId != null ? unis.find((u) => u.id === scopeUniId) ?? null : null),
    [scopeUniId, unis]
  );

  const activeUniName =
    scopedUniversity?.name ??
    (scopeUniId != null && scopeUniId === assignedUniId ? assignedUniName : null);

  const refreshCounts = useCallback(() => {
    programsList({
      size: 1,
      includeArchived: true,
      universityId: scopeUniId ?? undefined,
    })
      .then((d) => setProgramTotal(d.page.totalElements))
      .catch(() => {});

    scholarshipsList({ size: 1, includeArchived: true })
      .then((d) => setScholarshipTotal(d.page.totalElements))
      .catch(() => {});

    messagesList({ page: 0, size: 50 })
      .then((d) => {
        const total = d.content.reduce((s, c) => s + (c.unreadCount ?? 0), 0);
        setUnreadCount(total);
      })
      .catch(() => {});

    Promise.allSettled([
      programApplicationsAll({ size: 1, universityId: scopeUniId ?? undefined }),
      scholarshipApplicationsAll({ size: 1 }),
    ]).then(([progRes, scholRes]) => {
      const progCount = progRes.status === "fulfilled" ? progRes.value.page.totalElements : null;
      const scholCount = scholRes.status === "fulfilled" ? scholRes.value.page.totalElements : null;
      if (progCount === null && scholCount === null) {
        setLiveApps(null);
      } else {
        setLiveApps((progCount ?? 0) + (scholCount ?? 0));
      }
    });
  }, [scopeUniId]);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  const handleAssignInstitution = async () => {
    if (!assignPickId) {
      toast("Select your institution from the list first.", "info");
      return;
    }
    setAssigning(true);
    try {
      const uniId = Number(assignPickId);
      await usersPatchMyInstitution({ universityId: uniId });
      await refreshSession();
      setScopeUniId(uniId);
      toast("Assigned institution to your representative account.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update institution assignment.", "err");
    } finally {
      setAssigning(false);
    }
  };

  const deskHeading = formatDeskHeading(activeUniName);
  const avatarInitials = getAcademicInitials(session.name);

  return (
    <main id="main-content" className="min-w-0 pb-24">
      {/* Editorial Institution-Aware Masthead + Scope Bar */}
      <section className="mx-auto max-w-[1280px] px-5 pt-24 pb-6 sm:px-8 sm:pt-28">
        <div className="surface-academic-aura rounded-[26px] border border-[var(--rule-strong)] p-6 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--oxford)]">
                  University Representative Portal
                </span>
                {scopeUniId != null ? (
                  <span className="font-mono text-xs text-[var(--moss)]">
                    Scoped to institution
                  </span>
                ) : (
                  <span className="font-mono text-xs text-[var(--ink-faint)]">
                    All catalogue view
                  </span>
                )}
              </div>

              <h1 className="editorial-display mt-3 text-3xl text-[var(--ink)] sm:text-5xl">
                {deskHeading}
              </h1>

              <p className="mt-3 max-w-[62ch] !text-sm leading-relaxed text-[var(--ink-soft)] sm:!text-base">
                Managing{" "}
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  {programTotal}
                </span>{" "}
                {programTotal === 1 ? "programme" : "programmes"},{" "}
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  {scholarshipTotal}
                </span>{" "}
                {scholarshipTotal === 1 ? "scholarship" : "scholarships"}, and{" "}
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  {unreadCount}
                </span>{" "}
                unread candidate {unreadCount === 1 ? "enquiry" : "enquiries"}.
              </p>
            </div>

            {activeUniName && (
              <InstitutionTag
                name={activeUniName}
                subtitle={
                  scopedUniversity
                    ? [scopedUniversity.city, scopedUniversity.country].filter(Boolean).join(", ")
                    : "Assigned institution"
                }
                universityId={scopeUniId}
                className="shrink-0 self-start lg:self-end"
              />
            )}
          </div>

          {/* Institution Scope Bar */}
          <div className="mt-6 flex flex-col gap-3 border-t border-[var(--rule)] pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            {assignedUniId == null && !isAdmin ? (
              <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  No institution assigned yet:
                </span>
                <select
                  aria-label="Choose your represented university"
                  value={assignPickId}
                  onChange={(e) => setAssignPickId(e.target.value)}
                  className="min-h-10 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-4 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                >
                  <option value="">Select your university...</option>
                  {unis.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.country})
                    </option>
                  ))}
                </select>
                <PillButton
                  variant="accent"
                  withIcon={false}
                  disabled={assigning || !assignPickId}
                  onClick={handleAssignInstitution}
                  className="!py-2 !px-4 !text-xs"
                >
                  {assigning ? "Assigning..." : "Bind institution"}
                </PillButton>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                  Desk Scope
                </span>
                {assignedUniId != null && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
                    <button
                      type="button"
                      onClick={() => setScopeUniId(assignedUniId)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        scopeUniId === assignedUniId
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      My institution
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeUniId(null)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        scopeUniId === null
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      All catalogue
                    </button>
                  </div>
                )}

                {(isAdmin || assignedUniId == null) && unis.length > 0 && (
                  <select
                    aria-label="Filter admissions desk by university"
                    value={scopeUniId ?? ""}
                    onChange={(e) =>
                      setScopeUniId(e.target.value ? Number(e.target.value) : null)
                    }
                    className="min-h-9 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  >
                    <option value="">All catalogue universities</option>
                    {unis.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <a
                href="#/settings"
                className="font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)]"
              >
                Account settings
              </a>
              {scopeUniId != null && (
                <a
                  href={`#/universities/${scopeUniId}`}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                >
                  Public institution page
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1280px] grid-cols-12 gap-6 px-5 sm:px-8 md:gap-8">
        <aside className="sticky-rail col-span-12 space-y-5 lg:col-span-3">
          <BezelCard innerClassName="p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_22%,var(--rule))] bg-[var(--paper-deep)] font-mono text-base font-bold text-[var(--oxford)]">
                {avatarInitials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--ink)]">{session.name}</div>
                <div className="truncate text-xs text-[var(--ink-faint)]">
                  {activeUniName || "University Representative"}
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[var(--rule)] pt-3">
              <span className="inline-flex items-center rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--oxford)]">
                Admissions Desk
              </span>
              <a
                href="#/messages"
                className="text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)]"
              >
                Inbox ({unreadCount})
              </a>
            </div>
          </BezelCard>

          {/* Mobile <ScrollableTabRow> */}
          <div className="lg:hidden">
            <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5">
              <ScrollableTabRow ariaLabel="Representative portal sections">
                {TABS.map(({ k, label, Icon }) => {
                  const active = k === tab;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-active={active ? "true" : undefined}
                      onClick={() => setTab(k)}
                      className={`inline-flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${active ? "text-[var(--oxford)]" : ""}`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </ScrollableTabRow>
            </div>
          </div>

          {/* Desktop Sidebar Navigation */}
          <BezelCard className="hidden lg:block" innerClassName="p-2.5">
            <nav aria-label="Representative portal sections" className="space-y-1">
              {TABS.map(({ k, label, Icon }) => {
                const active = k === tab;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTab(k)}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all"
                    style={{
                      background: active
                        ? "color-mix(in srgb, var(--oxford) 11%, var(--paper-raised))"
                        : "transparent",
                      color: active ? "var(--oxford)" : "var(--ink-soft)",
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="flex-1 truncate">{label}</span>
                    {k === "applications" && liveApps != null && liveApps > 0 && (
                      <span className="rounded-full bg-[var(--oxford)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white">
                        {liveApps}
                      </span>
                    )}
                    {k === "enquiries" && unreadCount > 0 && (
                      <span className="rounded-full bg-[var(--moss)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </BezelCard>
        </aside>

        <div className="col-span-12 min-w-0 space-y-6 lg:col-span-9">
          {/* Crisp font-mono tabular-nums KPI Row (No SplitFlap) */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: "Programmes", value: programTotal, hint: scopeUniId ? "Scoped" : "All" },
              { label: "Scholarships", value: scholarshipTotal, hint: "Catalogue" },
              { label: "Unread enquiries", value: unreadCount, hint: "Direct messages" },
              {
                label: "Live applications",
                value: liveApps,
                hint: scopeUniId ? "Scoped + awards" : "Platform queue",
              },
            ].map((kpi) => (
              <BezelCard key={kpi.label} innerClassName="p-4 sm:p-5">
                <div className="text-xs font-medium text-[var(--ink-soft)]">{kpi.label}</div>
                <div className="mt-2.5 font-mono text-3xl font-semibold leading-none tracking-tight tabular-nums text-[var(--ink)] sm:text-4xl">
                  {kpi.value !== null ? kpi.value.toLocaleString() : "N/A"}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-[var(--ink-faint)]">{kpi.hint}</div>
              </BezelCard>
            ))}
          </div>

          {tab === "programs" && (
            <ProgramsTab
              toast={toast}
              unis={unis}
              scopeUniId={scopeUniId}
              onChanged={refreshCounts}
            />
          )}
          {tab === "scholarships" && (
            <ScholarshipsTab toast={toast} onChanged={refreshCounts} />
          )}
          {tab === "applications" && (
            <ApplicationsReviewTab
              toast={toast}
              scopeUniId={scopeUniId}
              onChanged={refreshCounts}
            />
          )}
          {tab === "events" && <EventsTab toast={toast} />}
          {tab === "enquiries" && (
            <EnquiriesTab toast={toast} myUserId={session.user?.id} onRead={refreshCounts} />
          )}
          {tab === "profile" && (
            <InstitutionSection
              toast={toast}
              unis={unis}
              scopeUniId={scopeUniId}
              assignedUniId={assignedUniId}
              isAdmin={isAdmin}
              onAssigned={async (uniId) => {
                await refreshSession();
                setScopeUniId(uniId);
              }}
              onUpdated={(updated) => {
                setUnis((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
              }}
            />
          )}
        </div>
      </section>
    </main>
  );
}

// ─── Applications Review Tab ──────────────────────────────────────────────────

function ApplicationsReviewTab({
  toast,
  scopeUniId,
  onChanged,
}: {
  toast: ReturnType<typeof useToast>;
  scopeUniId: number | null;
  onChanged: () => void;
}) {
  const [kind, setKind] = useState<"programs" | "scholarships">("programs");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [progApps, setProgApps] = useState<ProgramApplicationDto[]>([]);
  const [scholApps, setScholApps] = useState<ScholarshipApplicationDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restricted, setRestricted] = useState(false);

  const [selectedProg, setSelectedProg] = useState<ProgramApplicationDto | null>(null);
  const [selectedSchol, setSelectedSchol] = useState<ScholarshipApplicationDto | null>(null);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setRestricted(false);
    try {
      const st = statusFilter === "ALL" ? undefined : statusFilter;
      const [pRes, sRes] = await Promise.allSettled([
        programApplicationsAll({
          page: 0,
          size: 50,
          universityId: scopeUniId ?? undefined,
          status: st,
        }),
        scholarshipApplicationsAll({ page: 0, size: 50, status: st }),
      ]);

      const p403 =
        pRes.status === "rejected" && pRes.reason instanceof ApiError && pRes.reason.status === 403;
      const s403 =
        sRes.status === "rejected" && sRes.reason instanceof ApiError && sRes.reason.status === 403;

      if (p403 && s403) {
        setRestricted(true);
        setProgApps([]);
        setScholApps([]);
        return;
      }

      if (pRes.status === "fulfilled") {
        setProgApps(pRes.value.content);
      } else if (!p403) {
        throw pRes.reason;
      }

      if (sRes.status === "fulfilled") {
        setScholApps(sRes.value.content);
      } else if (!s403) {
        throw sRes.reason;
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load applications.");
    } finally {
      setLoading(false);
    }
  }, [scopeUniId, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReviewProgram = async (status: "APPROVED" | "REJECTED" | "NEEDS_INFO") => {
    if (!selectedProg) return;
    setSubmitting(true);
    try {
      await programApplicationReview(selectedProg.id, {
        status,
        notes: notes.trim() || undefined,
      });
      toast(`Programme application marked ${statusLabel(status).toLowerCase()}.`, "ok");
      setSelectedProg(null);
      setNotes("");
      await load();
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Review failed.", "err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewScholarship = async (status: "APPROVED" | "REJECTED" | "NEEDS_INFO") => {
    if (!selectedSchol) return;
    setSubmitting(true);
    try {
      await scholarshipApplicationReview(selectedSchol.id, {
        status,
        notes: notes.trim() || undefined,
      });
      toast(`Scholarship application marked ${statusLabel(status).toLowerCase()}.`, "ok");
      setSelectedSchol(null);
      setNotes("");
      await load();
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Review failed.", "err");
    } finally {
      setSubmitting(false);
    }
  };

  const renderDocLink = (docPath?: string) => {
    if (!docPath?.trim()) return null;
    const isUrl = /^https?:\/\//i.test(docPath.trim());
    return isUrl ? (
      <a
        href={docPath.trim()}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
      >
        <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
        <span>Open supporting document</span>
        <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
      </a>
    ) : (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs text-[var(--ink)]">
        <FileText className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
        <span>{docPath}</span>
      </span>
    );
  };

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">Application review queue</h2>
          <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
            Review academic summaries, supporting documents, and applicant dossiers before issuing decisions.
          </p>
        </div>

        <div className="inline-flex gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
          <button
            type="button"
            onClick={() => setKind("programs")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
              kind === "programs"
                ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
            }`}
          >
            Programmes ({progApps.length})
          </button>
          <button
            type="button"
            onClick={() => setKind("scholarships")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
              kind === "scholarships"
                ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
            }`}
          >
            Scholarships ({scholApps.length})
          </button>
        </div>
      </header>

      {/* Status Filter Pills */}
      <div className="mt-4">
        <ScrollableTabRow ariaLabel="Filter applications by status">
          {(
            [
              ["ALL", "All statuses"],
              ["PENDING", "Pending"],
              ["NEEDS_INFO", "Needs info"],
              ["APPROVED", "Approved"],
              ["REJECTED", "Rejected"],
              ["WITHDRAWN", "Withdrawn"],
            ] as const
          ).map(([val, label]) => {
            const active = statusFilter === val;
            return (
              <button
                key={val}
                type="button"
                data-active={active ? "true" : undefined}
                onClick={() => setStatusFilter(val)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--oxford)] text-white"
                    : "border border-[var(--rule)] bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </ScrollableTabRow>
      </div>

      {loading && <Skeleton lines={4} />}
      {!loading && restricted && (
        <div className="py-10 text-center">
          <h3 className="serif !text-lg font-medium text-[var(--ink)]">Review access restricted</h3>
          <p className="mx-auto mt-2 max-w-[48ch] !text-sm text-[var(--ink-soft)]">
            Sign in with a University Representative or Administrator account to review institutional submissions.
          </p>
        </div>
      )}
      {!loading && !restricted && error && <ErrorRetry message={error} onRetry={load} />}

      {!loading && !restricted && !error && kind === "programs" && (
        <>
          {progApps.length === 0 ? (
            <p className="py-10 text-center !text-sm text-[var(--ink-soft)]">
              No programme applications match this filter.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--rule)]">
              {progApps.map((app) => (
                <li
                  key={app.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      {app.learner?.id ? (
                        <a
                          href={`#/profile/${app.learner.id}`}
                          className="text-[var(--oxford)] hover:underline"
                        >
                          {app.learner.fullName}
                        </a>
                      ) : (
                        <span>{app.learner?.fullName ?? `Applicant #${app.id}`}</span>
                      )}
                      <span className="text-[var(--ink-faint)]">·</span>
                      <span className="truncate">{app.program.name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--ink-soft)]">
                      <span>AP-{String(app.id).padStart(3, "0")}</span>
                      <span>· Submitted {safeDate(app.createdAt)}</span>
                      {app.program.university?.name && (
                        <span className="font-sans">· {app.program.university.name}</span>
                      )}
                    </div>
                    {app.educationSummary && (
                      <p className="line-clamp-1 !text-xs text-[var(--ink-soft)]">
                        {app.educationSummary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded-full px-3 py-1 text-xs font-semibold"
                      style={statusPillStyle(app.status)}
                    >
                      {statusLabel(app.status)}
                    </span>
                    {app.learner?.id && (
                      <a
                        href={`#/messages?recipientId=${app.learner.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                      >
                        <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
                        <span>Message</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProg(app);
                        setNotes(app.notes ?? "");
                      }}
                      className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                    >
                      Review
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {!loading && !restricted && !error && kind === "scholarships" && (
        <>
          {scholApps.length === 0 ? (
            <p className="py-10 text-center !text-sm text-[var(--ink-soft)]">
              No scholarship applications match this filter.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--rule)]">
              {scholApps.map((app) => (
                <li
                  key={app.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      {app.learner?.id ? (
                        <a
                          href={`#/profile/${app.learner.id}`}
                          className="text-[var(--oxford)] hover:underline"
                        >
                          {app.learner.fullName}
                        </a>
                      ) : (
                        <span>{app.learner?.fullName ?? `Applicant #${app.id}`}</span>
                      )}
                      <span className="text-[var(--ink-faint)]">·</span>
                      <span className="truncate">{app.scholarship.title}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--ink-soft)]">
                      <span>SC-{String(app.id).padStart(3, "0")}</span>
                      <span>· Submitted {safeDate(app.createdAt)}</span>
                      {app.scholarship.funder && (
                        <span className="font-sans">· {app.scholarship.funder}</span>
                      )}
                    </div>
                    {app.educationSummary && (
                      <p className="line-clamp-1 !text-xs text-[var(--ink-soft)]">
                        {app.educationSummary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded-full px-3 py-1 text-xs font-semibold"
                      style={statusPillStyle(app.status)}
                    >
                      {statusLabel(app.status)}
                    </span>
                    {app.learner?.id && (
                      <a
                        href={`#/messages?recipientId=${app.learner.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                      >
                        <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
                        <span>Message</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSchol(app);
                        setNotes(app.notes ?? "");
                      }}
                      className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                    >
                      Review
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* Program Application Review Drawer */}
      <ActionDrawer
        open={!!selectedProg}
        onClose={() => setSelectedProg(null)}
        kicker={
          selectedProg ? `Programme Application AP-${String(selectedProg.id).padStart(3, "0")}` : ""
        }
        title={selectedProg?.program.name ?? "Application"}
        footer={
          <>
            <PillButton
              variant="ghost"
              withIcon={false}
              disabled={submitting}
              onClick={() => handleReviewProgram("REJECTED")}
              className="!border-[var(--oxblood)] !text-[var(--oxblood)]"
            >
              Reject
            </PillButton>
            <PillButton
              variant="ghost"
              withIcon={false}
              disabled={submitting}
              onClick={() => handleReviewProgram("NEEDS_INFO")}
            >
              Request info
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={submitting}
              onClick={() => handleReviewProgram("APPROVED")}
            >
              {submitting ? "Saving..." : "Approve"}
            </PillButton>
          </>
        }
      >
        {selectedProg && (
          <>
            <DSection title="Applicant dossier" index="01">
              <dl className="divide-y divide-[var(--rule)] text-sm">
                {[
                  ["Applicant", selectedProg.learner?.fullName ?? `Applicant #${selectedProg.id}`],
                  ["Programme", selectedProg.program.name],
                  ["Institution", selectedProg.program.university?.name ?? "Not listed"],
                  ["Status", statusLabel(selectedProg.status)],
                  ["Submitted", safeDate(selectedProg.createdAt)],
                ].map(([k, vv]) => (
                  <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-xs font-medium text-[var(--ink-faint)]">{k}</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{vv}</dd>
                  </div>
                ))}
              </dl>

              {selectedProg.learner?.id && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <a
                    href={`#/profile/${selectedProg.learner.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                  >
                    <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>View scholar dossier</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                  <a
                    href={`#/messages?recipientId=${selectedProg.learner.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Message applicant</span>
                  </a>
                </div>
              )}
            </DSection>

            {(selectedProg.educationSummary || selectedProg.supportingDocumentPath) && (
              <DSection title="Education & supporting document" index="02">
                {selectedProg.educationSummary && (
                  <p className="whitespace-pre-wrap !text-sm !leading-relaxed text-[var(--ink-soft)]">
                    {selectedProg.educationSummary}
                  </p>
                )}
                {renderDocLink(selectedProg.supportingDocumentPath)}
              </DSection>
            )}

            {selectedProg.statementOfPurpose && (
              <DSection title="Statement of purpose" index="03">
                <p className="whitespace-pre-wrap !text-sm !leading-relaxed text-[var(--ink-soft)]">
                  {selectedProg.statementOfPurpose}
                </p>
              </DSection>
            )}

            <DSection title="Reviewer decision note" index="04">
              <DField
                label="Notes for the applicant (optional)"
                value={notes}
                onChange={setNotes}
                textarea
                placeholder="Share feedback or specify missing documents..."
              />
            </DSection>
          </>
        )}
      </ActionDrawer>

      {/* Scholarship Application Review Drawer */}
      <ActionDrawer
        open={!!selectedSchol}
        onClose={() => setSelectedSchol(null)}
        kicker={
          selectedSchol
            ? `Scholarship Application SC-${String(selectedSchol.id).padStart(3, "0")}`
            : ""
        }
        title={selectedSchol?.scholarship.title ?? "Scholarship Application"}
        footer={
          <>
            <PillButton
              variant="ghost"
              withIcon={false}
              disabled={submitting}
              onClick={() => handleReviewScholarship("REJECTED")}
              className="!border-[var(--oxblood)] !text-[var(--oxblood)]"
            >
              Reject
            </PillButton>
            <PillButton
              variant="ghost"
              withIcon={false}
              disabled={submitting}
              onClick={() => handleReviewScholarship("NEEDS_INFO")}
            >
              Request info
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={submitting}
              onClick={() => handleReviewScholarship("APPROVED")}
            >
              {submitting ? "Saving..." : "Approve"}
            </PillButton>
          </>
        }
      >
        {selectedSchol && (
          <>
            <DSection title="Applicant dossier" index="01">
              <dl className="divide-y divide-[var(--rule)] text-sm">
                {[
                  ["Applicant", selectedSchol.learner?.fullName ?? `Applicant #${selectedSchol.id}`],
                  ["Scholarship", selectedSchol.scholarship.title],
                  ["Funder", selectedSchol.scholarship.funder ?? "Not listed"],
                  ["Status", statusLabel(selectedSchol.status)],
                  ["Submitted", safeDate(selectedSchol.createdAt)],
                ].map(([k, vv]) => (
                  <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-xs font-medium text-[var(--ink-faint)]">{k}</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{vv}</dd>
                  </div>
                ))}
              </dl>

              {selectedSchol.learner?.id && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <a
                    href={`#/profile/${selectedSchol.learner.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                  >
                    <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>View scholar dossier</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                  <a
                    href={`#/messages?recipientId=${selectedSchol.learner.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Message applicant</span>
                  </a>
                </div>
              )}
            </DSection>

            {(selectedSchol.educationSummary || selectedSchol.supportingDocumentPath) && (
              <DSection title="Education & supporting document" index="02">
                {selectedSchol.educationSummary && (
                  <p className="whitespace-pre-wrap !text-sm !leading-relaxed text-[var(--ink-soft)]">
                    {selectedSchol.educationSummary}
                  </p>
                )}
                {renderDocLink(selectedSchol.supportingDocumentPath)}
              </DSection>
            )}

            {selectedSchol.personalStatement && (
              <DSection title="Personal statement" index="03">
                <p className="whitespace-pre-wrap !text-sm !leading-relaxed text-[var(--ink-soft)]">
                  {selectedSchol.personalStatement}
                </p>
              </DSection>
            )}

            <DSection title="Reviewer decision note" index="04">
              <DField
                label="Notes for the applicant (optional)"
                value={notes}
                onChange={setNotes}
                textarea
                placeholder="Share committee notes or follow-up requests..."
              />
            </DSection>
          </>
        )}
      </ActionDrawer>
    </BezelCard>
  );
}

// ─── Programmes Tab ───────────────────────────────────────────────────────────

function ProgramsTab({
  toast,
  unis,
  scopeUniId,
  onChanged,
}: {
  toast: ReturnType<typeof useToast>;
  unis: UniversityDto[];
  scopeUniId: number | null;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<ProgramDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drawer, setDrawer] = useState<{ open: boolean; editing?: ProgramDto }>({ open: false });
  const [confirmArchive, setConfirmArchive] = useState<{ item: ProgramDto; archive: boolean } | null>(
    null
  );

  const load = useCallback(
    async (p = 0, query = q) => {
      setLoading(true);
      setError("");
      try {
        const data = await programsList({
          page: p,
          size: 20,
          q: query || undefined,
          universityId: scopeUniId ?? undefined,
          includeArchived: true,
        });
        setItems(data.content);
        setTotal(data.page.totalElements);
        setPage(p);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Failed to load programmes.");
      } finally {
        setLoading(false);
      }
    },
    [q, scopeUniId]
  );

  useEffect(() => {
    load(0, q);
  }, [scopeUniId]);

  const handleSave = async (v: Partial<ProgramDto> & { universityId?: number }) => {
    if (!v.name?.trim()) {
      toast("Programme title is required.", "err");
      return;
    }
    if (!v.universityId) {
      toast("Please select a university.", "err");
      return;
    }
    const payload: Partial<ProgramDto> & { universityId?: number } = {
      ...v,
      name: v.name.trim(),
      applicationDeadline: v.applicationDeadline ? v.applicationDeadline : null,
      imageUrl: drawer.editing?.imageUrl ?? undefined,
      archived: drawer.editing?.archived ?? false,
    };
    try {
      if (drawer.editing) {
        await programsUpdate(drawer.editing.id, payload);
        toast("Programme updated.", "ok");
      } else {
        await programsCreate(payload);
        toast("Programme created.", "ok");
      }
      setDrawer({ open: false });
      load(page, q);
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Save failed.", "err");
    }
  };

  const handleArchive = async () => {
    if (!confirmArchive) return;
    try {
      await programsArchive(confirmArchive.item.id, confirmArchive.archive);
      toast(
        confirmArchive.archive ? "Programme unpublished." : "Programme published.",
        confirmArchive.archive ? "info" : "ok"
      );
      setConfirmArchive(null);
      load(page, q);
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Action failed.", "err");
    }
  };

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">Programmes managed</h2>
          <p className="mt-0.5 font-mono !text-xs tabular-nums text-[var(--ink-soft)]">
            {total} {total === 1 ? "listing" : "listings"} (including unpublished)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-2">
            <Search className="h-3.5 w-3.5 text-[var(--ink-faint)]" strokeWidth={1.75} />
            <input
              aria-label="Filter programmes"
              placeholder="Filter programmes..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                load(0, e.target.value);
              }}
              className="w-40 bg-transparent text-xs text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)]"
            />
          </div>
          <PillButton variant="accent" withIcon={false} onClick={() => setDrawer({ open: true })}>
            <span className="inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              New programme
            </span>
          </PillButton>
        </div>
      </header>

      {loading && <Skeleton lines={4} />}
      {!loading && error && <ErrorRetry message={error} onRetry={() => load(page, q)} />}
      {!loading && !error && items.length === 0 && (
        <p className="py-10 text-center !text-sm text-[var(--ink-soft)]">No programmes found.</p>
      )}

      <ul className="divide-y divide-[var(--rule)]">
        {items.map((p) => (
          <li
            key={p.id}
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <a
                href={`#/programs/${p.id}`}
                className="block truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
              >
                {p.name}
              </a>
              <div className="mt-0.5 text-xs text-[var(--ink-soft)]">
                {[
                  p.type,
                  p.university?.name,
                  p.applicationDeadline ? `Deadline ${safeDate(p.applicationDeadline)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  color: p.archived ? "var(--oxblood)" : "var(--moss)",
                  background: p.archived
                    ? "color-mix(in srgb, var(--oxblood) 12%, var(--paper-raised))"
                    : "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
                }}
              >
                {p.archived ? "Unpublished" : "Published"}
              </span>
              <button
                type="button"
                onClick={() => setDrawer({ open: true, editing: p })}
                className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              >
                Edit
              </button>
              {p.archived ? (
                <button
                  type="button"
                  onClick={() => setConfirmArchive({ item: p, archive: false })}
                  className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--moss)] hover:border-[var(--moss)]"
                >
                  Publish
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmArchive({ item: p, archive: true })}
                  className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--oxblood)] hover:border-[var(--oxblood)]"
                >
                  Unpublish
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {total > 20 && (
        <div className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-4 text-xs">
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={page === 0}
            onClick={() => load(page - 1, q)}
          >
            Previous
          </PillButton>
          <span className="font-mono text-[var(--ink-soft)] tabular-nums">
            Page {page + 1} of {Math.ceil(total / 20)}
          </span>
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={(page + 1) * 20 >= total}
            onClick={() => load(page + 1, q)}
          >
            Next
          </PillButton>
        </div>
      )}

      <RepProgramDrawer
        open={drawer.open}
        editing={drawer.editing}
        unis={unis}
        defaultUniversityId={scopeUniId}
        onClose={() => setDrawer({ open: false })}
        onSave={handleSave}
      />

      <Confirm
        open={!!confirmArchive}
        onClose={() => setConfirmArchive(null)}
        onConfirm={handleArchive}
        title={confirmArchive?.archive ? "Unpublish this programme?" : "Publish this programme?"}
        body={
          confirmArchive?.archive
            ? "The programme will be hidden from the public catalogue while existing applications remain intact."
            : "The programme will appear in the public catalogue immediately."
        }
        confirmLabel={confirmArchive?.archive ? "Unpublish" : "Publish"}
        danger={!!confirmArchive?.archive}
      />
    </BezelCard>
  );
}

function RepProgramDrawer({
  open,
  editing,
  unis,
  defaultUniversityId,
  onClose,
  onSave,
}: {
  open: boolean;
  editing?: ProgramDto;
  unis: UniversityDto[];
  defaultUniversityId: number | null;
  onClose: () => void;
  onSave: (v: Partial<ProgramDto> & { universityId?: number }) => void;
}) {
  const [v, setV] = useState<Partial<ProgramDto> & { universityId?: number }>({});

  useEffect(() => {
    if (editing) {
      setV({
        name: editing.name,
        type: editing.type ?? "",
        department: editing.department ?? "",
        duration: editing.duration ?? "",
        description: editing.description ?? "",
        applicationDeadline: toDateInput(editing.applicationDeadline),
        tuition: editing.tuition ?? "",
        universityId: editing.university?.id,
      });
    } else {
      setV({
        name: "",
        type: "",
        department: "",
        duration: "",
        description: "",
        applicationDeadline: "",
        tuition: "",
        universityId: defaultUniversityId ?? undefined,
      });
    }
  }, [open, editing?.id, defaultUniversityId]);

  return (
    <ActionDrawer
      open={open}
      onClose={onClose}
      kicker={editing ? "Edit Programme" : "New Programme"}
      title={editing ? "Edit programme listing" : "New programme listing"}
      footer={
        <>
          <PillButton variant="ghost" withIcon={false} onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton variant="accent" withIcon={false} onClick={() => onSave(v)}>
            {editing ? "Save changes" : "Publish programme"}
          </PillButton>
        </>
      }
    >
      <DSection title="Identity" index="01">
        <DField
          label="Title"
          required
          value={v.name ?? ""}
          onChange={(t) => setV({ ...v, name: t })}
        />
        <DGrid>
          <DField
            label="Type / Level"
            value={v.type ?? ""}
            onChange={(t) => setV({ ...v, type: t })}
            options={withOption(DEGREE_TYPE_OPTIONS, v.type)}
          />
          <DField
            label="Department"
            value={v.department ?? ""}
            onChange={(t) => setV({ ...v, department: t })}
          />
        </DGrid>
        <div className="space-y-1.5">
          <label
            htmlFor="rep-prog-uni"
            className="block text-[13px] font-medium text-[var(--ink-soft)]"
          >
            University <span className="text-[var(--oxblood)]">*</span>
          </label>
          <select
            id="rep-prog-uni"
            value={v.universityId ?? ""}
            onChange={(e) =>
              setV({ ...v, universityId: e.target.value ? parseInt(e.target.value, 10) : undefined })
            }
            className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] sm:text-sm text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)]"
          >
            <option value="">Select university</option>
            {unis.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </DSection>

      <DSection title="Terms & deadline" index="02">
        <DGrid>
          <DField
            label="Duration"
            value={v.duration ?? ""}
            onChange={(t) => setV({ ...v, duration: t })}
            placeholder="2 years"
          />
          <DField
            label="Tuition"
            value={v.tuition ?? ""}
            onChange={(t) => setV({ ...v, tuition: t })}
            placeholder="BDT 45,000/yr or USD 12,000/yr"
          />
        </DGrid>
        <DField
          label="Application deadline"
          type="date"
          value={v.applicationDeadline ?? ""}
          onChange={(t) => setV({ ...v, applicationDeadline: t })}
        />
      </DSection>

      <DSection title="Overview" index="03">
        <DField
          label="Description"
          value={v.description ?? ""}
          onChange={(t) => setV({ ...v, description: t })}
          textarea
          placeholder="A concise summary of degree structure, research focus, and outcomes."
        />
      </DSection>
    </ActionDrawer>
  );
}

// ─── Scholarships Tab ─────────────────────────────────────────────────────────

function ScholarshipsTab({
  toast,
  onChanged,
}: {
  toast: ReturnType<typeof useToast>;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<ScholarshipDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drawer, setDrawer] = useState<{ open: boolean; editing?: ScholarshipDto }>({ open: false });
  const [confirmArchive, setConfirmArchive] = useState<{
    item: ScholarshipDto;
    archive: boolean;
  } | null>(null);

  const load = useCallback(
    async (p = 0, query = q) => {
      setLoading(true);
      setError("");
      try {
        const data = await scholarshipsList({
          page: p,
          size: 20,
          q: query || undefined,
          includeArchived: true,
        });
        setItems(data.content);
        setTotal(data.page.totalElements);
        setPage(p);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Failed to load scholarships.");
      } finally {
        setLoading(false);
      }
    },
    [q]
  );

  useEffect(() => {
    load(0, "");
  }, []);

  const handleSave = async (v: Partial<ScholarshipDto>) => {
    if (!v.title?.trim()) {
      toast("Scholarship title is required.", "err");
      return;
    }
    const payload: Partial<ScholarshipDto> = {
      ...v,
      title: v.title.trim(),
      deadline: v.deadline ? v.deadline : null,
      imageUrl: drawer.editing?.imageUrl ?? undefined,
      archived: drawer.editing?.archived ?? false,
    };
    try {
      if (drawer.editing) {
        await scholarshipsUpdate(drawer.editing.id, payload);
        toast("Scholarship updated.", "ok");
      } else {
        await scholarshipsCreate(payload);
        toast("Scholarship created.", "ok");
      }
      setDrawer({ open: false });
      load(page, q);
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Save failed.", "err");
    }
  };

  const handleArchive = async () => {
    if (!confirmArchive) return;
    try {
      await scholarshipsArchive(confirmArchive.item.id, confirmArchive.archive);
      toast(
        confirmArchive.archive ? "Scholarship unpublished." : "Scholarship published.",
        confirmArchive.archive ? "info" : "ok"
      );
      setConfirmArchive(null);
      load(page, q);
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Action failed.", "err");
    }
  };

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">Scholarships managed</h2>
          <p className="mt-0.5 font-mono !text-xs tabular-nums text-[var(--ink-soft)]">
            {total} {total === 1 ? "listing" : "listings"} (including unpublished)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-2">
            <Search className="h-3.5 w-3.5 text-[var(--ink-faint)]" strokeWidth={1.75} />
            <input
              aria-label="Filter scholarships"
              placeholder="Filter scholarships..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                load(0, e.target.value);
              }}
              className="w-40 bg-transparent text-xs text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)]"
            />
          </div>
          <PillButton variant="accent" withIcon={false} onClick={() => setDrawer({ open: true })}>
            <span className="inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              New scholarship
            </span>
          </PillButton>
        </div>
      </header>

      {loading && <Skeleton lines={4} />}
      {!loading && error && <ErrorRetry message={error} onRetry={() => load(page, q)} />}
      {!loading && !error && items.length === 0 && (
        <p className="py-10 text-center !text-sm text-[var(--ink-soft)]">No scholarships found.</p>
      )}

      <ul className="divide-y divide-[var(--rule)]">
        {items.map((s) => (
          <li
            key={s.id}
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <a
                href={`#/scholarships/${s.id}`}
                className="block truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
              >
                {s.title}
              </a>
              <div className="mt-0.5 text-xs text-[var(--ink-soft)]">
                {[
                  s.funder,
                  safeMoney(s.amount, s.currency),
                  s.region,
                  s.deadline ? `Deadline ${safeDate(s.deadline)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  color: s.archived ? "var(--oxblood)" : "var(--moss)",
                  background: s.archived
                    ? "color-mix(in srgb, var(--oxblood) 12%, var(--paper-raised))"
                    : "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
                }}
              >
                {s.archived ? "Unpublished" : "Published"}
              </span>
              <button
                type="button"
                onClick={() => setDrawer({ open: true, editing: s })}
                className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              >
                Edit
              </button>
              {s.archived ? (
                <button
                  type="button"
                  onClick={() => setConfirmArchive({ item: s, archive: false })}
                  className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--moss)] hover:border-[var(--moss)]"
                >
                  Publish
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmArchive({ item: s, archive: true })}
                  className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--oxblood)] hover:border-[var(--oxblood)]"
                >
                  Unpublish
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {total > 20 && (
        <div className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-4 text-xs">
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={page === 0}
            onClick={() => load(page - 1, q)}
          >
            Previous
          </PillButton>
          <span className="font-mono text-[var(--ink-soft)] tabular-nums">
            Page {page + 1} of {Math.ceil(total / 20)}
          </span>
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={(page + 1) * 20 >= total}
            onClick={() => load(page + 1, q)}
          >
            Next
          </PillButton>
        </div>
      )}

      <RepScholarshipDrawer
        open={drawer.open}
        editing={drawer.editing}
        onClose={() => setDrawer({ open: false })}
        onSave={handleSave}
      />

      <Confirm
        open={!!confirmArchive}
        onClose={() => setConfirmArchive(null)}
        onConfirm={handleArchive}
        title={confirmArchive?.archive ? "Unpublish this scholarship?" : "Publish this scholarship?"}
        body={
          confirmArchive?.archive
            ? "The listing will be removed from the public catalogue immediately. Existing applications remain intact."
            : "The scholarship will appear in the public catalogue immediately."
        }
        confirmLabel={confirmArchive?.archive ? "Unpublish" : "Publish"}
        danger={!!confirmArchive?.archive}
      />
    </BezelCard>
  );
}

function RepScholarshipDrawer({
  open,
  editing,
  onClose,
  onSave,
}: {
  open: boolean;
  editing?: ScholarshipDto;
  onClose: () => void;
  onSave: (v: Partial<ScholarshipDto>) => void;
}) {
  const [v, setV] = useState<Partial<ScholarshipDto>>({});
  const [amtStr, setAmtStr] = useState("");

  useEffect(() => {
    if (editing) {
      setV({
        title: editing.title,
        description: editing.description ?? "",
        eligibility: editing.eligibility ?? "",
        deadline: toDateInput(editing.deadline),
        funder: editing.funder ?? "",
        currency: editing.currency ?? "USD",
        region: editing.region ?? "",
        level: editing.level ?? "",
      });
      setAmtStr(editing.amount != null ? String(editing.amount) : "");
    } else {
      setV({
        title: "",
        description: "",
        eligibility: "",
        deadline: "",
        funder: "",
        currency: "USD",
        region: "",
        level: "",
      });
      setAmtStr("");
    }
  }, [open, editing?.id]);

  return (
    <ActionDrawer
      open={open}
      onClose={onClose}
      kicker={editing ? "Edit Scholarship" : "New Scholarship"}
      title={editing ? "Edit scholarship listing" : "New scholarship listing"}
      footer={
        <>
          <PillButton variant="ghost" withIcon={false} onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton
            variant="accent"
            withIcon={false}
            onClick={() => onSave({ ...v, amount: amtStr ? parseFloat(amtStr) : undefined })}
          >
            {editing ? "Save changes" : "Publish scholarship"}
          </PillButton>
        </>
      }
    >
      <DSection title="Identity" index="01">
        <DField
          label="Title"
          required
          value={v.title ?? ""}
          onChange={(t) => setV({ ...v, title: t })}
        />
        <DField label="Funder" value={v.funder ?? ""} onChange={(t) => setV({ ...v, funder: t })} />
      </DSection>

      <DSection title="Award" index="02">
        <DGrid>
          <DField label="Amount" value={amtStr} onChange={setAmtStr} type="number" />
          <DField
            label="Currency"
            value={v.currency ?? "USD"}
            onChange={(t) => setV({ ...v, currency: t })}
            options={withOption(CURRENCY_OPTIONS, v.currency)}
          />
        </DGrid>
        <DGrid>
          <DField
            label="Region / Country"
            value={v.region ?? ""}
            onChange={(t) => setV({ ...v, region: t })}
            placeholder="e.g. Bangladesh, South Asia, Global"
          />
          <DField
            label="Level"
            value={v.level ?? ""}
            onChange={(t) => setV({ ...v, level: t })}
            options={withOption(SCHOLARSHIP_LEVEL_OPTIONS, v.level)}
          />
        </DGrid>
        <DField
          label="Application deadline"
          type="date"
          value={v.deadline ?? ""}
          onChange={(t) => setV({ ...v, deadline: t })}
        />
      </DSection>

      <DSection title="Overview" index="03">
        <DField
          label="Description"
          value={v.description ?? ""}
          onChange={(t) => setV({ ...v, description: t })}
          textarea
        />
        <DField
          label="Eligibility"
          value={v.eligibility ?? ""}
          onChange={(t) => setV({ ...v, eligibility: t })}
          textarea
        />
      </DSection>
    </ActionDrawer>
  );
}

// ─── Events / Webinars Tab (Create + Edit + fmtDateTimeRange) ─────────────────

function EventsTab({ toast }: { toast: ReturnType<typeof useToast> }) {
  const [items, setItems] = useState<WebinarDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drawer, setDrawer] = useState<{ open: boolean; editing?: WebinarDto }>({ open: false });

  const load = useCallback(async (p = 0) => {
    setLoading(true);
    setError("");
    try {
      const data = await webinarsList({ page: p, size: 20 });
      setItems(data.content);
      setTotal(data.page.totalElements);
      setPage(p);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load events.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(0);
  }, [load]);

  const handleSave = async (v: Partial<WebinarDto>) => {
    if (!v.title?.trim()) {
      toast("Webinar title is required.", "err");
      return;
    }
    const isoLocal = toBackendLocalDateTime(v.scheduledAt);
    if (!isoLocal) {
      toast("Please pick a valid date and time.", "err");
      return;
    }
    const payload: Partial<WebinarDto> = {
      title: v.title.trim(),
      description: v.description ?? "",
      scheduledAt: isoLocal,
      meetingLink: v.meetingLink ?? "",
      speakerAffiliation: v.speakerAffiliation ?? "",
      durationMinutes: v.durationMinutes ?? 60,
      imageUrl: drawer.editing?.imageUrl ?? undefined,
    };
    try {
      if (drawer.editing) {
        await webinarsUpdate(drawer.editing.id, payload);
        toast("Webinar updated.", "ok");
      } else {
        await webinarsCreate(payload);
        toast("Webinar scheduled.", "ok");
      }
      setDrawer({ open: false });
      load(page);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Save failed.", "err");
    }
  };

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">
            Webinars &amp; office hours
          </h2>
          <p className="mt-0.5 font-mono !text-xs tabular-nums text-[var(--ink-soft)]">
            {total} scheduled {total === 1 ? "session" : "sessions"}
          </p>
        </div>
        <PillButton variant="accent" withIcon={false} onClick={() => setDrawer({ open: true })}>
          <span className="inline-flex items-center gap-1.5">
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Schedule event
          </span>
        </PillButton>
      </header>

      {loading && <Skeleton lines={4} />}
      {!loading && error && <ErrorRetry message={error} onRetry={() => load(page)} />}
      {!loading && !error && items.length === 0 && (
        <p className="py-10 text-center !text-sm text-[var(--ink-soft)]">No events scheduled yet.</p>
      )}

      <ul className="divide-y divide-[var(--rule)]">
        {items.map((w) => (
          <li
            key={w.id}
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1">
              <a
                href={`#/webinars/${w.id}`}
                className="block truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
              >
                {w.title}
              </a>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-soft)]">
                <span className="font-mono text-[11px] tabular-nums text-[var(--ink)]">
                  {w.scheduledAt ? fmtDateTimeRange(w.scheduledAt, w.durationMinutes) : "Unscheduled"}
                </span>
                {w.speakerAffiliation && <span>· {w.speakerAffiliation}</span>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--ink-soft)]">
                {w.status ?? "SCHEDULED"}
              </span>
              <button
                type="button"
                onClick={() => setDrawer({ open: true, editing: w })}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              >
                <Pencil className="h-3 w-3" strokeWidth={1.75} />
                <span>Edit</span>
              </button>
              <a
                href={`#/webinars/${w.id}`}
                className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
              >
                View
              </a>
            </div>
          </li>
        ))}
      </ul>

      {total > 20 && (
        <div className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-4 text-xs">
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={page === 0}
            onClick={() => load(page - 1)}
          >
            Previous
          </PillButton>
          <span className="font-mono text-[var(--ink-soft)] tabular-nums">
            Page {page + 1} of {Math.ceil(total / 20)}
          </span>
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={(page + 1) * 20 >= total}
            onClick={() => load(page + 1)}
          >
            Next
          </PillButton>
        </div>
      )}

      <RepWebinarDrawer
        open={drawer.open}
        editing={drawer.editing}
        onClose={() => setDrawer({ open: false })}
        onSave={handleSave}
      />
    </BezelCard>
  );
}

function RepWebinarDrawer({
  open,
  editing,
  onClose,
  onSave,
}: {
  open: boolean;
  editing?: WebinarDto;
  onClose: () => void;
  onSave: (v: Partial<WebinarDto>) => void;
}) {
  const [v, setV] = useState<Partial<WebinarDto>>({
    title: "",
    description: "",
    scheduledAt: "",
    meetingLink: "",
    speakerAffiliation: "",
    durationMinutes: 60,
  });

  useEffect(() => {
    if (editing) {
      setV({
        title: editing.title,
        description: editing.description ?? "",
        scheduledAt: toDateTimeLocalInput(editing.scheduledAt),
        meetingLink: editing.meetingLink ?? "",
        speakerAffiliation: editing.speakerAffiliation ?? "",
        durationMinutes: editing.durationMinutes ?? 60,
      });
    } else if (open) {
      setV({
        title: "",
        description: "",
        scheduledAt: "",
        meetingLink: "",
        speakerAffiliation: "",
        durationMinutes: 60,
      });
    }
  }, [open, editing?.id]);

  return (
    <ActionDrawer
      open={open}
      onClose={onClose}
      kicker={editing ? "Edit Event" : "New Event"}
      title={editing ? "Edit webinar or office hour" : "Schedule a webinar or office hour"}
      footer={
        <>
          <PillButton variant="ghost" withIcon={false} onClick={onClose}>
            Cancel
          </PillButton>
          <PillButton variant="accent" withIcon={false} onClick={() => onSave(v)}>
            {editing ? "Save changes" : "Schedule session"}
          </PillButton>
        </>
      }
    >
      <DSection title="Identity" index="01">
        <DField
          label="Title"
          required
          value={v.title ?? ""}
          onChange={(t) => setV({ ...v, title: t })}
          placeholder="Open office hours: Graduate admissions Q&A"
        />
        <DField
          label="Speaker / affiliation"
          value={v.speakerAffiliation ?? ""}
          onChange={(t) => setV({ ...v, speakerAffiliation: t })}
        />
      </DSection>

      <DSection title="Schedule" index="02">
        <DGrid>
          <DField
            label="Date & start time"
            type="datetime-local"
            required
            value={v.scheduledAt ?? ""}
            onChange={(t) => setV({ ...v, scheduledAt: t })}
          />
          <DField
            label="Duration (minutes)"
            value={String(v.durationMinutes ?? 60)}
            onChange={(t) => setV({ ...v, durationMinutes: parseInt(t, 10) || 60 })}
            type="number"
          />
        </DGrid>
        <DField
          label="Meeting link"
          type="url"
          value={v.meetingLink ?? ""}
          onChange={(t) => setV({ ...v, meetingLink: t })}
          placeholder="https://zoom.us/..."
        />
      </DSection>

      <DSection title="Overview" index="03">
        <DField
          label="Description"
          value={v.description ?? ""}
          onChange={(t) => setV({ ...v, description: t })}
          textarea
          placeholder="Short overview of topics and candidate Q&A."
        />
      </DSection>
    </ActionDrawer>
  );
}

// ─── Enquiries Tab ────────────────────────────────────────────────────────────

function EnquiriesTab({
  toast,
  myUserId,
  onRead,
}: {
  toast: ReturnType<typeof useToast>;
  myUserId?: number;
  onRead: () => void;
}) {
  const [convs, setConvs] = useState<ConversationDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [openConv, setOpenConv] = useState<ConversationDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async (p = 0) => {
    setLoading(true);
    setError("");
    try {
      const data = await messagesList({ page: p, size: 20 });
      setConvs(data.content);
      setTotal(data.page.totalElements);
      setPage(p);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load enquiries.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(0);
  }, [load]);

  const openEnquiry = async (c: ConversationDto) => {
    setDetailLoading(true);
    setReply("");
    try {
      const detail = await messagesGet(c.id);
      setOpenConv(detail);
      setConvs((p) => p.map((x) => (x.id === c.id ? { ...x, unreadCount: 0 } : x)));
      onRead();
    } catch {
      toast("Failed to open enquiry.", "err");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSendReply = async () => {
    if (!openConv || !reply.trim()) return;
    setSending(true);
    try {
      await messagesReply(openConv.id, { body: reply });
      toast("Reply sent.", "ok");
      setReply("");
      const detail = await messagesGet(openConv.id);
      setOpenConv(detail);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to send reply.", "err");
    } finally {
      setSending(false);
    }
  };

  const openOther = openConv ? resolveOtherParty(openConv, myUserId) : null;

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">Candidate enquiries</h2>
          <p className="mt-0.5 font-mono !text-xs tabular-nums text-[var(--ink-soft)]">
            {total} active {total === 1 ? "conversation" : "conversations"}
          </p>
        </div>
        <a
          href="#/messages"
          className="text-xs font-semibold text-[var(--oxford)] hover:underline"
        >
          Open full inbox
        </a>
      </header>

      {loading && <Skeleton lines={4} />}
      {!loading && error && <ErrorRetry message={error} onRetry={() => load(page)} />}
      {!loading && !error && convs.length === 0 && (
        <p className="py-10 text-center !text-sm text-[var(--ink-soft)]">No enquiries yet.</p>
      )}

      <ul className="divide-y divide-[var(--rule)]">
        {convs.map((c) => {
          const other = resolveOtherParty(c, myUserId);
          return (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 py-4"
            >
              <button
                type="button"
                onClick={() => openEnquiry(c)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-2">
                  {(c.unreadCount ?? 0) > 0 && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--oxford)]" />
                  )}
                  <span className="truncate text-sm font-semibold text-[var(--ink)]">
                    {other?.fullName ?? "Candidate"}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
                  {c.subject ?? "(no subject)"}
                  {c.lastPreview ? `: "${c.lastPreview.slice(0, 56)}"` : ""}
                </div>
              </button>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-[var(--ink-faint)]">
                  {safeDate(c.lastMessageAt)}
                </span>
                <button
                  type="button"
                  onClick={() => openEnquiry(c)}
                  className="rounded-full border border-[var(--rule-strong)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                >
                  Open
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {total > 20 && (
        <div className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-4 text-xs">
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={page === 0}
            onClick={() => load(page - 1)}
          >
            Previous
          </PillButton>
          <span className="font-mono text-[var(--ink-soft)] tabular-nums">
            Page {page + 1} of {Math.ceil(total / 20)}
          </span>
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={(page + 1) * 20 >= total}
            onClick={() => load(page + 1)}
          >
            Next
          </PillButton>
        </div>
      )}

      <ActionDrawer
        open={!!openConv}
        onClose={() => setOpenConv(null)}
        kicker={openOther?.fullName ?? "Candidate Enquiry"}
        title={openConv?.subject ?? "(no subject)"}
        footer={
          <>
            <PillButton variant="ghost" withIcon={false} onClick={() => setOpenConv(null)}>
              Close
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              onClick={handleSendReply}
              disabled={sending || !reply.trim()}
            >
              {sending ? "Sending..." : "Send reply"}
            </PillButton>
          </>
        }
      >
        {detailLoading && <Skeleton lines={3} />}
        {!detailLoading && openConv && (
          <>
            <DSection title="Conversation thread" index="01">
              {openOther?.id && (
                <div className="pb-1">
                  <a
                    href={`#/profile/${openOther.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    View {openOther.fullName} profile
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                </div>
              )}
              <div className="space-y-3">
                {(openConv.messages ?? []).map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4"
                  >
                    <div className="mb-1.5 font-mono text-[11px] font-medium text-[var(--ink-faint)]">
                      {m.sender?.fullName ?? "Member"} · {safeDate(m.sentAt)}
                    </div>
                    <p className="!text-sm !leading-relaxed text-[var(--ink)]">{m.body}</p>
                  </div>
                ))}
                {(openConv.messages ?? []).length === 0 && (
                  <p className="!text-sm text-[var(--ink-soft)]">No messages in this thread yet.</p>
                )}
              </div>
            </DSection>
            <DSection title="Your reply" index="02">
              <DField
                label="Reply"
                value={reply}
                onChange={setReply}
                textarea
                placeholder="Write a clear, helpful admissions response..."
              />
            </DSection>
          </>
        )}
      </ActionDrawer>
    </BezelCard>
  );
}

// ─── Live Institution Tab (universitiesGet + universitiesUpdate) ──────────────

function InstitutionSection({
  toast,
  unis,
  scopeUniId,
  assignedUniId,
  isAdmin,
  onAssigned,
  onUpdated,
}: {
  toast: ReturnType<typeof useToast>;
  unis: UniversityDto[];
  scopeUniId: number | null;
  assignedUniId: number | null;
  isAdmin: boolean;
  onAssigned: (uniId: number) => Promise<void>;
  onUpdated: (uni: UniversityDto) => void;
}) {
  const targetUniId = isAdmin ? scopeUniId ?? assignedUniId : assignedUniId;
  const [record, setRecord] = useState<UniversityDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pickId, setPickId] = useState("");
  const [binding, setBinding] = useState(false);

  const [form, setForm] = useState({
    name: "",
    city: "",
    country: "",
    foundedYear: "",
    ranking: "",
    studentCount: "",
    website: "",
    tagsStr: "",
    description: "",
  });

  const loadUni = useCallback(async (id: number) => {
    setLoading(true);
    setError("");
    try {
      const data = await universitiesGet(id);
      setRecord(data);
      setForm({
        name: data.name ?? "",
        city: data.city ?? "",
        country: data.country ?? "",
        foundedYear: data.foundedYear != null ? String(data.foundedYear) : "",
        ranking: data.ranking != null ? String(data.ranking) : "",
        studentCount: data.studentCount != null ? String(data.studentCount) : "",
        website: data.website ?? "",
        tagsStr: (data.tags ?? []).join(", "),
        description: data.description ?? "",
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load institution profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (targetUniId != null) {
      loadUni(targetUniId);
    } else {
      setRecord(null);
    }
  }, [targetUniId, loadUni]);

  const handleBind = async () => {
    if (!pickId) return;
    setBinding(true);
    try {
      const uniId = Number(pickId);
      await usersPatchMyInstitution({ universityId: uniId });
      await onAssigned(uniId);
      toast("Institution linked to your account.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to link institution.", "err");
    } finally {
      setBinding(false);
    }
  };

  const handleSave = async () => {
    if (targetUniId == null || !record) return;
    if (!form.name.trim()) {
      toast("Institution name is required.", "err");
      return;
    }
    setSaving(true);
    try {
      const updated = await universitiesUpdate(targetUniId, {
        name: form.name.trim(),
        city: form.city.trim(),
        country: form.country.trim(),
        foundedYear: form.foundedYear.trim() ? parseInt(form.foundedYear, 10) : undefined,
        ranking: form.ranking.trim() ? parseInt(form.ranking, 10) : undefined,
        studentCount: form.studentCount.trim() ? parseInt(form.studentCount, 10) : undefined,
        website: form.website.trim(),
        description: form.description.trim(),
        tags: form.tagsStr.trim() as unknown as string[],
        imageUrl: record.imageUrl ?? undefined,
        archived: record.archived ?? false,
      });
      setRecord(updated);
      onUpdated(updated);
      toast("Institution profile saved to the live catalogue.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to update institution profile.", "err");
    } finally {
      setSaving(false);
    }
  };

  if (targetUniId == null) {
    return (
      <BezelCard innerClassName="p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">
            Bind your represented institution
          </h2>
          <p className="mt-1 max-w-[56ch] !text-sm text-[var(--ink-soft)]">
            Select the university you represent to manage its live catalogue profile, scope programme listings, and review incoming applications.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            aria-label="Select institution to represent"
            value={pickId}
            onChange={(e) => setPickId(e.target.value)}
            className="min-h-11 flex-1 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
          >
            <option value="">Choose an institution...</option>
            {unis.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.city}, {u.country})
              </option>
            ))}
          </select>
          <PillButton
            variant="accent"
            withIcon={false}
            disabled={!pickId || binding}
            onClick={handleBind}
          >
            {binding ? "Linking..." : "Link institution"}
          </PillButton>
        </div>
      </BezelCard>
    );
  }

  return (
    <BezelCard>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
        <div>
          <h2 className="serif !text-xl font-medium text-[var(--ink)]">
            Live institution profile
          </h2>
          <p className="mt-0.5 !text-xs text-[var(--ink-soft)]">
            Updates publish directly to your public university page across InsightNest.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`#/universities/${targetUniId}`}
            className="rounded-full border border-[var(--rule-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
          >
            View public page
          </a>
          <PillButton
            variant="accent"
            withIcon={false}
            disabled={saving || loading || !record}
            onClick={handleSave}
          >
            {saving ? "Saving..." : "Save live profile"}
          </PillButton>
        </div>
      </header>

      {loading && <Skeleton lines={5} />}
      {!loading && error && <ErrorRetry message={error} onRetry={() => loadUni(targetUniId)} />}

      {!loading && !error && record && (
        <div className="mt-6 space-y-5">
          <DField
            label="Institution name"
            required
            value={form.name}
            onChange={(t) => setForm((f) => ({ ...f, name: t }))}
          />
          <DGrid>
            <DField
              label="City"
              value={form.city}
              onChange={(t) => setForm((f) => ({ ...f, city: t }))}
            />
            <DField
              label="Country"
              value={form.country}
              onChange={(t) => setForm((f) => ({ ...f, country: t }))}
              options={withOption(COUNTRY_OPTIONS, form.country)}
            />
          </DGrid>
          <DGrid>
            <DField
              label="Founded year"
              type="number"
              value={form.foundedYear}
              onChange={(t) => setForm((f) => ({ ...f, foundedYear: t }))}
            />
            <DField
              label="World ranking (#)"
              type="number"
              value={form.ranking}
              onChange={(t) => setForm((f) => ({ ...f, ranking: t }))}
            />
          </DGrid>
          <DGrid>
            <DField
              label="Student enrolment"
              type="number"
              value={form.studentCount}
              onChange={(t) => setForm((f) => ({ ...f, studentCount: t }))}
            />
            <DField
              label="Official website"
              type="url"
              value={form.website}
              onChange={(t) => setForm((f) => ({ ...f, website: t }))}
              placeholder="https://www.buet.ac.bd"
            />
          </DGrid>
          <DField
            label="Institutional tags (comma-separated)"
            value={form.tagsStr}
            onChange={(t) => setForm((f) => ({ ...f, tagsStr: t }))}
            placeholder="Public Engineering University, Research Intensive"
          />
          <DField
            label="Institutional overview"
            textarea
            value={form.description}
            onChange={(t) => setForm((f) => ({ ...f, description: t }))}
          />
        </div>
      )}
    </BezelCard>
  );
}
