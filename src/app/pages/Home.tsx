import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, CheckCircle2, FileText, Search, ShieldCheck } from "lucide-react";
import heroLabPhoto from "../../assets/hero-lab.webp";
import heroCourtyardPhoto from "../../assets/hero-courtyard.webp";
import heroSupervisionPhoto from "../../assets/hero-supervision.webp";
import heroFieldworkPhoto from "../../assets/hero-fieldwork.webp";
import { roleHome, useSession } from "../providers/SessionProvider";
import { fmtDate, fmtMoney } from "../api/format";
import { PROTOTYPE_MODE } from "../api/prototype";
import PrototypeLanding from "./PrototypeLanding";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { QuartileBadge, ScrollableTabRow } from "../components/AcademicPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
  fallbackLabImageBySeed,
  resolveCampusEditorialImage,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import {
  programsList,
  researchList,
  type ResearchProjectDto,
  type ScholarshipDto,
  scholarshipsList,
  universitiesList,
  type UniversityDto,
} from "../api/endpoints";
import {
  fundingListCampaigns,
  tierLabel,
  type FundingCampaignSummaryDto,
} from "../api/fundingApi";

const OPPORTUNITY_TABS = ["Universities", "Research", "Scholarships", "Funding"] as const;
type OpportunityTab = (typeof OPPORTUNITY_TABS)[number];

const SAMPLE_QUERIES = [
  "Climate ML",
  "University of Dhaka",
  "PhD Fellowships",
  "Arsenic Filtration",
] as const;

const HERO_SLIDE_DWELL_MS = 6500;

const HERO_SLIDES = [
  {
    src: heroLabPhoto,
    label: "Computational and experimental laboratory collaboration",
    positionClass: "object-[68%_34%] md:object-[72%_center]",
  },
  {
    src: heroCourtyardPhoto,
    label: "Collegiate university quadrangle at golden hour",
    positionClass: "object-[64%_38%] md:object-[66%_center]",
  },
  {
    src: heroSupervisionPhoto,
    label: "Doctoral supervision and research discussion",
    positionClass: "object-[70%_35%] md:object-[68%_center]",
  },
  {
    src: heroFieldworkPhoto,
    label: "Environmental sensor deployment and field research",
    positionClass: "object-[66%_40%] md:object-[68%_center]",
  },
] as const;

const EASE_FLUID = [0.32, 0.72, 0, 1] as const;

type OpportunityCardItem = {
  key: string | number;
  href: string;
  eyebrow: string;
  badge?: string;
  amountHighlight?: string;
  title: string;
  description: string;
  footnote?: string;
  cta: string;
  imageSrc: string;
  fallbackSrc: string;
  imageAlt: string;
};

function OpportunityThumb({
  src,
  fallbackSrc,
  alt,
}: {
  src: string;
  fallbackSrc: string;
  alt: string;
}) {
  const [currentSrc, setCurrentSrc] = useState(src);

  useEffect(() => {
    setCurrentSrc(src);
  }, [src]);

  return (
    <div className="relative mb-4 aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]">
      <img
        src={currentSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (currentSrc !== fallbackSrc) setCurrentSrc(fallbackSrc);
        }}
        className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
      />
    </div>
  );
}

export default function Home() {
  if (PROTOTYPE_MODE) return <PrototypeLanding />;
  return <LiveHome />;
}

