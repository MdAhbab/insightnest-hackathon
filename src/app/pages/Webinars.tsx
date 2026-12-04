import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Clock,
  PlayCircle,
  User,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { ApiError } from "../api/client";
import { fmtDateTimeRange } from "../api/format";
import {
  webinarRegistrationsMe,
  webinarsList,
  type WebinarDto,
} from "../api/endpoints";
import {
  downloadIcsFile,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
} from "../components/EditorialMedia";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";

function safeScheduleRange(iso?: string | null, durationMinutes?: number | null): string {
  if (!iso || !iso.trim()) return "Schedule TBA";
  return fmtDateTimeRange(iso, durationMinutes);
}

function isUpcomingWebinar(w: WebinarDto): boolean {
  if (w.status === "UPCOMING") return true;
  if (w.status === "PAST" || w.status === "COMPLETED") return false;
  if (w.scheduledAt) {
    const d = new Date(w.scheduledAt);
    return !Number.isNaN(d.getTime()) && d > new Date();
  }
  return false;
}

function Skeleton() {
  return (
    <section className="mx-auto max-w-[1280px] px-5 pb-24 sm:px-8">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <BezelCard key={i} innerClassName="p-6">
            <div className="h-4 w-28 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
            <div className="mt-4 h-6 w-3/4 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
            <div className="mt-3 h-4 w-2/3 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
          </BezelCard>
        ))}
      </div>
    </section>
  );
}

