import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  CalendarCheck,
  CalendarPlus,
  ExternalLink,
  Mail,
  Send,
} from "lucide-react";
import { useRouter } from "../router";
import { DetailShell, DataList, H2, Para } from "../components/DetailShell";
import { ApiError } from "../api/client";
import { fmtDateTimeRange } from "../api/format";
import { useSession } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import {
  AcademicMetaStrip,
  downloadIcsFile,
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
import {
  messagesCreate,
  webinarRegistrationsMe,
  webinarsCancel,
  webinarsGet,
  webinarsRegister,
  type WebinarDto,
} from "../api/endpoints";

function safeScheduleRange(iso?: string | null, durationMinutes?: number | null): string {
  if (!iso || !iso.trim()) return "Schedule TBA";
  return fmtDateTimeRange(iso, durationMinutes);
}

function buildScaledAgenda(durationMinutes: number): {
  title: string;
  minutes: number;
  description: string;
}[] {
  const total = Math.max(15, Math.round(durationMinutes || 60));
  const opening = Math.max(3, Math.round(total * 0.15));
  const presentation = Math.max(5, Math.round(total * 0.5));
  const qa = Math.max(5, Math.round(total * 0.25));
  const wrapUp = Math.max(2, total - opening - presentation - qa);
  const adjustedPresentation =
    opening + presentation + qa + wrapUp !== total
      ? Math.max(5, total - opening - qa - wrapUp)
      : presentation;

  return [
    {
      title: "Opening remarks & context",
      minutes: opening,
      description: "Speaker introduction, institutional scope, and session objectives.",
    },
    {
      title: "Core briefing & methodology",
      minutes: adjustedPresentation,
      description: "Prepared presentation, curated reading pointers, and evaluation criteria.",
    },
    {
      title: "Live floor Q&A",
      minutes: qa,
      description: "Moderated responses to attendee questions on eligibility, methods, and timelines.",
    },
    {
      title: "Next milestones & resources",
      minutes: wrapUp,
      description: "Summary of upcoming deadlines, follow-up contacts, and archive links.",
    },
  ];
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
      <BezelCard innerClassName="p-8 space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-4 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse"
            style={{ width: `${80 - i * 10}%` }}
          />
        ))}
      </BezelCard>
    </main>
  );
}