function LiveHome() {
  const { session } = useSession();
  const reduceMotion = useReducedMotion();

  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<OpportunityTab>("Universities");
  const [activeSlide, setActiveSlide] = useState(0);
  const [hasTransitioned, setHasTransitioned] = useState(false);
  const [heroPaused, setHeroPaused] = useState(false);
  const [docHidden, setDocHidden] = useState(false);

  const [universities, setUniversities] = useState<UniversityDto[]>([]);
  const [research, setResearch] = useState<ResearchProjectDto[]>([]);
  const [scholarships, setScholarships] = useState<ScholarshipDto[]>([]);
  const [funding, setFunding] = useState<FundingCampaignSummaryDto[]>([]);
  const [counts, setCounts] = useState<{
    universities: number | null;
    research: number | null;
    programs: number | null;
  }>({
    universities: null,
    research: null,
    programs: null,
  });
  const [loading, setLoading] = useState(true);
  const [failedTabs, setFailedTabs] = useState<OpportunityTab[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      universitiesList({ size: 3, sort: "ranking,asc" }),
      researchList({ size: 3, status: "OPEN" }),
      scholarshipsList({ size: 3, openOnly: true, sort: "deadline,asc" }),
      programsList({ size: 1, openOnly: true }),
      fundingListCampaigns({ sort: "disclosure" }),
    ]);

    const errors: OpportunityTab[] = [];
    if (results[0].status === "fulfilled") setUniversities(results[0].value.content);
    else errors.push("Universities");

    if (results[1].status === "fulfilled") setResearch(results[1].value.content);
    else errors.push("Research");

    if (results[2].status === "fulfilled") setScholarships(results[2].value.content);
    else errors.push("Scholarships");

    if (results[4].status === "fulfilled") setFunding(results[4].value.slice(0, 3));
    else errors.push("Funding");

    setCounts({
      universities: results[0].status === "fulfilled" ? results[0].value.page.totalElements : null,
      research: results[1].status === "fulfilled" ? results[1].value.page.totalElements : null,
      programs: results[3].status === "fulfilled" ? results[3].value.page.totalElements : null,
    });
    setFailedTabs(errors);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onVisibility = () => setDocHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (reduceMotion || heroPaused || docHidden) return;

    const nextIdx = (activeSlide + 1) % HERO_SLIDES.length;
    const decodeTimer = window.setTimeout(() => {
      const preloader = new Image();
      preloader.src = HERO_SLIDES[nextIdx].src;
      preloader.decode?.().catch(() => {});
    }, Math.max(800, HERO_SLIDE_DWELL_MS - 2000));

    const advanceTimer = window.setTimeout(() => {
      setHasTransitioned(true);
      setActiveSlide(nextIdx);
    }, HERO_SLIDE_DWELL_MS);

    return () => {
      window.clearTimeout(decodeTimer);
      window.clearTimeout(advanceTimer);
    };
  }, [activeSlide, reduceMotion, heroPaused, docHidden]);

  const selectHeroSlide = (index: number) => {
    if (index === activeSlide) return;
    setHasTransitioned(true);
    setActiveSlide(index);
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    window.location.hash = cleaned ? `#/explore?q=${encodeURIComponent(cleaned)}` : "#/explore";
  };

  const runSampleQuery = (sample: string) => {
    setQuery(sample);
    window.location.hash = `#/explore?q=${encodeURIComponent(sample)}`;
  };

  const viewAllHref =
    tab === "Universities"
      ? "#/universities"
      : tab === "Research"
      ? "#/research"
      : tab === "Scholarships"
      ? "#/scholarships"
      : "#/funding";

  const activeItems: OpportunityCardItem[] =
    tab === "Universities"
      ? universities.slice(0, 3).map((u) => ({
          key: u.id,
          href: `#/universities/${u.id}`,
          eyebrow: [u.city, u.country].filter(Boolean).join(", ") || "University",
          badge: u.ranking != null ? `World Rank #${u.ranking}` : undefined,
          title: u.name,
          description:
            u.description || "Explore degree programmes, active labs, and personalized scholar matches.",
          footnote: u.foundedYear ? `Founded ${u.foundedYear}` : undefined,
          cta: "View university",
          imageSrc: resolveCampusEditorialImage(u.imageUrl, u.id),
          fallbackSrc: fallbackCampusImageBySeed(u.id),
          imageAlt: `${u.name} campus`,
        }))
      : tab === "Research"
      ? research.slice(0, 3).map((project) => ({
          key: project.id,
          href: `#/research/${project.id}`,
          eyebrow: project.field || "Open research",
          badge:
            project.openings != null
              ? `${project.openings} ${project.openings === 1 ? "opening" : "openings"}`
              : "Open lab",
          title: project.title,
          description:
            project.description || "Review project goals, required methods, and how to connect with the lab.",
          footnote:
            [project.pi ?? project.createdBy?.fullName, project.institution ?? project.lab]
              .filter(Boolean)
              .join(" · ") || "Research team",
          cta: "View project",
          imageSrc: resolveDisciplineEditorialImage(
            project.field || project.title,
            project.id,
            project.imageUrl
          ),
          fallbackSrc: fallbackLabImageBySeed(project.id),
          imageAlt: `${project.title} laboratory`,
        }))
      : tab === "Scholarships"
      ? scholarships.slice(0, 3).map((s) => ({
          key: s.id,
          href: `#/scholarships/${s.id}`,
          eyebrow: s.level || s.region || "Scholarship",
          badge: s.deadline ? `Due ${fmtDate(s.deadline)}` : "Rolling",
          amountHighlight:
            s.amount != null ? fmtMoney(s.amount, s.currency ?? "USD") : "Full / partial stipend",
          title: s.title,
          description:
            s.eligibility ||
            s.description ||
            "Review eligibility criteria, stipend coverage, and application timeline.",
          footnote: [s.funder, s.region].filter(Boolean).join(" · ") || "Funding award",
          cta: "View scholarship",
          imageSrc: resolveDisciplineEditorialImage(
            `${s.title} ${s.eligibility ?? ""} ${s.description ?? ""}`,
            s.id,
            s.imageUrl
          ),
          fallbackSrc: fallbackCampusImageBySeed(s.id),
          imageAlt: `${s.title} fellowship`,
        }))
      : funding.slice(0, 3).map((c) => ({
          key: c.id,
          href: `#/funding/${c.id}`,
          eyebrow: c.field || "Research grant",
          badge: `${c.disclosureScore}% · ${tierLabel(c.disclosureTier)}`,
          amountHighlight: `${fmtMoney(c.raisedAmountUsd, "USD")} of ${fmtMoney(c.goalAmountUsd, "USD")}`,
          title: c.title,
          description:
            c.tagline ||
            c.publicSummary ||
            "Inspect itemized budgets, milestone deliverables, and lab progress disclosures.",
          footnote: [c.institution, c.lab].filter(Boolean).join(" · ") || "Verified research lab",
          cta: "Inspect campaign",
          imageSrc: resolveDisciplineEditorialImage(c.field || c.title, c.id, c.imageUrl),
          fallbackSrc: fallbackLabImageBySeed(c.id),
          imageAlt: `${c.title} research campaign`,
        }));

  const autoPlayPaused = Boolean(reduceMotion || heroPaused || docHidden);

  return (
    <main className="relative z-[1] overflow-x-hidden text-[var(--ink)]">
      {/* Section 1: Full-Bleed Cross-Fading Academic Hero Stage */}
      <section
        aria-label="Academic discovery search"
        className="relative isolate flex min-h-[78dvh] w-full items-end overflow-hidden pt-36 pb-14 sm:min-h-[82dvh] sm:max-h-[850px] sm:items-center sm:pt-32 sm:pb-20"
      >
        {/* Layer 1: Cross-fading full-bleed academic photographs */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 select-none overflow-hidden bg-[var(--paper)]">
          {HERO_SLIDES.map((slide, index) => {
            const isActive = index === activeSlide;
            const scaleClass =
              reduceMotion || (!hasTransitioned && index === 0)
                ? "scale-100"
                : isActive
                ? "scale-100"
                : "scale-[1.035]";

            return (
              <img
                key={slide.src}
                src={slide.src}
                alt=""
                {...({ fetchpriority: index === 0 ? "high" : "low" } as Record<string, string>)}
                decoding="async"
                className={`hero-slide-photo absolute inset-0 h-full w-full object-cover ${slide.positionClass} ${scaleClass} ${
                  isActive ? "opacity-100" : "opacity-0"
                }`}
              />
            );
          })}
        </div>

        {/* Layer 2: Adaptive directional oklab scrim + seamless bottom dissolve */}
        <div aria-hidden="true" className="hero-stage-scrim pointer-events-none absolute inset-0 -z-10" />

        {/* Layer 3: Floating editorial foreground */}
        <div className="relative z-10 mx-auto w-full max-w-[1280px] px-5 sm:px-8">
          <div className="max-w-[650px]">
            <h1 className="editorial-display text-balance text-[2.35rem] leading-[1.06] tracking-[-0.024em] text-[var(--ink)] sm:text-5xl lg:text-[3.75rem]">
              Find your laboratory,{" "}
              <em className="font-normal italic text-[var(--oxford)]">supervisor</em>, and funding
            </h1>

            <p className="hero-subtitle-copy mt-4 max-w-[50ch] text-[0.98rem] leading-[1.62] sm:mt-5 sm:text-[1.06rem]">
              Search global universities, read prerequisite faculty papers, rehearse academic interviews, and back transparent research milestones.
            </p>

            <form
              onSubmit={submitSearch}
              onFocus={() => setHeroPaused(true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setHeroPaused(false);
                }
              }}
              className="hero-glass-dock mt-7 max-w-[580px] rounded-2xl p-1.5 transition-shadow duration-300 focus-within:ring-2 focus-within:ring-[var(--oxford)] sm:mt-8 sm:rounded-full"
            >
              <div className="flex items-center gap-2 rounded-xl py-0.5 pl-3.5 pr-0.5 sm:rounded-full sm:py-1 sm:pl-4 sm:pr-1">
                <Search className="h-4 w-4 shrink-0 text-[var(--ink-soft)]" strokeWidth={1.85} aria-hidden="true" />
                <label htmlFor="home-unified-search" className="sr-only">
                  Search universities, programmes, labs, faculty, scholarships, and funding
                </label>
                <input
                  id="home-unified-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search labs, faculty, fellowships, grants..."
                  className="min-h-10 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none sm:text-[0.95rem]"
                />
                <PillButton
                  type="submit"
                  variant="accent"
                  withIcon={false}
                  className="shrink-0 !px-4 !py-2.5 !text-xs sm:!px-5 sm:!text-sm"
                >
                  Search
                </PillButton>
              </div>
            </form>

            {/* Single quiet discovery row beneath the glass dock */}
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-mono text-[11px] font-medium text-[var(--ink-faint)]">
                Try:
              </span>
              {SAMPLE_QUERIES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => runSampleQuery(sample)}
                  className="hero-sample-pill rounded-full px-2.5 py-1 text-xs font-medium text-[var(--ink-soft)] transition-colors duration-200 hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {/* Minimal architectural slide hairlines (bottom-right on desktop, quiet inline bar on mobile) */}
          <div
            role="group"
            aria-label="Background photography scenes"
            onMouseEnter={() => setHeroPaused(true)}
            onMouseLeave={() => setHeroPaused(false)}
            className="mt-7 flex items-center gap-2 sm:absolute sm:right-8 sm:bottom-1 sm:mt-0"
          >
            {HERO_SLIDES.map((slide, index) => {
              const isActive = index === activeSlide;
              return (
                <button
                  key={slide.label}
                  type="button"
                  onClick={() => selectHeroSlide(index)}
                  aria-label={`Show scene ${index + 1} of ${HERO_SLIDES.length}: ${slide.label}`}
                  aria-pressed={isActive}
                  className="group inline-flex min-h-7 items-center py-2 focus-visible:outline-none"
                >
                  <span className="relative block h-[2px] w-7 overflow-hidden rounded-full bg-[var(--ink)]/20 transition-colors group-hover:bg-[var(--ink)]/35 sm:w-8">
                    {isActive && (
                      <span
                        key={`${activeSlide}-${autoPlayPaused ? "paused" : "play"}`}
                        className="block h-full w-full origin-left rounded-full bg-[var(--oxford)]"
                        style={
                          reduceMotion
                            ? undefined
                            : {
                                animation: `heroProgressFill ${HERO_SLIDE_DWELL_MS}ms linear forwards`,
                                animationPlayState: autoPlayPaused ? "paused" : "running",
                              }
                        }
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Asymmetric 4-Cell Bento Grid with Concrete Scholarly Micro-Previews */}
      <section className="mx-auto max-w-[1280px] px-5 pt-12 pb-20 sm:px-8 sm:pt-16 sm:pb-24">
        <div className="max-w-[56ch]">
          <h2 className="editorial-display text-3xl text-[var(--ink)] sm:text-4xl">
            Every stage of your academic path, connected
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--ink-soft)]">
            Move from discovering a laboratory to reading a supervisor&apos;s papers, securing milestone grants, and planning journal submissions.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Card 1: Faculty Reading & Mock Interviews */}
          <motion.a
            href="#/faculty"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, ease: EASE_FLUID }}
            className="group block md:col-span-7"
          >
            <BezelCard
              interactive
              className="h-full"
              innerClassName="surface-academic-aura flex h-full flex-col justify-between p-6 sm:p-7"
            >
              <div>
                <div className="relative mb-5 aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] md:aspect-auto md:h-48">
                  <img
                    src={EDITORIAL_GALLERY.supervision}
                    alt="Doctoral supervision and prerequisite paper discussion"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover object-[center_36%] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <QuartileBadge tier="Accepting Students" />
                  <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                    Reading Gate + Viva Prep
                  </span>
                </div>
                <h3 className="serif mt-3.5 text-2xl font-medium tracking-tight text-[var(--ink)]">
                  Faculty Reading &amp; Mock Interviews
                </h3>
                <p className="mt-2 max-w-[50ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                  Read a professor&apos;s prerequisite publications to unlock direct correspondence, then rehearse focused mock interviews grounded in their research.
                </p>

                {/* Concrete Scholarly Micro-Preview */}
                <div className="mt-5 rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/85 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} />
                      <span>2/2 Prerequisite Papers Read</span>
                    </span>
                    <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                      Viva Readiness · 88/100
                    </span>
                  </div>
                  <div className="mt-2 text-[11.5px] text-[var(--ink-faint)]">
                    Direct supervisor inquiry unlocked with verified reading scorecard attached.
                  </div>
                </div>
              </div>

              <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[var(--oxford)]">
                <span>Open faculty directory</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={1.65} aria-hidden="true" />
              </div>
            </BezelCard>
          </motion.a>

          {/* Card 2: Transparent Research Funding */}
          <motion.a
            href="#/funding"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: reduceMotion ? 0 : 0.05, ease: EASE_FLUID }}
            className="group block md:col-span-5"
          >
            <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="relative mb-5 aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] md:aspect-auto md:h-48">
                  <img
                    src={EDITORIAL_GALLERY.grantLab}
                    alt="Photonics and experimental research laboratory instrumentation"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <QuartileBadge tier="Open Science · 94%" />
                  <span className="font-mono text-[11px] text-[var(--ink-faint)]">0% F&amp;A Overhead</span>
                </div>
                <h3 className="serif mt-3.5 text-2xl font-medium tracking-tight text-[var(--ink)]">
                  Transparent Research Funding
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                  Inspect itemized lab budgets, unlock NDA-protected technical dossiers, and back verified milestone tranches.
                </p>

                <div className="mt-5 space-y-2 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
                  <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className="font-medium text-[var(--ink)]">Milestone Tranche 2/3</span>
                    <span className="font-semibold text-[var(--moss)]">95% to Lab</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--paper-deep)]">
                    <div
                      className="h-full w-[76%] rounded-full"
                      style={{ background: "linear-gradient(90deg, var(--oxford), var(--moss))" }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-faint)]">
                    <span>IRB &amp; Ethics Verified</span>
                    <span className="font-mono">NDA Vault Ready</span>
                  </div>
                </div>
              </div>

              <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink)] transition-colors group-hover:text-[var(--oxford)]">
                <span>View funding campaigns</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={1.65} aria-hidden="true" />
              </div>
            </BezelCard>
          </motion.a>

          {/* Card 3: Journal & Conference Studio */}
          <motion.a
            href="#/publishing"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: reduceMotion ? 0 : 0.1, ease: EASE_FLUID }}
            className="group block md:col-span-5"
          >
            <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="relative mb-5 aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] md:aspect-auto md:h-48">
                  <img
                    src={EDITORIAL_GALLERY.publishingDesk}
                    alt="Scholarly manuscript preparation and editorial desk"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <QuartileBadge tier="Q1 · CORE A*" />
                  <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                    Diamond OA &amp; APC waivers
                  </span>
                </div>
                <h3 className="serif mt-3.5 text-2xl font-medium tracking-tight text-[var(--ink)]">
                  Journal &amp; Conference Studio
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                  Match your manuscript abstract to indexed venues, compare APC waivers, and export LaTeX preambles with a 7-stage roadmap.
                </p>

                <div className="mt-5 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                      <FileText className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                      <span>50+ Indexed Venues</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--oxford)]">
                      IEEEtran · acmart · .bib
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11.5px] text-[var(--ink-faint)]">
                    Includes Research4Life LMIC waiver lookup &amp; `.ics` submission milestones.
                  </div>
                </div>
              </div>

              <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink)] transition-colors group-hover:text-[var(--oxford)]">
                <span>Open publishing studio</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={1.65} aria-hidden="true" />
              </div>
            </BezelCard>
          </motion.a>

          {/* Card 4: Academic Blogs & Community (elevated raised surface, never dark-sinking paper-deep) */}
          <motion.a
            href="#/blogs"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: reduceMotion ? 0 : 0.14, ease: EASE_FLUID }}
            className="group block md:col-span-7"
          >
            <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="relative mb-5 aspect-[16/9] w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] md:aspect-auto md:h-48">
                  <img
                    src={EDITORIAL_GALLERY.colloquium}
                    alt="Academic colloquium and research seminar discussion"
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover object-[center_38%] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <QuartileBadge tier="Field Notes" />
                  <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                    APA &amp; BibTeX Citable
                  </span>
                </div>
                <h3 className="serif mt-3.5 text-2xl font-medium tracking-tight text-[var(--ink)]">
                  Academic Blogs, Lab Notes &amp; Q&amp;A Circles
                </h3>
                <p className="mt-2 max-w-[50ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                  Read methodological notes written by active investigators, follow scholars in your discipline, and discuss open problems in peer-moderated forums.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-3.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--oxford)_12%,transparent)] font-mono text-xs font-semibold text-[var(--oxford)]">
                      FR
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--ink)]">
                        Lab Reproducibility Notes
                      </div>
                      <div className="truncate text-[11px] text-[var(--ink-faint)]">
                        Linked to live datasets &amp; projects
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] text-[var(--moss)]">
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--ink)]">
                        Accepted Peer Solutions
                      </div>
                      <div className="truncate text-[11px] text-[var(--ink-faint)]">
                        Pinned answers across disciplines
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink)] transition-colors group-hover:text-[var(--oxford)]">
                <span>Read academic field notes</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={1.65} aria-hidden="true" />
              </div>
            </BezelCard>
          </motion.a>
        </div>
      </section>

      {/* Section 3: Live Opportunity Desk (4 Tabs including Funding inside ScrollableTabRow) */}
      <section className="border-t border-[var(--rule)] py-20 sm:py-24">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <div className="max-w-[54ch]">
            <h2 className="editorial-display text-3xl text-[var(--ink)] sm:text-4xl">
              Current academic opportunities
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-soft)]">
              Inspect ranked universities, open laboratory positions, funded scholarships, and verified research grant campaigns.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
              <ScrollableTabRow ariaLabel="Opportunity categories">
                {OPPORTUNITY_TABS.map((item) => {
                  const active = tab === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      id={`home-tab-${item.toLowerCase()}`}
                      aria-selected={active}
                      aria-controls="home-opportunity-panel"
                      onClick={() => setTab(item)}
                      className={`rounded-full px-4 py-2 text-sm font-medium transition-all duration-300 ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </ScrollableTabRow>
            </div>

            <a
              href={viewAllHref}
              className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--oxford)]"
            >
              <span>View all {tab.toLowerCase()}</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                strokeWidth={1.65}
                aria-hidden="true"
              />
            </a>
          </div>

          <div
            id="home-opportunity-panel"
            role="tabpanel"
            aria-labelledby={`home-tab-${tab.toLowerCase()}`}
            className="mt-8"
          >
            {loading ? (
              <div
                className="grid grid-cols-1 gap-5 md:grid-cols-3"
                role="status"
                aria-label="Loading opportunities"
              >
                {[0, 1, 2].map((i) => (
                  <BezelCard key={i}>
                    <div className="space-y-4 motion-safe:animate-pulse">
                      <div className="aspect-[16/9] w-full rounded-[14px] bg-[var(--paper-deep)]" />
                      <div className="h-4 w-24 rounded-full bg-[var(--paper-deep)]" />
                      <div className="h-6 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
                      <div className="h-12 w-full rounded-lg bg-[var(--paper-deep)]" />
                      <div className="h-4 w-1/3 rounded-full bg-[var(--paper-deep)] pt-4" />
                    </div>
                  </BezelCard>
                ))}
              </div>
            ) : failedTabs.includes(tab) ? (
              <CleanEmptyState
                title={`Could not load ${tab.toLowerCase()} right now`}
                description="Please check your connection and refresh the live catalogue."
                action={
                  <PillButton onClick={load} variant="ghost">
                    Try again
                  </PillButton>
                }
              />
            ) : activeItems.length === 0 ? (
              <CleanEmptyState
                title={`No ${tab.toLowerCase()} listed yet`}
                description="Switch categories above to inspect other active academic listings."
              />
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {activeItems.map((item) => (
                  <a key={item.key} href={item.href} className="group block h-full">
                    <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-5 sm:p-6">
                      <OpportunityThumb
                        src={item.imageSrc}
                        fallbackSrc={item.fallbackSrc}
                        alt={item.imageAlt}
                      />

                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ink-faint)]">
                        <span className="truncate">{item.eyebrow}</span>
                        {item.badge && (
                          <span className="shrink-0 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)] tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </div>

                      <h3 className="serif mt-2.5 text-xl font-medium tracking-tight text-[var(--ink)] transition-colors group-hover:text-[var(--oxford)]">
                        {item.title}
                      </h3>

                      {item.amountHighlight && (
                        <div className="mt-1.5 font-mono text-base font-semibold text-[var(--oxford)] tabular-nums">
                          {item.amountHighlight}
                        </div>
                      )}

                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                        {item.description}
                      </p>

                      {item.footnote && (
                        <div className="mt-3.5 truncate text-xs text-[var(--ink-faint)]">
                          {item.footnote}
                        </div>
                      )}

                      <div className="mt-auto flex items-center gap-1.5 pt-5 text-sm font-semibold text-[var(--oxford)]">
                        <span>{item.cta}</span>
                        <ArrowRight
                          className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                          strokeWidth={1.65}
                          aria-hidden="true"
                        />
                      </div>
                    </BezelCard>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 4: Editorial Closing Dossier Band */}
      <section className="mx-auto max-w-[1280px] px-5 pt-6 pb-28 sm:px-8">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, ease: EASE_FLUID }}
        >
          <BezelCard innerClassName="surface-academic-aura p-6 sm:p-10 lg:p-12">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
              <div className="lg:col-span-7">
                <div className="font-mono text-xs font-medium text-[var(--oxford)] tabular-nums">
                  {[
                    counts.universities != null ? `${counts.universities} universities` : null,
                    counts.programs != null ? `${counts.programs} degree programmes` : null,
                    counts.research != null ? `${counts.research} open labs` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Global academic dossier · 16 regions"}
                </div>
                <h2 className="editorial-display mt-3 max-w-[22ch] text-3xl text-[var(--ink)] sm:text-4xl">
                  Ready to find your next research home?
                </h2>
                <p className="mt-3.5 max-w-[50ch] text-base leading-relaxed text-[var(--ink-soft)]">
                  Shortlist universities, prepare for faculty conversations, and manage every application and deadline in one scholarly dossier.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <PillLink
                    href={session.signedIn ? roleHome(session.role) : "#/register"}
                    variant="accent"
                  >
                    {session.signedIn ? "Open your workspace" : "Create free scholar account"}
                  </PillLink>
                  <PillLink href="#/explore" variant="ghost">
                    Explore the archive
                  </PillLink>
                </div>
              </div>

              <div className="lg:col-span-5">
                <figure className="overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
                  <div className="aspect-[16/10] w-full overflow-hidden">
                    <img
                      src={EDITORIAL_GALLERY.archive}
                      alt="University reading room and archival reference collection"
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <figcaption className="flex items-center justify-between gap-2 border-t border-[var(--rule)] bg-[var(--paper)]/90 px-4 py-2.5 font-mono text-[11px] text-[var(--ink-faint)]">
                    <span>InsightNest Archive</span>
                    <span>Universities · Papers · Grants</span>
                  </figcaption>
                </figure>
              </div>
            </div>
          </BezelCard>
        </motion.div>
      </section>
    </main>
  );
}
