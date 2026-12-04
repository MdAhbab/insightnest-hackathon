import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Coins,
  Compass,
  FileText,
  GraduationCap,
  MessagesSquare,
  Microscope,
  UserCheck,
} from "lucide-react";
import { BezelCard, PillLink } from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
  fallbackLabImageBySeed,
} from "../components/EditorialMedia";
import { useSession } from "../providers/SessionProvider";
import { useSavedItems } from "../hooks/useSavedItems";
import { learnerProfileGet, type LearnerProfileDto } from "../api/endpoints";
import { getGuestQuotaStatus, type GuestQuotaStatus } from "../static/accessPolicy";

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const LIVE_AI_TOOLS: {
  category: string;
  title: string;
  description: string;
  href: string;
  cta: string;
  variant: "primary" | "accent" | "ghost";
  Icon: typeof GraduationCap;
  image?: string;
  imageAlt?: string;
}[] = [
  {
    category: "Advisory",
    title: "Academic Counsellor",
    description:
      "Discuss your study goals and receive cited recommendations across live programmes and scholarships.",
    href: "#/counsellor",
    cta: "Open Counsellor",
    variant: "primary" as const,
    Icon: GraduationCap,
  },
  {
    category: "Advisory",
    title: "Research Matchmaker",
    description:
      "Review open research projects ranked against your academic profile with transparent fit notes.",
    href: "#/research/matchmaker",
    cta: "Open Matchmaker",
    variant: "primary" as const,
    Icon: Microscope,
  },
  {
    category: "Advisory",
    title: "Archive Librarian",
    description:
      "Ask focused research questions and inspect answers linked directly to downloadable library works.",
    href: "#/resources/librarian",
    cta: "Ask Librarian",
    variant: "primary" as const,
    Icon: BookOpen,
  },
  {
    category: "Advisory",
    title: "Deadline Sentinel",
    description:
      "Track closing programmes, scholarships, webinars, and manuscript milestones with 1-click .ics export.",
    href: "#/digest",
    cta: "View Deadlines",
    variant: "primary" as const,
    Icon: CalendarClock,
  },
  {
    category: "Studio",
    title: "Journal & Conference Studio",
    description:
      "Match your draft to indexed venues, compare waivers, generate a 7-stage roadmap, and polish cover letters.",
    href: "#/publishing",
    cta: "Open Publishing Studio",
    variant: "accent" as const,
    Icon: FileText,
    image: EDITORIAL_GALLERY.publishingDesk,
    imageAlt: "Scholarly manuscript proofs and reference volumes on an editorial desk",
  },
  {
    category: "Studio",
    title: "Faculty Interview Simulator",
    description:
      "Rehearse academic interviews grounded in a professor's published papers and receive structured readiness scores.",
    href: "#/faculty",
    cta: "Practice Interviews",
    variant: "accent" as const,
    Icon: UserCheck,
    image: EDITORIAL_GALLERY.supervision,
    imageAlt: "Faculty advisor reviewing research methodology during an academic viva",
  },
];

const COMPANION_HUBS = [
  {
    title: "Unified Research Explorer",
    detail: "Search universities, programmes, labs, faculty, scholarships, and grants in natural language.",
    href: "#/explore",
    Icon: Compass,
  },
  {
    title: "Research Funding Navigator",
    detail: "Inspect research campaigns with disclosure ratings, itemized budgets, and milestone tranches.",
    href: "#/funding",
    Icon: Coins,
  },
  {
    title: "Academic Blogs & Circles",
    detail: "Read field notes and discussion threads shared by researchers and faculty.",
    href: "#/blogs",
    Icon: MessagesSquare,
  },
];

