import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { ApiError } from "../api/client";
import { fmtDate, fmtMoney } from "../api/format";
import {
  BudgetItemDto,
  DisclosureTier,
  FundingCampaignSummaryDto,
  FundingSort,
  MilestoneItemDto,
  MyFundingPortfolioDto,
  fundingCreateCampaign,
  fundingListCampaigns,
  fundingMyPortfolio,
  fundingTypeLabel,
} from "../api/fundingApi";
import {
  ScrollableTabRow,
  formatAffiliationLine,
} from "../components/AcademicPrimitives";
import { ActionDrawer, DField, DGrid, DSection } from "../components/ActionDrawer";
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
import { PageIntro } from "../components/PageIntro";
import { useToast } from "../components/Toast";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";

const FIELDS = [
  "ALL",
  "Earth Sciences",
  "Environmental Engineering",
  "Computer Science",
  "Public Health",
  "Machine Learning",
  "Agricultural Sciences",
  "Life Sciences",
  "Social Sciences",
];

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

function tierColor(tier: DisclosureTier, ndaRequired = false): string {
  if (!ndaRequired && tier === "OPEN_SCIENCE") return "var(--moss)";
  return "var(--oxford)";
}

function computePreviewDisclosure(draft: {
  publicSummary: string;
  budgetItems: BudgetItemDto[];
  milestones: MilestoneItemDto[];
  methodologyDisclosure: string;
  ethicsAndRisksDisclosure: string;
  preliminaryFindings: string;
  dataRepoUrl: string;
  ndaRequired: boolean;
}): { score: number; tier: DisclosureTier; items: { label: string; pts: number; ok: boolean }[] } {
  const validBudgets = draft.budgetItems.filter((b) => b.category.trim() && Number(b.amountUsd) > 0);
  const validMilestones = draft.milestones.filter((m) => m.title.trim());
  const items = [
    { label: "Public research summary", pts: 25, ok: draft.publicSummary.trim().length > 0 },
    { label: "Itemized budget", pts: 15, ok: validBudgets.length > 0 },
    { label: "Milestone roadmap", pts: 10, ok: validMilestones.length > 0 },
    { label: "Experimental methodology", pts: 15, ok: draft.methodologyDisclosure.trim().length > 0 },
    { label: "Ethics & IRB risk analysis", pts: 10, ok: draft.ethicsAndRisksDisclosure.trim().length > 0 },
    { label: "Preliminary findings", pts: 15, ok: draft.preliminaryFindings.trim().length > 0 },
    { label: "Open code or data repo", pts: 10, ok: draft.dataRepoUrl.trim().length > 0 },
  ];
  const score = items.reduce((acc, item) => acc + (item.ok ? item.pts : 0), 0);
  const rawTier: DisclosureTier =
    score >= 90 ? "OPEN_SCIENCE" : score >= 70 ? "VERIFIED" : score >= 40 ? "STRUCTURED" : "BASIC";
  const tier: DisclosureTier =
    draft.ndaRequired && rawTier === "OPEN_SCIENCE" ? "VERIFIED" : rawTier;
  return { score, tier, items };
}