export default function Webinars() {
  const { session } = useSession();
  const toast = useToast();
  const { isSaved, toggle: toggleSaved } = useSavedItems();

  const [items, setItems] = useState<WebinarDto[]>([]);
  const [registeredIds, setRegisteredIds] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<"all" | "upcoming" | "past">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await webinarsList({ page: 0, size: 100 });
      setItems(data.content);

      if (session.signedIn && session.role === "Learner") {
        try {
          const regs = await webinarRegistrationsMe();
          const activeSet = new Set<number>();
          for (const r of regs) {
            if (r.status === "REGISTERED" && r.webinar?.id != null) {
              activeSet.add(r.webinar.id);
            }
          }
          setRegisteredIds(activeSet);
        } catch {
          // Non-fatal if registrations endpoint is unavailable
        }
      } else {
        setRegisteredIds(new Set());
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load webinars.");
    } finally {
      setLoading(false);
    }
  }, [session.signedIn, session.role]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDownloadIcs = (wb: WebinarDto) => {
    if (!wb.scheduledAt) {
      toast("Calendar date is not yet finalized for this session.", "info");
      return;
    }
    const hostLabel = [wb.host?.fullName, wb.speakerAffiliation].filter(Boolean).join(", ");
    downloadIcsFile(`insightnest-webinar-${wb.id}.ics`, [
      {
        uid: `insightnest-webinar-${wb.id}@insightnest.org`,
        title: wb.title,
        startIso: wb.scheduledAt,
        durationMinutes: wb.durationMinutes ?? 60,
        description: [
          hostLabel ? `Host: ${hostLabel}` : null,
          wb.description ?? null,
          wb.meetingLink ? `Meeting link: ${wb.meetingLink}` : null,
        ]
          .filter(Boolean)
          .join("\n\n"),
        location: wb.meetingLink || "InsightNest Online Seminar Room",
      },
    ]);
    toast("Downloaded .ics calendar invite", "ok");
  };

  const handleToggleBookmark = async (wb: WebinarDto) => {
    const wasSaved = isSaved("WEBINAR", wb.id);
    await toggleSaved("WEBINAR", wb.id, {
      title: wb.title,
      subtitle: wb.speakerAffiliation ?? wb.host?.fullName ?? "Academic Webinar",
      deadline: wb.scheduledAt ?? undefined,
      route: `#/webinars/${wb.id}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed from Sentinel digest" : "Saved webinar to Sentinel digest",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const upcoming = items.filter(isUpcomingWebinar);
  const past = items.filter((w) => !isUpcomingWebinar(w));
  const visible =
    filter === "upcoming" ? upcoming : filter === "past" ? past : [...upcoming, ...past];

  return (
    <main>
      <PageIntro
        index="Events"
        kicker="Webinars & Office Hours"
        title="Live colloquia, briefings, and recorded sessions"
        lede="Join admissions officers, scholarship trustees, and faculty supervisors for live Q&A briefings with explicit UTC timezones and one-click calendar invites."
        meta={loading ? "Loading..." : `${items.length} sessions`}
      />

      {loading && <Skeleton />}

      {!loading && error && (
        <section className="mx-auto max-w-[1280px] px-5 pb-24 sm:px-8">
          <CleanEmptyState
            title="Could not load webinars"
            description={error}
            action={
              <PillButton variant="ghost" withIcon={false} onClick={load}>
                Retry
              </PillButton>
            }
          />
        </section>
      )}

      {!loading && !error && (
        <section className="mx-auto max-w-[1280px] px-5 pb-24 sm:px-8 space-y-8">
          {/* Documentary Colloquium Banner */}
          <BezelCard innerClassName="surface-academic-aura p-5 sm:p-6">
            <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
              <div className="min-w-0 space-y-2 lg:col-span-8">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                  <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Academic Colloquia &amp; Admissions Briefings</span>
                </div>
                <h2 className="serif text-lg font-medium text-[var(--ink)] sm:text-xl">
                  Direct floor Q&amp;A with faculty chairs, grant trustees, and admissions desks
                </h2>
                <p className="max-w-[62ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                  Every scheduled briefing includes explicit UTC start-end windows, one-click RFC-5545 <code className="font-mono text-xs">.ics</code> calendar export, and pre-session inbox questions for the chair.
                </p>
              </div>
              <div className="lg:col-span-4">
                <div className="relative aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/9]">
                  <img
                    src={EDITORIAL_GALLERY.colloquium}
                    alt="University seminar room hosting an academic colloquium and research briefing"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallbackCampusImageBySeed("webinars-colloquium");
                    }}
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
                  >
                    <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                      UTC schedules · One-click .ics invite
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </BezelCard>

          {/* Filter & Cross-Links Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <ScrollableTabRow ariaLabel="Webinar schedule filters">
              {(
                [
                  ["all", `All (${items.length})`],
                  ["upcoming", `Upcoming (${upcoming.length})`],
                  ["past", `Recordings (${past.length})`],
                ] as const
              ).map(([key, label]) => {
                const active = filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-selected={active}
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </ScrollableTabRow>

            <div className="flex flex-wrap gap-2.5">
              <PillLink href="#/faculty" variant="ghost">
                Faculty Directory
              </PillLink>
              <PillLink href="#/funding" variant="ghost">
                Research Funding
              </PillLink>
            </div>
          </div>

          {visible.length === 0 ? (
            <CleanEmptyState
              title="No sessions in this category"
              description="Check back soon for newly scheduled webinars and admissions office hours."
              action={
                filter !== "all" ? (
                  <PillButton variant="ghost" withIcon={false} onClick={() => setFilter("all")}>
                    Show all sessions
                  </PillButton>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {visible.map((wb) => {
                const isUp = isUpcomingWebinar(wb);
                const isReserved = registeredIds.has(wb.id);
                const saved = isSaved("WEBINAR", wb.id);
                const refCode = `WB-${String(wb.id).padStart(4, "0")}`;

                const cardPhoto =
                  wb.id % 2 === 0
                    ? EDITORIAL_GALLERY.colloquium
                    : EDITORIAL_GALLERY.supervision;

                return (
                  <BezelCard key={wb.id} interactive innerClassName="group flex h-full flex-col p-6">
                    <a
                      href={`#/webinars/${wb.id}`}
                      className="relative mb-4 block aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)]"
                      aria-label={`Inspect webinar ${wb.title}`}
                    >
                      <img
                        src={cardPhoto}
                        alt={`${wb.title} academic seminar`}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = fallbackCampusImageBySeed(wb.id);
                        }}
                        className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
                      >
                        <span className="font-mono text-[11px] font-semibold text-white/95 tabular-nums">
                          {refCode}
                        </span>
                        {wb.speakerAffiliation && (
                          <span className="truncate font-mono text-[11px] text-white/85">
                            {wb.speakerAffiliation}
                          </span>
                        )}
                      </div>
                    </a>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                            isUp
                              ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                              : "bg-[var(--paper-deep)] text-[var(--ink-soft)]"
                          }`}
                        >
                          {isUp ? (
                            <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                          ) : (
                            <PlayCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                          )}
                          <span>{isUp ? "Upcoming" : "Archived"}</span>
                        </span>

                        {isReserved && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--moss)_13%,var(--paper-raised))] px-2.5 py-1 text-xs font-semibold text-[var(--moss)] ring-1 ring-[color-mix(in_srgb,var(--moss)_32%,transparent)]">
                            <CalendarCheck className="h-3.5 w-3.5" strokeWidth={1.85} />
                            <span>Seat reserved</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                          {refCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleToggleBookmark(wb)}
                          aria-pressed={saved}
                          aria-label={saved ? "Remove from Sentinel" : "Save webinar"}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                            saved
                              ? "border-[color-mix(in_srgb,var(--oxford)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                              : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                          }`}
                        >
                          <Bookmark
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                            fill={saved ? "currentColor" : "none"}
                          />
                        </button>
                      </div>
                    </div>

                    <h2 className="serif mt-4 text-xl font-medium leading-snug text-[var(--ink)] sm:text-2xl">
                      <a
                        href={`#/webinars/${wb.id}`}
                        className="transition-colors hover:text-[var(--oxford)]"
                      >
                        {wb.title}
                      </a>
                    </h2>

                    {/* Explicit Start-End Time + Timezone */}
                    <div className="mt-3 space-y-1.5 text-xs text-[var(--ink-soft)]">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1.5 font-mono font-medium tabular-nums text-[var(--ink)]">
                          <Calendar className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                          {safeScheduleRange(wb.scheduledAt, wb.durationMinutes)}
                        </span>
                        {wb.durationMinutes != null && wb.durationMinutes > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--ink-faint)]">
                            <Clock className="h-3 w-3" strokeWidth={1.75} />
                            {wb.durationMinutes} min
                          </span>
                        )}
                      </div>

                      {wb.host?.fullName && (
                        <div className="inline-flex items-center gap-1.5 text-[var(--ink-soft)]">
                          <User className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} />
                          <span>
                            {wb.host.fullName}
                            {wb.speakerAffiliation ? `, ${wb.speakerAffiliation}` : ""}
                          </span>
                        </div>
                      )}
                    </div>

                    {wb.description && (
                      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                        {wb.description}
                      </p>
                    )}

                    <div className="mt-auto pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--rule)] pt-4">
                        <PillLink
                          href={`#/webinars/${wb.id}`}
                          variant={isUp && !isReserved ? "accent" : "ghost"}
                        >
                          {isUp
                            ? isReserved
                              ? "View registration"
                              : "Reserve a seat"
                            : "Session details"}
                        </PillLink>

                        {wb.scheduledAt && (
                          <button
                            type="button"
                            onClick={() => handleDownloadIcs(wb)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                          >
                            <CalendarPlus className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                            <span>Download .ics</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </BezelCard>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
