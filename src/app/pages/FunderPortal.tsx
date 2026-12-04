import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Bookmark,
  CheckCircle2,
  Download,
  FileCheck2,
  FlaskConical,
  Lock,
  Mail,
  Printer,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  aiAuditGrantDiligence,
  type GrantDiligenceResponse,
} from "../api/aiWorkflowsApi";
import { usersSettingsGet, type ScholarlyProfileDto } from "../api/endpoints";
import { useSubscription } from "../providers/SubscriptionProvider";
import { fmtDate, fmtMoney } from "../api/format";
import {
  fundingTypeLabel,
  fundingWorkspaceMe,
  tierLabel,
  type DisclosureTier,
  type FunderLabReportFeedItemDto,
  type FunderWorkspaceDto,
  type MyPledgeItemDto,
} from "../api/fundingApi";
import {
  AcademicMetaStrip,
  ScrollableTabRow,
  formatAcademicGreeting,
  formatAffiliationLine,
} from "../components/AcademicPrimitives";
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
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

type PortalTab = "grants" | "nda" | "reports" | "shortlist";
type ReportRelationFilter = "ALL" | "BACKED" | "SHORTLISTED";

function formatUtcTimestamp(iso?: string | null): string {
  if (!iso) return "Recorded in ledger";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fmtDate(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())} UTC`;
}

function resolveGrantRef(item: MyPledgeItemDto): string {
  if (item.grantRef && item.grantRef.trim()) return item.grantRef.trim();
  const year = item.createdAt ? new Date(item.createdAt).getUTCFullYear() || 2026 : 2026;
  return `IN-GR-${year}-${String(item.pledgeId).padStart(4, "0")}`;
}

function effectiveTierLabel(tier: DisclosureTier, ndaGated?: boolean): string {
  if (ndaGated && tier === "OPEN_SCIENCE") return "Verified";
  return tierLabel(tier);
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default function FunderPortal() {
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const { query } = useRouter();
  const toast = useToast();
  const savedItems = useSavedItems();

  const initialTab = ((): PortalTab => {
    const t = query.get("tab");
    if (t === "nda" || t === "reports" || t === "shortlist" || t === "grants") return t;
    return "grants";
  })();

  const [tab, setTab] = useState<PortalTab>(initialTab);
  const [reportFilter, setReportFilter] = useState<ReportRelationFilter>("ALL");
  const [workspace, setWorkspace] = useState<FunderWorkspaceDto | null>(null);
  const [mandate, setMandate] = useState<ScholarlyProfileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [certificateTarget, setCertificateTarget] = useState<MyPledgeItemDto | null>(null);

  // Embedded Agent 3: Technical Due-Diligence & Milestone Audit state
  const [selectedAuditId, setSelectedAuditId] = useState<number | null>(null);
  const [diligencePending, setDiligencePending] = useState(false);
  const [diligenceError, setDiligenceError] = useState("");
  const [diligenceNeedPro, setDiligenceNeedPro] = useState(false);
  const [diligenceResult, setDiligenceResult] = useState<GrantDiligenceResponse | null>(null);

  useEffect(() => {
    const t = query.get("tab");
    if (t === "nda" || t === "reports" || t === "shortlist" || t === "grants") {
      setTab(t);
    }
  }, [query]);

  const loadWorkspace = useCallback(async () => {
    if (!session.signedIn) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [ws, settings] = await Promise.all([
        fundingWorkspaceMe(),
        usersSettingsGet().catch(() => null),
      ]);
      setWorkspace(ws);
      if (settings?.scholarlyProfile) {
        setMandate(settings.scholarlyProfile);
      }
      const certId = query.get("cert");
      if (certId && /^\d+$/.test(certId)) {
        const found = ws.pledges.find((p) => p.pledgeId === Number(certId));
        if (found) setCertificateTarget(found);
      }
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "Could not load your grantmaking workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [session.signedIn, query]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Close certificate modal on Escape
  useEffect(() => {
    if (!certificateTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCertificateTarget(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [certificateTarget]);

  const selectTab = (next: PortalTab) => {
    setTab(next);
    const base = "#/funder";
    const nextHash = next === "grants" ? base : `${base}?tab=${next}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  };

  // Sync shortlisted campaigns live with useSavedItems("FUNDING_CAMPAIGN")
  const shortlistedCampaigns = useMemo(() => {
    if (!workspace) return [];
    return workspace.shortlistedCampaigns.filter((c) =>
      savedItems.items.length > 0 ? savedItems.isSaved("FUNDING_CAMPAIGN", c.id) : true
    );
  }, [workspace, savedItems]);

  const auditableCampaigns = useMemo(() => {
    if (!workspace) return [] as { id: number; title: string; source: string }[];
    const map = new Map<number, { id: number; title: string; source: string }>();
    for (const p of workspace.pledges) {
      if (!map.has(p.campaignId)) {
        map.set(p.campaignId, {
          id: p.campaignId,
          title: p.campaignTitle,
          source: "Active Grant",
        });
      }
    }
    for (const n of workspace.ndaVault) {
      if (!map.has(n.campaignId)) {
        map.set(n.campaignId, {
          id: n.campaignId,
          title: n.campaignTitle,
          source: "NDA Vault",
        });
      }
    }
    for (const s of shortlistedCampaigns) {
      if (!map.has(s.id)) {
        map.set(s.id, {
          id: s.id,
          title: s.title,
          source: "Shortlisted",
        });
      }
    }
    return Array.from(map.values());
  }, [workspace, shortlistedCampaigns]);

  useEffect(() => {
    if (selectedAuditId == null && auditableCampaigns.length > 0) {
      setSelectedAuditId(auditableCampaigns[0].id);
    }
  }, [auditableCampaigns, selectedAuditId]);

  const handleRunDiligence = async (overrideCampaignId?: number) => {
    const cid = overrideCampaignId ?? selectedAuditId ?? auditableCampaigns[0]?.id;
    if (!cid) {
      setDiligenceError("Shortlist or back a research campaign first to run a technical audit.");
      return;
    }
    if (overrideCampaignId != null) {
      setSelectedAuditId(overrideCampaignId);
      const el = document.getElementById("funder-diligence-panel");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    setDiligencePending(true);
    setDiligenceError("");
    setDiligenceNeedPro(false);
    try {
      const res = await aiAuditGrantDiligence({ campaignId: cid });
      setDiligenceResult(res);
      void refreshSubscription();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 402 || e.status === 403) {
          setDiligenceNeedPro(true);
        }
        setDiligenceError(e.message.replace(/\u2014/g, " - "));
      } else {
        setDiligenceError("Could not run technical due-diligence audit right now.");
      }
    } finally {
      setDiligencePending(false);
    }
  };

  const shortlistedCount = useMemo(() => {
    const savedFundingCount = savedItems.items.filter(
      (i) => i.itemType === "FUNDING_CAMPAIGN"
    ).length;
    if (!workspace) return savedFundingCount;
    return savedItems.items.length > 0 ? shortlistedCampaigns.length : workspace.shortlistedCount;
  }, [workspace, savedItems.items, shortlistedCampaigns.length]);

  const filteredReports = useMemo<FunderLabReportFeedItemDto[]>(() => {
    if (!workspace) return [];
    const base = [...workspace.labReportsFeed].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    if (reportFilter === "ALL") return base;
    return base.filter((r) => r.relation === reportFilter);
  }, [workspace, reportFilter]);

  const handleExportCsv = () => {
    if (!workspace || workspace.pledges.length === 0) {
      toast("No active grants to export yet.", "info");
      return;
    }
    const headers = [
      "Grant Reference",
      "Committed Date",
      "Campaign Title",
      "Institution",
      "Laboratory",
      "Principal Investigator",
      "Allocation Type",
      "Milestone Earmark",
      "Disclosure Score (%)",
      "Attribution",
      "Platform Fee (%)",
      "Amount (USD)",
    ];
    const rows = workspace.pledges.map((p) => [
      resolveGrantRef(p),
      p.createdAt ? p.createdAt.slice(0, 10) : "",
      p.campaignTitle,
      p.institution ?? "",
      p.labName ?? "",
      p.researcherName ?? "",
      fundingTypeLabel(p.fundingType),
      p.milestoneLabel ?? "General research support",
      p.disclosureScore,
      p.anonymous ? "Anonymous Funder" : session.name,
      0,
      p.amountUsd,
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `insightnest-grant-ledger-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Exported grantmaking ledger as CSV.", "ok");
  };

  const handleRemoveShortlist = async (campaignId: number, title: string) => {
    await savedItems.toggle("FUNDING_CAMPAIGN", campaignId);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            shortlistedCampaigns: prev.shortlistedCampaigns.filter((c) => c.id !== campaignId),
            shortlistedCount: Math.max(0, prev.shortlistedCount - 1),
          }
        : prev
    );
    toast(`Removed "${title}" from shortlisted proposals.`, "info");
  };

  const greetingName = formatAcademicGreeting(session.name);
  const mandateSummary = formatAffiliationLine([
    mandate?.funderOrganization,
    mandate?.funderTicketRange ? `Ticket range: ${mandate.funderTicketRange}` : null,
    mandate?.funderFocusAreas ? `Focus: ${mandate.funderFocusAreas}` : null,
  ]);

  if (!session.signedIn) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
        <CleanEmptyState
          title="Sign in to open the Funder Grantmaking Workspace"
          description="Manage active micro-grants, milestone tranches, confidential NDA dossiers, lab progress reports, and printable grant certificates."
          action={
            <PillLink href="#/login?next=/funder" variant="accent">
              Sign in as Funder
            </PillLink>
          }
        />
      </main>
    );
  }

  return (
    <main className="pb-28">
      {/* Print-only isolation styles for the Archival Grant Commitment Certificate */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #grant-certificate-printable,
          #grant-certificate-printable * {
            visibility: visible !important;
          }
          #grant-certificate-printable {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 32px !important;
            background: #FFFFFF !important;
            color: #0F172A !important;
            box-shadow: none !important;
            border: 2px solid #0F172A !important;
            border-radius: 0 !important;
            overflow: visible !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Atmospheric Grantmaking Header with Documentary Laboratory Plate */}
      <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-8 sm:px-8">
        <div className="bezel-outer">
          <div className="bezel-inner surface-academic-aura p-6 sm:p-8 md:p-10">
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
              <div className="min-w-0 space-y-3.5 lg:col-span-8">
                <h1 className="editorial-display text-balance text-3xl text-[var(--ink)] sm:text-5xl">
                  Welcome, {greetingName}
                </h1>

                <p className="max-w-[64ch] text-sm leading-relaxed text-[var(--ink-soft)] sm:text-base">
                  Review deployed research capital, audit milestone deliverables, inspect confidential NDA technical dossiers, and issue archival grant commitment certificates with 0% platform overhead.
                </p>

                {mandateSummary && (
                  <AcademicMetaStrip
                    className="mt-2"
                    items={[
                      ...(mandate?.funderOrganization
                        ? [{ label: "Foundation / Desk", value: mandate.funderOrganization }]
                        : []),
                      ...(mandate?.funderTicketRange
                        ? [{ label: "Grant ticket", value: mandate.funderTicketRange, mono: true }]
                        : []),
                      ...(mandate?.funderFocusAreas
                        ? [{ label: "Focus mandate", value: mandate.funderFocusAreas }]
                        : []),
                    ]}
                  />
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <PillLink href="#/settings?s=profile" variant="ghost">
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                      Funder mandate
                    </span>
                  </PillLink>
                  <PillLink href="#/funding" variant="accent">
                    Browse catalogue
                  </PillLink>
                </div>
              </div>

              <div className="lg:col-span-4">
                <div className="relative aspect-[21/9] overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/10]">
                  <img
                    src={EDITORIAL_GALLERY.grantLab}
                    alt="Precision optics and instrumentation bench funded via direct laboratory tranches"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallbackLabImageBySeed("funder-portal");
                    }}
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-3.5 py-2"
                  >
                    <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                      0% commission · Verified milestone tranches
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] space-y-8 px-5 sm:px-8">
        {/* 6-Cell Monospace KPI Strip */}
        <div
          className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6"
          aria-label="Grantmaking portfolio metrics"
        >
          {[
            {
              label: "Total capital committed",
              value: workspace ? fmtMoney(workspace.totalCommittedUsd, "USD") : "$0",
              tone: "text-[var(--moss)]",
            },
            {
              label: "Active grants",
              value: workspace ? String(workspace.activeGrantsCount) : "0",
              tone: "text-[var(--ink)]",
            },
            {
              label: "Milestones funded",
              value: workspace ? String(workspace.completedMilestonesFundedCount) : "0",
              tone: "text-[var(--ink)]",
            },
            {
              label: "Weighted disclosure avg",
              value: workspace ? `${Math.round(workspace.weightedDisclosureAvg)}%` : "0%",
              tone: "text-[var(--oxford)]",
            },
            {
              label: "Unlocked NDA dossiers",
              value: workspace ? String(workspace.unlockedNdaCount) : "0",
              tone: "text-[var(--ink)]",
            },
            {
              label: "Shortlisted proposals",
              value: String(shortlistedCount),
              tone: "text-[var(--ink)]",
            },
          ].map((kpi) => (
            <BezelCard key={kpi.label} innerClassName="p-4 sm:p-5 flex flex-col justify-between">
              <div className="text-xs font-medium text-[var(--ink-soft)] leading-snug">
                {kpi.label}
              </div>
              <div
                className={`mt-2.5 font-mono text-2xl font-semibold tracking-tight tabular-nums sm:text-[1.65rem] ${kpi.tone}`}
              >
                {loading ? "..." : kpi.value}
              </div>
            </BezelCard>
          ))}
        </div>

        {/* Scrollable Workspace Tabs + Actions Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <ScrollableTabRow ariaLabel="Funder workspace sections">
            <div
              role="tablist"
              aria-label="Funder workspace views"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5"
            >
              {(
                [
                  {
                    key: "grants" as const,
                    label: "Active Grants & Ledger",
                    count: workspace?.pledges.length ?? 0,
                    Icon: Wallet,
                  },
                  {
                    key: "nda" as const,
                    label: "Unlocked NDA Vault",
                    count: workspace?.ndaVault.length ?? 0,
                    Icon: Unlock,
                  },
                  {
                    key: "reports" as const,
                    label: "Lab Reports Feed",
                    count: workspace?.labReportsFeed.length ?? 0,
                    Icon: FlaskConical,
                  },
                  {
                    key: "shortlist" as const,
                    label: "Shortlisted Proposals",
                    count: shortlistedCount,
                    Icon: Bookmark,
                  },
                ] as const
              ).map((item) => {
                const active = tab === item.key;
                const Icon = item.Icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTab(item.key)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] shadow-xs"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    <span>{item.label}</span>
                    {!loading && (
                      <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-soft)]">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </ScrollableTabRow>

          {tab === "grants" && workspace && workspace.pledges.length > 0 && (
            <div className="shrink-0">
              <PillButton variant="ghost" withIcon={false} onClick={handleExportCsv}>
                <span className="inline-flex items-center gap-1.5">
                  <Download className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                  Export CSV ledger
                </span>
              </PillButton>
            </div>
          )}
        </div>

        {/* Loading / Error Handling */}
        {loading ? (
          <div className="space-y-4" role="status" aria-label="Loading funder workspace">
            {[0, 1, 2].map((i) => (
              <BezelCard key={i} innerClassName="p-6 space-y-3 motion-safe:animate-pulse">
                <div className="h-4 w-36 rounded-full bg-[var(--paper-deep)]" />
                <div className="h-6 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
                <div className="h-4 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
              </BezelCard>
            ))}
          </div>
        ) : error ? (
          <div role="alert">
            <CleanEmptyState
              title="Grantmaking workspace unavailable"
              description={error}
              action={
                <PillButton variant="ghost" onClick={loadWorkspace}>
                  Retry
                </PillButton>
              }
            />
          </div>
        ) : !workspace ? null : (
          <>
            {/* Embedded Agent 3: Technical Due-Diligence & Milestone Audit Workspace Card */}
            {auditableCampaigns.length > 0 && (
              <section id="funder-diligence-panel" aria-label="Technical due-diligence audit">
                <BezelCard innerClassName="p-6 sm:p-7 space-y-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="space-y-1">
                      <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                        Grantmaking due-diligence studio
                      </div>
                      <h2 className="serif text-lg font-medium text-[var(--ink)] sm:text-xl">
                        Technical milestone verifiability &amp; budget audit
                      </h2>
                      <p className="text-xs text-[var(--ink-soft)]">
                        Evaluate protocol verifiability, tranche deliverables, and PI diligence questions across your backed, NDA, and shortlisted labs.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                      <select
                        aria-label="Select campaign for due-diligence audit"
                        value={selectedAuditId ?? ""}
                        onChange={(e) => {
                          setSelectedAuditId(Number(e.target.value));
                          setDiligenceResult(null);
                          setDiligenceError("");
                        }}
                        className="h-10 max-w-full rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--oxford)] sm:max-w-[280px]"
                      >
                        {auditableCampaigns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title} ({c.source})
                          </option>
                        ))}
                      </select>

                      <PillButton
                        variant="accent"
                        withIcon={false}
                        disabled={diligencePending}
                        onClick={() => void handleRunDiligence()}
                        className="shrink-0 !text-xs"
                      >
                        {diligencePending
                          ? "Running due-diligence..."
                          : "Run Technical Due-Diligence & Milestone Audit"}
                      </PillButton>
                    </div>
                  </div>

                  {diligenceError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_8%,var(--paper))] px-4 py-3 text-xs text-[var(--oxblood)] flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>{diligenceError}</span>
                      {diligenceNeedPro && (
                        <a
                          href="#/pricing"
                          className="font-semibold text-[var(--oxford)] underline underline-offset-2"
                        >
                          Upgrade to Researcher Pro -&gt;
                        </a>
                      )}
                    </div>
                  )}

                  {diligenceResult && (
                    <div className="space-y-5 border-t border-[var(--rule)] pt-5">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                        <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                          <div className="text-[11px] font-medium text-[var(--ink-faint)]">
                            Diligence Verdict
                          </div>
                          <div className="mt-1 text-sm font-bold text-[var(--ink)]">
                            {diligenceResult.diligenceVerdict.replace(/\u2014/g, " - ")}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                          <div className="text-[11px] font-medium text-[var(--ink-faint)]">
                            Verifiability Score
                          </div>
                          <div className="mt-1 font-mono text-2xl font-bold text-[var(--oxford)] tabular-nums">
                            {diligenceResult.verifiabilityScore}
                            <span className="text-xs font-normal text-[var(--ink-faint)]">/100</span>
                          </div>
                        </div>
                        <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                          <div className="text-[11px] font-medium text-[var(--ink-faint)]">
                            Budget Efficiency
                          </div>
                          <div className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                            {diligenceResult.budgetEfficiencyNote.replace(/\u2014/g, " - ")}
                          </div>
                        </div>
                      </div>

                      {diligenceResult.riskFlags.length > 0 && (
                        <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/65 p-4 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                            <AlertTriangle className="h-3.5 w-3.5 text-[var(--oxblood)]" strokeWidth={1.75} />
                            <span>Technical &amp; execution risk flags</span>
                          </div>
                          <ul className="space-y-1.5">
                            {diligenceResult.riskFlags.map((flag, idx) => (
                              <li key={idx} className="text-xs leading-relaxed text-[var(--ink-soft)]">
                                · {flag.replace(/\u2014/g, " - ")}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {diligenceResult.milestoneChecks.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[var(--ink)]">
                            Milestone verification checks
                          </div>
                          <ul className="divide-y divide-[var(--rule)] rounded-2xl border border-[var(--rule)] bg-[var(--paper)] px-4">
                            {diligenceResult.milestoneChecks.map((mc, idx) => (
                              <li key={idx} className="py-3 text-xs">
                                <div className="font-semibold text-[var(--ink)]">
                                  {mc.milestoneTitle.replace(/\u2014/g, " - ")}
                                </div>
                                <div className="mt-0.5 text-[var(--ink-soft)]">
                                  {mc.verificationCheck.replace(/\u2014/g, " - ")}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {diligenceResult.funderQuestions.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[var(--ink)]">
                            Questions for Principal Investigator
                          </div>
                          <ol className="space-y-1.5">
                            {diligenceResult.funderQuestions.map((qText, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink-soft)]"
                              >
                                <span className="font-mono font-semibold text-[var(--oxford)] tabular-nums">
                                  {idx + 1}.
                                </span>
                                <span>{qText.replace(/\u2014/g, " - ")}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </div>
                  )}
                </BezelCard>
              </section>
            )}

            {/* TAB 1: Active Grants & Ledger */}
            {tab === "grants" && (
              <section aria-label="Active grants and ledger" className="space-y-5">
                {workspace.pledges.length === 0 ? (
                  <CleanEmptyState
                    title="No active grants recorded yet"
                    description="Explore open university research proposals with itemized budgets and 4-pillar scientific disclosure meters. Every grant carries 0% platform overhead."
                    action={
                      <PillLink href="#/funding" variant="accent">
                        Browse research campaigns
                      </PillLink>
                    }
                  />
                ) : (
                  <>
                    {/* Desktop Ledger Table (md+) */}
                    <BezelCard className="hidden md:block" innerClassName="p-0 overflow-hidden">
                      <div className="ledger-scroll overflow-x-auto">
                        <table className="w-full border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b border-[var(--rule-strong)] bg-[var(--paper-deep)] text-xs font-semibold text-[var(--ink-soft)]">
                              <th className="px-5 py-3.5 whitespace-nowrap">Grant ref</th>
                              <th className="px-5 py-3.5">Campaign &amp; disclosure</th>
                              <th className="px-5 py-3.5">Institution &amp; lab</th>
                              <th className="px-5 py-3.5">Principal investigator</th>
                              <th className="px-5 py-3.5">Type &amp; milestone</th>
                              <th className="px-5 py-3.5 text-right whitespace-nowrap">Committed</th>
                              <th className="px-5 py-3.5 text-right whitespace-nowrap">Voucher</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--rule)]">
                            {workspace.pledges.map((item) => {
                              const grantRef = resolveGrantRef(item);
                              const aff =
                                formatAffiliationLine([item.institution, item.labName]) ||
                                "University Research Lab";
                              const msgHref = item.researcherId
                                ? `#/messages/new?recipientId=${item.researcherId}&subject=${encodeURIComponent(
                                    `Grant ${grantRef}: ${item.campaignTitle}`
                                  )}`
                                : "#/messages/new";
                              return (
                                <tr
                                  key={item.pledgeId}
                                  className="transition-colors hover:bg-[var(--paper-deep)]/40 align-top"
                                >
                                  <td className="px-5 py-4 whitespace-nowrap">
                                    <div className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                                      {grantRef}
                                    </div>
                                    <div className="mt-1 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                                      {item.createdAt ? fmtDate(item.createdAt) : "Active"}
                                    </div>
                                  </td>

                                  <td className="px-5 py-4 max-w-[260px]">
                                    <a
                                      href={`#/funding/${item.campaignId}`}
                                      className="font-semibold text-[var(--ink)] hover:text-[var(--oxford)] transition-colors line-clamp-2"
                                    >
                                      {item.campaignTitle}
                                    </a>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                      <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--oxford)] tabular-nums">
                                        {item.disclosureScore}% {effectiveTierLabel(item.disclosureTier, item.ndaUnlocked)}
                                      </span>
                                      {item.ndaUnlocked && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--moss)]">
                                          <Unlock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                          NDA
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="px-5 py-4 text-xs text-[var(--ink-soft)] max-w-[200px]">
                                    {aff}
                                  </td>

                                  <td className="px-5 py-4 whitespace-nowrap">
                                    <div className="text-xs font-semibold text-[var(--ink)]">
                                      {item.researcherName ?? "Research Team"}
                                    </div>
                                    <a
                                      href={msgHref}
                                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                                    >
                                      <Mail className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                      Message PI
                                    </a>
                                  </td>

                                  <td className="px-5 py-4 max-w-[210px]">
                                    <div className="text-xs font-semibold text-[var(--ink)]">
                                      {fundingTypeLabel(item.fundingType)}
                                    </div>
                                    <div className="mt-0.5 text-xs text-[var(--ink-soft)] line-clamp-2">
                                      {item.milestoneLabel ?? "Unrestricted lab tranche"}
                                    </div>
                                  </td>

                                  <td className="px-5 py-4 text-right whitespace-nowrap">
                                    <div className="font-mono text-sm font-bold text-[var(--moss)] tabular-nums">
                                      {fmtMoney(item.amountUsd, "USD")}
                                    </div>
                                    {item.anonymous && (
                                      <div className="mt-0.5 text-[11px] text-[var(--ink-faint)]">
                                        Anonymous
                                      </div>
                                    )}
                                  </td>

                                  <td className="px-5 py-4 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => setCertificateTarget(item)}
                                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                                    >
                                      <FileCheck2 className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                                      Certificate
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </BezelCard>

                    {/* Mobile Stacked Grant Cards (<768px) */}
                    <div className="space-y-4 md:hidden">
                      {workspace.pledges.map((item) => {
                        const grantRef = resolveGrantRef(item);
                        const aff =
                          formatAffiliationLine([item.institution, item.labName]) ||
                          "University Research Lab";
                        const msgHref = item.researcherId
                          ? `#/messages/new?recipientId=${item.researcherId}&subject=${encodeURIComponent(
                              `Grant ${grantRef}: ${item.campaignTitle}`
                            )}`
                          : "#/messages/new";
                        return (
                          <BezelCard key={item.pledgeId} innerClassName="p-5 space-y-4">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                                  {grantRef}
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                                  {item.createdAt ? fmtDate(item.createdAt) : "Active grant"}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-mono text-lg font-bold text-[var(--moss)] tabular-nums">
                                  {fmtMoney(item.amountUsd, "USD")}
                                </div>
                                <div className="text-[11px] text-[var(--ink-soft)]">
                                  {fundingTypeLabel(item.fundingType)}
                                </div>
                              </div>
                            </div>

                            <div>
                              <a
                                href={`#/funding/${item.campaignId}`}
                                className="text-base font-bold text-[var(--ink)] hover:text-[var(--oxford)] transition-colors"
                              >
                                {item.campaignTitle}
                              </a>
                              <p className="mt-1 text-xs text-[var(--ink-soft)]">{aff}</p>
                              {item.milestoneLabel && (
                                <p className="mt-1 text-xs font-medium text-[var(--ink)]">
                                  Milestone: {item.milestoneLabel}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3.5">
                              <a
                                href={msgHref}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
                              >
                                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                Message {item.researcherName ?? "PI"}
                              </a>
                              <button
                                type="button"
                                onClick={() => setCertificateTarget(item)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)]"
                              >
                                <FileCheck2 className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                                Grant certificate
                              </button>
                            </div>
                          </BezelCard>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* TAB 2: Unlocked NDA Vault */}
            {tab === "nda" && (
              <section aria-label="Unlocked NDA dossier vault" className="space-y-5">
                {workspace.ndaVault.length === 0 ? (
                  <CleanEmptyState
                    title="No confidential NDA dossiers unlocked yet"
                    description="When a lab protects pre-publication methodology, pilot assays, or repository links behind a 1-click non-commercial NDA, your signed evaluation access records appear here."
                    action={
                      <PillLink href="#/funding" variant="accent">
                        Explore NDA-gated campaigns
                      </PillLink>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {workspace.ndaVault.map((nda) => {
                      const aff =
                        formatAffiliationLine([nda.institution, nda.lab]) ||
                        "University Research Lab";
                      return (
                        <BezelCard
                          key={nda.campaignId}
                          interactive
                          innerClassName="group p-5 sm:p-6 flex flex-col justify-between gap-5"
                        >
                          <div className="space-y-3.5">
                            <a
                              href={`#/funding/${nda.campaignId}?tab=methodology`}
                              className="relative block aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                              aria-label={`Open unlocked dossier for ${nda.campaignTitle}`}
                            >
                              <img
                                src={resolveDisciplineEditorialImage(
                                  nda.campaignTitle,
                                  nda.campaignId
                                )}
                                alt={`${nda.campaignTitle} laboratory dossier`}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = fallbackLabImageBySeed(nda.campaignId);
                                }}
                                className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                              />
                            </a>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] px-3 py-1 text-xs font-semibold text-[var(--moss)]">
                                <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                NDA evaluation active
                              </span>
                              <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                                {nda.disclosureScore}% Verified · NDA
                              </span>
                            </div>

                            <h2 className="text-lg font-bold tracking-tight text-[var(--ink)] leading-snug">
                              <a
                                href={`#/funding/${nda.campaignId}?tab=methodology`}
                                className="hover:text-[var(--oxford)] transition-colors"
                              >
                                {nda.campaignTitle}
                              </a>
                            </h2>

                            <div className="text-xs text-[var(--ink-soft)] space-y-1">
                              <div>{aff}</div>
                              {nda.researcherName && (
                                <div>
                                  Principal Investigator:{" "}
                                  {nda.researcherId ? (
                                    <a
                                      href={`#/faculty/${nda.researcherId}`}
                                      className="font-semibold text-[var(--ink)] hover:text-[var(--oxford)] hover:underline"
                                    >
                                      {nda.researcherName}
                                    </a>
                                  ) : (
                                    <span className="font-semibold text-[var(--ink)]">
                                      {nda.researcherName}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] px-3.5 py-2.5 font-mono text-[11.5px] text-[var(--ink-soft)] tabular-nums">
                              Signed UTC: <strong className="text-[var(--ink)]">{formatUtcTimestamp(nda.acceptedAt)}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
                            {nda.researcherId ? (
                              <a
                                href={`#/messages/new?recipientId=${nda.researcherId}&subject=${encodeURIComponent(
                                  `Confidential dossier inquiry: ${nda.campaignTitle}`
                                )}`}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                              >
                                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                Message PI
                              </a>
                            ) : (
                              <span />
                            )}

                            <PillLink
                              href={`#/funding/${nda.campaignId}?tab=methodology`}
                              variant="primary"
                            >
                              Open unlocked dossier
                            </PillLink>
                          </div>
                        </BezelCard>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* TAB 3: Lab Reports Feed */}
            {tab === "reports" && (
              <section aria-label="Chronological lab reports feed" className="space-y-5">
                {workspace.labReportsFeed.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-[var(--ink-soft)]">
                      Field runs, bench validation findings, and spend summaries across backed and shortlisted labs.
                    </p>
                    <div
                      role="group"
                      aria-label="Filter lab reports by relation"
                      className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
                    >
                      {(
                        [
                          { k: "ALL" as const, label: "All updates" },
                          { k: "BACKED" as const, label: "Backed labs" },
                          { k: "SHORTLISTED" as const, label: "Shortlisted" },
                        ] as const
                      ).map((f) => {
                        const active = reportFilter === f.k;
                        return (
                          <button
                            key={f.k}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setReportFilter(f.k)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                              active
                                ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                                : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                            }`}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {filteredReports.length === 0 ? (
                  <CleanEmptyState
                    title="No lab reports in this feed yet"
                    description="Back or shortlist active research campaigns to receive chronological PI progress reports, quantitative findings, and tranche spend disclosures."
                    action={
                      reportFilter !== "ALL" ? (
                        <PillButton variant="ghost" onClick={() => setReportFilter("ALL")}>
                          Show all reports
                        </PillButton>
                      ) : (
                        <PillLink href="#/funding" variant="accent">
                          Browse research campaigns
                        </PillLink>
                      )
                    }
                  />
                ) : (
                  <div className="space-y-5">
                    {filteredReports.map((rep) => (
                      <article key={rep.id}>
                        <BezelCard innerClassName="p-6 sm:p-7 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className="rounded-full px-2.5 py-0.5 font-semibold"
                                style={
                                  rep.relation === "BACKED"
                                    ? {
                                        background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                                        color: "var(--moss)",
                                      }
                                    : {
                                        background: "color-mix(in srgb, var(--oxford) 12%, transparent)",
                                        color: "var(--oxford)",
                                      }
                                }
                              >
                                {rep.relation === "BACKED" ? "Backed lab" : "Shortlisted"}
                              </span>
                              <a
                                href={`#/funding/${rep.campaignId}?tab=updates`}
                                className="font-semibold text-[var(--ink)] hover:text-[var(--oxford)] hover:underline"
                              >
                                {rep.campaignTitle}
                              </a>
                              {rep.institution && (
                                <span className="text-[var(--ink-soft)]">· {rep.institution}</span>
                              )}
                            </div>

                            <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                              {rep.createdAt ? fmtDate(rep.createdAt) : "Recent"}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-lg font-bold tracking-tight text-[var(--ink)]">
                              {rep.title}
                            </h3>
                            {rep.authorName && (
                              <div className="mt-0.5 text-xs text-[var(--ink-soft)]">
                                Reported by {rep.authorName}
                              </div>
                            )}
                            <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-[var(--ink)]">
                              {rep.summary}
                            </p>
                          </div>

                          {rep.findings && (
                            <div className="rounded-xl border border-[color-mix(in_srgb,var(--moss)_26%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_7%,var(--paper-deep))] p-4">
                              <div className="text-xs font-semibold text-[var(--moss)]">
                                Empirical findings &amp; validation
                              </div>
                              <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-[var(--ink)]">
                                {rep.findings}
                              </p>
                            </div>
                          )}

                          {(rep.spendSummary || rep.nextMilestone) && (
                            <div className="grid grid-cols-1 gap-4 border-t border-[var(--rule)] pt-4 text-xs sm:grid-cols-2">
                              {rep.spendSummary && (
                                <div>
                                  <div className="font-semibold text-[var(--ink)]">Spend summary</div>
                                  <div className="mt-0.5 font-mono text-[var(--ink-soft)] tabular-nums">
                                    {rep.spendSummary}
                                  </div>
                                </div>
                              )}
                              {rep.nextMilestone && (
                                <div>
                                  <div className="font-semibold text-[var(--ink)]">Next milestone</div>
                                  <div className="mt-0.5 text-[var(--ink-soft)]">
                                    {rep.nextMilestone}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="pt-1">
                            <a
                              href={`#/funding/${rep.campaignId}?tab=updates`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                            >
                              Open campaign ledger
                              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </a>
                          </div>
                        </BezelCard>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: Shortlisted Proposals */}
            {tab === "shortlist" && (
              <section aria-label="Shortlisted funding proposals" className="space-y-5">
                {shortlistedCampaigns.length === 0 ? (
                  <CleanEmptyState
                    title="No proposals in your shortlist"
                    description="Bookmark funding campaigns while browsing the catalogue to compare remaining tranche gaps and scientific disclosure scores here."
                    action={
                      <PillLink href="#/funding" variant="accent">
                        Browse campaigns to shortlist
                      </PillLink>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {shortlistedCampaigns.map((c) => {
                      const gap = Math.max(0, Number(c.goalAmountUsd || 0) - Number(c.raisedAmountUsd || 0));
                      const aff = formatAffiliationLine([
                        c.researcher?.fullName ? `PI ${c.researcher.fullName}` : null,
                        c.institution,
                        c.lab,
                      ]);
                      return (
                        <BezelCard
                          key={c.id}
                          interactive
                          innerClassName="group p-5 sm:p-6 flex flex-col justify-between gap-5"
                        >
                          <div className="space-y-3.5">
                            <a
                              href={`#/funding/${c.id}`}
                              className="relative block aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                              aria-label={`Inspect shortlisted campaign ${c.title}`}
                            >
                              <img
                                src={resolveDisciplineEditorialImage(
                                  c.field || c.title,
                                  c.id,
                                  c.imageUrl
                                )}
                                alt={`${c.title} laboratory research`}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = fallbackLabImageBySeed(c.id);
                                }}
                                className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                              />
                            </a>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-medium text-[var(--ink-soft)]">
                                {c.field ?? "Research Proposal"}
                              </span>
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                                {c.ndaRequiredForDeepDetails ? (
                                  <>
                                    <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                    {c.disclosureScore}% {effectiveTierLabel(c.disclosureTier, true)} · NDA
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    {c.disclosureScore}% {tierLabel(c.disclosureTier)}
                                  </>
                                )}
                              </span>
                            </div>

                            <h3 className="text-lg font-bold tracking-tight text-[var(--ink)] leading-snug">
                              <a
                                href={`#/funding/${c.id}`}
                                className="hover:text-[var(--oxford)] transition-colors"
                              >
                                {c.title}
                              </a>
                            </h3>

                            {aff && <p className="text-xs text-[var(--ink-soft)]">{aff}</p>}

                            <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] p-3.5 space-y-2">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="text-[var(--ink-soft)]">Funding gap remaining</span>
                                <span className="font-mono text-sm font-bold text-[var(--ink)] tabular-nums">
                                  {gap > 0 ? fmtMoney(gap, "USD") : "Goal reached"}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--paper-raised)]">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, c.progressPct)}%`,
                                    background: c.status === "FUNDED" ? "var(--moss)" : "var(--oxford)",
                                  }}
                                />
                              </div>
                              <div className="flex items-center justify-between font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                                <span>
                                  {fmtMoney(c.raisedAmountUsd, "USD")} / {fmtMoney(c.goalAmountUsd, "USD")}
                                </span>
                                <span>{c.progressPct}% funded</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
                            <button
                              type="button"
                              onClick={() => handleRemoveShortlist(c.id, c.title)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Remove
                            </button>

                            <PillLink href={`#/funding/${c.id}?fund=1`} variant="accent">
                              Fund tranche
                            </PillLink>
                          </div>
                        </BezelCard>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </section>

      {/* Printable Archival Grant Commitment Certificate Modal */}
      {certificateTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm"
          style={{ background: "var(--scrim)" }}
          onClick={() => setCertificateTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="grant-cert-heading"
            className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto bezel-outer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bezel-inner overflow-hidden">
              {/* Screen Action Toolbar */}
              <div className="no-print flex items-center justify-between gap-3 border-b border-[var(--rule)] bg-[var(--paper-deep)] px-6 py-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--oxford)]">
                  <Award className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Archival Grant Commitment Certificate</span>
                </div>
                <div className="flex items-center gap-2">
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => window.print()}
                    className="!py-2 !px-4 !text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Printer className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Print / Save PDF
                    </span>
                  </PillButton>
                  <button
                    type="button"
                    aria-label="Close certificate"
                    onClick={() => setCertificateTarget(null)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              {/* Printable Certificate Sheet */}
              <div
                id="grant-certificate-printable"
                className="p-6 sm:p-10 space-y-6 bg-[var(--paper-raised)]"
              >
                <div className="rounded-2xl border-2 border-double border-[var(--rule-strong)] p-6 sm:p-8 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--rule)] pb-5">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                        InsightNest Science Philanthropy Registry
                      </div>
                      <h2
                        id="grant-cert-heading"
                        className="editorial-display mt-2 text-2xl sm:text-3xl text-[var(--ink)]"
                      >
                        Grant Commitment Certificate
                      </h2>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[11px] font-medium text-[var(--ink-faint)]">
                        Archival Reference
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-[var(--ink)] tabular-nums">
                        {resolveGrantRef(certificateTarget)}
                      </div>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                    This archival voucher attests that{" "}
                    <strong className="text-[var(--ink)]">
                      {certificateTarget.anonymous
                        ? `${session.name} (listed publicly as Anonymous Funder)`
                        : mandate?.funderOrganization
                        ? `${session.name} (${mandate.funderOrganization})`
                        : session.name}
                    </strong>{" "}
                    has committed direct research capital to the academic laboratory below under InsightNest&apos;s open disclosure governance standard.
                  </p>

                  <dl className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] p-5 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Committed Grant Amount
                      </dt>
                      <dd className="mt-1 font-mono text-2xl font-bold text-[var(--moss)] tabular-nums">
                        {fmtMoney(certificateTarget.amountUsd, "USD")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Allocation Structure
                      </dt>
                      <dd className="mt-1 font-semibold text-[var(--ink)]">
                        {fundingTypeLabel(certificateTarget.fundingType)}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Funded Research Campaign
                      </dt>
                      <dd className="mt-1 font-semibold text-[var(--ink)]">
                        {certificateTarget.campaignTitle}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Host Institution &amp; Laboratory
                      </dt>
                      <dd className="mt-1 font-medium text-[var(--ink)]">
                        {formatAffiliationLine([
                          certificateTarget.institution,
                          certificateTarget.labName,
                        ]) || "University Research Laboratory"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Principal Investigator
                      </dt>
                      <dd className="mt-1 font-medium text-[var(--ink)]">
                        {certificateTarget.researcherName ?? "Research Team"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Milestone Earmark
                      </dt>
                      <dd className="mt-1 text-[var(--ink)]">
                        {certificateTarget.milestoneLabel ?? "Core laboratory research"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Scientific Disclosure Index
                      </dt>
                      <dd className="mt-1 font-mono font-semibold text-[var(--oxford)] tabular-nums">
                        {certificateTarget.disclosureScore}%{" "}
                        {effectiveTierLabel(
                          certificateTarget.disclosureTier,
                          certificateTarget.ndaUnlocked
                        )}
                      </dd>
                    </div>
                  </dl>

                  {/* 0% Platform Fee Attestation */}
                  <div className="flex items-start gap-3 rounded-xl border border-[color-mix(in_srgb,var(--moss)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_8%,var(--paper))] p-4 text-xs leading-relaxed text-[var(--ink)]">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--moss)]"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <div>
                      <strong>Direct-to-Lab Attestation (0% Platform Fee):</strong> InsightNest deducts 0% platform commission and 0% intermediary overhead on research grants. 100% of the committed capital is earmarked directly for the recipient laboratory&apos;s disclosed budget and milestone deliverables.
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                    <span>
                      Recorded: {formatUtcTimestamp(certificateTarget.createdAt)}
                    </span>
                    <span>
                      Verified by InsightNest Academic Ledger · Campaign #{certificateTarget.campaignId}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