export default function Funding() {
  const { session } = useSession();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const savedItems = useSavedItems();

  const [tab, setTab] = useState<"explore" | "portfolio">("explore");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 240);
  const [field, setField] = useState("ALL");
  const [minDisclosure, setMinDisclosure] = useState(0);
  const [sort, setSort] = useState<FundingSort>("disclosure");

  const [campaigns, setCampaigns] = useState<FundingCampaignSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [portfolio, setPortfolio] = useState<MyFundingPortfolioDto | null>(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioError, setPortfolioError] = useState("");

  // Pitch campaign drawer state
  const [pitchOpen, setPitchOpen] = useState(false);
  const [pitchPending, setPitchPending] = useState(false);
  const [pitchError, setPitchError] = useState("");
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [pitchField, setPitchField] = useState("Computer Science");
  const [institution, setInstitution] = useState("");
  const [lab, setLab] = useState("");
  const [goalAmount, setGoalAmount] = useState("12000");
  const [deadline, setDeadline] = useState(() => {
    const d = new Date(Date.now() + 60 * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [publicSummary, setPublicSummary] = useState("");
  const [budgetItems, setBudgetItems] = useState<BudgetItemDto[]>([
    { category: "Lab consumables & equipment", amountUsd: 7000, rationale: "Core instruments and assays" },
    { category: "Student research fellowships", amountUsd: 5000, rationale: "Graduate assistant stipends" },
  ]);
  const [milestones, setMilestones] = useState<MilestoneItemDto[]>([
    {
      phase: "Phase 1",
      title: "Pilot calibration & protocol lock",
      targetAmountUsd: 5000,
      deliverable: "Bench validation report",
      completed: false,
    },
    {
      phase: "Phase 2",
      title: "Open dataset & verification paper",
      targetAmountUsd: 12000,
      deliverable: "Public repository and preprint",
      completed: false,
    },
  ]);
  const [methodologyDisclosure, setMethodologyDisclosure] = useState("");
  const [ethicsAndRisksDisclosure, setEthicsAndRisksDisclosure] = useState("");
  const [preliminaryFindings, setPreliminaryFindings] = useState("");
  const [dataRepoUrl, setDataRepoUrl] = useState("");
  const [ndaRequired, setNdaRequired] = useState(false);

  const userRoles = session.user?.roles ?? [];
  const isFunder = session.signedIn && (session.role === "Funder" || userRoles.includes("FUNDER"));
  const canPitch =
    session.signedIn &&
    (userRoles.includes("FACULTY") || userRoles.includes("LEARNER") || userRoles.includes("ADMIN"));

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fundingListCampaigns({
        q: debouncedQuery,
        field,
        minDisclosure,
        sort,
      });
      setCampaigns(data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load funding opportunities.");
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, field, minDisclosure, sort]);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  const loadPortfolio = useCallback(async () => {
    if (!session.signedIn) {
      setPortfolio(null);
      return;
    }
    setPortfolioLoading(true);
    setPortfolioError("");
    try {
      const data = await fundingMyPortfolio();
      setPortfolio(data);
    } catch (e) {
      setPortfolioError(e instanceof ApiError ? e.message : "Could not load your backed projects.");
    } finally {
      setPortfolioLoading(false);
    }
  }, [session.signedIn]);

  useEffect(() => {
    if (tab === "portfolio") {
      loadPortfolio();
    }
  }, [tab, loadPortfolio]);

  const stats = useMemo(() => {
    const totalRaised = campaigns.reduce((sum, c) => sum + Number(c.raisedAmountUsd || 0), 0);
    const avgScore =
      campaigns.length > 0
        ? Math.round(campaigns.reduce((sum, c) => sum + c.disclosureScore, 0) / campaigns.length)
        : 0;
    return { totalRaised, avgScore };
  }, [campaigns]);

  const preview = useMemo(
    () =>
      computePreviewDisclosure({
        publicSummary,
        budgetItems,
        milestones,
        methodologyDisclosure,
        ethicsAndRisksDisclosure,
        preliminaryFindings,
        dataRepoUrl,
        ndaRequired,
      }),
    [
      publicSummary,
      budgetItems,
      milestones,
      methodologyDisclosure,
      ethicsAndRisksDisclosure,
      preliminaryFindings,
      dataRepoUrl,
      ndaRequired,
    ]
  );

  const allocatedBudgetUsd = useMemo(
    () =>
      budgetItems.reduce(
        (sum, b) => sum + (b.category.trim() ? Math.max(0, Number(b.amountUsd || 0)) : 0),
        0
      ),
    [budgetItems]
  );
  const goalNum = Math.max(0, Number(goalAmount || 0));
  const budgetDelta = allocatedBudgetUsd - goalNum;
  const budgetMatched = goalNum > 0 && Math.abs(budgetDelta) < 0.01;

  const hasActiveFilters =
    query.trim().length > 0 || field !== "ALL" || minDisclosure > 0 || sort !== "disclosure";

  const resetFilters = () => {
    setQuery("");
    setField("ALL");
    setMinDisclosure(0);
    setSort("disclosure");
  };

  const handlePitchSubmit = async () => {
    const parsedGoal = Number(goalAmount);
    if (!title.trim()) {
      setPitchError("Campaign title is required.");
      return;
    }
    if (!parsedGoal || parsedGoal < 50) {
      setPitchError("Funding goal must be at least $50.");
      return;
    }
    setPitchPending(true);
    setPitchError("");
    try {
      const created = await fundingCreateCampaign({
        title: title.trim(),
        tagline: tagline.trim() || undefined,
        field: pitchField || undefined,
        institution: institution.trim() || undefined,
        lab: lab.trim() || undefined,
        goalAmountUsd: parsedGoal,
        deadline: deadline || undefined,
        publicSummary: publicSummary.trim() || undefined,
        budgetItems: budgetItems.filter((b) => b.category.trim() && Number(b.amountUsd) > 0),
        milestones: milestones.filter((m) => m.title.trim()),
        methodologyDisclosure: methodologyDisclosure.trim() || undefined,
        ethicsAndRisksDisclosure: ethicsAndRisksDisclosure.trim() || undefined,
        preliminaryFindings: preliminaryFindings.trim() || undefined,
        dataRepoUrl: dataRepoUrl.trim() || undefined,
        ndaRequiredForDeepDetails: ndaRequired,
      });
      toast(
        `Campaign published with ${created.disclosureScore}% ${tierDisplay(
          created.disclosureTier,
          created.ndaRequiredForDeepDetails
        )} disclosure`,
        "ok"
      );
      setPitchOpen(false);
      setTitle("");
      setTagline("");
      setPublicSummary("");
      setMethodologyDisclosure("");
      setEthicsAndRisksDisclosure("");
      setPreliminaryFindings("");
      setDataRepoUrl("");
      setNdaRequired(false);
      loadCampaigns();
      window.location.hash = `#/funding/${created.id}`;
    } catch (e) {
      setPitchError(e instanceof ApiError ? e.message : "Failed to create funding campaign.");
    } finally {
      setPitchPending(false);
    }
  };

  const minTierHint =
    minDisclosure >= 90
      ? "Open Science"
      : minDisclosure >= 70
      ? "Verified+"
      : minDisclosure >= 40
      ? "Structured+"
      : "All tiers";

  return (
    <main className="pb-24">
      <PageIntro
        index="05"
        kicker="Research funding"
        title="Fund science where the evidence is open"
        lede="Back university labs through transparent micro-grants, milestone tranches, and lab sponsorships. Compare 4-level scientific disclosure scores or unlock NDA-protected dossiers."
        meta={
          loading
            ? "Loading campaigns..."
            : `${campaigns.length} campaigns · ${fmtMoney(stats.totalRaised, "USD")} committed · Avg ${stats.avgScore}% disclosed · 0% platform fee`
        }
      />

      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-6">
        {/* Documentary Science Philanthropy Overview Banner */}
        <div className="bezel-outer">
          <div className="bezel-inner surface-academic-aura overflow-hidden p-5 sm:p-6">
            <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
              <div className="min-w-0 space-y-2 lg:col-span-8">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {isFunder
                      ? "Grantmaking & Science Philanthropy Workspace"
                      : "Open-Disclosure Laboratory Micro-Grants"}
                  </span>
                </div>
                <p className="max-w-[62ch] text-sm leading-relaxed text-[var(--ink)]">
                  {isFunder
                    ? "Manage active grants, print archival commitment certificates, inspect your unlocked NDA dossier vault, and review shortlisted laboratory proposals."
                    : "Every campaign publishes an itemized equipment and fellowship budget, verifiable milestone tranches, and a 4-tier disclosure index with 0% platform overhead."}
                </p>
                {isFunder && (
                  <div className="pt-1">
                    <PillLink href="#/funder" variant="accent">
                      Open Funder Portal
                    </PillLink>
                  </div>
                )}
              </div>
              <div className="lg:col-span-4">
                <div className="relative aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/9]">
                  <img
                    src={EDITORIAL_GALLERY.grantLab}
                    alt="University optics and instrumentation laboratory supported by research micro-grants"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallbackLabImageBySeed("grant-overview");
                    }}
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent px-3 py-2"
                  >
                    <span className="font-mono text-[11px] font-medium text-white/90 tabular-nums">
                      0% fee · Direct laboratory allocation
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Compact segmented tab bar wrapped in ScrollableTabRow & single pitch CTA */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <ScrollableTabRow ariaLabel="Funding workspace tabs">
            <div
              role="tablist"
              aria-label="Funding views"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "explore"}
                onClick={() => setTab("explore")}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition-all duration-300 whitespace-nowrap ${
                  tab === "explore"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
                style={{ transitionTimingFunction: "var(--ease-fluid)" }}
              >
                Open campaigns
                {!loading && (
                  <span className="ml-2 font-mono text-xs tabular-nums text-[var(--ink-soft)]">
                    {campaigns.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "portfolio"}
                onClick={() => setTab("portfolio")}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-300 whitespace-nowrap ${
                  tab === "portfolio"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
                style={{ transitionTimingFunction: "var(--ease-fluid)" }}
              >
                <Wallet className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                My backed projects
              </button>
            </div>
          </ScrollableTabRow>

          <div className="flex items-center gap-3">
            {canPitch ? (
              <PillButton variant="accent" withIcon={false} onClick={() => setPitchOpen(true)}>
                <span className="inline-flex items-center gap-1.5">
                  <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Pitch campaign
                </span>
              </PillButton>
            ) : !session.signedIn ? (
              <PillLink href="#/login?next=/funding" variant="accent">
                Sign in to pitch
              </PillLink>
            ) : isFunder ? (
              <PillLink href="#/funder?tab=shortlist" variant="ghost">
                Shortlisted ({savedItems.items.filter((s) => s.itemType === "FUNDING_CAMPAIGN").length})
              </PillLink>
            ) : (
              <span className="rounded-full bg-[var(--paper-deep)] px-3.5 py-2 text-xs font-medium text-[var(--ink-soft)]">
                Signed in as {session.name}
              </span>
            )}
          </div>
        </div>

        {tab === "explore" ? (
          <div className="space-y-8">
            {/* Compact Filter Toolbar */}
            <BezelCard innerClassName="p-4 sm:p-5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-5">
                  <label htmlFor="funding-search" className="sr-only">
                    Search campaigns, labs, or investigators
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl bg-[var(--paper-deep)] px-3.5 min-h-11 focus-within:ring-2 focus-within:ring-[var(--oxford)]">
                    <Search className="h-4 w-4 shrink-0 text-[var(--ink-soft)]" strokeWidth={1.75} aria-hidden="true" />
                    <input
                      id="funding-search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search campaigns, labs, or investigators..."
                      className="w-full min-w-0 bg-transparent py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none"
                    />
                  </div>
                </div>

                <div className="md:col-span-3">
                  <label htmlFor="funding-field" className="sr-only">
                    Research field
                  </label>
                  <select
                    id="funding-field"
                    value={field}
                    onChange={(e) => setField(e.target.value)}
                    className="w-full min-h-11 rounded-xl bg-[var(--paper-deep)] px-3.5 text-sm text-[var(--ink)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                  >
                    {FIELDS.map((f) => (
                      <option key={f} value={f}>
                        {f === "ALL" ? "All research fields" : f}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label htmlFor="funding-sort" className="sr-only">
                    Sort campaigns
                  </label>
                  <select
                    id="funding-sort"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as FundingSort)}
                    className="w-full min-h-11 rounded-xl bg-[var(--paper-deep)] px-3.5 text-sm text-[var(--ink)] outline-none focus:ring-2 focus:ring-[var(--oxford)]"
                  >
                    <option value="disclosure">Sort: Highest disclosure</option>
                    <option value="raised">Sort: Most funded</option>
                    <option value="deadline">Sort: Soonest deadline</option>
                    <option value="newest">Sort: Newest proposals</option>
                  </select>
                </div>
              </div>

              {/* Compact Min Disclosure Slider Row */}
              <div className="mt-4 pt-3.5 border-t border-[var(--rule)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 shrink-0">
                  <SlidersHorizontal className="h-4 w-4 text-[var(--oxford)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <label htmlFor="min-disclosure-slider" className="text-xs font-semibold text-[var(--ink)] whitespace-nowrap">
                    Min disclosure
                  </label>
                  <span
                    className="rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap"
                    style={{
                      background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                      color: "var(--oxford)",
                    }}
                  >
                    {minDisclosure}%+ · {minTierHint}
                  </span>
                </div>

                <div className="flex items-center gap-3 flex-1 sm:max-w-md">
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-soft)]">0%</span>
                  <input
                    id="min-disclosure-slider"
                    type="range"
                    min={0}
                    max={90}
                    step={5}
                    value={minDisclosure}
                    onChange={(e) => setMinDisclosure(Number(e.target.value))}
                    className="w-full accent-[var(--oxford)] cursor-pointer"
                  />
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-soft)]">90%</span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="ml-2 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)] whitespace-nowrap transition-colors"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </BezelCard>

            {/* 2-Column Double-Bezel Campaign Grid */}
            <div>
              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-7" role="status" aria-label="Loading campaigns">
                  {[0, 1, 2, 3].map((i) => (
                    <BezelCard key={i} innerClassName="p-6 sm:p-7 motion-safe:animate-pulse">
                      <div className="flex items-center justify-between">
                        <div className="h-4 w-28 rounded-full bg-[var(--paper-deep)]" />
                        <div className="h-6 w-28 rounded-full bg-[var(--paper-deep)]" />
                      </div>
                      <div className="mt-5 h-7 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
                      <div className="mt-3 h-10 w-full rounded-lg bg-[var(--paper-deep)]" />
                      <div className="mt-6 h-2 w-full rounded-full bg-[var(--paper-deep)]" />
                      <div className="mt-6 flex items-center justify-between">
                        <div className="h-4 w-24 rounded-full bg-[var(--paper-deep)]" />
                        <div className="h-10 w-36 rounded-full bg-[var(--paper-deep)]" />
                      </div>
                    </BezelCard>
                  ))}
                </div>
              ) : error ? (
                <div role="alert">
                  <CleanEmptyState
                    title="Funding catalogue unavailable"
                    description={error}
                    action={
                      <PillButton onClick={loadCampaigns} withIcon={false}>
                        Try again
                      </PillButton>
                    }
                  />
                </div>
              ) : campaigns.length === 0 ? (
                <CleanEmptyState
                  title="No campaigns match these filters"
                  description="Try lowering the minimum disclosure threshold or clearing your search query to see more labs."
                  action={
                    <PillButton variant="accent" onClick={resetFilters} withIcon={false}>
                      Clear filters
                    </PillButton>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-7">
                  {campaigns.map((c, idx) => (
                    <motion.div
                      key={c.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.45,
                        delay: Math.min(idx * 0.04, 0.2),
                        ease: [0.32, 0.72, 0, 1],
                      }}
                    >
                      <CampaignCard
                        campaign={c}
                        saved={savedItems.isSaved("FUNDING_CAMPAIGN", c.id)}
                        onToggleSave={() => {
                          const wasSaved = savedItems.isSaved("FUNDING_CAMPAIGN", c.id);
                          void savedItems.toggle("FUNDING_CAMPAIGN", c.id, {
                            title: c.title,
                            subtitle: formatAffiliationLine([c.institution, c.lab]),
                            deadline: c.deadline,
                            route: `#/funding/${c.id}`,
                          });
                          if (session.signedIn) {
                            toast(
                              wasSaved
                                ? "Removed proposal from shortlist"
                                : "Shortlisted proposal",
                              wasSaved ? "info" : "ok"
                            );
                          }
                        }}
                      />
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* My Backed Projects Tab */
          <div>
            {!session.signedIn ? (
              <CleanEmptyState
                title="Track your backed research labs"
                description="Sign in to view your pledges, milestone allocations, and chronological progress updates from labs you support."
                action={
                  <PillLink href="#/login?next=/funding" variant="accent">
                    Sign in to view portfolio
                  </PillLink>
                }
              />
            ) : portfolioLoading ? (
              <div className="space-y-4" role="status" aria-label="Loading portfolio">
                <BezelCard innerClassName="p-6 sm:p-7 motion-safe:animate-pulse">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="space-y-2">
                        <div className="h-3 w-24 rounded-full bg-[var(--paper-deep)]" />
                        <div className="h-8 w-32 rounded-lg bg-[var(--paper-deep)]" />
                      </div>
                    ))}
                  </div>
                </BezelCard>
              </div>
            ) : portfolioError ? (
              <div role="alert">
                <CleanEmptyState
                  title="Could not load backed projects"
                  description={portfolioError}
                  action={
                    <PillButton onClick={loadPortfolio} withIcon={false}>
                      Retry
                    </PillButton>
                  }
                />
              </div>
            ) : !portfolio || portfolio.pledges.length === 0 ? (
              <CleanEmptyState
                title="You have not backed a lab yet"
                description="Explore open research campaigns with itemized budgets, milestone roadmaps, and transparent disclosure meters. Micro-grants start at $25."
                action={
                  <PillButton variant="accent" onClick={() => setTab("explore")}>
                    Browse open campaigns
                  </PillButton>
                }
              />
            ) : (
              <div className="space-y-6">
                {/* Single cohesive portfolio summary bezel */}
                <BezelCard innerClassName="p-0 overflow-hidden">
                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--rule)]">
                    <div className="p-6">
                      <div className="text-xs font-medium text-[var(--ink-soft)]">Total committed</div>
                      <div className="mt-1.5 font-mono text-3xl font-bold tracking-tight tabular-nums text-[var(--moss)]">
                        {fmtMoney(portfolio.totalFundedUsd, "USD")}
                      </div>
                    </div>
                    <div className="p-6">
                      <div className="text-xs font-medium text-[var(--ink-soft)]">Campaigns backed</div>
                      <div className="mt-1.5 font-mono text-3xl font-bold tracking-tight tabular-nums text-[var(--ink)]">
                        {portfolio.campaignsSupportedCount}
                      </div>
                    </div>
                    <div className="p-6">
                      <div className="text-xs font-medium text-[var(--ink-soft)]">Total pledges</div>
                      <div className="mt-1.5 font-mono text-3xl font-bold tracking-tight tabular-nums text-[var(--ink)]">
                        {portfolio.pledgesCount}
                      </div>
                    </div>
                  </div>
                </BezelCard>

                {/* Pledge Ledger */}
                <BezelCard innerClassName="p-0 divide-y divide-[var(--rule)]">
                  {portfolio.pledges.map((item) => (
                    <div
                      key={item.pledgeId}
                      className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <a
                          href={`#/funding/${item.campaignId}`}
                          className="hidden sm:block h-16 w-24 shrink-0 overflow-hidden rounded-[12px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                          aria-hidden="true"
                          tabIndex={-1}
                        >
                          <img
                            src={resolveDisciplineEditorialImage(
                              item.field || item.campaignTitle,
                              item.campaignId
                            )}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = fallbackLabImageBySeed(item.campaignId);
                            }}
                            className="h-full w-full object-cover"
                          />
                        </a>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                              style={{
                                background: `color-mix(in srgb, ${tierColor(
                                  item.disclosureTier,
                                  item.ndaUnlocked
                                )} 11%, transparent)`,
                                color: tierColor(item.disclosureTier, item.ndaUnlocked),
                              }}
                            >
                              {item.disclosureScore}% {tierDisplay(item.disclosureTier, item.ndaUnlocked)}
                            </span>
                            <span className="text-xs font-medium text-[var(--ink-soft)]">
                              {fundingTypeLabel(item.fundingType)}
                            </span>
                            {item.grantRef && (
                              <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                                {item.grantRef}
                              </span>
                            )}
                            {item.anonymous && (
                              <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs text-[var(--ink-soft)]">
                                Anonymous
                              </span>
                            )}
                          </div>
                          <a
                            href={`#/funding/${item.campaignId}`}
                            className="mt-2 block text-lg font-bold tracking-tight text-[var(--ink)] hover:text-[var(--oxford)] transition-colors"
                          >
                            {item.campaignTitle}
                          </a>
                          <div className="mt-1 text-xs text-[var(--ink-soft)]">
                            {formatAffiliationLine([
                              item.institution ?? "University Lab",
                              item.labName,
                              item.researcherName ? `PI ${item.researcherName}` : null,
                              item.milestoneLabel,
                            ])}
                          </div>
                          {item.note && (
                            <p className="mt-2 text-xs italic text-[var(--ink-soft)]">
                              &ldquo;{item.note}&rdquo;
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                        <div className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--moss)]">
                          {fmtMoney(item.amountUsd, "USD")}
                        </div>
                        <div className="font-mono text-xs tabular-nums text-[var(--ink-soft)]">
                          {item.createdAt ? fmtDate(item.createdAt) : "Recent"}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          {isFunder && (
                            <PillLink
                              href={`#/funder?cert=${item.pledgeId}`}
                              variant="ghost"
                            >
                              Certificate
                            </PillLink>
                          )}
                          <PillLink href={`#/funding/${item.campaignId}`} variant="ghost">
                            View campaign
                          </PillLink>
                        </div>
                      </div>
                    </div>
                  ))}
                </BezelCard>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Pitch a Research Campaign ActionDrawer */}
      <ActionDrawer
        open={pitchOpen}
        onClose={() => setPitchOpen(false)}
        kicker="New Research Campaign"
        title="Pitch with transparent disclosure"
        footer={
          <>
            <PillButton variant="ghost" onClick={() => setPitchOpen(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={pitchPending}
              onClick={handlePitchSubmit}
            >
              {pitchPending ? "Publishing..." : `Publish (${preview.score}% disclosed)`}
            </PillButton>
          </>
        }
      >
        {/* Live Disclosure Score Preview */}
        <div className="mb-8 rounded-2xl bg-[var(--paper-deep)] p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[var(--oxford)]">Live disclosure score</div>
              <div className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--ink)]">
                {preview.score}% · {tierDisplay(preview.tier, ndaRequired)}
                {ndaRequired ? " · NDA" : ""}
              </div>
            </div>
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              style={{
                background: `color-mix(in srgb, ${tierColor(preview.tier, ndaRequired)} 12%, transparent)`,
                color: tierColor(preview.tier, ndaRequired),
              }}
            >
              <ShieldCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
          </div>

          <div className="mt-3.5 h-2 w-full rounded-full bg-[var(--paper-raised)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${preview.score}%`,
                background: tierColor(preview.tier, ndaRequired),
                transitionTimingFunction: "var(--ease-fluid)",
              }}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {preview.items.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2 text-xs">
                <span
                  className="inline-flex items-center gap-1.5 truncate"
                  style={{ color: item.ok ? "var(--ink)" : "var(--ink-faint)" }}
                >
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    style={{ color: item.ok ? "var(--moss)" : "var(--ink-faint)" }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--ink-soft)] shrink-0">
                  {item.ok ? `+${item.pts}` : `0/${item.pts}`}
                </span>
              </div>
            ))}
          </div>
        </div>

        {pitchError && (
          <div
            role="alert"
            className="mb-6 rounded-xl px-4 py-3 text-xs font-medium"
            style={{
              background: "color-mix(in srgb, var(--oxblood) 10%, transparent)",
              color: "var(--oxblood)",
            }}
          >
            {pitchError}
          </div>
        )}

        <DSection index="01" title="Campaign essentials">
          <DField
            label="Campaign title *"
            value={title}
            onChange={setTitle}
            placeholder="e.g. Open Flood Sensor Network"
          />
          <DField
            label="One-line tagline"
            value={tagline}
            onChange={setTagline}
            placeholder="Clear one-sentence summary of your research goal"
          />
          <DGrid>
            <DField
              label="Research field"
              value={pitchField}
              onChange={setPitchField}
              options={FIELDS.filter((f) => f !== "ALL")}
            />
            <DField label="Goal amount (USD) *" value={goalAmount} onChange={setGoalAmount} type="number" />
          </DGrid>
          <DGrid>
            <DField
              label="Institution"
              value={institution}
              onChange={setInstitution}
              placeholder="e.g. BUET, University of Dhaka"
            />
            <DField
              label="Lab or research group"
              value={lab}
              onChange={setLab}
              placeholder="e.g. Climate Intelligence Lab"
            />
          </DGrid>
          <DField label="Target deadline" value={deadline} onChange={setDeadline} type="date" />
        </DSection>

        <DSection index="02" title="Public research summary (+25 pts)">
          <DField
            label="Public research summary"
            value={publicSummary}
            onChange={setPublicSummary}
            textarea
            placeholder="Explain the research problem, approach, and real-world impact in clear language."
          />
        </DSection>

        <DSection index="03" title="Itemized budget (+15 pts) & milestones (+10 pts)">
          {/* Live Budget Reconciliation Check */}
          <div
            className="rounded-2xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2.5"
            style={
              budgetMatched
                ? {
                    borderColor: "color-mix(in srgb, var(--moss) 32%, var(--rule))",
                    background: "color-mix(in srgb, var(--moss) 8%, var(--paper-deep))",
                  }
                : {
                    borderColor: "color-mix(in srgb, var(--oxford) 30%, var(--rule))",
                    background: "color-mix(in srgb, var(--oxford) 7%, var(--paper-deep))",
                  }
            }
          >
            <div className="flex items-center gap-2 min-w-0">
              {budgetMatched ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--moss)]" strokeWidth={2} aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
              )}
              <div className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                Allocated: {fmtMoney(allocatedBudgetUsd, "USD")} of {fmtMoney(goalNum, "USD")} Goal
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {budgetMatched ? (
                <span className="font-semibold text-[var(--moss)]">Reconciled (100%)</span>
              ) : (
                <>
                  <span className="font-mono text-[11px] text-[var(--ink-soft)] tabular-nums">
                    {budgetDelta < 0
                      ? `${fmtMoney(Math.abs(budgetDelta), "USD")} unallocated`
                      : `${fmtMoney(budgetDelta, "USD")} above goal`}
                  </span>
                  {allocatedBudgetUsd >= 50 && (
                    <button
                      type="button"
                      onClick={() => setGoalAmount(String(allocatedBudgetUsd))}
                      className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-2.5 py-1 text-[11px] font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                    >
                      Match goal
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink-soft)]">Budget line items</span>
              <button
                type="button"
                onClick={() =>
                  setBudgetItems((prev) => [...prev, { category: "", amountUsd: 1000, rationale: "" }])
                }
                className="text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                + Add line item
              </button>
            </div>
            {budgetItems.map((b, idx) => (
              <div key={idx} className="rounded-xl bg-[var(--paper-deep)] p-3.5 space-y-2.5">
                <div className="grid grid-cols-12 gap-2.5 items-center">
                  <input
                    aria-label={`Budget category ${idx + 1}`}
                    value={b.category}
                    onChange={(e) =>
                      setBudgetItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, category: e.target.value } : row))
                      )
                    }
                    placeholder="Category"
                    className="col-span-7 border-b border-[var(--rule-strong)] py-1.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  />
                  <input
                    aria-label={`Budget amount USD ${idx + 1}`}
                    type="number"
                    value={b.amountUsd}
                    onChange={(e) =>
                      setBudgetItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, amountUsd: Number(e.target.value) } : row))
                      )
                    }
                    placeholder="USD"
                    className="col-span-4 border-b border-[var(--rule-strong)] py-1.5 font-mono text-sm tabular-nums text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  />
                  <button
                    type="button"
                    aria-label="Remove budget item"
                    onClick={() => setBudgetItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center text-[var(--ink-soft)] hover:text-[var(--oxblood)] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
                <input
                  aria-label={`Budget rationale ${idx + 1}`}
                  value={b.rationale}
                  onChange={(e) =>
                    setBudgetItems((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, rationale: e.target.value } : row))
                    )
                  }
                  placeholder="Rationale (how funds will be used)"
                  className="w-full border-b border-[var(--rule)] py-1 text-xs text-[var(--ink-soft)] outline-none focus:border-[var(--oxford)]"
                />
              </div>
            ))}
          </div>

          <div className="space-y-3 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink-soft)]">Milestone roadmap</span>
              <button
                type="button"
                onClick={() =>
                  setMilestones((prev) => [
                    ...prev,
                    {
                      phase: `Phase ${prev.length + 1}`,
                      title: "",
                      targetAmountUsd: 5000,
                      deliverable: "",
                      completed: false,
                    },
                  ])
                }
                className="text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                + Add milestone
              </button>
            </div>
            {milestones.map((m, idx) => (
              <div key={idx} className="rounded-xl bg-[var(--paper-deep)] p-3.5 space-y-2.5">
                <div className="grid grid-cols-12 gap-2.5 items-center">
                  <input
                    aria-label={`Milestone phase ${idx + 1}`}
                    value={m.phase}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, phase: e.target.value } : row))
                      )
                    }
                    placeholder="Phase"
                    className="col-span-3 border-b border-[var(--rule-strong)] py-1.5 text-xs text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  />
                  <input
                    aria-label={`Milestone title ${idx + 1}`}
                    value={m.title}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                      )
                    }
                    placeholder="Milestone title"
                    className="col-span-5 border-b border-[var(--rule-strong)] py-1.5 text-sm text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  />
                  <input
                    aria-label={`Milestone target USD ${idx + 1}`}
                    type="number"
                    value={m.targetAmountUsd}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, targetAmountUsd: Number(e.target.value) } : row
                        )
                      )
                    }
                    placeholder="Target $"
                    className="col-span-3 border-b border-[var(--rule-strong)] py-1.5 font-mono text-sm tabular-nums text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  />
                  <button
                    type="button"
                    aria-label="Remove milestone"
                    onClick={() => setMilestones((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center text-[var(--ink-soft)] hover:text-[var(--oxblood)] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
                <input
                  aria-label={`Milestone deliverable ${idx + 1}`}
                  value={m.deliverable}
                  onChange={(e) =>
                    setMilestones((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, deliverable: e.target.value } : row))
                    )
                  }
                  placeholder="Verifiable deliverable"
                  className="w-full border-b border-[var(--rule)] py-1 text-xs text-[var(--ink-soft)] outline-none focus:border-[var(--oxford)]"
                />
              </div>
            ))}
          </div>
        </DSection>

        <DSection index="04" title="Methodology, ethics & pilot data (+50 pts)">
          <DField
            label="Experimental methodology & protocol (+15 pts)"
            value={methodologyDisclosure}
            onChange={setMethodologyDisclosure}
            textarea
            placeholder="Describe apparatus, experimental controls, sample size, and evaluation metrics."
          />
          <DField
            label="Ethics, IRB & risk mitigation (+10 pts)"
            value={ethicsAndRisksDisclosure}
            onChange={setEthicsAndRisksDisclosure}
            textarea
            placeholder="Document IRB approvals, data privacy safeguards, and key scientific risks."
          />
          <DField
            label="Preliminary findings & pilot evidence (+15 pts)"
            value={preliminaryFindings}
            onChange={setPreliminaryFindings}
            textarea
            placeholder="Share pilot metrics, error margins, or validation benchmarks."
          />
          <DField
            label="Open code or data repository URL (+10 pts)"
            value={dataRepoUrl}
            onChange={setDataRepoUrl}
            placeholder="https://github.com/your-lab/repo or https://osf.io/..."
          />

          <label className="flex items-start gap-3 rounded-2xl bg-[var(--paper-deep)] p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={ndaRequired}
              onChange={(e) => setNdaRequired(e.target.checked)}
              className="mt-1 accent-[var(--oxford)]"
            />
            <div>
              <div className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[var(--oxford)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                Gate deep technical details behind a 1-click NDA
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                Your numeric disclosure score still reflects full documentation as a Verified NDA dossier, while methodology, pilot findings, and repository links stay protected until a funder signs the non-commercial evaluation acknowledgment.
              </p>
            </div>
          </label>
        </DSection>
      </ActionDrawer>
    </main>
  );
}

