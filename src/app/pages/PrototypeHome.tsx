import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  FileText,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  Library,
  MessageSquare,
  Microscope,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { demoPeople, prototypeSnapshot } from "../api/prototype";
import { roleHome, useSession } from "../providers/SessionProvider";
import { useSavedItems } from "../hooks/useSavedItems";
import { ResearchAvatar, ResearchVisual } from "../components/ResearchVisual";
import { BezelCard, PillLink } from "../components/DesignPrimitives";
import { ScrollableTabRow, formatAcademicGreeting } from "../components/AcademicPrimitives";
import { fmtDate } from "../api/format";

const groups = [
  {
    label: "Shared Workspace",
    items: [
      ["Overview", "#/workspace", LayoutDashboard],
      ["Research discovery", "#/research", Microscope],
      ["AI workspace", "#/ai", Sparkles],
    ],
  },
  {
    label: "Explore",
    items: [
      ["Universities", "#/universities", GraduationCap],
      ["Scholarships", "#/scholarships", FlaskConical],
      ["Resource library", "#/resources", Library],
      ["Community", "#/forums", Users],
      ["Webinars", "#/webinars", CalendarDays],
    ],
  },
  {
    label: "My Activity",
    items: [
      ["Saved items", "#/dashboard?tab=saved", Bookmark],
      ["Applications", "#/dashboard?tab=applications", FileText],
      ["Messages", "#/messages", MessageSquare],
    ],
  },
] as const;

