import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  ExternalLink,
  FileCheck2,
  FlaskConical,
  Lock,
  Plus,
  Printer,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  aiAuditGrantDiligence,
  type GrantDiligenceResponse,
} from "../api/aiWorkflowsApi";
import { usersSettingsGet } from "../api/endpoints";
import { fmtDate, fmtMoney } from "../api/format";
import {
  mlGetSimilarEntities,
  type SimilarEntityItemDto,
} from "../api/mlApi";
import { useSubscription } from "../providers/SubscriptionProvider";
import {
  DisclosureTier,
  FundingCampaignDetailDto,
  FundingPledgeDto,
  FundingType,
  fundingCreatePledge,
  fundingGetCampaign,
  fundingPublishLabUpdate,
  fundingTypeLabel,
  fundingUnlockNda,
} from "../api/fundingApi";
import {
  AcademicMetaStrip,
  ScrollableTabRow,
  formatAffiliationLine,
  getAcademicInitials,
} from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { DetailShell } from "../components/DetailShell";
import {
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

const BUDGET_PALETTE = [
  "var(--oxford)",
  "color-mix(in srgb, var(--oxford) 62%, var(--paper))",
  "var(--moss)",
  "var(--ink-soft)",
  "color-mix(in srgb, var(--oxford) 36%, var(--ink-soft))",
];

const PRESET_AMOUNTS = [50, 250, 1000, 2500];

type DetailTab = "overview" | "methodology" | "updates";

function tierDisplay(tier: DisclosureTier, ndaRequired = false): string {
  if (ndaRequired && tier === "OPEN_SCIENCE") return "Verified";
  switch (tier) {
    case "OPEN_SCIENCE":
      return "Open Science";
    case "VERIFIED":
      return "Verified";
    case "STRUCTURED":
      return "Structured";
    default:
      return "Basic";
  }
}

function tierAccent(tier: DisclosureTier, ndaRequired = false): string {
  if (!ndaRequired && tier === "OPEN_SCIENCE") return "var(--moss)";
  return "var(--oxford)";
}

function formatUtcTimestamp(iso?: string | null): string {
  if (!iso) return "Recorded in audit trail";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fmtDate(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())} UTC`;
}

export default function FundingDetail() {
  const { params, query } = useRouter();
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();
  const savedItems = useSavedItems();
  const id = Number(params.id);

  const resolveQueryTab = useCallback((): DetailTab => {
    const t = query.get("tab");
    if (t === "methodology") return "methodology";
    if (t === "updates" || t === "reports") return "updates";
    return "overview";
  }, [query]);

  const [campaign, setCampaign] = useState<FundingCampaignDetailDto | null>(null);
  const [similarCampaigns, setSimilarCampaigns] = useState<SimilarEntityItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>(resolveQueryTab);

  // Embedded Agent 3: Grant Due-Diligence & Milestone Audit state
  const [diligencePending, setDiligencePending] = useState(false);
  const [diligenceError, setDiligenceError] = useState("");
  const [diligenceNeedPro, setDiligenceNeedPro] = useState(false);
  const [diligenceResult, setDiligenceResult] = useState<GrantDiligenceResponse | null>(null);

  const [ndaPending, setNdaPending] = useState(false);

  // User preference for defaultAnonymousPledge
  const [defaultAnonPref, setDefaultAnonPref] = useState(false);

  // 3-step funding modal state + certificate preview
  const [fundModalOpen, setFundModalOpen] = useState(false);
  const [fundStep, setFundStep] = useState<1 | 2 | 3 | 4>(1);
  const [fundingType, setFundingType] = useState<FundingType>("MICRO_GRANT");
  const [amountInput, setAmountInput] = useState("250");
  const [milestoneLabel, setMilestoneLabel] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [pledgeNote, setPledgeNote] = useState("");
  const [pledgePending, setPledgePending] = useState(false);
  const [pledgeError, setPledgeError] = useState("");
  const [confirmedAmount, setConfirmedAmount] = useState<number>(0);
  const [confirmedPledge, setConfirmedPledge] = useState<FundingPledgeDto | null>(null);
  const [showCertModal, setShowCertModal] = useState(false);

  // Lab update composer state (campaign owner only)
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [updateTitle, setUpdateTitle] = useState("");
  const [updateWhatWeDid, setUpdateWhatWeDid] = useState("");
  const [updateFindings, setUpdateFindings] = useState("");
  const [updateSpend, setUpdateSpend] = useState("");
  const [updateNext, setUpdateNext] = useState("");
  const [updatePending, setUpdatePending] = useState(false);
  const [updateError, setUpdateError] = useState("");

  useEffect(() => {
    setActiveTab(resolveQueryTab());
  }, [resolveQueryTab]);

  useEffect(() => {
    if (!session.signedIn) {
      setDefaultAnonPref(false);
      return;
    }
    let cancelled = false;
    usersSettingsGet()
      .then((s) => {
        if (!cancelled) {
          const pref = Boolean(s.preferences?.defaultAnonymousPledge);
          setDefaultAnonPref(pref);
          setAnonymous(pref);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session.signedIn]);

  const load = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid funding campaign ID." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setDiligenceResult(null);
    setDiligenceError("");
    setDiligenceNeedPro(false);
    try {
      const [data, sims] = await Promise.all([
        fundingGetCampaign(id),
        mlGetSimilarEntities("FUNDING", id, 4).catch(() => [] as SimilarEntityItemDto[]),
      ]);
      setCampaign(data);
      setSimilarCampaigns(sims ?? []);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Could not load funding campaign." });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Support ?fund=1 deep link from Funder Portal shortlist
  useEffect(() => {
    if (query.get("fund") === "1" && campaign && session.signedIn && campaign.status !== "PAUSED") {
      setFundStep(1);
      setAnonymous(defaultAnonPref);
      setPledgeError("");
      setFundModalOpen(true);
    }
  }, [query, campaign, session.signedIn, defaultAnonPref]);

  useEffect(() => {
    if (!fundModalOpen && !showCertModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showCertModal) setShowCertModal(false);
        else setFundModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fundModalOpen, showCertModal]);

  const budgetTotal = useMemo(() => {
    if (!campaign) return 0;
    return campaign.budgetItems.reduce((sum, b) => sum + Number(b.amountUsd || 0), 0);
  }, [campaign]);

  const remainingCampaignGap = useMemo(() => {
    if (!campaign) return 0;
    return Math.max(0, Math.round(Number(campaign.goalAmountUsd || 0) - Number(campaign.raisedAmountUsd || 0)));
  }, [campaign]);

  const remainingMilestoneGap = useMemo(() => {
    if (!campaign) return remainingCampaignGap;
    if (milestoneLabel) {
      const matched = campaign.milestones.find(
        (m) => `${m.phase}: ${m.title}` === milestoneLabel
      );
      if (matched) {
        const trancheGap = Math.max(
          0,
          Math.round(Number(matched.targetAmountUsd || 0) - Number(campaign.raisedAmountUsd || 0))
        );
        if (trancheGap > 0) return trancheGap;
      }
    }
    const nextUnfunded = campaign.milestones.find(
      (m) => !m.completed && Number(m.targetAmountUsd || 0) > Number(campaign.raisedAmountUsd || 0)
    );
    if (nextUnfunded) {
      return Math.max(
        0,
        Math.round(Number(nextUnfunded.targetAmountUsd || 0) - Number(campaign.raisedAmountUsd || 0))
      );
    }
    return remainingCampaignGap;
  }, [campaign, milestoneLabel, remainingCampaignGap]);

  const selectTab = (next: DetailTab) => {
    setActiveTab(next);
    const nextHash = next === "overview" ? `#/funding/${id}` : `#/funding/${id}?tab=${next}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  };

  const openFundModal = () => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/funding/${id}`;
      return;
    }
    setFundStep(1);
    setAnonymous(defaultAnonPref);
    setConfirmedPledge(null);
    setPledgeError("");
    setFundModalOpen(true);
  };

  const handleToggleSave = () => {
    if (!campaign) return;
    const wasSaved = savedItems.isSaved("FUNDING_CAMPAIGN", campaign.id);
    void savedItems.toggle("FUNDING_CAMPAIGN", campaign.id, {
      title: campaign.title,
      subtitle: formatAffiliationLine([campaign.institution, campaign.lab]),
      deadline: campaign.deadline,
      route: `#/funding/${campaign.id}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed from shortlisted proposals" : "Saved to shortlisted proposals",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const handleRunDiligence = async () => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/funding/${id}`;
      return;
    }
    setDiligencePending(true);
    setDiligenceError("");
    setDiligenceNeedPro(false);
    try {
      const res = await aiAuditGrantDiligence({ campaignId: id });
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

  const handleUnlockNda = async () => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/funding/${id}?tab=methodology`;
      return;
    }
    setNdaPending(true);
    try {
      const updated = await fundingUnlockNda(id);
      setCampaign(updated);
      toast("Non-commercial NDA accepted. Technical dossier unlocked.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to unlock technical dossier.", "err");
    } finally {
      setNdaPending(false);
    }
  };

  const handleConfirmPledge = async () => {
    const amountNum = Number(amountInput);
    if (!amountNum || amountNum <= 0) {
      setPledgeError("Please enter a positive USD amount.");
      return;
    }
    setPledgePending(true);
    setPledgeError("");
    try {
      const pledge = await fundingCreatePledge(id, {
        amountUsd: amountNum,
        fundingType,
        milestoneLabel: milestoneLabel.trim() || undefined,
        anonymous,
        note: pledgeNote.trim() || undefined,
      });
      setConfirmedAmount(amountNum);
      setConfirmedPledge(pledge);
      setFundStep(4);
      toast(`Thank you! ${fmtMoney(amountNum, "USD")} pledged directly to this lab.`, "ok");
      await load();
    } catch (e) {
      setPledgeError(e instanceof ApiError ? e.message : "Failed to submit pledge.");
    } finally {
      setPledgePending(false);
    }
  };

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateTitle.trim() || !updateWhatWeDid.trim()) {
      setUpdateError("Title and progress summary are required.");
      return;
    }
    setUpdatePending(true);
    setUpdateError("");
    try {
      await fundingPublishLabUpdate(id, {
        title: updateTitle.trim(),
        whatWeDid: updateWhatWeDid.trim(),
        findings: updateFindings.trim() || undefined,
        spendSummary: updateSpend.trim() || undefined,
        nextMilestone: updateNext.trim() || undefined,
      });
      setUpdateTitle("");
      setUpdateWhatWeDid("");
      setUpdateFindings("");
      setUpdateSpend("");
      setUpdateNext("");
      setShowUpdateForm(false);
      toast("Lab report published to backers.", "ok");
      await load();
    } catch (e) {
      setUpdateError(e instanceof ApiError ? e.message : "Failed to publish lab update.");
    } finally {
      setUpdatePending(false);
    }
  };

  if (loading) {
    return (
      <main className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-28 pb-24">
        <div className="grid grid-cols-12 gap-6 md:gap-10 motion-safe:animate-pulse" role="status" aria-label="Loading campaign">
          <div className="col-span-12 md:col-span-8 space-y-6">
            <div className="h-4 w-36 rounded-full bg-[var(--paper-deep)]" />
            <div className="h-11 w-4/5 rounded-xl bg-[var(--paper-deep)]" />
            <div className="h-5 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
            <BezelCard innerClassName="p-6 sm:p-7 space-y-4">
              <div className="h-6 w-48 rounded-lg bg-[var(--paper-deep)]" />
              <div className="grid grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-2 rounded-full bg-[var(--paper-deep)]" />
                ))}
              </div>
            </BezelCard>
          </div>
          <div className="col-span-12 md:col-span-4">
            <BezelCard innerClassName="p-6 sm:p-7 space-y-4">
              <div className="h-10 w-36 rounded-lg bg-[var(--paper-deep)]" />
              <div className="h-2 w-full rounded-full bg-[var(--paper-deep)]" />
              <div className="h-11 w-full rounded-full bg-[var(--paper-deep)]" />
            </BezelCard>
          </div>
        </div>
      </main>
    );
  }

  if (error || !campaign) {
    return (
      <main className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-28 pb-24">
        <a
          href="#/funding"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
        >
          <span aria-hidden="true">&larr;</span> Research funding
        </a>
        <div className="mt-10">
          <CleanEmptyState
            title={error?.status === 404 ? "Campaign not found" : "Unable to load campaign"}
            description={error?.message ?? "This research funding campaign could not be located."}
            action={
              <PillLink href="#/funding" variant="accent">
                Return to research funding
              </PillLink>
            }
          />
        </div>
      </main>
    );
  }

  const accent = tierAccent(campaign.disclosureTier, campaign.ndaRequiredForDeepDetails);
  const resolvedTierText = tierDisplay(campaign.disclosureTier, campaign.ndaRequiredForDeepDetails);
  const deepLocked = campaign.ndaRequiredForDeepDetails && !campaign.ndaUnlocked && !campaign.isOwner;
  const disclosedCount = campaign.disclosureBreakdown.filter((p) => p.disclosed).length;
  const isSaved = savedItems.isSaved("FUNDING_CAMPAIGN", campaign.id);
  const researcherHref = campaign.researcher?.roles?.includes("FACULTY")
    ? `#/faculty/${campaign.researcher.id}`
    : campaign.researcher
    ? `#/profile/${campaign.researcher.id}`
    : undefined;

  const ethicsDisclosed =
    Boolean(campaign.ethicsAndRisksDisclosure) ||
    campaign.disclosureBreakdown.some(
      (p) => p.key.toLowerCase().includes("ethic") && p.disclosed
    );

  const dataIpTerms = campaign.ndaRequiredForDeepDetails
    ? campaign.ndaUnlocked || campaign.isOwner
      ? "NDA Evaluation Unlocked"
      : "1-Click Non-Commercial NDA"
    : campaign.dataRepoUrl
    ? "Open Code & Data Repo Linked"
    : "Public Protocol Disclosure";

  const headerKicker = formatAffiliationLine([
    "Research Grant Proposal",
    campaign.field,
    campaign.institution,
  ]);

  const deadlineText = campaign.deadline ? fmtDate(campaign.deadline) : "Rolling";
  const metaStatus =
    campaign.status === "FUNDED"
      ? "Fully funded"
      : campaign.deadline
      ? `Ends ${fmtDate(campaign.deadline)}`
      : "Rolling deadline";

  const disclosureSegments = [
    { level: 1, name: "Summary" },
    { level: 2, name: "Budget & plan" },
    { level: 3, name: "Methods & IRB" },
    { level: 4, name: "Pilot & repo" },
  ];

  const certGrantRef = confirmedPledge
    ? `IN-GR-${new Date().getUTCFullYear()}-${String(confirmedPledge.id).padStart(4, "0")}`
    : `IN-GR-${new Date().getUTCFullYear()}-${String(campaign.id).padStart(4, "0")}`;

  return (
    <div className="pb-24 md:pb-0">
      {/* Print styles for step-4 Grant Commitment Certificate */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #campaign-grant-cert-printable,
          #campaign-grant-cert-printable * {
            visibility: visible !important;
          }
          #campaign-grant-cert-printable {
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
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <DetailShell
        back={{ href: "#/funding", label: "Research funding" }}
        kicker={headerKicker}
        meta={metaStatus}
        title={campaign.title}
        lede={campaign.tagline ?? undefined}
        hero={
          <div className="space-y-4">
            {/* Documentary Laboratory & Field Overview Plate */}
            <figure className="relative aspect-[21/9] max-h-[280px] w-full overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
              <img
                src={resolveDisciplineEditorialImage(
                  campaign.field || campaign.title,
                  campaign.id,
                  campaign.imageUrl
                )}
                alt={`${campaign.title} at ${campaign.institution ?? "the host laboratory"}`}
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = fallbackLabImageBySeed(campaign.id);
                }}
                className="h-full w-full object-cover"
              />
              <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/72 via-black/28 to-transparent px-4 py-2.5 font-mono text-[11px] text-white/92 tabular-nums">
                <span className="truncate">
                  {`GR-${String(campaign.id).padStart(4, "0")}`}
                  {campaign.institution ? ` · ${campaign.institution}` : ""}
                  {campaign.lab ? ` · ${campaign.lab}` : ""}
                </span>
                <span className="shrink-0 text-white/85">
                  0% platform fee · 100% direct lab allocation
                </span>
              </figcaption>
            </figure>

            {/* Above-the-fold Academic Provenance Strip */}
            <AcademicMetaStrip
              items={[
                { label: "Institution", value: campaign.institution ?? "University Lab" },
                ...(campaign.lab ? [{ label: "Laboratory", value: campaign.lab }] : []),
                ...(campaign.researcher
                  ? [
                      {
                        label: "Verified PI",
                        value: campaign.researcher.fullName,
                        href: researcherHref,
                      },
                    ]
                  : []),
                ...(campaign.linkedProjectId
                  ? [
                      {
                        label: "Linked Project",
                        value:
                          campaign.linkedProjectTitle ??
                          `RX-${String(campaign.linkedProjectId).padStart(4, "0")}`,
                        href: `#/research/${campaign.linkedProjectId}`,
                      },
                    ]
                  : []),
                {
                  label: "Governance",
                  value: `${ethicsDisclosed ? "IRB Disclosed" : "IRB Pending"} · ${dataIpTerms}`,
                },
              ]}
            />
          </div>
        }
        body={
          <>
            {/* 4-Segment Disclosure Bar inside a single clean BezelCard */}
            <section aria-label="Scientific disclosure score">
              <BezelCard innerClassName="p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                      style={{
                        background: `color-mix(in srgb, ${accent} 12%, transparent)`,
                        color: accent,
                      }}
                    >
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div>
                      <div className="font-mono text-lg font-bold tracking-tight tabular-nums text-[var(--ink)]">
                        {campaign.disclosureScore}% {resolvedTierText}
                        {campaign.ndaRequiredForDeepDetails ? " · NDA" : ""}
                      </div>
                      <div className="text-xs text-[var(--ink-soft)]">
                        Scientific disclosure index
                      </div>
                    </div>
                  </div>

                  {campaign.ndaRequiredForDeepDetails ? (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap"
                      style={{
                        background: campaign.ndaUnlocked
                          ? "color-mix(in srgb, var(--moss) 12%, transparent)"
                          : "color-mix(in srgb, var(--oxford) 11%, transparent)",
                        color: campaign.ndaUnlocked ? "var(--moss)" : "var(--oxford)",
                      }}
                    >
                      {campaign.ndaUnlocked ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          NDA dossier unlocked
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          NDA-protected dossier
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[var(--ink-soft)]">
                      {campaign.field ?? "Open Research"}
                    </span>
                  )}
                </div>

                {/* 4-step 2x2 mobile / 4-col desktop segmented progress bar */}
                <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {disclosureSegments.map((seg) => {
                    const lvlPillars = campaign.disclosureBreakdown.filter((p) => p.level === seg.level);
                    const earned = lvlPillars.reduce((s, p) => s + p.earnedPoints, 0);
                    const max = lvlPillars.reduce((s, p) => s + p.maxPoints, 0) || 25;
                    const pct = Math.round((earned / max) * 100);
                    return (
                      <div key={seg.level} className="space-y-1.5 min-w-0">
                        <div className="h-2 rounded-full bg-[var(--paper-deep)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${pct}%`,
                              background: accent,
                              transitionTimingFunction: "var(--ease-fluid)",
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1 text-xs">
                          <span className="font-medium text-[var(--ink-soft)] whitespace-nowrap">
                            {seg.name}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[var(--ink-faint)] shrink-0">
                            {pct}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Collapsible 7-Pillar Checklist */}
                <details className="group mt-5 pt-4 border-t border-[var(--rule)]">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)] transition-colors select-none">
                    <span>
                      Disclosure checklist ({disclosedCount} of {campaign.disclosureBreakdown.length} pillars verified)
                    </span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-[var(--ink-soft)] transition-transform duration-300 group-open:rotate-180"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </summary>
                  <ul className="mt-3 divide-y divide-[var(--rule)]">
                    {campaign.disclosureBreakdown.map((p) => (
                      <li key={p.key} className="py-3 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {p.disclosed ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 mt-0.5 text-[var(--moss)]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          ) : (
                            <Circle
                              className="h-4 w-4 shrink-0 mt-0.5 text-[var(--ink-faint)]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ink)] flex flex-wrap items-center gap-2">
                              <span>{p.label}</span>
                              {p.ndaProtected && (
                                <span
                                  className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                  style={{
                                    background: "color-mix(in srgb, var(--oxford) 10%, transparent)",
                                    color: "var(--oxford)",
                                  }}
                                >
                                  NDA
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--ink-soft)]">{p.detail}</p>
                          </div>
                        </div>
                        <span
                          className="font-mono text-xs font-semibold tabular-nums shrink-0 whitespace-nowrap"
                          style={{ color: p.disclosed ? "var(--moss)" : "var(--ink-faint)" }}
                        >
                          {p.earnedPoints}/{p.maxPoints} pts
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </BezelCard>
            </section>

            {/* Embedded Agent 3: Technical Due-Diligence & Milestone Audit */}
            <section aria-label="Technical grant due-diligence audit">
              <BezelCard innerClassName="p-6 sm:p-7 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                      Grant due-diligence &amp; milestone auditor
                    </div>
                    <h2 className="serif mt-1 text-lg font-medium text-[var(--ink)] sm:text-xl">
                      Technical verifiability, budget efficiency &amp; tranche risks
                    </h2>
                  </div>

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
                      <div className="space-y-2.5">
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
                          Suggested diligence questions for Principal Investigator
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

            {/* Scrollable Pill Tabs */}
            <div className="space-y-6">
              <ScrollableTabRow ariaLabel="Campaign detail sections">
                <div
                  role="tablist"
                  aria-label="Campaign details"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5"
                >
                  <button
                    type="button"
                    role="tab"
                    id="tab-overview"
                    aria-controls="panel-overview"
                    aria-selected={activeTab === "overview"}
                    onClick={() => selectTab("overview")}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-all duration-300 whitespace-nowrap ${
                      activeTab === "overview"
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                    style={{ transitionTimingFunction: "var(--ease-fluid)" }}
                  >
                    Overview &amp; budget
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="tab-methodology"
                    aria-controls="panel-methodology"
                    aria-selected={activeTab === "methodology"}
                    onClick={() => selectTab("methodology")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-300 whitespace-nowrap ${
                      activeTab === "methodology"
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                    style={{ transitionTimingFunction: "var(--ease-fluid)" }}
                  >
                    {deepLocked && (
                      <Lock className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    Methodology
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="tab-updates"
                    aria-controls="panel-updates"
                    aria-selected={activeTab === "updates"}
                    onClick={() => selectTab("updates")}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-all duration-300 whitespace-nowrap ${
                      activeTab === "updates"
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                    style={{ transitionTimingFunction: "var(--ease-fluid)" }}
                  >
                    Lab reports
                    {campaign.labUpdates.length > 0 && (
                      <span className="ml-1.5 font-mono text-xs tabular-nums text-[var(--ink-soft)]">
                        {campaign.labUpdates.length}
                      </span>
                    )}
                  </button>
                </div>
              </ScrollableTabRow>

              {/* TAB 1: Overview & budget */}
              {activeTab === "overview" && (
                <div
                  id="panel-overview"
                  role="tabpanel"
                  aria-labelledby="tab-overview"
                  className="space-y-8"
                >
                  {/* Plain Summary */}
                  <section className="space-y-3">
                    <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Research overview</h2>
                    <p className="max-w-[65ch] text-[0.975rem] leading-relaxed text-[var(--ink)]">
                      {campaign.publicSummary ?? "No public summary has been published yet."}
                    </p>
                  </section>

                  {/* Itemized Budget */}
                  <section className="space-y-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Itemized budget</h2>
                      {campaign.budgetItems.length > 0 && (
                        <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink-soft)]">
                          Total {fmtMoney(budgetTotal, "USD")}
                        </span>
                      )}
                    </div>

                    {campaign.budgetItems.length === 0 ? (
                      <p className="text-sm text-[var(--ink-soft)]">No itemized budget disclosed yet.</p>
                    ) : (
                      <BezelCard innerClassName="p-6 sm:p-7 space-y-5">
                        {/* Proportional Allocation Bar */}
                        <div className="h-3 w-full flex gap-0.5 rounded-full overflow-hidden bg-[var(--paper-deep)]">
                          {campaign.budgetItems.map((item, idx) => {
                            const pct = budgetTotal > 0 ? (item.amountUsd / budgetTotal) * 100 : 0;
                            return (
                              <div
                                key={`${item.category}-${idx}`}
                                title={`${item.category}: ${fmtMoney(item.amountUsd, "USD")} (${Math.round(pct)}%)`}
                                style={{
                                  width: `${pct}%`,
                                  background: BUDGET_PALETTE[idx % BUDGET_PALETTE.length],
                                }}
                              />
                            );
                          })}
                        </div>

                        {/* Line-item Ledger */}
                        <div className="divide-y divide-[var(--rule)]">
                          {campaign.budgetItems.map((item, idx) => {
                            const pct = budgetTotal > 0 ? Math.round((item.amountUsd / budgetTotal) * 100) : 0;
                            return (
                              <div
                                key={`${item.category}-${idx}`}
                                className="py-3.5 first:pt-1 last:pb-0 flex items-start justify-between gap-4"
                              >
                                <div className="flex items-start gap-3 min-w-0">
                                  <span
                                    className="h-2.5 w-2.5 rounded-full shrink-0 mt-1.5"
                                    style={{ background: BUDGET_PALETTE[idx % BUDGET_PALETTE.length] }}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-[var(--ink)]">{item.category}</div>
                                    {item.rationale && (
                                      <p className="mt-0.5 text-xs text-[var(--ink-soft)]">{item.rationale}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right shrink-0 whitespace-nowrap font-mono tabular-nums">
                                  <div className="text-sm font-bold text-[var(--ink)]">
                                    {fmtMoney(item.amountUsd, "USD")}
                                  </div>
                                  <div className="text-xs text-[var(--ink-soft)]">{pct}%</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </BezelCard>
                    )}
                  </section>

                  {/* Milestones List */}
                  <section className="space-y-3">
                    <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Milestones</h2>
                    {campaign.milestones.length === 0 ? (
                      <p className="text-sm text-[var(--ink-soft)]">No milestones disclosed yet.</p>
                    ) : (
                      <BezelCard innerClassName="p-6 sm:p-7">
                        <ol className="divide-y divide-[var(--rule)]">
                          {campaign.milestones.map((m, idx) => {
                            const fundingReached =
                              Number(campaign.raisedAmountUsd) >= Number(m.targetAmountUsd || 0);
                            const badgeColor = m.completed
                              ? "var(--moss)"
                              : fundingReached
                              ? "var(--oxford)"
                              : "var(--ink-soft)";
                            return (
                              <li
                                key={`${m.phase}-${idx}`}
                                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                              >
                                <div className="flex items-start gap-3.5 min-w-0">
                                  <div
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums"
                                    style={{
                                      background: m.completed
                                        ? "color-mix(in srgb, var(--moss) 12%, transparent)"
                                        : fundingReached
                                        ? "color-mix(in srgb, var(--oxford) 12%, transparent)"
                                        : "var(--paper-deep)",
                                      color: badgeColor,
                                    }}
                                  >
                                    {m.completed ? (
                                      <Check className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                                    ) : (
                                      idx + 1
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-semibold text-[var(--oxford)]">{m.phase}</span>
                                      <span
                                        className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                        style={{
                                          background: m.completed
                                            ? "color-mix(in srgb, var(--moss) 12%, transparent)"
                                            : fundingReached
                                            ? "color-mix(in srgb, var(--oxford) 10%, transparent)"
                                            : "var(--paper-deep)",
                                          color: badgeColor,
                                        }}
                                      >
                                        {m.completed ? "Completed" : fundingReached ? "Tranche funded" : "Upcoming"}
                                      </span>
                                    </div>
                                    <div className="mt-1 text-base font-semibold text-[var(--ink)]">{m.title}</div>
                                    {m.deliverable && (
                                      <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                                        Deliverable: {m.deliverable}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div className="sm:text-right shrink-0 whitespace-nowrap">
                                  <div className="text-xs text-[var(--ink-soft)]">Target tranche</div>
                                  <div className="font-mono text-base font-bold tabular-nums text-[var(--ink)]">
                                    {fmtMoney(m.targetAmountUsd, "USD")}
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </BezelCard>
                    )}
                  </section>

                  {/* Recent Backers */}
                  {campaign.recentPledges.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                        Recent backers ({campaign.recentPledges.length})
                      </h2>
                      <BezelCard innerClassName="p-0 divide-y divide-[var(--rule)]">
                        {campaign.recentPledges.map((p) => (
                          <div
                            key={p.id}
                            className="px-6 py-4 flex items-start justify-between gap-4"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                                <span>{p.funderName}</span>
                                <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-soft)]">
                                  {fundingTypeLabel(p.fundingType)}
                                </span>
                              </div>
                              {p.milestoneLabel && (
                                <div className="mt-1 text-xs text-[var(--ink-soft)]">
                                  Earmarked for {p.milestoneLabel}
                                </div>
                              )}
                              {p.note && (
                                <p className="mt-1.5 text-xs italic text-[var(--ink-soft)]">
                                  &ldquo;{p.note}&rdquo;
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0 whitespace-nowrap font-mono tabular-nums">
                              <div className="text-base font-bold text-[var(--moss)]">
                                {fmtMoney(p.amountUsd, "USD")}
                              </div>
                              <div className="text-xs text-[var(--ink-soft)]">
                                {p.createdAt ? fmtDate(p.createdAt) : "Recent"}
                              </div>
                            </div>
                          </div>
                        ))}
                      </BezelCard>
                    </section>
                  )}
                </div>
              )}

              {/* TAB 2: Methodology */}
              {activeTab === "methodology" && (
                <div
                  id="panel-methodology"
                  role="tabpanel"
                  aria-labelledby="tab-methodology"
                  className="space-y-6"
                >
                  {deepLocked ? (
                    <>
                      {/* 3-Point Non-Commercial Evaluation NDA Card */}
                      <BezelCard innerClassName="px-6 py-9 sm:px-10 sm:py-11 text-center">
                        <div
                          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                          style={{
                            background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                            color: "var(--oxford)",
                          }}
                        >
                          <Lock className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <h2 className="mt-5 text-xl font-bold tracking-tight text-[var(--ink)]">
                          Non-commercial evaluation NDA dossier
                        </h2>
                        <p className="mx-auto mt-2.5 max-w-[56ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                          {campaign.deepDetailsNotice ??
                            "This laboratory shares its full experimental protocol, preliminary pilot assays, and repository access under a 3-point non-commercial evaluation covenant."}
                        </p>
                        <ol className="mx-auto mt-6 max-w-[52ch] space-y-2.5 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-4 text-left text-xs text-[var(--ink)]">
                          <li className="flex items-start gap-2.5">
                            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--oxford)] font-mono text-[10px] font-bold text-white">
                              1
                            </span>
                            <span>
                              <strong>Non-commercial diligence only:</strong> Disclosed protocol parameters and pilot benchmarks may be used solely to evaluate scientific merit and grantmaking fit.
                            </span>
                          </li>
                          <li className="flex items-start gap-2.5">
                            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--oxford)] font-mono text-[10px] font-bold text-white">
                              2
                            </span>
                            <span>
                              <strong>Pre-publication confidentiality:</strong> Do not redistribute unpublished assay designs, raw pilot telemetry, or embargoed code links prior to PI release.
                            </span>
                          </li>
                          <li className="flex items-start gap-2.5">
                            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--oxford)] font-mono text-[10px] font-bold text-white">
                              3
                            </span>
                            <span>
                              <strong>UTC signature audit trail:</strong> Acceptance is recorded with a UTC timestamp in your Funder NDA Vault and the laboratory&apos;s governance log with zero paperwork delay.
                            </span>
                          </li>
                        </ol>
                        <div className="mt-7 flex justify-center">
                          <PillButton
                            variant="accent"
                            disabled={ndaPending}
                            onClick={handleUnlockNda}
                          >
                            {ndaPending
                              ? "Unlocking dossier..."
                              : session.signedIn
                              ? "Accept 3-point NDA & unlock dossier"
                              : "Sign in to unlock dossier"}
                          </PillButton>
                        </div>
                      </BezelCard>

                      {/* Public Ethics Disclosure */}
                      {campaign.ethicsAndRisksDisclosure && (
                        <BezelCard innerClassName="p-6 sm:p-7">
                          <div className="text-xs font-semibold text-[var(--oxford)]">
                            Public ethics, IRB &amp; risk mitigation
                          </div>
                          <p className="mt-2.5 max-w-[65ch] text-sm leading-relaxed text-[var(--ink)]">
                            {campaign.ethicsAndRisksDisclosure}
                          </p>
                        </BezelCard>
                      )}
                    </>
                  ) : (
                    <div className="space-y-5">
                      {campaign.ndaRequiredForDeepDetails && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--moss)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_9%,var(--paper-raised))] px-4 py-3 text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-[var(--moss)]">
                            <Unlock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              {campaign.isOwner
                                ? "Campaign owner view · Confidential technical dossier"
                                : "Non-commercial evaluation NDA signed · Dossier unlocked"}
                            </span>
                          </span>
                          <span className="font-mono text-[11.5px] text-[var(--ink)] tabular-nums">
                            {campaign.ndaAcceptedAt
                              ? `Receipt: ${formatUtcTimestamp(campaign.ndaAcceptedAt)}`
                              : campaign.isOwner
                              ? "Owner access"
                              : "UTC signature recorded"}
                          </span>
                        </div>
                      )}

                      <BezelCard innerClassName="p-6 sm:p-8 divide-y divide-[var(--rule)]">
                        <div className="pb-6">
                          <h2 className="text-base font-bold text-[var(--ink)]">
                            Experimental methodology &amp; protocol
                          </h2>
                          <p className="mt-2.5 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                            {campaign.methodologyDisclosure ?? "Methodology protocol has not been disclosed yet."}
                          </p>
                        </div>

                        <div className="py-6">
                          <h2 className="text-base font-bold text-[var(--ink)]">
                            Ethics, IRB compliance &amp; risk mitigation
                          </h2>
                          <p className="mt-2.5 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                            {campaign.ethicsAndRisksDisclosure ?? "Not yet disclosed by the research team."}
                          </p>
                        </div>

                        <div className="py-6">
                          <h2 className="text-base font-bold text-[var(--ink)]">
                            Preliminary findings &amp; pilot evidence
                          </h2>
                          <p className="mt-2.5 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                            {campaign.preliminaryFindings ?? "Preliminary findings have not been uploaded yet."}
                          </p>
                        </div>

                        <div className="pt-6">
                          <h2 className="text-base font-bold text-[var(--ink)]">
                            Open code &amp; dataset repository
                          </h2>
                          <div className="mt-2.5 text-sm">
                            {campaign.dataRepoUrl ? (
                              <a
                                href={campaign.dataRepoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm font-medium text-[var(--oxford)] hover:underline break-all"
                              >
                                {campaign.dataRepoUrl}
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              </a>
                            ) : (
                              <span className="text-[var(--ink-soft)]">No repository link attached yet.</span>
                            )}
                          </div>
                        </div>
                      </BezelCard>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Lab reports */}
              {activeTab === "updates" && (
                <div
                  id="panel-updates"
                  role="tabpanel"
                  aria-labelledby="tab-updates"
                  className="space-y-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                      Chronological lab reports
                    </h2>
                    {campaign.isOwner && (
                      <PillButton
                        variant={showUpdateForm ? "ghost" : "accent"}
                        withIcon={false}
                        onClick={() => setShowUpdateForm((v) => !v)}
                      >
                        {showUpdateForm ? (
                          "Close composer"
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            Post lab report
                          </span>
                        )}
                      </PillButton>
                    )}
                  </div>

                  {campaign.isOwner && showUpdateForm && (
                    <BezelCard innerClassName="p-6 sm:p-7">
                      <form onSubmit={handlePublishUpdate} className="space-y-4">
                        <div className="text-xs font-semibold text-[var(--oxford)]">
                          Publish progress update to backers
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="lab-update-title" className="block text-xs font-semibold text-[var(--ink)]">
                            Report title *
                          </label>
                          <input
                            id="lab-update-title"
                            value={updateTitle}
                            onChange={(e) => setUpdateTitle(e.target.value)}
                            placeholder="e.g. Phase 1 sensor calibration completed"
                            className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="lab-update-body" className="block text-xs font-semibold text-[var(--ink)]">
                            Progress since last report *
                          </label>
                          <textarea
                            id="lab-update-body"
                            rows={3}
                            value={updateWhatWeDid}
                            onChange={(e) => setUpdateWhatWeDid(e.target.value)}
                            placeholder="Summarize completed experiments, field runs, or dataset releases."
                            className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="lab-update-findings" className="block text-xs font-semibold text-[var(--ink)]">
                            Key findings or metrics (optional)
                          </label>
                          <textarea
                            id="lab-update-findings"
                            rows={2}
                            value={updateFindings}
                            onChange={(e) => setUpdateFindings(e.target.value)}
                            placeholder="Share quantitative metrics, error bars, or lessons learned."
                            className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label htmlFor="lab-update-spend" className="block text-xs font-semibold text-[var(--ink)]">
                              Spend summary (optional)
                            </label>
                            <input
                              id="lab-update-spend"
                              value={updateSpend}
                              onChange={(e) => setUpdateSpend(e.target.value)}
                              placeholder="e.g. $2,400 spent on field sensors"
                              className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label htmlFor="lab-update-next" className="block text-xs font-semibold text-[var(--ink)]">
                              Next milestone (optional)
                            </label>
                            <input
                              id="lab-update-next"
                              value={updateNext}
                              onChange={(e) => setUpdateNext(e.target.value)}
                              placeholder="e.g. Open telemetry release"
                              className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                            />
                          </div>
                        </div>

                        {updateError && (
                          <div role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                            {updateError}
                          </div>
                        )}

                        <div className="flex justify-end gap-3 pt-2">
                          <PillButton variant="ghost" onClick={() => setShowUpdateForm(false)}>
                            Cancel
                          </PillButton>
                          <PillButton type="submit" variant="accent" withIcon={false} disabled={updatePending}>
                            {updatePending ? "Publishing..." : "Publish lab report"}
                          </PillButton>
                        </div>
                      </form>
                    </BezelCard>
                  )}

                  {campaign.labUpdates.length === 0 ? (
                    <CleanEmptyState
                      title="No lab reports yet"
                      description="Backers receive chronological research milestones, pilot findings, and spend summaries here once the lab posts an update."
                    />
                  ) : (
                    <div className="space-y-5">
                      {campaign.labUpdates.map((u) => (
                        <article key={u.id}>
                          <BezelCard innerClassName="p-6 sm:p-7 space-y-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--ink-soft)]">
                              <span className="font-semibold text-[var(--oxford)]">
                                {u.author?.fullName ?? "Research team"}
                              </span>
                              <span className="font-mono tabular-nums">{u.createdAt ? fmtDate(u.createdAt) : "Recent"}</span>
                            </div>

                            <h3 className="text-lg font-bold tracking-tight text-[var(--ink)]">{u.title}</h3>
                            <p className="max-w-[65ch] text-sm leading-relaxed text-[var(--ink)]">{u.whatWeDid}</p>

                            {u.findings && (
                              <div className="rounded-xl bg-[var(--paper-deep)] p-4">
                                <div className="text-xs font-semibold text-[var(--moss)]">Key findings</div>
                                <p className="mt-1 text-sm leading-relaxed text-[var(--ink)]">{u.findings}</p>
                              </div>
                            )}

                            {(u.spendSummary || u.nextMilestone) && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--rule)] text-xs">
                                {u.spendSummary && (
                                  <div>
                                    <div className="font-semibold text-[var(--ink)]">Spend summary</div>
                                    <div className="mt-0.5 font-mono text-[var(--ink-soft)] tabular-nums">{u.spendSummary}</div>
                                  </div>
                                )}
                                {u.nextMilestone && (
                                  <div>
                                    <div className="font-semibold text-[var(--ink)]">Next milestone</div>
                                    <div className="mt-0.5 text-[var(--ink-soft)]">{u.nextMilestone}</div>
                                  </div>
                                )}
                              </div>
                            )}
                          </BezelCard>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Cosine k-NN Comparable Grant Campaigns */}
            {similarCampaigns.length > 0 && (
              <section aria-label="Comparable grant campaigns" className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Comparable grant campaigns (Cosine k-NN)
                  </h2>
                  <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                    Dense scope &amp; methodology match
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {similarCampaigns.map((sim) => (
                    <BezelCard
                      key={`${sim.entityType}-${sim.entityId}`}
                      interactive
                      innerClassName="flex h-full flex-col justify-between gap-3 p-5"
                    >
                      <div className="flex items-start gap-3.5">
                        <a
                          href={sim.route || `#/funding/${sim.entityId}`}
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
                            <span className="font-mono text-[11px] font-medium text-[var(--ink-faint)] tabular-nums">
                              GR-{String(sim.entityId).padStart(4, "0")}
                            </span>
                            <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              {Math.round(sim.matchPercent)}% match
                            </span>
                          </div>
                          <a
                            href={sim.route || `#/funding/${sim.entityId}`}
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
              </section>
            )}
          </>
        }
        rail={
          <BezelCard innerClassName="p-6 sm:p-7">
            <div>
              <div className="font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-[var(--ink)]">
                {fmtMoney(campaign.raisedAmountUsd, "USD")}
              </div>
              <div className="mt-1 font-mono text-sm tabular-nums text-[var(--ink-soft)]">
                raised of {fmtMoney(campaign.goalAmountUsd, "USD")} goal ({campaign.progressPct}%)
              </div>

              <div className="mt-4 h-2 w-full rounded-full bg-[var(--paper-deep)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, campaign.progressPct)}%`,
                    background: campaign.status === "FUNDED" ? "var(--moss)" : "var(--oxford)",
                    transitionTimingFunction: "var(--ease-fluid)",
                  }}
                />
              </div>
            </div>

            <dl className="mt-6 divide-y divide-[var(--rule)] text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--ink-soft)] whitespace-nowrap">Disclosure</dt>
                <dd className="font-mono font-semibold tabular-nums whitespace-nowrap" style={{ color: accent }}>
                  {campaign.disclosureScore}% {resolvedTierText}
                  {campaign.ndaRequiredForDeepDetails ? " · NDA" : ""}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--ink-soft)] whitespace-nowrap">Backers</dt>
                <dd className="font-mono font-semibold tabular-nums whitespace-nowrap text-[var(--ink)]">
                  {campaign.backersCount}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--ink-soft)] whitespace-nowrap">Deadline</dt>
                <dd className="font-mono font-semibold tabular-nums whitespace-nowrap text-[var(--ink)]">
                  {deadlineText}
                </dd>
              </div>
            </dl>

            {/* Primary Funding CTA + Shortlist Bookmark */}
            <div className="mt-6 space-y-2.5">
              <PillButton
                variant="accent"
                disabled={campaign.status === "PAUSED"}
                onClick={openFundModal}
                className="w-full justify-between"
              >
                {campaign.status === "PAUSED"
                  ? "Campaign paused"
                  : session.signedIn
                  ? "Fund this research"
                  : "Sign in to fund"}
              </PillButton>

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
                  <span>{isSaved ? "Shortlisted in workspace" : "Shortlist proposal"}</span>
                </span>
              </PillButton>

              <p className="pt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                0% platform fee · 100% direct-to-lab allocation with public milestone reporting.
              </p>
            </div>

            {/* Compact Links to PI Faculty Hub & Linked Research Project */}
            {(campaign.researcher || campaign.linkedProjectId) && (
              <div className="mt-6 pt-5 border-t border-[var(--rule)] space-y-3.5">
                {campaign.researcher && (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold"
                        style={{
                          background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                          color: "var(--oxford)",
                        }}
                        aria-hidden="true"
                      >
                        {getAcademicInitials(campaign.researcher.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink)] truncate">
                          {campaign.researcher.fullName}
                        </div>
                        <div className="text-xs text-[var(--ink-soft)] truncate">
                          {campaign.institution ?? "Principal Investigator"}
                        </div>
                      </div>
                    </div>
                    {researcherHref && (
                      <a
                        href={researcherHref}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline shrink-0 whitespace-nowrap"
                      >
                        Faculty hub
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}

                {campaign.linkedProjectId && (
                  <a
                    href={`#/research/${campaign.linkedProjectId}`}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-xs transition-colors hover:text-[var(--oxford)]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FlaskConical className="h-4 w-4 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                      <span className="font-medium text-[var(--ink)] truncate">
                        {campaign.linkedProjectTitle ?? `Research project #${campaign.linkedProjectId}`}
                      </span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-soft)]" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </BezelCard>
        }
      />

      {/* Sticky 390px Mobile Bottom Pledge Bar (<768px) */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--rule-strong)] bg-[var(--paper-raised)]/95 px-4 py-3 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex max-w-[640px] items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="font-mono text-base font-bold text-[var(--ink)] tabular-nums truncate">
              {fmtMoney(campaign.raisedAmountUsd, "USD")}
            </div>
            <div className="font-mono text-[11px] font-medium text-[var(--ink-soft)] tabular-nums">
              {campaign.progressPct}% of {fmtMoney(campaign.goalAmountUsd, "USD")}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSave}
              aria-pressed={isSaved}
              aria-label={isSaved ? "Remove from shortlist" : "Shortlist proposal"}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                isSaved
                  ? "border-[color-mix(in_srgb,var(--oxford)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                  : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)]"
              }`}
            >
              {isSaved ? (
                <Check className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            <PillButton
              variant="accent"
              withIcon={false}
              disabled={campaign.status === "PAUSED"}
              onClick={openFundModal}
              className="!py-2.5 !px-4 !text-xs"
            >
              {campaign.status === "PAUSED" ? "Paused" : "Fund research"}
            </PillButton>
          </div>
        </div>
      </div>

      {/* Accessible 3-Step Funding Modal */}
      {fundModalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-3 sm:p-6 backdrop-blur-sm"
          style={{ background: "var(--scrim)" }}
          onClick={() => setFundModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Fund ${campaign.title}`}
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bezel-outer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bezel-inner overflow-hidden">
              {/* Modal Header */}
              <div className="px-6 py-5 border-b border-[var(--rule)] flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--oxford)]">
                    {fundStep === 4 ? "Grant commitment recorded" : `Step ${fundStep} of 3`}
                  </div>
                  <h3 className="mt-0.5 text-lg font-bold tracking-tight text-[var(--ink)] truncate">
                    {campaign.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close funding modal"
                  onClick={() => setFundModalOpen(false)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)] transition-colors"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Clean 3-Step Progress Indicator */}
              {fundStep < 4 && (
                <div className="px-6 pt-4 grid grid-cols-3 gap-2">
                  {[
                    { n: 1, label: "Backing type" },
                    { n: 2, label: "Amount" },
                    { n: 3, label: "Confirm" },
                  ].map((s) => (
                    <div key={s.n} className="space-y-1.5">
                      <div
                        className="h-1.5 rounded-full transition-colors duration-300"
                        style={{
                          background: fundStep >= s.n ? "var(--oxford)" : "var(--paper-deep)",
                        }}
                      />
                      <div
                        className="text-xs font-medium"
                        style={{
                          color: fundStep === s.n ? "var(--oxford)" : "var(--ink-soft)",
                        }}
                      >
                        {s.n}. {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Modal Body */}
              <div className="p-6 space-y-5">
                {fundStep === 1 && (
                  <div className="space-y-3">
                    <p className="text-sm text-[var(--ink-soft)]">
                      Choose how you would like to back this research lab (0% platform fee):
                    </p>
                    {[
                      {
                        type: "MICRO_GRANT" as FundingType,
                        title: "Micro-Grant",
                        desc: "Unrestricted seed support for lab consumables, fieldwork, or open datasets.",
                        icon: FlaskConical,
                      },
                      {
                        type: "MILESTONE_TRANCHE" as FundingType,
                        title: "Milestone Tranche",
                        desc: "Earmark your pledge toward a specific research phase and deliverable.",
                        icon: Award,
                      },
                      {
                        type: "LAB_SPONSORSHIP" as FundingType,
                        title: "Lab Sponsorship",
                        desc: "Sponsor core instrumentation, student fellowships, or open-science releases.",
                        icon: Users,
                      },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = fundingType === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          onClick={() => setFundingType(opt.type)}
                          className="w-full text-left rounded-2xl p-4 flex items-start gap-3.5 transition-all duration-300"
                          style={{
                            background: active
                              ? "color-mix(in srgb, var(--oxford) 9%, var(--paper-raised))"
                              : "var(--paper-deep)",
                            boxShadow: active
                              ? "inset 0 0 0 1.5px var(--oxford)"
                              : "inset 0 0 0 1px transparent",
                            transitionTimingFunction: "var(--ease-fluid)",
                          }}
                        >
                          <Icon
                            className="h-5 w-5 shrink-0 mt-0.5"
                            strokeWidth={1.75}
                            style={{ color: active ? "var(--oxford)" : "var(--ink-soft)" }}
                            aria-hidden="true"
                          />
                          <div>
                            <div className="text-sm font-semibold text-[var(--ink)]">{opt.title}</div>
                            <div className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                              {opt.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    <div className="pt-2 flex justify-end">
                      <PillButton variant="accent" onClick={() => setFundStep(2)}>
                        Continue
                      </PillButton>
                    </div>
                  </div>
                )}

                {fundStep === 2 && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-[var(--ink)] mb-2">
                        Quick preset amounts (USD)
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {PRESET_AMOUNTS.map((amt) => {
                          const selected = Number(amountInput) === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setAmountInput(String(amt))}
                              className="rounded-full py-2.5 font-mono text-sm font-semibold tabular-nums transition-all duration-300"
                              style={{
                                background: selected ? "var(--oxford)" : "var(--paper-deep)",
                                color: selected ? "#FFFFFF" : "var(--ink)",
                                transitionTimingFunction: "var(--ease-fluid)",
                              }}
                            >
                              ${amt.toLocaleString()}
                            </button>
                          );
                        })}
                      </div>

                      {remainingMilestoneGap > 0 && (
                        <div className="mt-2.5">
                          <button
                            type="button"
                            onClick={() => setAmountInput(String(remainingMilestoneGap))}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxford)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_9%,var(--paper))] px-3.5 py-1.5 font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums hover:bg-[color-mix(in_srgb,var(--oxford)_15%,var(--paper))] transition-colors"
                          >
                            <Award className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>
                              Fund remaining tranche gap ({fmtMoney(remainingMilestoneGap, "USD")})
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="custom-pledge-amount" className="block text-xs font-semibold text-[var(--ink)]">
                        Custom amount (USD)
                      </label>
                      <input
                        id="custom-pledge-amount"
                        type="number"
                        min={1}
                        step="1"
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        className="w-full rounded-xl bg-[var(--paper-deep)] px-4 py-2.5 font-mono text-lg font-semibold tabular-nums text-[var(--ink)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                      />
                    </div>

                    {campaign.milestones.length > 0 && (
                      <div className="space-y-1.5">
                        <label htmlFor="pledge-milestone" className="block text-xs font-semibold text-[var(--ink)]">
                          Earmark for milestone (optional)
                        </label>
                        <select
                          id="pledge-milestone"
                          value={milestoneLabel}
                          onChange={(e) => setMilestoneLabel(e.target.value)}
                          className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                        >
                          <option value="">General campaign support</option>
                          {campaign.milestones.map((m, idx) => (
                            <option key={idx} value={`${m.phase}: ${m.title}`}>
                              {m.phase}: {m.title} ({fmtMoney(m.targetAmountUsd, "USD")})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label htmlFor="pledge-note" className="block text-xs font-semibold text-[var(--ink)]">
                        Note to researcher (optional)
                      </label>
                      <textarea
                        id="pledge-note"
                        rows={2}
                        value={pledgeNote}
                        onChange={(e) => setPledgeNote(e.target.value)}
                        placeholder="e.g. Looking forward to your open calibration dataset."
                        className="w-full rounded-xl bg-[var(--paper-deep)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                      />
                    </div>

                    <label className="flex items-center gap-2.5 text-xs text-[var(--ink-soft)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={anonymous}
                        onChange={(e) => setAnonymous(e.target.checked)}
                        className="accent-[var(--oxford)]"
                      />
                      <span>List my pledge publicly as Anonymous Funder</span>
                    </label>

                    {pledgeError && (
                      <div role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                        {pledgeError}
                      </div>
                    )}

                    <div className="pt-2 flex items-center justify-between gap-3">
                      <PillButton variant="ghost" onClick={() => setFundStep(1)}>
                        Back
                      </PillButton>
                      <PillButton
                        variant="accent"
                        onClick={() => {
                          if (!Number(amountInput) || Number(amountInput) <= 0) {
                            setPledgeError("Enter an amount of at least $1.");
                            return;
                          }
                          setPledgeError("");
                          setFundStep(3);
                        }}
                      >
                        Review pledge
                      </PillButton>
                    </div>
                  </div>
                )}

                {fundStep === 3 && (
                  <div className="space-y-5">
                    <dl className="rounded-2xl bg-[var(--paper-deep)] p-5 divide-y divide-[var(--rule)] text-sm">
                      <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
                        <dt className="text-[var(--ink-soft)] whitespace-nowrap">Backing type</dt>
                        <dd className="font-semibold text-[var(--ink)] whitespace-nowrap">
                          {fundingTypeLabel(fundingType)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2.5">
                        <dt className="text-[var(--ink-soft)] whitespace-nowrap">Pledge amount</dt>
                        <dd className="font-mono text-xl font-bold tabular-nums text-[var(--moss)] whitespace-nowrap">
                          {fmtMoney(Number(amountInput), "USD")}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2.5">
                        <dt className="text-[var(--ink-soft)] whitespace-nowrap">Platform fee</dt>
                        <dd className="font-mono font-semibold text-[var(--moss)] tabular-nums">
                          $0 (0% overhead)
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2.5">
                        <dt className="text-[var(--ink-soft)] whitespace-nowrap">Disclosure</dt>
                        <dd className="font-mono font-semibold tabular-nums whitespace-nowrap" style={{ color: accent }}>
                          {campaign.disclosureScore}% {resolvedTierText}
                          {campaign.ndaRequiredForDeepDetails ? " · NDA" : ""}
                        </dd>
                      </div>
                      {milestoneLabel && (
                        <div className="flex items-start justify-between gap-4 py-2.5">
                          <dt className="text-[var(--ink-soft)] whitespace-nowrap">Milestone</dt>
                          <dd className="text-right font-medium text-[var(--ink)]">{milestoneLabel}</dd>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
                        <dt className="text-[var(--ink-soft)] whitespace-nowrap">Attribution</dt>
                        <dd className="font-medium text-[var(--ink)]">
                          {anonymous ? "Anonymous Funder" : session.name}
                        </dd>
                      </div>
                    </dl>

                    {pledgeError && (
                      <div role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                        {pledgeError}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <PillButton variant="ghost" onClick={() => setFundStep(2)}>
                        Edit
                      </PillButton>
                      <PillButton
                        variant="accent"
                        withIcon={false}
                        disabled={pledgePending}
                        onClick={handleConfirmPledge}
                      >
                        {pledgePending ? "Confirming..." : "Confirm pledge"}
                      </PillButton>
                    </div>
                  </div>
                )}

                {fundStep === 4 && (
                  <div className="py-3 text-center space-y-4">
                    <div
                      className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                      style={{
                        background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                        color: "var(--moss)",
                      }}
                    >
                      <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h4 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                      Grant commitment recorded
                    </h4>
                    <div className="font-mono text-xs font-semibold text-[var(--oxford)] tabular-nums">
                      Reference: {certGrantRef}
                    </div>
                    <p className="mx-auto max-w-[42ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                      Your <strong className="font-mono text-[var(--ink)]">{fmtMoney(confirmedAmount, "USD")}</strong>{" "}
                      {fundingTypeLabel(fundingType).toLowerCase()} (0% platform fee) has been logged and the principal investigator has been notified.
                    </p>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                      <PillButton
                        variant="accent"
                        withIcon={false}
                        onClick={() => setShowCertModal(true)}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <FileCheck2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          Grant Certificate
                        </span>
                      </PillButton>
                      <PillLink href="#/funder" variant="primary">
                        View in Funder Portal
                      </PillLink>
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        onClick={() => setFundModalOpen(false)}
                      >
                        Back to campaign
                      </PillButton>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Grant Commitment Certificate Modal from Step 4 */}
      {showCertModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm"
          style={{ background: "var(--scrim)" }}
          onClick={() => setShowCertModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Grant Commitment Certificate"
            className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto bezel-outer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bezel-inner overflow-hidden">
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
                    onClick={() => setShowCertModal(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              <div
                id="campaign-grant-cert-printable"
                className="p-6 sm:p-10 bg-[var(--paper-raised)]"
              >
                <div className="rounded-2xl border-2 border-double border-[var(--rule-strong)] p-6 sm:p-8 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--rule)] pb-5">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--oxford)]">
                        InsightNest Science Philanthropy Registry
                      </div>
                      <h3 className="editorial-display mt-2 text-2xl sm:text-3xl text-[var(--ink)]">
                        Grant Commitment Certificate
                      </h3>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[11px] font-medium text-[var(--ink-faint)]">
                        Archival Reference
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-[var(--ink)] tabular-nums">
                        {certGrantRef}
                      </div>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] p-5 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Committed Amount
                      </dt>
                      <dd className="mt-1 font-mono text-2xl font-bold text-[var(--moss)] tabular-nums">
                        {fmtMoney(confirmedAmount, "USD")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Allocation Type
                      </dt>
                      <dd className="mt-1 font-semibold text-[var(--ink)]">
                        {fundingTypeLabel(fundingType)}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Research Campaign
                      </dt>
                      <dd className="mt-1 font-semibold text-[var(--ink)]">{campaign.title}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Host Institution &amp; Lab
                      </dt>
                      <dd className="mt-1 font-medium text-[var(--ink)]">
                        {formatAffiliationLine([campaign.institution, campaign.lab]) ||
                          "University Research Lab"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-[var(--ink-faint)]">
                        Principal Investigator
                      </dt>
                      <dd className="mt-1 font-medium text-[var(--ink)]">
                        {campaign.researcher?.fullName ?? "Research Team"}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex items-start gap-3 rounded-xl border border-[color-mix(in_srgb,var(--moss)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_8%,var(--paper))] p-4 text-xs leading-relaxed text-[var(--ink)]">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--moss)]"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <div>
                      <strong>0% Platform Fee · Direct-to-Lab Attestation:</strong> 100% of this grant commitment is allocated directly to the recipient laboratory with zero platform commission.
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-4 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                    <span>Funder: {anonymous ? "Anonymous Funder" : session.name}</span>
                    <span>Issued: {formatUtcTimestamp(confirmedPledge?.createdAt ?? new Date().toISOString())}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