function CampaignCard({
  campaign: c,
  saved,
  onToggleSave,
}: {
  campaign: FundingCampaignSummaryDto;
  saved: boolean;
  onToggleSave: () => void;
}) {
  const pillColor = tierColor(c.disclosureTier, c.ndaRequiredForDeepDetails);
  const tierText = tierDisplay(c.disclosureTier, c.ndaRequiredForDeepDetails);
  const researcherHref = c.researcher?.roles?.includes("FACULTY")
    ? `#/faculty/${c.researcher.id}`
    : c.researcher
    ? `#/profile/${c.researcher.id}`
    : undefined;
  const aff = formatAffiliationLine([c.institution ?? "University Lab", c.lab]);
  const photoSrc = resolveDisciplineEditorialImage(c.field || c.title, c.id, c.imageUrl);
  const campaignCode = `GR-${String(c.id).padStart(4, "0")}`;

  return (
    <article className="group h-full">
      <BezelCard interactive className="h-full" innerClassName="p-5 sm:p-6 flex flex-col">
        {/* Documentary Laboratory & Field Plate */}
        <a
          href={`#/funding/${c.id}`}
          className="relative mb-4 block aspect-[16/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
          aria-label={`Inspect grant campaign ${c.title}`}
        >
          <img
            src={photoSrc}
            alt={`${c.title} laboratory and field research`}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = fallbackLabImageBySeed(c.id);
            }}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
          >
            <span className="truncate font-mono text-[11px] font-medium text-white/92 tabular-nums">
              {campaignCode}
              {c.institution ? ` · ${c.institution}` : ""}
            </span>
            <span className="shrink-0 font-mono text-[11px] font-medium text-white/85 tabular-nums">
              0% fee
            </span>
          </div>
        </a>

        {/* Top row: Field label + Numeric Disclosure & NDA badge + Bookmark */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--ink-soft)] truncate">
            {c.field ?? "Research"}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11.5px] font-semibold tabular-nums whitespace-nowrap"
              style={{
                background: `color-mix(in srgb, ${pillColor} 11%, transparent)`,
                color: pillColor,
              }}
            >
              {c.ndaRequiredForDeepDetails ? (
                <>
                  <Lock className="h-3 w-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>
                    {c.disclosureScore}% {tierText} · NDA
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {c.disclosureScore}% {tierText}
                  </span>
                </>
              )}
            </span>

            <button
              type="button"
              onClick={onToggleSave}
              aria-pressed={saved}
              aria-label={saved ? `Remove ${c.title} from shortlist` : `Shortlist ${c.title}`}
              title={saved ? "Saved in shortlist" : "Shortlist proposal"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                saved
                  ? "border-[color-mix(in_srgb,var(--oxford)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
              }`}
            >
              {saved ? (
                <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Title + concise 2-line tagline + researcher/institution line */}
        <h2 className="mt-4 text-xl font-bold tracking-tight leading-snug text-[var(--ink)]">
          <a href={`#/funding/${c.id}`} className="hover:text-[var(--oxford)] transition-colors">
            {c.title}
          </a>
        </h2>

        <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-soft)] line-clamp-2">
          {c.tagline ?? c.publicSummary ?? "Review the full disclosure dossier, itemized budget, and milestones."}
        </p>

        <div className="mt-4 text-xs text-[var(--ink-soft)] truncate">
          {c.researcher && researcherHref ? (
            <a
              href={researcherHref}
              className="font-semibold text-[var(--ink)] hover:text-[var(--oxford)] transition-colors"
            >
              {c.researcher.fullName}
            </a>
          ) : (
            <span className="font-semibold text-[var(--ink)]">Research team</span>
          )}
          {aff ? <span> · {aff}</span> : null}
        </div>

        {/* Single clean progress strip + one bottom-aligned Review & fund pill link */}
        <div className="mt-auto pt-6">
          <div className="h-1.5 w-full rounded-full bg-[var(--paper-deep)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, c.progressPct)}%`,
                background: c.status === "FUNDED" ? "var(--moss)" : "var(--oxford)",
                transitionTimingFunction: "var(--ease-fluid)",
              }}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 font-mono tabular-nums">
            <div className="text-xs text-[var(--ink-soft)]">
              <strong className="text-sm font-semibold text-[var(--ink)]">
                {fmtMoney(c.raisedAmountUsd, "USD")}
              </strong>{" "}
              raised of {fmtMoney(c.goalAmountUsd, "USD")}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-soft)] whitespace-nowrap">
              <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {c.backersCount} {c.backersCount === 1 ? "backer" : "backers"}
            </span>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--rule)] flex items-center justify-between gap-3">
            <span className="font-mono text-xs tabular-nums text-[var(--ink-soft)]">
              {c.status === "FUNDED"
                ? "Goal funded"
                : c.deadline
                ? `Ends ${fmtDate(c.deadline)}`
                : "Rolling deadline"}
            </span>
            <PillLink href={`#/funding/${c.id}`} variant="primary">
              Review &amp; fund
            </PillLink>
          </div>
        </div>
      </BezelCard>
    </article>
  );
}
