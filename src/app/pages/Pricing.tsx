import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Award, Check, ChevronDown, Globe2, ShieldCheck } from "lucide-react";
import { BezelCard, PillButton, PillLink } from "../components/DesignPrimitives";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useToast } from "../components/Toast";
import { ApiError } from "../api/client";
import type { SubscriptionBillingCycle } from "../api/subscriptionApi";

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const FUNDING_PRESETS = [
  { label: "Micro-grant", amount: 2500 },
  { label: "Pilot study", amount: 10000 },
  { label: "Fieldwork", amount: 25000 },
  { label: "Multi-year R&D", amount: 75000 },
] as const;

const PRICING_FAQ = [
  {
    q: "Can Researcher Pro buy priority in a professor's inbox?",
    a: "Never. Faculty Inbox Priority is 100% merit-earned by completing verified DOI paper reviews and a scored AI Viva for that specific professor. Subscriptions unlock unlimited rehearsals, ML What-If simulators, and manuscript rebuttal studios, never supervisor inbox placement.",
  },
  {
    q: "When does the 5% research funding platform fee apply, and is there F&A overhead?",
    a: "Researchers pay $0 upfront to list projects, itemized budgets, disclosure checklists, and lab reports, with 0% institutional F&A overhead charged by InsightNest. The 5% platform fee applies only when pledges are funded and released, with payment gateway processing handled separately.",
  },
  {
    q: "How do Regional Scholar PPP pricing and institutional licenses work?",
    a: "Scholars affiliated with emerging research ecosystems (.ac.bd, .edu.bd, South Asia, LATAM, and Africa) automatically qualify for $3.50/mo Regional Scholar PPP pricing on Researcher Pro. Universities, faculties, foundations, and R&D sponsors scope annual portals directly with our institutional partnerships desk.",
  },
] as const;

function fmtUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function clampFunding(raw: number): number {
  if (!Number.isFinite(raw) || Number.isNaN(raw)) return 500;
  return Math.min(100000, Math.max(500, Math.round(raw)));
}

function formatPriceDisplay(cycle: SubscriptionBillingCycle): string {
  if (cycle === "PPP_SCHOLAR") return "$3.50";
  if (cycle === "ANNUAL") return "$7";
  return "$9";
}

function formatCycleLabel(cycle: SubscriptionBillingCycle): string {
  if (cycle === "PPP_SCHOLAR") return "Regional Scholar PPP ($3.50/mo)";
  if (cycle === "ANNUAL") return "Academic Year ($7/mo · $84/yr)";
  return "Monthly ($9/mo)";
}

