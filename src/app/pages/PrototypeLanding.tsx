import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  GraduationCap,
  Microscope,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { demoPeople, prototypeSnapshot } from "../api/prototype";
import { ResearchAvatar, ResearchVisual } from "../components/ResearchVisual";
import { BezelCard, PillButton, PillLink } from "../components/DesignPrimitives";
import { useSession } from "../providers/SessionProvider";

const domains = ["All fields", "Artificial intelligence", "Climate science", "Public health"];

const roles = [
  {
    title: "Learner",
    label: "Discover & Apply",
    copy: "Find programmes, fellowships, open labs, and supervisors. Track every application.",
    Icon: GraduationCap,
  },
  {
    title: "Faculty & Researcher",
    label: "Lead & Supervise",
    copy: "Publish open research, set prerequisite readings, and review candidate dossiers.",
    Icon: Microscope,
  },
  {
    title: "University Representative",
    label: "Manage & Admit",
    copy: "Maintain institutional programmes, scholarships, webinars, and applicant reviews.",
    Icon: Building2,
  },
  {
    title: "Administrator",
    label: "Govern & Verify",
    copy: "Oversee catalogue records, venues, grant campaigns, and platform integrity.",
    Icon: ShieldCheck,
  },
] as const;

export default function PrototypeLanding() {
  const { session } = useSession();
  const db = prototypeSnapshot();
  const workspaceHref = session.signedIn ? "#/workspace" : "#/login?next=%2Fworkspace";
  const workspaceLabel = session.signedIn ? "Open shared workspace" : "Choose your workspace";
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("All fields");
  const reduceMotion = useReducedMotion();

  const search = (event: React.FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (domain !== "All fields") params.set("field", domain);
    window.location.hash = `#/research${params.size ? `?${params}` : ""}`;
  };

  return (
    <main className="relative z-[1] overflow-x-hidden pb-24 text-[var(--ink)]">
      {/* Hero */}
      <section className="mx-auto max-w-[1280px] px-5 pt-28 pb-14 sm:px-8">
        <BezelCard innerClassName="surface-academic-aura p-7 sm:p-12">
          <div className="max-w-3xl">
            <h1 className="editorial-display max-w-[16ch] text-4xl text-[var(--ink)] sm:text-6xl">
              Build better research, <em className="font-normal italic text-[var(--oxford)]">together</em>
            </h1>

            <p className="mt-4 max-w-[54ch] text-base leading-relaxed text-[var(--ink-soft)]">
              Discover active projects, connect with supervisors, and move academic collaboration forward in one calm scholarly workspace.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <PillLink href={workspaceHref} variant="accent">
                {workspaceLabel}
              </PillLink>
              <PillLink href="#/research" variant="ghost">
                Browse open research
              </PillLink>
            </div>

            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink-soft)]">
              {["Research discovery", "Supervisor reading gates", "Transparent grant milestones"].map(
                (item) => (
                  <span key={item} className="inline-flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-[var(--moss)]" />
                    <span>{item}</span>
                  </span>
                )
              )}
            </div>
          </div>

          <form
            onSubmit={search}
            className="mt-9 grid gap-3 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-raised)] p-2.5 md:grid-cols-[minmax(0,1fr)_220px_auto]"
          >
            <label className="flex min-w-0 items-center gap-2.5 rounded-xl bg-[var(--paper)] px-3.5 py-2">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" />
              <span className="sr-only">Search research</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search projects, methods, or topics..."
                className="min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] outline-none sm:text-sm"
              />
            </label>
            <label className="rounded-xl bg-[var(--paper)] px-3 py-2">
              <span className="sr-only">Research field</span>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="h-full w-full bg-transparent text-sm text-[var(--ink)] outline-none"
              >
                {domains.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <PillButton type="submit" variant="primary" withIcon={false}>
              Discover research
            </PillButton>
          </form>
        </BezelCard>
      </section>

      {/* Metrics */}
      <section className="mx-auto max-w-[1280px] px-5 pb-14 sm:px-8">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            [
              db.projects.filter((p) => p.status === "OPEN").length,
              "Open projects",
              "Ready for collaboration",
            ],
            [
              demoPeople.filter((p) => p.roles.includes("FACULTY")).length,
              "Research leaders",
              "Across three disciplines",
            ],
            [db.resources.length, "Library works", "Curated demo archive"],
            [db.scholarships.length, "Funding awards", "Seeded fellowships"],
          ].map(([value, label, detail]) => (
            <BezelCard key={String(label)} innerClassName="p-5 sm:p-6">
              <div className="font-mono text-3xl font-bold tracking-tight text-[var(--ink)] tabular-nums">
                {value}
              </div>
              <div className="mt-1.5 text-sm font-semibold text-[var(--ink)]">{label}</div>
              <div className="mt-0.5 text-xs text-[var(--ink-soft)]">{detail}</div>
            </BezelCard>
          ))}
        </div>
      </section>

      {/* Role Cards */}
      <section className="mx-auto max-w-[1280px] px-5 py-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
              Built for Every Stakeholder
            </span>
            <h2 className="editorial-display mt-2 text-3xl text-[var(--ink)] sm:text-4xl">
              One network, tailored academic portals
            </h2>
          </div>
          <a
            href={session.signedIn ? "#/workspace" : "#/login"}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--oxford)] hover:underline"
          >
            <span>Explore your access</span>
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {roles.map(({ title, label, copy, Icon }, index) => (
            <motion.div
              key={title}
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.45, delay: reduceMotion ? 0 : index * 0.06 }}
            >
              <BezelCard interactive className="h-full" innerClassName="flex h-full flex-col p-6">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] text-[var(--oxford)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-[var(--ink-faint)] tabular-nums">
                    0{index + 1}
                  </span>
                </div>
                <div className="mt-5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                  {label}
                </div>
                <h3 className="serif mt-1.5 text-xl font-medium text-[var(--ink)]">{title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-[var(--ink-soft)]">{copy}</p>
                <a
                  href="#/login"
                  className="mt-5 flex items-center justify-between border-t border-[var(--rule)] pt-3.5 text-xs font-semibold text-[var(--oxford)]"
                >
                  <span>Open role portal</span>
                  <ArrowUpRight className="h-4 w-4" />
                </a>
              </BezelCard>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Featured Open Projects */}
      <section className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
              Open Laboratories
            </span>
            <h2 className="editorial-display mt-2 text-3xl text-[var(--ink)] sm:text-4xl">
              Research matching your expertise
            </h2>
          </div>
          <PillLink href="#/research" variant="ghost">
            View all projects
          </PillLink>
        </div>

        <div className="mt-7 grid gap-5 md:grid-cols-3">
          {db.projects
            .filter((p) => p.status === "OPEN")
            .slice(0, 3)
            .map((project) => (
              <BezelCard key={project.id} interactive innerClassName="flex h-full flex-col overflow-hidden p-0">
                <a href={`#/research/${project.id}`}>
                  <ResearchVisual variant={project.id - 1} />
                </a>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-[var(--oxford)]">{project.field}</span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--ink-soft)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--moss)]" />
                      <span>Open</span>
                    </span>
                  </div>
                  <h3 className="serif mt-2.5 text-xl font-medium leading-snug text-[var(--ink)]">
                    <a href={`#/research/${project.id}`} className="hover:text-[var(--oxford)]">
                      {project.title}
                    </a>
                  </h3>
                  <div className="mt-4 flex items-center gap-2.5">
                    <ResearchAvatar name={project.createdBy.fullName} small />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--ink)]">
                        {project.createdBy.fullName}
                      </div>
                      <div className="truncate text-[11px] text-[var(--ink-faint)]">
                        {project.institution}
                      </div>
                    </div>
                  </div>
                  <a
                    href={`#/research/${project.id}`}
                    className="mt-auto flex items-center justify-between border-t border-[var(--rule)] pt-3.5 text-xs font-semibold text-[var(--oxford)] mt-5"
                  >
                    <span>View project</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </BezelCard>
            ))}
        </div>
      </section>

      {/* Workflow Steps */}
      <section className="mx-auto max-w-[1280px] px-5 py-10 sm:px-8">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            ["01", "Discover", "Search active projects by topic, method, and field.", Search],
            ["02", "Evaluate", "Review requirements, supervisors, and library works.", BookOpen],
            ["03", "Connect", "Request collaboration and message the research team.", Users],
            ["04", "Progress", "Track applications, deadlines, and your scholar network.", Sparkles],
          ].map(([number, title, copy, Icon]) => (
            <BezelCard key={String(number)} innerClassName="p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
                  {number as string}
                </span>
                <Icon className="h-4 w-4 text-[var(--oxford)]" />
              </div>
              <h3 className="serif mt-5 text-xl font-medium text-[var(--ink)]">{title as string}</h3>
              <p className="mt-2 text-sm text-[var(--ink-soft)]">{copy as string}</p>
            </BezelCard>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="mx-auto max-w-[1280px] px-5 pt-6 sm:px-8">
        <BezelCard innerClassName="surface-academic-aura px-6 py-12 text-center sm:px-12">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
            Academic Collaboration Workspace
          </span>
          <h2 className="editorial-display mx-auto mt-3 max-w-[20ch] text-3xl text-[var(--ink)] sm:text-4xl">
            A calm workspace for serious scholarly inquiry
          </h2>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <PillLink href={workspaceHref} variant="accent">
              {workspaceLabel}
            </PillLink>
            <PillLink href="#/research" variant="ghost">
              Browse open research
            </PillLink>
          </div>
        </BezelCard>
      </section>
    </main>
  );
}