export default function AIWorkspace() {
  const reduceMotion = useReducedMotion();
  const { session } = useSession();
  const { items: savedItems } = useSavedItems();
  const [learner, setLearner] = useState<LearnerProfileDto | null>(null);
  const [guestQuota, setGuestQuota] = useState<GuestQuotaStatus>(() => getGuestQuotaStatus());

  useEffect(() => {
    const sync = () => setGuestQuota(getGuestQuotaStatus());
    window.addEventListener("insightnest:guest-quota-change", sync);
    return () => window.removeEventListener("insightnest:guest-quota-change", sync);
  }, []);

  useEffect(() => {
    if (!session.signedIn || session.role !== "Learner") {
      setLearner(null);
      return;
    }
    learnerProfileGet()
      .then((res) => setLearner(res))
      .catch(() => setLearner(null));
  }, [session.signedIn, session.role]);

  return (
    <main className="relative z-[1] overflow-x-hidden pb-28 text-[var(--ink)]">
      {/* .surface-academic-aura Header + Documentary Research Plate + Learner Context Strip */}
      <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-10 sm:px-8">
        <BezelCard innerClassName="surface-academic-aura p-6 sm:p-10">
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
            <div className="min-w-0 lg:col-span-8">
              <h1 className="editorial-display max-w-[22ch] text-3xl text-[var(--ink)] sm:text-5xl">
                Thoughtful tools for every research milestone
              </h1>

              <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-[var(--ink-soft)]">
                Prepare for faculty interviews, match manuscripts to indexed venues, consult cited library sources, and export academic deadlines.
              </p>
            </div>

            <div className="lg:col-span-4">
              <div className="relative aspect-[21/9] overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/10]">
                <img
                  src={EDITORIAL_GALLERY.collaborativeLab}
                  alt="Scholars collaborating over cited research papers and laboratory notes"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = fallbackLabImageBySeed("research-tools");
                  }}
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
                >
                  <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                    Cited primary sources · Deterministic fallbacks
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Learner / Scholar Context Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--rule)] bg-[var(--paper)]/90 px-4 py-3 text-xs">
            {session.signedIn ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-[var(--ink-soft)]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} />
                    <span>Active Context: {session.name}</span>
                  </span>
                  <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--oxford)]">
                    {session.role}
                  </span>
                  {learner?.cgpa && (
                    <span className="font-mono text-[11px] tabular-nums">
                      CGPA {learner.cgpa}
                    </span>
                  )}
                  {learner?.ieltsScore && (
                    <span className="font-mono text-[11px] tabular-nums">
                      · English {learner.ieltsScore}
                    </span>
                  )}
                  <span className="font-mono text-[11px] tabular-nums">
                    · {savedItems.length} saved {savedItems.length === 1 ? "item" : "items"}
                  </span>
                </div>
                <a
                  href={session.role === "Learner" ? "#/dashboard?tab=profile" : "#/settings"}
                  className="font-semibold text-[var(--oxford)] hover:underline"
                >
                  Refine dossier context
                </a>
              </>
            ) : (
              <>
                <span className="text-[var(--ink-soft)]">
                  <strong className="font-semibold text-[var(--ink)]">
                    Guest Preview Active ({guestQuota.remaining}/{guestQuota.limit} free AI runs left today):
                  </strong>{" "}
                  Explore Counsellor, Librarian, and Venue Matcher right away; sign in for 5 monthly Free Scholar credits (or unlimited with Researcher Pro) and personalized profile matching.
                </span>
                <a
                  href="#/login?next=%2Fai"
                  className="shrink-0 font-semibold text-[var(--oxford)] hover:underline"
                >
                  Sign in to unlock full credits
                </a>
              </>
            )}
          </div>
        </BezelCard>
      </section>

      <section className="mx-auto max-w-[1280px] space-y-12 px-5 sm:px-8">
        {/* Spacious 2-column Double-Bezel grid for all 6 live AI tools */}
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: FLUID_EASE }}
          className="grid gap-6 md:grid-cols-2"
        >
          {LIVE_AI_TOOLS.map(({ category, title, description, href, cta, variant, Icon, image, imageAlt }) => (
            <BezelCard key={title} interactive innerClassName="group flex flex-col p-6 sm:p-7">
              {image && (
                <a
                  href={href}
                  className="relative mb-5 block aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                  aria-hidden="true"
                  tabIndex={-1}
                >
                  <img
                    src={image}
                    alt={imageAlt ?? title}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallbackCampusImageBySeed(title);
                    }}
                    className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                  />
                </a>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] text-[var(--oxford)]">
                  <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="font-mono text-xs font-medium text-[var(--ink-faint)]">
                  {category}
                </span>
              </div>

              <h2 className="serif mt-5 text-xl font-medium text-[var(--ink)] sm:text-2xl">
                {title}
              </h2>
              <p className="mt-2 max-w-[48ch] flex-1 text-sm leading-relaxed text-[var(--ink-soft)]">
                {description}
              </p>

              <div className="mt-6 pt-2">
                <PillLink href={href} variant={variant}>
                  {cta}
                </PillLink>
              </div>
            </BezelCard>
          ))}
        </motion.div>

        {/* Secondary asymmetric band: companion hubs + transparent verification note */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <BezelCard innerClassName="p-6 sm:p-8">
            <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
              Connected discovery &amp; community workspaces
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ink-soft)]">
              Continue from advisory guidance directly into ranked search, research grants, and peer field notes.
            </p>
            <ul className="mt-5 divide-y divide-[var(--rule)]">
              {COMPANION_HUBS.map(({ title, detail, href, Icon }) => (
                <li key={href}>
                  <a
                    href={href}
                    className="group flex items-center justify-between gap-4 py-4 transition-colors hover:text-[var(--oxford)]"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-deep)] text-[var(--oxford)]">
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)]">
                          {title}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--ink-soft)]">{detail}</p>
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[var(--ink-faint)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-1 group-hover:text-[var(--oxford)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </BezelCard>

          <BezelCard innerClassName="flex flex-col p-6 sm:p-8">
            <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
              Source-grounded verification
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
              Every recommendation links back to live programme records, curated venue specifications, faculty publications, or downloadable library works so you can inspect primary sources directly.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
              Always confirm official departmental eligibility rules, formatting templates, and final submission deadlines before filing an application or manuscript.
            </p>
            <div className="mt-auto pt-6">
              <PillLink href="#/resources" variant="ghost">
                Browse source library
              </PillLink>
            </div>
          </BezelCard>
        </div>
      </section>
    </main>
  );
}