export default function WebinarDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const { isSaved, toggle: toggleSaved } = useSavedItems();
  const id = Number(params.id);

  const [w, setW] = useState<WebinarDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  const [registrationId, setRegistrationId] = useState<number | null>(null);
  const [regPending, setRegPending] = useState(false);

  const [questionText, setQuestionText] = useState("");
  const [sendingQuestion, setSendingQuestion] = useState(false);
  const [questionGateHref, setQuestionGateHref] = useState<string | null>(null);
  const [sentConversationId, setSentConversationId] = useState<number | null>(null);

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid webinar identifier." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await webinarsGet(id);
      setW(data);
      if (session.signedIn && session.role === "Learner") {
        try {
          const regs = await webinarRegistrationsMe();
          const found = regs.find((r) => r.webinar.id === id && r.status === "REGISTERED");
          setRegistrationId(found?.id ?? null);
        } catch {
          // Optional registration lookup
        }
      } else {
        setRegistrationId(null);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Failed to load webinar." });
      }
    } finally {
      setLoading(false);
    }
  }, [id, session.signedIn, session.role]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const isUpcoming = w
    ? w.status === "UPCOMING" ||
      (w.status !== "PAST" &&
        w.status !== "COMPLETED" &&
        w.scheduledAt != null &&
        new Date(w.scheduledAt) > new Date())
    : false;

  const totalMinutes = w?.durationMinutes && w.durationMinutes > 0 ? w.durationMinutes : 60;
  const agenda = useMemo(() => buildScaledAgenda(totalMinutes), [totalMinutes]);

  const handleReserve = async () => {
    if (!w) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/webinars/${w.id}`;
      return;
    }
    setRegPending(true);
    try {
      const reg = await webinarsRegister(w.id);
      setRegistrationId(reg.id);
      toast("Seat reserved for this session", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Reservation failed.", "err");
    } finally {
      setRegPending(false);
    }
  };

  const handleCancel = async () => {
    if (!w || registrationId == null) return;
    setRegPending(true);
    try {
      await webinarsCancel(w.id);
      setRegistrationId(null);
      toast("Reservation cancelled", "info");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Cancellation failed.", "err");
    } finally {
      setRegPending(false);
    }
  };

  const handleDownloadIcs = () => {
    if (!w?.scheduledAt) {
      toast("Calendar date is not yet finalized for this session.", "info");
      return;
    }
    const hostLabel = [w.host?.fullName, w.speakerAffiliation].filter(Boolean).join(", ");
    downloadIcsFile(`insightnest-webinar-${w.id}.ics`, [
      {
        uid: `insightnest-webinar-${w.id}@insightnest.org`,
        title: w.title,
        startIso: w.scheduledAt,
        durationMinutes: totalMinutes,
        description: [
          hostLabel ? `Host: ${hostLabel}` : null,
          w.description ?? null,
          w.meetingLink ? `Meeting link: ${w.meetingLink}` : null,
        ]
          .filter(Boolean)
          .join("\n\n"),
        location: w.meetingLink || "InsightNest Online Seminar Room",
      },
    ]);
    toast("Downloaded .ics calendar invite", "ok");
  };

  const handleToggleSave = async () => {
    if (!w) return;
    const wasSaved = isSaved("WEBINAR", w.id);
    await toggleSaved("WEBINAR", w.id, {
      title: w.title,
      subtitle: w.speakerAffiliation ?? w.host?.fullName ?? "Academic Webinar",
      deadline: w.scheduledAt ?? undefined,
      route: `#/webinars/${w.id}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed from Sentinel digest" : "Added to Sentinel digest",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const handleSendQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!w) return;
    const trimmed = questionText.trim();
    if (!trimmed) {
      toast("Enter your question for the session host first.", "info");
      return;
    }
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/webinars/${w.id}`;
      return;
    }
    if (!w.host?.id) {
      toast("Host inbox is not linked for this archived session. Use the Contact desk.", "info");
      window.location.hash = `#/contact?topic=events`;
      return;
    }

    setSendingQuestion(true);
    setQuestionGateHref(null);
    try {
      const conv = await messagesCreate({
        recipientId: w.host.id,
        subject: `Webinar question: ${w.title}`,
        body: trimmed,
      });
      setQuestionText("");
      setSentConversationId(conv.id);
      toast(`Question sent directly to ${w.host.fullName}`, "ok");
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setQuestionGateHref(`#/faculty/${w.host.id}`);
        toast("Complete the host's prerequisite readings on Faculty Hub before messaging.", "info");
      } else {
        toast(err instanceof ApiError ? err.message : "Could not send question.", "err");
      }
    } finally {
      setSendingQuestion(false);
    }
  };

  if (loading) return <Skeleton />;

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <CleanEmptyState
          title={error.status === 404 ? "Webinar not found" : "Could not load webinar"}
          description={
            error.status === 404
              ? "The session you requested could not be found in the schedule."
              : error.message
          }
          action={
            error.status === 404 ? (
              <PillLink href="#/webinars" variant="primary">
                Back to webinars
              </PillLink>
            ) : (
              <PillButton variant="ghost" withIcon={false} onClick={loadDetail}>
                Retry
              </PillButton>
            )
          }
        />
      </main>
    );
  }

  if (!w) return null;

  const refCode = `WB-${String(w.id).padStart(4, "0")}`;
  const durationLabel = `${totalMinutes} min`;
  const speakerName = w.host?.fullName ?? "Session Chair";
  const scheduleDisplay = safeScheduleRange(w.scheduledAt, totalMinutes);
  const saved = isSaved("WEBINAR", w.id);

  return (
    <DetailShell
      back={{ href: "#/webinars", label: "Webinars & office hours" }}
      kicker={`Webinar · ${refCode}`}
      title={w.title}
      meta={`${scheduleDisplay} · ${durationLabel}`}
      lede={
        <>
          Hosted by{" "}
          {w.host?.id ? (
            <a
              href={`#/profile/${w.host.id}`}
              className="font-semibold text-[var(--ink)] underline decoration-[var(--rule-strong)] underline-offset-4 hover:text-[var(--oxford)]"
            >
              {speakerName}
            </a>
          ) : (
            <span className="font-semibold text-[var(--ink)]">{speakerName}</span>
          )}
          {w.speakerAffiliation ? `, ${w.speakerAffiliation}` : ""}.{" "}
          {isUpcoming ? "Open for live attendance and Q&A." : "Session archived with recording access."}
        </>
      }
      hero={
        <div className="space-y-4">
          <figure className="relative aspect-[21/9] max-h-[260px] w-full overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
            <img
              src={EDITORIAL_GALLERY.colloquium}
              alt={`${w.title} academic colloquium`}
              loading="lazy"
              decoding="async"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = fallbackCampusImageBySeed(w.id);
              }}
              className="h-full w-full object-cover"
            />
            <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/72 via-black/26 to-transparent px-4 py-2.5 font-mono text-[11px] text-white/92 tabular-nums">
              <span className="truncate">
                {refCode} · {w.speakerAffiliation ?? "InsightNest Colloquia"}
              </span>
              <span className="shrink-0 text-white/85">{scheduleDisplay}</span>
            </figcaption>
          </figure>

          <AcademicMetaStrip
            items={[
              { label: "Schedule", value: scheduleDisplay, mono: true },
              { label: "Duration", value: durationLabel, mono: true },
              {
                label: "Host",
                value: speakerName,
                href: w.host?.id ? `#/profile/${w.host.id}` : undefined,
              },
              ...(w.speakerAffiliation
                ? [{ label: "Affiliation", value: w.speakerAffiliation }]
                : []),
              {
                label: "Status",
                value:
                  registrationId != null
                    ? "Seat reserved"
                    : isUpcoming
                    ? "Upcoming live session"
                    : "Recorded archive",
              },
            ]}
          />
        </div>
      }
      body={
        <>
          <BezelCard>
            <H2 index="01">About the session</H2>
            <div className="mt-4">
              <Para>
                {w.description
                  ? w.description
                  : "This session pairs a structured faculty or admissions briefing with live floor Q&A. Speakers share reading recommendations, evaluation criteria, and practical guidance for prospective scholars."}
              </Para>
            </div>
          </BezelCard>

          <BezelCard>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--rule)] pb-3">
              <h2 className="serif text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl">
                Session agenda
              </h2>
              <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                Scaled to {totalMinutes} min total
              </span>
            </div>
            <ol className="mt-3 divide-y divide-[var(--rule)]">
              {agenda.map((step, i) => (
                <li key={step.title} className="grid grid-cols-12 items-baseline gap-3 py-3.5 text-sm">
                  <span className="col-span-3 font-mono text-xs font-semibold tabular-nums text-[var(--oxford)] sm:col-span-2">
                    {String(i + 1).padStart(2, "0")} · {step.minutes}m
                  </span>
                  <span className="col-span-9 font-semibold text-[var(--ink)] sm:col-span-4">
                    {step.title}
                  </span>
                  <span className="col-span-12 text-[var(--ink-soft)] sm:col-span-6">
                    {step.description}
                  </span>
                </li>
              ))}
            </ol>
          </BezelCard>

          <BezelCard>
            <H2 index="03">Send question to host</H2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
              Deliver your question directly to {speakerName}&apos;s InsightNest inbox ahead of floor Q&amp;A.
            </p>

            <form onSubmit={handleSendQuestion} className="mt-4 space-y-4">
              <div>
                <label htmlFor="webinar-question" className="sr-only">
                  Your question for {speakerName}
                </label>
                <textarea
                  id="webinar-question"
                  rows={3}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="Ask about programme eligibility, supervisor outreach, or grant timelines..."
                  className="w-full rounded-xl bg-[var(--paper)] p-3.5 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                />
              </div>

              {questionGateHref && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] px-4 py-3 text-xs text-[var(--ink-soft)]">
                  <span>
                    This faculty host requires reading gate completion before direct messaging.
                  </span>
                  <a
                    href={questionGateHref}
                    className="font-semibold text-[var(--oxford)] hover:underline"
                  >
                    Open Faculty Hub
                  </a>
                </div>
              )}

              {sentConversationId != null && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[color-mix(in_srgb,var(--moss)_10%,var(--paper-raised))] px-4 py-3 text-xs font-medium text-[var(--moss)] ring-1 ring-[color-mix(in_srgb,var(--moss)_30%,transparent)]">
                  <span>Question delivered to {speakerName}&apos;s inbox.</span>
                  <a
                    href={`#/messages/${sentConversationId}`}
                    className="inline-flex items-center gap-1 font-semibold underline underline-offset-4"
                  >
                    <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>View message thread</span>
                  </a>
                </div>
              )}

              <div className="flex justify-end">
                <PillButton
                  type="submit"
                  variant="primary"
                  withIcon={false}
                  disabled={sendingQuestion || (session.signedIn && session.user?.id === w.host?.id)}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {sendingQuestion ? "Sending..." : "Send question to host"}
                  </span>
                </PillButton>
              </div>
            </form>
          </BezelCard>
        </>
      }
      rail={
        <>
          {/* Above-the-Fold Registration & Calendar Card */}
          <BezelCard innerClassName="surface-academic-aura p-6">
            <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--oxford)]">
              Attendance &amp; calendar
            </div>

            <div className="mt-4 font-mono text-base font-semibold leading-snug tabular-nums text-[var(--ink)]">
              {scheduleDisplay}
            </div>
            <div className="mt-1 text-xs font-medium text-[var(--ink-soft)]">
              {durationLabel} · {isUpcoming ? "Upcoming live session" : "Recorded archive"}
            </div>

            <div className="mt-5 space-y-2.5">
              {isUpcoming ? (
                session.signedIn ? (
                  session.role === "Learner" ? (
                    registrationId != null ? (
                      <>
                        <div className="flex items-center justify-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--moss)_13%,var(--paper-raised))] px-4 py-2.5 text-xs font-semibold text-[var(--moss)] ring-1 ring-[color-mix(in_srgb,var(--moss)_32%,transparent)]">
                          <CalendarCheck className="h-4 w-4" strokeWidth={1.85} />
                          <span>Seat reserved</span>
                        </div>
                        {w.meetingLink && (
                          <PillLink
                            href={w.meetingLink}
                            external
                            variant="accent"
                            className="w-full justify-center"
                          >
                            Join seminar room
                          </PillLink>
                        )}
                        <PillButton
                          variant="ghost"
                          withIcon={false}
                          disabled={regPending}
                          onClick={handleCancel}
                          className="w-full justify-center"
                        >
                          {regPending ? "Cancelling..." : "Cancel reservation"}
                        </PillButton>
                      </>
                    ) : (
                      <PillButton
                        variant="accent"
                        withIcon={false}
                        disabled={regPending}
                        onClick={handleReserve}
                        className="w-full justify-center"
                      >
                        {regPending ? "Reserving..." : "Reserve a seat"}
                      </PillButton>
                    )
                  ) : w.meetingLink ? (
                    <PillLink
                      href={w.meetingLink}
                      external
                      variant="accent"
                      className="w-full justify-center"
                    >
                      Open seminar room link
                    </PillLink>
                  ) : null
                ) : (
                  <PillLink
                    href={`#/login?next=/webinars/${w.id}`}
                    variant="accent"
                    className="w-full justify-center"
                  >
                    Sign in to reserve a seat
                  </PillLink>
                )
              ) : w.meetingLink ? (
                <PillLink
                  href={w.meetingLink}
                  external
                  variant="accent"
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Watch recording
                  </span>
                </PillLink>
              ) : (
                <div className="rounded-xl bg-[var(--paper-deep)] p-3.5 text-center text-xs text-[var(--ink-soft)]">
                  Recording link pending archive upload
                </div>
              )}

              {/* 1-Click .ics Calendar Export for ALL roles */}
              {w.scheduledAt && (
                <PillButton
                  variant="primary"
                  withIcon={false}
                  onClick={handleDownloadIcs}
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-2">
                    <CalendarPlus className="h-4 w-4" strokeWidth={1.75} />
                    Download .ics calendar invite
                  </span>
                </PillButton>
              )}

              <PillButton
                variant="ghost"
                withIcon={false}
                onClick={() => void handleToggleSave()}
                className="w-full justify-center"
              >
                <span className="inline-flex items-center gap-2">
                  <Bookmark
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    fill={saved ? "currentColor" : "none"}
                  />
                  {saved ? "Saved in Sentinel" : "Track in Sentinel"}
                </span>
              </PillButton>
            </div>
          </BezelCard>

          <BezelCard innerClassName="p-6">
            <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--ink-faint)]">
              Session details
            </div>
            <div className="mt-2">
              <DataList
                rows={[
                  { k: "Reference", v: <span className="font-mono">{refCode}</span> },
                  { k: "Host", v: speakerName },
                  { k: "Affiliation", v: w.speakerAffiliation ?? "InsightNest Colloquia" },
                  { k: "Duration", v: <span className="font-mono">{durationLabel}</span> },
                  {
                    k: "Status",
                    v: (
                      <span
                        className="font-semibold"
                        style={{ color: isUpcoming ? "var(--oxford)" : "var(--ink-faint)" }}
                      >
                        {isUpcoming ? "Upcoming" : "Archived"}
                      </span>
                    ),
                  },
                ]}
              />
            </div>
          </BezelCard>
        </>
      }
    />
  );
}