export default function Pricing() {
  const { session } = useSession();
  const { subscription, isPro, activatePro, cancelPro } = useSubscription();
  const toast = useToast();
  const reduceMotion = useReducedMotion();

  const [billing, setBilling] = useState<SubscriptionBillingCycle>("MONTHLY");
  const [subBusy, setSubBusy] = useState(false);
  const [fundedAmount, setFundedAmount] = useState<number>(10000);
  const [draftAmount, setDraftAmount] = useState<string>("10000");

  // Auto-highlight Regional Scholar PPP ($3.50/mo) when pppEligible is true or active
  useEffect(() => {
    if (subscription.isPro && subscription.billingCycle) {
      setBilling(subscription.billingCycle);
    } else if (subscription.pppEligible) {
      setBilling("PPP_SCHOLAR");
    }
  }, [subscription.isPro, subscription.billingCycle, subscription.pppEligible]);

  const platformFee = Math.round(fundedAmount * 0.05);
  const researcherPayout = fundedAmount - platformFee;
  const tranche1 = Math.round(researcherPayout * 0.35);
  const tranche2 = Math.round(researcherPayout * 0.4);
  const tranche3 = researcherPayout - tranche1 - tranche2;

  const selectPreset = (amount: number) => {
    setFundedAmount(amount);
    setDraftAmount(String(amount));
  };

  const commitDraftAmount = () => {
    const digits = draftAmount.replace(/[^0-9.]/g, "");
    const parsed = digits ? Number(digits) : NaN;
    const clamped = clampFunding(parsed);
    setFundedAmount(clamped);
    setDraftAmount(String(clamped));
  };

  const handleActivatePro = async (cycleToActivate: SubscriptionBillingCycle = billing) => {
    if (!session.signedIn) {
      window.location.hash = "#/login?next=%2Fpricing";
      return;
    }
    if (subBusy) return;
    setSubBusy(true);
    try {
      const updated = await activatePro(cycleToActivate);
      toast(
        `Researcher Pro activated (${formatCycleLabel(updated.billingCycle)}).`,
        "ok"
      );
    } catch (e) {
      toast(
        e instanceof ApiError ? e.message : "Could not activate Researcher Pro.",
        "err"
      );
    } finally {
      setSubBusy(false);
    }
  };

  const handleCancelPro = async () => {
    if (!session.signedIn || subBusy) return;
    setSubBusy(true);
    try {
      await cancelPro();
      toast("Switched back to Free Scholar.", "info");
    } catch (e) {
      toast(
        e instanceof ApiError ? e.message : "Could not update subscription plan.",
        "err"
      );
    } finally {
      setSubBusy(false);
    }
  };

  const freeActive = session.signedIn && !isPro;
  const proActive = session.signedIn && isPro;

  return (
    <main className="relative z-[1] min-h-[100dvh] pt-28 pb-28 sm:pt-32">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Crisp Editorial Header + Responsive Billing Toggle */}
        <motion.header
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: FLUID_EASE }}
          className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end"
        >
          <div className="max-w-[60ch]">
            <h1 className="editorial-display text-3xl text-[var(--ink)] sm:text-5xl">
              Transparent plans built for academic research
            </h1>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-soft)]">
              University, lab, and faculty discovery stays free forever, Researcher Pro powers unlimited AI Viva rehearsals, What-If simulators, and manuscript studios, and grant campaigns pay a 5% fee with 0% F&amp;A overhead only when funded.
            </p>
          </div>

          <div
            role="group"
            aria-label="Researcher Pro billing cycle"
            className="flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-1 sm:rounded-full"
          >
            {(
              [
                { id: "MONTHLY" as const, label: "Monthly ($9/mo)" },
                { id: "ANNUAL" as const, label: "Academic Year ($7/mo)" },
                {
                  id: "PPP_SCHOLAR" as const,
                  label: subscription.pppEligible
                    ? "Regional PPP ($3.50/mo · Eligible)"
                    : "Regional PPP ($3.50/mo)",
                },
              ] as const
            ).map((opt) => {
              const active = billing === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBilling(opt.id)}
                  aria-pressed={active}
                  className={`rounded-full px-3.5 py-2 text-center text-xs font-semibold whitespace-nowrap transition-all sm:px-4 ${
                    active
                      ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                      : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </motion.header>

        {/* Regional Scholar PPP Banner when eligible */}
        {subscription.pppEligible && (
          <div className="mt-6 rounded-2xl border border-[color-mix(in_srgb,var(--moss)_32%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_9%,var(--paper-raised))] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[var(--ink)]">
              <Globe2 className="h-4 w-4 shrink-0 text-[var(--moss)]" strokeWidth={1.8} aria-hidden="true" />
              <span>
                <strong className="font-semibold text-[var(--moss)]">
                  Regional Scholar PPP ($3.50/mo) Qualified:
                </strong>{" "}
                {subscription.pppReason ||
                  "Your academic profile qualifies for emerging-ecosystem Purchasing-Power Parity pricing."}
              </span>
            </div>
            {!proActive && (
              <button
                type="button"
                disabled={subBusy}
                onClick={() => void handleActivatePro("PPP_SCHOLAR")}
                className="rounded-full bg-[var(--moss)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-92 disabled:opacity-50 transition-opacity"
              >
                {subBusy ? "Activating..." : "Activate PPP ($3.50/mo)"}
              </button>
            )}
          </div>
        )}

        {/* Aligned 4-Column / 2x2 Double-Bezel Plan Grid */}
        <section
          aria-label="Subscription and funding tiers"
          className="mt-8 grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4"
        >
          {/* Plan 1: Free Scholar */}
          <BezelCard innerClassName="flex flex-col p-6 sm:p-7 xl:p-6">
            <div className="flex min-h-[28px] items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">Free Scholar</h2>
              {freeActive && (
                <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--moss)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--moss)]">
                  Active Plan
                </span>
              )}
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-soft)] md:min-h-[68px]">
              Discover universities, degree programmes, labs, and open research with zero subscription fees.
            </p>

            <div className="mt-5 flex flex-col justify-end border-b border-[var(--rule)] pb-6 md:min-h-[92px]">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-4xl font-bold tracking-tight text-[var(--ink)] tabular-nums">
                  $0
                </span>
                <span className="text-xs font-medium text-[var(--ink-faint)]">/ forever</span>
              </div>
              <p className="mt-2 font-mono text-xs font-medium text-[var(--ink-faint)] tabular-nums">
                {freeActive
                  ? `${subscription.aiCreditsRemaining ?? 5} / ${
                      subscription.aiCreditsLimit ?? 5
                    } monthly AI credits remaining`
                  : "No credit card required · 5 monthly AI credits"}
              </p>
            </div>

            <ul className="mt-6 flex-1 space-y-3 text-sm text-[var(--ink-soft)]">
              {[
                "Unlimited university, lab & faculty discovery",
                "Baseline Logistic Regression admission readiness",
                "DOI paper review gate, Viva & direct messages",
                "Merit-earned Faculty Priority Inbox eligibility",
                "Academic blogs, follows & Q&A forums",
                "5 monthly embedded AI workflow credits",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxford)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 pt-2">
              {proActive ? (
                <PillButton
                  variant="ghost"
                  withIcon={false}
                  disabled={subBusy}
                  onClick={() => void handleCancelPro()}
                  className="min-h-[44px] w-full justify-center"
                >
                  {subBusy ? "Switching..." : "Switch back to Free Scholar"}
                </PillButton>
              ) : session.signedIn ? (
                <PillLink
                  href="#/explore"
                  variant="ghost"
                  className="min-h-[44px] w-full justify-center"
                >
                  Current plan · Open Explore
                </PillLink>
              ) : (
                <PillLink
                  href="#/register"
                  variant="ghost"
                  className="min-h-[44px] w-full justify-center"
                >
                  Create free account
                </PillLink>
              )}
            </div>
          </BezelCard>

          {/* Plan 2: Researcher Pro */}
          <div
            className="bezel-outer h-full"
            style={{
              background: "color-mix(in srgb, var(--oxford) 9%, transparent)",
              boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--oxford) 38%, transparent)",
            }}
          >
            <div className="bezel-inner surface-academic-aura flex h-full flex-col p-6 sm:p-7 xl:p-6">
              <div className="flex min-h-[28px] items-center justify-between gap-2">
                <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">
                  Researcher Pro
                </h2>
                {proActive ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--moss)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                    <Award className="h-3 w-3" strokeWidth={1.9} aria-hidden="true" />
                    <span>Active Plan</span>
                  </span>
                ) : subscription.pppEligible || billing === "PPP_SCHOLAR" ? (
                  <span className="shrink-0 rounded-full bg-[var(--oxford)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                    Regional PPP
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-[var(--oxford)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    Scholar Studio
                  </span>
                )}
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-soft)] md:min-h-[68px]">
                Unlimited AI Viva rehearsals, interactive ML What-If readiness simulation, and full rebuttal &amp; manuscript studios.
              </p>

              <div className="mt-5 flex flex-col justify-end border-b border-[var(--rule-strong)] pb-6 md:min-h-[92px]">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-4xl font-bold tracking-tight text-[var(--ink)] tabular-nums">
                    {formatPriceDisplay(billing)}
                  </span>
                  <span className="text-xs font-medium text-[var(--ink-soft)]">/ month</span>
                </div>
                <p className="mt-2 text-xs font-semibold text-[var(--oxford)]">
                  {billing === "PPP_SCHOLAR"
                    ? "Regional Scholar PPP ($3.50/mo) selected"
                    : billing === "ANNUAL"
                    ? "Billed $84 yearly · Regional PPP ($3.50/mo) available"
                    : "Standard monthly · Regional PPP ($3.50/mo) available"}
                </p>
              </div>

              <ul className="mt-6 flex-1 space-y-3 text-sm text-[var(--ink)]">
                {[
                  "Everything in Free Scholar",
                  "Unlimited AI Viva rehearsals & embedded AI agents",
                  "Interactive ML What-If Admission Readiness Simulator",
                  "Reviewer Point-by-Point Rebuttal Matrix & Publishing Studio",
                  "Full LaTeX preamble, BibTeX, JSON & .ics dossier exports",
                  "Early Sentinel deadline alerts",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxford)]"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              {/* Academic Integrity Guarantee */}
              <div className="mt-5 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper-raised)] p-3.5 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                <div className="mb-1 inline-flex items-center gap-1.5 font-semibold text-[var(--oxford)]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>Merit-First Policy</span>
                </div>
                <p>
                  Academic Integrity Guarantee: Faculty Inbox Priority is 100% merit-earned (verified paper reviews + AI Viva) and can never be purchased. Researcher Pro unlocks unlimited Viva rehearsals, ML What-If Readiness simulation, Reviewer Rebuttal Matrices, and unlimited embedded AI agents.
                </p>
              </div>

              <div className="mt-6 space-y-2 pt-1">
                {proActive ? (
                  <>
                    {subscription.billingCycle !== billing && (
                      <PillButton
                        variant="accent"
                        disabled={subBusy}
                        onClick={() => void handleActivatePro(billing)}
                        className="min-h-[44px] w-full justify-between"
                      >
                        {subBusy ? "Updating cycle..." : `Switch to ${formatCycleLabel(billing)}`}
                      </PillButton>
                    )}
                    <PillButton
                      variant="ghost"
                      withIcon={false}
                      disabled={subBusy}
                      onClick={() => void handleCancelPro()}
                      className="min-h-[44px] w-full justify-center"
                    >
                      {subBusy ? "Switching..." : "Switch back to Free Scholar"}
                    </PillButton>
                  </>
                ) : (
                  <PillButton
                    variant="accent"
                    disabled={subBusy}
                    onClick={() => void handleActivatePro(billing)}
                    className="min-h-[44px] w-full justify-between"
                  >
                    {subBusy ? "Activating..." : "Activate Researcher Pro"}
                  </PillButton>
                )}
              </div>
            </div>
          </div>

          {/* Plan 3: Research Funding */}
          <BezelCard innerClassName="flex flex-col p-6 sm:p-7 xl:p-6">
            <div className="flex min-h-[28px] items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">
                Research Funding
              </h2>
              <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--moss)]">
                0% F&amp;A
              </span>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-soft)] md:min-h-[68px]">
              Direct micro-grants and milestone pledges backed by verified disclosure scores.
            </p>

            <div className="mt-5 flex flex-col justify-end border-b border-[var(--rule)] pb-6 md:min-h-[92px]">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-4xl font-bold tracking-tight text-[var(--ink)] tabular-nums">
                  5%
                </span>
                <span className="text-xs font-medium text-[var(--ink-faint)]">when funded</span>
              </div>
              <p className="mt-2 text-xs font-medium text-[var(--ink-faint)]">
                $0 upfront · 0% F&amp;A overhead deducted
              </p>
            </div>

            <ul className="mt-6 flex-1 space-y-3 text-sm text-[var(--ink-soft)]">
              {[
                "Free campaign pages & itemized budgets",
                "Automated 0 to 100% Disclosure Meter",
                "1-click timestamped NDA dossier vault",
                "Technical Due-Diligence & Milestone Auditor",
                "Structured Lab Report backer updates",
                "95% of funded capital goes to your lab",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxford)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 pt-2">
              <PillLink href="#/funding" variant="ghost" className="min-h-[44px] w-full justify-center">
                Explore funding
              </PillLink>
            </div>
          </BezelCard>

          {/* Plan 4: Institutions & Sponsors */}
          <BezelCard innerClassName="flex flex-col p-6 sm:p-7 xl:p-6">
            <div className="flex min-h-[28px] items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">Institutions</h2>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-soft)] md:min-h-[68px]">
              Verified portals and pre-vetted applicant pipelines for universities and R&amp;D sponsors.
            </p>

            <div className="mt-5 flex flex-col justify-end border-b border-[var(--rule)] pb-6 md:min-h-[92px]">
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-bold tracking-tight text-[var(--ink)]">Custom</span>
                <span className="text-xs font-medium text-[var(--ink-faint)]">annual license</span>
              </div>
              <p className="mt-2 text-xs font-medium text-[var(--ink-faint)]">
                Universities, faculties &amp; foundations
              </p>
            </div>

            <ul className="mt-6 flex-1 space-y-3 text-sm text-[var(--ink-soft)]">
              {[
                "Verified department & featured lab portals",
                "Pre-vetted applicants past reading gates",
                "Hosted RFPs & thematic grant challenges",
                "Institutional NDA technical dossier vault",
                "Cohort interest & admissions analytics",
                "Dedicated onboarding & compliance desk",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxford)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 pt-2">
              <PillLink
                href="#/contact?topic=institutional"
                variant="primary"
                className="min-h-[44px] w-full justify-between"
              >
                Contact partnerships
              </PillLink>
            </div>
          </BezelCard>
        </section>

        {/* Minimalist 5% Research Funding Calculator */}
        <section aria-label="Research funding fee calculator" className="mt-20 sm:mt-24">
          <BezelCard innerClassName="p-6 sm:p-10 lg:p-12">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Controls */}
              <div className="space-y-6 lg:col-span-6">
                <div>
                  <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
                    Grant Economics · 0% F&amp;A Overhead
                  </span>
                  <h2 className="editorial-display mt-2 text-2xl text-[var(--ink)] sm:text-3xl">
                    5% research funding calculator
                  </h2>
                  <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                    Publishing your project, itemized budget, and disclosure checklist costs{" "}
                    <strong className="font-semibold text-[var(--ink)]">$0 upfront</strong> with{" "}
                    <strong className="font-semibold text-[var(--ink)]">
                      0% institutional F&amp;A overhead
                    </strong>{" "}
                    taken by the platform. Enter any grant target from $500 to $100,000 below.
                  </p>
                </div>

                {/* Preset Grant Benchmarks */}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  {FUNDING_PRESETS.map((preset) => {
                    const active = fundedAmount === preset.amount;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => selectPreset(preset.amount)}
                        aria-pressed={active}
                        className={`rounded-full px-3 py-2 text-center font-mono text-xs font-medium tabular-nums transition-all active:scale-[0.98] sm:px-3.5 sm:py-1.5 ${
                          active
                            ? "bg-[var(--paper-elevated)] text-[var(--oxford)] ring-1 ring-[var(--oxford)] shadow-2xs"
                            : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {preset.label} · {fmtUsd(preset.amount)}
                      </button>
                    );
                  })}
                </div>

                {/* Draft String Amount Input + Smooth Slider */}
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label
                      htmlFor="funding-amount-input"
                      className="text-sm font-medium text-[var(--ink)]"
                    >
                      Funded project target (USD)
                    </label>
                    <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1.5 focus-within:ring-2 focus-within:ring-[var(--oxford)]">
                      <span className="font-mono text-sm font-semibold text-[var(--ink-faint)]">$</span>
                      <input
                        id="funding-amount-input"
                        aria-label="Funded project amount in USD"
                        type="text"
                        inputMode="numeric"
                        value={draftAmount}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, "");
                          setDraftAmount(raw);
                          if (raw !== "") {
                            const num = Number(raw);
                            if (num >= 500 && num <= 100000) {
                              setFundedAmount(num);
                            }
                          }
                        }}
                        onBlur={commitDraftAmount}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitDraftAmount();
                          }
                        }}
                        className="w-24 bg-transparent text-right font-mono text-[16px] font-semibold text-[var(--ink)] tabular-nums outline-none sm:text-sm"
                      />
                    </div>
                  </div>

                  <input
                    id="funding-amount-slider"
                    aria-label="Slide funded project amount"
                    type="range"
                    min={500}
                    max={100000}
                    step={500}
                    value={fundedAmount}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setFundedAmount(next);
                      setDraftAmount(String(next));
                    }}
                    className="w-full cursor-pointer"
                    style={{ accentColor: "var(--oxford)" }}
                  />

                  <div className="flex justify-between font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                    <span>$500</span>
                    <span>$25k</span>
                    <span>$50k</span>
                    <span>$75k</span>
                    <span>$100k</span>
                  </div>
                </div>
              </div>

              {/* Right Minimalist Readout */}
              <div className="space-y-7 lg:col-span-6 lg:border-l lg:border-[var(--rule)] lg:pl-10">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <div className="text-xs font-medium text-[var(--ink-soft)]">
                      Researcher net payout (95%)
                    </div>
                    <div className="mt-1.5 font-mono text-3xl font-bold tracking-tight text-[var(--ink)] tabular-nums sm:text-4xl">
                      {fmtUsd(researcherPayout)}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-faint)]">
                      0% F&amp;A overhead · Direct or milestone tranches
                    </p>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-[var(--ink-soft)]">
                      InsightNest fee (5%)
                    </div>
                    <div className="mt-1.5 font-mono text-3xl font-bold tracking-tight text-[var(--oxford)] tabular-nums sm:text-4xl">
                      {fmtUsd(platformFee)}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-faint)]">
                      Covers verification, NDA vault &amp; lab updates
                    </p>
                  </div>
                </div>

                <dl className="divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-sm">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-[var(--ink-soft)]">Upfront campaign &amp; F&amp;A overhead</dt>
                    <dd className="font-mono font-semibold text-[var(--moss)] tabular-nums">$0 (0%)</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-[var(--ink-soft)]">Total funded target</dt>
                    <dd className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                      {fmtUsd(fundedAmount)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-[var(--ink-soft)]">Suggested 3-tranche milestones</dt>
                    <dd className="text-right font-mono text-xs font-semibold text-[var(--ink)] tabular-nums sm:text-sm">
                      {fmtUsd(tranche1)} · {fmtUsd(tranche2)} · {fmtUsd(tranche3)}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[var(--ink-faint)]">
                    Standard payment gateway fees apply separately upon disbursement.
                  </span>
                  <a
                    href="#/funding"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--oxford)] underline-offset-4 hover:underline"
                  >
                    Explore funding
                    <ArrowRight className="h-4 w-4" strokeWidth={1.65} aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </BezelCard>
        </section>

        {/* 3 Concise FAQ Items */}
        <section aria-label="Pricing questions" className="mx-auto mt-20 max-w-[820px] sm:mt-24">
          <h2 className="editorial-display text-2xl text-[var(--ink)] sm:text-3xl">
            Common questions
          </h2>
          <div className="mt-6 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
            {PRICING_FAQ.map((item) => (
              <details key={item.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-[var(--ink-faint)] transition-transform duration-300 group-open:rotate-180"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* Institutional Partnerships CTA */}
        <section aria-label="Institutional partnerships" className="mt-20">
          <BezelCard innerClassName="surface-academic-aura flex flex-col justify-between gap-6 p-7 sm:p-10 md:flex-row md:items-center">
            <div className="max-w-[58ch]">
              <h2 className="serif text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl">
                Building a verified department portal or foundation RFP workspace?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                We partner with universities, graduate faculties, philanthropic foundations, and R&amp;D sponsors to connect prepared scholars with high-disclosure laboratories.
              </p>
            </div>
            <div className="shrink-0">
              <PillLink href="#/contact?topic=institutional" variant="primary">
                Contact partnerships
              </PillLink>
            </div>
          </BezelCard>
        </section>
      </div>
    </main>
  );
}
