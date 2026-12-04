import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  GraduationCap,
  LayoutGrid,
  Microscope,
} from "lucide-react";
import { useRouter } from "../router";
import { BezelCard, PillButton } from "./DesignPrimitives";
import { ScrollableTabRow } from "./AcademicPrimitives";

export const academicTools = [
  {
    title: "Academic Counsellor",
    description: "Discuss study goals and explore cited programme and scholarship options.",
    href: "#/counsellor",
    icon: GraduationCap,
  },
  {
    title: "Research Matchmaker",
    description: "Review open research projects ranked against your academic profile.",
    href: "#/research/matchmaker",
    icon: Microscope,
  },
  {
    title: "Archive Librarian",
    description: "Ask research questions and read answers grounded in library sources.",
    href: "#/resources/librarian",
    icon: BookOpen,
  },
  {
    title: "Deadline Sentinel",
    description: "Keep saved opportunities, webinars, and submission deadlines in view.",
    href: "#/digest",
    icon: CalendarClock,
  },
];

export function AcademicToolNav() {
  const { path } = useRouter();
  const hubActive = path === "/ai";

  return (
    <div className="col-span-full mb-6 min-w-0">
      <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5">
        <ScrollableTabRow ariaLabel="Academic advisory tools">
          <a
            href="#/ai"
            aria-current={hubActive ? "page" : undefined}
            data-active={hubActive ? "true" : undefined}
            className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-all duration-300 ease-[var(--ease-fluid)] ${
              hubActive
                ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                : "text-[var(--ink-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            <span>AI Hub</span>
          </a>
          {academicTools.map(({ title, href, icon: Icon }) => {
            const active = href === `#${path}`;
            return (
              <a
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                data-active={active ? "true" : undefined}
                className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-all duration-300 ease-[var(--ease-fluid)] ${
                  active
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${active ? "text-[var(--oxford)]" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{title}</span>
              </a>
            );
          })}
        </ScrollableTabRow>
      </div>
      <p className="mt-3 !text-xs text-[var(--ink-faint)]">
        Guidance is grounded in live platform records. Always confirm official eligibility and deadlines before applying.
      </p>
    </div>
  );
}

export function AcademicTools() {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {academicTools.map(({ title, description, href, icon: Icon }) => (
        <a key={title} href={href} className="group block min-w-0">
          <BezelCard interactive innerClassName="flex flex-col p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] text-[var(--oxford)]">
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--ink-soft)] transition-all duration-300 ease-[var(--ease-fluid)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:bg-[var(--oxford)] group-hover:text-[var(--primary-foreground)]"
                aria-hidden="true"
              >
                <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </span>
            </div>
            <h3 className="mt-4 !text-lg font-semibold text-[var(--ink)]">{title}</h3>
            <p className="mt-2 !text-sm text-[var(--ink-soft)]">{description}</p>
          </BezelCard>
        </a>
      ))}
    </div>
  );
}

export type InsightDatum = { label: string; value: number; color?: string };

/** A zero-based chart. Missing data is not silently represented as zero. */
export function InsightChart({
  title,
  description,
  data,
  loading = false,
  error = "",
  onRetry,
}: {
  title: string;
  description: string;
  data: InsightDatum[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const max = Math.max(1, ...data.map((item) => item.value));
  const defaultPalette = [
    "var(--oxford)",
    "var(--moss)",
    "color-mix(in srgb, var(--oxford) 62%, var(--ink))",
    "var(--ink-soft)",
  ];

  return (
    <BezelCard innerClassName="p-6 sm:p-7">
      <section className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="!text-xl font-semibold text-[var(--ink)]">{title}</h3>
            <p className="mt-1.5 !text-sm text-[var(--ink-soft)]">{description}</p>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--oxford)]">
            Live records
          </span>
        </div>

        {loading ? (
          <div className="mt-6 space-y-4" role="status" aria-label={`Loading ${title}`}>
            {[80, 55, 70].map((width, i) => (
              <div key={i} className="space-y-2 motion-safe:animate-pulse">
                <div className="h-3.5 w-32 rounded-full bg-[var(--paper-deep)]" />
                <div className="h-2.5 rounded-full bg-[var(--paper-deep)]" style={{ width: `${width}%` }} />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-6 rounded-2xl bg-[var(--paper-deep)]/70 p-5" role="status">
            <p className="!text-sm text-[var(--ink-soft)]">
              Data is currently unavailable. No estimates are shown.
            </p>
            {onRetry && (
              <div className="mt-4">
                <PillButton variant="ghost" onClick={onRetry}>
                  Retry loading data
                </PillButton>
              </div>
            )}
          </div>
        ) : total === 0 ? (
          <div className="mt-6 rounded-2xl bg-[var(--paper-deep)]/60 p-5 text-sm text-[var(--ink-soft)]">
            No records to chart yet. Your activity will appear here as you get started.
          </div>
        ) : (
          <div
            className="mt-6 space-y-4"
            role="img"
            aria-label={`${title}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}.`}
          >
            {data.map((item, index) => (
              <div key={item.label}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium text-[var(--ink)]">{item.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                    {item.value.toLocaleString()}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper-deep)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500 ease-[var(--ease-fluid)]"
                    style={{
                      width: `${(item.value / max) * 100}%`,
                      background: item.color ?? defaultPalette[index % defaultPalette.length],
                    }}
                  />
                </div>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-2 border-t border-[var(--rule)] pt-3 font-mono text-xs text-[var(--ink-faint)] tabular-nums">
              <span>Scale starts at 0</span>
              <span>Largest category: {max.toLocaleString()}</span>
            </div>
          </div>
        )}
      </section>
    </BezelCard>
  );
}