export default function PrototypeHome() {
  const { session } = useSession();
  const { isSaved, toggle } = useSavedItems();
  const [, rerender] = useState(0);
  const [topic, setTopic] = useState("For you");
  const [query, setQuery] = useState("");
  const [days, setDays] = useState(7);
  const [following, setFollowing] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("insightnest.prototype.following") ?? "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const update = () => rerender((v) => v + 1);
    window.addEventListener("insightnest:prototype-change", update);
    return () => window.removeEventListener("insightnest:prototype-change", update);
  }, []);

  const db = prototypeSnapshot();
  const open = db.projects.filter((p) => p.status === "OPEN");
  const map: Record<string, string> = {
    "AI & data": "Artificial intelligence",
    Climate: "Climate science",
    Health: "Public health",
  };
  const projects = open
    .filter((p) => topic === "For you" || p.field === map[topic])
    .filter((p) => `${p.title} ${p.tags}`.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 4);
  const applications = [...db.programApps, ...db.scholarshipApps];
  const deadlines = db.scholarships
    .filter((s) => new Date(s.deadline).getTime() > Date.now())
    .sort((a, b) => +new Date(a.deadline) - +new Date(b.deadline))
    .slice(0, 3);
  const activity = [...db.saved, ...applications, ...db.requests];
  const chart = Array.from({ length: 7 }, (_, i) => {
    const end = Date.now() - (6 - i) * (days / 7) * 86400000;
    const start = end - (days / 7) * 86400000;
    return {
      label: new Date(end).toLocaleDateString(
        "en",
        days === 7 ? { weekday: "short" } : { day: "numeric", month: "short" }
      ),
      value: activity.filter((a) => +new Date(a.createdAt) > start && +new Date(a.createdAt) <= end)
        .length,
    };
  });

  const follow = (id: number) => {
    const next = following.includes(id) ? following.filter((v) => v !== id) : [...following, id];
    setFollowing(next);
    try {
      localStorage.setItem("insightnest.prototype.following", JSON.stringify(next));
    } catch {}
  };

  const stats = [
    ["Open projects", open.length, "Across 3 research fields", Microscope, "#/research"],
    ["Saved items", db.saved.length, "Your local shortlist", Bookmark, "#/dashboard?tab=saved"],
    [
      "Active applications",
      applications.filter((a) => ["PENDING", "NEEDS_INFO"].includes(a.status)).length,
      `${applications.filter((a) => a.status === "APPROVED").length} approved`,
      FileText,
      "#/dashboard?tab=applications",
    ],
    ["Research connections", following.length, "Researchers you follow", Users, "#network"],
  ] as const;

  return (
    <main className="relative z-[1] mx-auto max-w-[1280px] px-5 pt-28 pb-20 sm:px-8">
      <div className="grid items-start gap-7 lg:grid-cols-[210px_minmax(0,1fr)]">
        <aside className="hidden space-y-5 lg:sticky lg:top-28 lg:block">
          <BezelCard innerClassName="p-3.5 space-y-5">
            {groups.map((group) => (
              <nav key={group.label} aria-label={group.label}>
                <div className="mb-2 px-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                  {group.label}
                </div>
                <div className="space-y-1">
                  {group.items.map(([label, href, Icon]) => (
                    <a
                      key={label}
                      href={href}
                      className={`flex min-h-9 items-center gap-2.5 rounded-xl px-2.5 text-xs font-medium transition-colors ${
                        label === "Overview"
                          ? "bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper))] font-semibold text-[var(--oxford)]"
                          : "text-[var(--ink-soft)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                      {label === "Saved items" && (
                        <span className="ml-auto font-mono text-[11px] tabular-nums">
                          {db.saved.length}
                        </span>
                      )}
                    </a>
                  ))}
                </div>
              </nav>
            ))}
          </BezelCard>

          <BezelCard innerClassName="p-4">
            <div className="flex items-center gap-2.5">
              <ResearchAvatar name={session.name} small />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[var(--ink)]">{session.name}</div>
                <div className="font-mono text-[10.5px] text-[var(--ink-faint)]">
                  {session.role} account
                </div>
              </div>
            </div>
            <div className="mt-3.5">
              <PillLink href={roleHome(session.role)} variant="primary" className="w-full justify-between !text-xs">
                My portal
              </PillLink>
            </div>
          </BezelCard>
        </aside>

        <div className="min-w-0 space-y-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
                Shared Workspace
              </span>
              <h1 className="editorial-display mt-1 text-3xl text-[var(--ink)] sm:text-4xl">
                Welcome back, {formatAcademicGreeting(session.name)}
              </h1>
              <p className="mt-1 text-sm text-[var(--ink-soft)]">
                Research projects, collaborators, and deadlines in one scholarly view.
              </p>
            </div>
            <a
              href="#/dashboard?tab=notifications"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 text-xs font-medium text-[var(--ink)]"
            >
              <Bell className="h-3.5 w-3.5 text-[var(--oxford)]" />
              <span className="hidden sm:inline">
                {new Date().toLocaleDateString("en", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[11px] tabular-nums">
                {db.notifications.filter((n) => !n.readAt).length}
              </span>
            </a>
          </header>

          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {stats.map(([label, value, detail, Icon, href]) => (
              <a
                key={label}
                href={href}
                onClick={
                  href === "#network"
                    ? (e) => {
                        e.preventDefault();
                        document.getElementById("network")?.scrollIntoView({ behavior: "smooth" });
                      }
                    : undefined
                }
                className="block h-full"
              >
                <BezelCard interactive className="h-full" innerClassName="p-4 sm:p-5">
                  <div className="flex justify-between">
                    <Icon className="h-4 w-4 text-[var(--oxford)]" />
                    <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold tracking-tight text-[var(--ink)] tabular-nums sm:text-3xl">
                    {value}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[var(--ink)]">{label}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">{detail}</div>
                </BezelCard>
              </a>
            ))}
          </div>

          <BezelCard innerClassName="surface-academic-aura flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
            <div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Research Matchmaker</span>
              </div>
              <h2 className="serif mt-1.5 text-xl font-medium text-[var(--ink)] sm:text-2xl">
                Find where your expertise fits
              </h2>
              <p className="mt-1 text-xs text-[var(--ink-soft)] sm:text-sm">
                {open.length} projects currently open for academic collaboration.
              </p>
            </div>
            <PillLink href="#/research/matchmaker" variant="accent">
              View matches
            </PillLink>
          </BezelCard>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-6">
              <section>
                <SectionTitle title="Recommended research" href="#/research" action="All projects" />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
                    <ScrollableTabRow ariaLabel="Filter prototype research">
                      {["For you", "AI & data", "Climate", "Health"].map((item) => (
                        <button
                          key={item}
                          type="button"
                          role="tab"
                          aria-selected={topic === item}
                          onClick={() => setTopic(item)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                            topic === item
                              ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                              : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          }`}
                        >
                          {item}
                        </button>
                      ))}
                    </ScrollableTabRow>
                  </div>

                  <label className="flex items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5">
                    <Search className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter projects..."
                      className="w-32 bg-transparent text-xs text-[var(--ink)] outline-none"
                    />
                  </label>
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {projects.map((r) => (
                    <BezelCard key={r.id} interactive innerClassName="overflow-hidden p-0">
                      <a href={`#/research/${r.id}`}>
                        <ResearchVisual variant={r.id - 1} />
                      </a>
                      <div className="p-5">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-[var(--oxford)]">{r.field}</span>
                          <span className="inline-flex items-center gap-1.5 text-[var(--ink-soft)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--moss)]" />
                            Open
                          </span>
                        </div>
                        <h3 className="serif mt-2 text-lg font-medium leading-snug text-[var(--ink)]">
                          <a href={`#/research/${r.id}`} className="hover:text-[var(--oxford)]">
                            {r.title}
                          </a>
                        </h3>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {r.tags
                            .split(",")
                            .slice(0, 2)
                            .map((t: string) => (
                              <span
                                key={t}
                                className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] text-[var(--ink-soft)]"
                              >
                                {t.trim()}
                              </span>
                            ))}
                        </div>
                        <div className="mt-4 flex items-center gap-2.5 border-t border-[var(--rule)] pt-3.5">
                          <ResearchAvatar name={r.createdBy.fullName} small />
                          <div className="min-w-0 flex-1">
                            <a
                              href={`#/profile/${r.createdBy.id}`}
                              className="block truncate text-xs font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                            >
                              {r.createdBy.fullName}
                            </a>
                            <div className="truncate text-[11px] text-[var(--ink-faint)]">
                              {r.institution}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggle("RESEARCH_PROJECT", r.id)}
                            aria-label={`${
                              isSaved("RESEARCH_PROJECT", r.id) ? "Unsave" : "Save"
                            } ${r.title}`}
                            aria-pressed={isSaved("RESEARCH_PROJECT", r.id)}
                            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--rule)] text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                          >
                            <Bookmark
                              className={`h-4 w-4 ${
                                isSaved("RESEARCH_PROJECT", r.id)
                                  ? "fill-current text-[var(--oxford)]"
                                  : ""
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </BezelCard>
                  ))}
                </div>
              </section>

              <section id="network" className="scroll-mt-28">
                <SectionTitle title="Researchers to follow" href="#/research" action="Discover" />
                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  {demoPeople.slice(1, 4).map((p) => (
                    <BezelCard key={p.id} innerClassName="p-4 flex flex-col">
                      <ResearchAvatar name={p.fullName} />
                      <h3 className="mt-3 text-sm font-semibold text-[var(--ink)]">
                        <a href={`#/profile/${p.id}`} className="hover:text-[var(--oxford)]">
                          {p.fullName}
                        </a>
                      </h3>
                      <div className="mt-0.5 text-xs text-[var(--ink-faint)]">{p.institution}</div>
                      <div className="mt-2 text-xs font-medium text-[var(--oxford)]">{p.field}</div>
                      <button
                        type="button"
                        onClick={() => follow(p.id)}
                        aria-pressed={following.includes(p.id)}
                        className="mt-auto flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] pt-0 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] mt-4"
                      >
                        {following.includes(p.id) ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--moss)]" />
                            <span>Following</span>
                          </>
                        ) : (
                          <span>+ Follow</span>
                        )}
                      </button>
                    </BezelCard>
                  ))}
                </div>
              </section>

              <BezelCard innerClassName="p-5">
                <SectionTitle title="Latest resources" href="#/resources" action="Browse" />
                <div className="mt-2 divide-y divide-[var(--rule)]">
                  {db.resources.slice(0, 3).map((r) => (
                    <a
                      key={r.id}
                      href={`#/resources/${r.id}`}
                      className="flex items-center gap-3 py-3.5 transition-colors hover:text-[var(--oxford)]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-deep)]">
                        <FileText className="h-4 w-4 text-[var(--oxford)]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{r.title}</div>
                        <div className="mt-0.5 text-xs text-[var(--ink-soft)]">
                          PDF · {r.pages} pages · {r.author}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" />
                    </a>
                  ))}
                </div>
              </BezelCard>
            </div>

            <aside className="space-y-5">
              <BezelCard innerClassName="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[var(--ink)]">Your activity</h2>
                  <select
                    value={days}
                    onChange={(e) => setDays(+e.target.value)}
                    className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-xs"
                  >
                    <option value={7}>7 days</option>
                    <option value={30}>30 days</option>
                  </select>
                </div>
                <div className="mt-3 font-mono text-2xl font-bold text-[var(--ink)] tabular-nums">
                  {chart.reduce((s, d) => s + d.value, 0)}{" "}
                  <span className="font-sans text-xs font-normal text-[var(--ink-soft)]">actions</span>
                </div>
                <Activity data={chart} />
                <div className="mt-2 text-xs text-[var(--ink-faint)]">
                  Saves, applications &amp; collaboration requests
                </div>
              </BezelCard>

              <BezelCard innerClassName="p-5">
                <SectionTitle title="Upcoming deadlines" href="#/digest" action="All" />
                <div className="mt-2 divide-y divide-[var(--rule)]">
                  {deadlines.map((s) => (
                    <a
                      key={s.id}
                      href={`#/scholarships/${s.id}`}
                      className="flex items-center gap-3 py-3 transition-colors hover:text-[var(--oxford)]"
                    >
                      <div className="w-11 shrink-0 rounded-xl border border-[var(--rule)] bg-[var(--paper)] py-1 text-center">
                        <div className="text-[10px] text-[var(--ink-faint)]">
                          {new Date(s.deadline).toLocaleDateString("en", { month: "short" })}
                        </div>
                        <div className="font-mono text-base font-bold tabular-nums">
                          {new Date(s.deadline).getDate()}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[var(--ink)]">
                          {s.title}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                          {Math.ceil((+new Date(s.deadline) - Date.now()) / 86400000)}d · Scholarship
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </BezelCard>

              <BezelCard innerClassName="p-5">
                <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                  Upcoming Webinar
                </div>
                <h2 className="serif mt-2 text-lg font-medium text-[var(--ink)]">
                  {db.webinars[0].title}
                </h2>
                <div className="mt-2 font-mono text-xs text-[var(--ink-soft)] tabular-nums">
                  {fmtDate(db.webinars[0].scheduledAt)} · 60 min
                </div>
                <div className="mt-4">
                  <PillLink href="#/webinars/1" variant="ghost" className="!text-xs">
                    View event
                  </PillLink>
                </div>
              </BezelCard>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}

function SectionTitle({ title, href, action }: { title: string; href: string; action: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="serif text-xl font-medium text-[var(--ink)]">{title}</h2>
      <a
        href={href}
        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
      >
        <span>{action}</span>
        <ChevronRight className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

function Activity({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(2, ...data.map((d) => d.value));
  const points = data.map((d, i) => `${24 + i * 36},${104 - (d.value / max) * 78}`).join(" ");
  return (
    <div className="mt-4">
      <svg
        viewBox="0 0 255 130"
        className="w-full"
        role="img"
        aria-label={data.map((d) => `${d.label}: ${d.value}`).join(", ")}
      >
        {[0, 1, 2].map((n) => (
          <line
            key={n}
            x1="22"
            y1={104 - n * 39}
            x2="245"
            y2={104 - n * 39}
            stroke="var(--rule)"
            strokeDasharray="3 4"
          />
        ))}
        <polygon points={`24,104 ${points} 240,104`} fill="var(--oxford)" fillOpacity=".12" />
        <polyline points={points} fill="none" stroke="var(--oxford)" strokeWidth="2.2" />
        {data.map((d, i) => (
          <circle
            key={i}
            cx={24 + i * 36}
            cy={104 - (d.value / max) * 78}
            r="3"
            fill="var(--paper-raised)"
            stroke="var(--oxford)"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="flex justify-between font-mono text-[10px] text-[var(--ink-faint)]">
        {data.map((d, i) => (
          <span key={i}>{i % 2 ? "" : d.label}</span>
        ))}
      </div>
    </div>
  );
}
