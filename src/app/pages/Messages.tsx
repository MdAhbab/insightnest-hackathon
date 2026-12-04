import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Lock,
  MessageSquare,
  PenSquare,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { getAcademicInitials } from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { useRouter } from "../router";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useToast } from "../components/Toast";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  messagesList,
  messagesGet,
  messagesCreate,
  messagesReply,
  usersGetPublic,
  type ConversationDto,
  type ConversationDetailDto,
  type ConversationMessageDto,
  type ConversationPartyDto,
  type FacultyInboxPriorityDto,
  type PublicUserDto,
} from "../api/endpoints";
import {
  facultyGetGateStatus,
  facultyInterviewsMe,
  formatMaterialType,
  type GateStatusDto,
  type InterviewSessionDto,
} from "../api/facultyApi";
import {
  aiCorrespondenceCopilot,
  type CorrespondenceCopilotResponse,
} from "../api/aiWorkflowsApi";

const COMPOSE_DRAFT_KEY = "insightnest.draft.compose";
type InboxFilter = "ALL" | "PRIORITY" | "UNREAD";

function resolveRoleLabel(roles?: string[]): string {
  const list = roles ?? [];
  if (list.includes("ADMIN")) return "Admin";
  if (list.includes("UNIVERSITY_REP")) return "Rep";
  if (list.includes("FACULTY")) return "Faculty";
  if (list.includes("FUNDER")) return "Funder";
  return "Learner";
}

function resolveOtherParty(
  conv: {
    otherParty?: ConversationPartyDto | null;
    initiator?: ConversationPartyDto | null;
    recipient?: ConversationPartyDto | null;
  } | null,
  myId?: number | null
): ConversationPartyDto | null {
  if (!conv) return null;
  if (conv.otherParty) return conv.otherParty;
  if (myId != null && conv.initiator && conv.recipient) {
    return conv.initiator.id === myId ? conv.recipient : conv.initiator;
  }
  return conv.recipient ?? conv.initiator ?? null;
}

function extractFacultyRoute(message: string, recipientId: number | null): string {
  const match = message.match(
    /#\/faculty\/\d+(?:\?(?:openMaterial=\d+|tab=(?:readings|message|interview)))?/
  );
  if (match) return match[0];
  if (recipientId != null && Number.isFinite(recipientId) && recipientId > 0) {
    return `#/faculty/${recipientId}`;
  }
  return "#/faculty";
}

function InboxSkeleton() {
  return (
    <div className="divide-y divide-[var(--rule)]" aria-busy="true" aria-label="Loading conversations">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="p-4 sm:p-5 flex items-start gap-3 animate-pulse">
          <div className="h-10 w-10 rounded-xl bg-[var(--paper-deep)] shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-4 w-48 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-3 w-full rounded-lg bg-[var(--paper-deep)]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ThreadSkeleton() {
  return (
    <div className="p-6 sm:p-8 space-y-5 animate-pulse" aria-busy="true" aria-label="Loading conversation">
      <div className="space-y-2 pb-4 border-b border-[var(--rule)]">
        <div className="h-6 w-56 rounded-lg bg-[var(--paper-deep)]" />
        <div className="h-4 w-40 rounded-lg bg-[var(--paper-deep)]" />
      </div>
      <div className="h-20 w-3/4 rounded-2xl bg-[var(--paper-deep)]" />
      <div className="ml-auto h-16 w-2/3 rounded-2xl bg-[var(--paper-deep)]" />
      <div className="h-24 w-4/5 rounded-2xl bg-[var(--paper-deep)]" />
    </div>
  );
}

export default function Messages() {
  const { params, query } = useRouter();
  const { session } = useSession();
  const myId = session.user?.id ?? null;
  const isFacultyViewer = session.signedIn && session.role === "Faculty";

  const compose = params.id === "new";
  const convId =
    !params.id || params.id === "new" || Number.isNaN(parseInt(params.id, 10))
      ? null
      : parseInt(params.id, 10);
  const isDetailMode = compose || convId != null;

  const presetTo = query.get("to") ?? "";
  const presetRecipientIdRaw = query.get("recipientId");
  const presetRecipientId =
    presetRecipientIdRaw && /^\d+$/.test(presetRecipientIdRaw)
      ? parseInt(presetRecipientIdRaw, 10)
      : null;
  const presetSubject = query.get("subject") ?? "";
  const presetBody = query.get("body") ?? "";
  const openMaterialParam = query.get("openMaterial");

  useEffect(() => {
    if (openMaterialParam && /^\d+$/.test(openMaterialParam) && presetRecipientId != null) {
      window.location.hash = `#/faculty/${presetRecipientId}?openMaterial=${openMaterialParam}`;
    }
  }, [openMaterialParam, presetRecipientId]);

  const [inboxFilter, setInboxFilter] = useState<InboxFilter>("ALL");
  const [allConvBaseline, setAllConvBaseline] = useState<ConversationDto[]>([]);
  const [convList, setConvList] = useState<ConversationDto[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [totalUnread, setTotalUnread] = useState(0);

  // Reset faculty-only filter if account switches away from Faculty
  useEffect(() => {
    if (!isFacultyViewer && inboxFilter !== "ALL") {
      setInboxFilter("ALL");
    }
  }, [isFacultyViewer, inboxFilter]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError("");
    try {
      const effectiveFilter: InboxFilter = isFacultyViewer ? inboxFilter : "ALL";
      if (effectiveFilter === "ALL") {
        const data = await messagesList({ page: 0, size: 50 });
        setAllConvBaseline(data.content);
        setConvList(data.content);
        setTotalUnread(data.content.reduce((s, c) => s + (c.unreadCount ?? 0), 0));
      } else {
        const [baseline, filtered] = await Promise.all([
          messagesList({ page: 0, size: 50, filter: "ALL" }),
          messagesList({ page: 0, size: 50, filter: effectiveFilter }),
        ]);
        setAllConvBaseline(baseline.content);
        setConvList(filtered.content);
        setTotalUnread(baseline.content.reduce((s, c) => s + (c.unreadCount ?? 0), 0));
      }
    } catch (e) {
      setListError(e instanceof ApiError ? e.message : "Failed to load inbox.");
    } finally {
      setListLoading(false);
    }
  }, [isFacultyViewer, inboxFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const priorityCount = useMemo(
    () =>
      isFacultyViewer && myId != null
        ? allConvBaseline.filter(
            (c) =>
              (c.recipient?.id === myId || c.initiator?.id === myId) &&
              c.facultyPriority?.priorityQualified === true
          ).length
        : 0,
    [isFacultyViewer, myId, allConvBaseline]
  );

  const unreadThreadCount = useMemo(
    () => allConvBaseline.filter((c) => (c.unreadCount ?? 0) > 0).length,
    [allConvBaseline]
  );

  const activeConv =
    convId != null
      ? convList.find((c) => c.id === convId) ??
        allConvBaseline.find((c) => c.id === convId) ??
        null
      : null;

  return (
    <main className="min-h-[100dvh]">
      <PageIntro
        index="Inbox"
        kicker="Direct Correspondence"
        title="Messages"
        lede={
          isFacultyViewer
            ? "Direct academic correspondence. Candidates who verified required paper reviews and completed a scored Viva are prioritized exclusively in your inbox."
            : "Direct conversations with faculty supervisors, universities, grantmakers, and research collaborators."
        }
        meta={totalUnread > 0 ? `${totalUnread} unread` : "All caught up"}
      />

      <section className="max-w-[1280px] mx-auto px-5 sm:px-8 pb-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Pane: Inbox List */}
          <aside className={`${isDetailMode ? "hidden lg:block" : "block"} lg:col-span-4`}>
            <BezelCard innerClassName="p-0 overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-[var(--rule)] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-[var(--ink)]">Inbox</h2>
                    {totalUnread > 0 && (
                      <span
                        className="rounded-full px-2 py-0.5 font-mono text-xs font-semibold tabular-nums"
                        style={{
                          background: "color-mix(in srgb, var(--oxford) 12%, transparent)",
                          color: "var(--oxford)",
                        }}
                      >
                        {totalUnread}
                      </span>
                    )}
                  </div>

                  <a
                    href="#/messages/new"
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 transition-all duration-300 active:scale-[0.98] whitespace-nowrap"
                    style={{ background: "var(--cta-gradient)" }}
                  >
                    <PenSquare className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    New message
                  </a>
                </div>

                {/* Faculty-Only Inbox Segmented Filter Bar */}
                {isFacultyViewer && (
                  <div
                    role="tablist"
                    aria-label="Filter faculty inbox"
                    className="grid grid-cols-3 gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
                  >
                    {(
                      [
                        { k: "ALL" as const, label: "All", count: allConvBaseline.length },
                        { k: "PRIORITY" as const, label: "Priority Prep", count: priorityCount },
                        { k: "UNREAD" as const, label: "Unread", count: unreadThreadCount },
                      ] as const
                    ).map((tab) => {
                      const active = inboxFilter === tab.k;
                      return (
                        <button
                          key={tab.k}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setInboxFilter(tab.k)}
                          className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[11.5px] font-semibold whitespace-nowrap transition-all ${
                            active
                              ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-2xs ring-1 ring-[var(--rule-strong)]"
                              : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          }`}
                        >
                          <span className="truncate">{tab.label}</span>
                          <span className="font-mono text-[10.5px] text-[var(--oxford)] tabular-nums">
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {listLoading && <InboxSkeleton />}

              {!listLoading && listError && (
                <div className="p-6 text-center space-y-3">
                  <p className="text-sm" style={{ color: "var(--oxblood)" }}>
                    {listError}
                  </p>
                  <PillButton variant="ghost" onClick={loadList}>
                    Try again
                  </PillButton>
                </div>
              )}

              {!listLoading && !listError && convList.length === 0 && (
                <div className="px-6 py-12 text-center space-y-3">
                  <div
                    aria-hidden="true"
                    className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--paper-deep)] text-[var(--ink-faint)]"
                  >
                    <MessageSquare className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div className="text-sm font-semibold text-[var(--ink)]">
                    {inboxFilter === "PRIORITY"
                      ? "No priority-verified inquiries yet"
                      : inboxFilter === "UNREAD"
                      ? "No unread conversations"
                      : "No messages yet"}
                  </div>
                  <p className="text-xs text-[var(--ink-soft)]">
                    {inboxFilter === "PRIORITY"
                      ? "Candidates appear here after completing both verified DOI paper reviews and a scored Viva for your lab."
                      : inboxFilter === "UNREAD"
                      ? "Switch back to All to inspect earlier threads."
                      : "Start a conversation with a professor, advisor, grant officer, or collaborator."}
                  </p>
                  <div className="pt-1">
                    {inboxFilter !== "ALL" ? (
                      <PillButton variant="ghost" onClick={() => setInboxFilter("ALL")}>
                        Show all threads
                      </PillButton>
                    ) : (
                      <PillLink href="#/messages/new" variant="ghost">
                        Write your first message
                      </PillLink>
                    )}
                  </div>
                </div>
              )}

              {!listLoading && !listError && convList.length > 0 && (
                <ul className="divide-y divide-[var(--rule)] max-h-[68vh] overflow-y-auto ledger-scroll">
                  {convList.map((c) => {
                    const selected = c.id === convId && !compose;
                    const party = resolveOtherParty(c, myId);
                    const roleLabel = resolveRoleLabel(party?.roles);
                    const hasUnread = (c.unreadCount ?? 0) > 0;
                    const isOwnFacultyThread =
                      isFacultyViewer &&
                      myId != null &&
                      (c.recipient?.id === myId || c.initiator?.id === myId);
                    const priority =
                      isOwnFacultyThread && c.facultyPriority?.priorityQualified === true
                        ? c.facultyPriority
                        : null;
                    const matchedNeeds = priority?.matchedFacultyNeeds?.slice(0, 3) ?? [];

                    return (
                      <li key={c.id}>
                        <a
                          href={`#/messages/${c.id}`}
                          aria-current={selected ? "page" : undefined}
                          className="flex items-start gap-3 px-4 sm:px-5 py-4 transition-colors duration-200 hover:bg-[var(--paper)]"
                          style={
                            selected
                              ? {
                                  background:
                                    "color-mix(in srgb, var(--oxford) 8%, var(--paper-raised))",
                                  boxShadow: "inset 3px 0 0 var(--oxford)",
                                }
                              : priority
                              ? {
                                  background:
                                    "color-mix(in srgb, var(--moss) 5%, var(--paper-raised))",
                                  boxShadow: "inset 3px 0 0 var(--moss)",
                                }
                              : undefined
                          }
                        >
                          <div
                            aria-hidden="true"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold"
                            style={{
                              background: priority
                                ? "color-mix(in srgb, var(--moss) 14%, var(--paper))"
                                : roleLabel === "Faculty"
                                ? "color-mix(in srgb, var(--oxford) 12%, var(--paper))"
                                : "var(--paper-deep)",
                              color: priority
                                ? "var(--moss)"
                                : roleLabel === "Faculty"
                                ? "var(--oxford)"
                                : "var(--ink-soft)",
                            }}
                          >
                            {getAcademicInitials(party?.fullName)}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate text-sm font-semibold text-[var(--ink)]">
                                  {party?.fullName ?? "Scholar"}
                                </span>
                                <span className="shrink-0 rounded-full bg-[var(--paper-deep)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                                  {roleLabel}
                                </span>
                              </div>
                              {c.lastMessageAt && (
                                <span className="shrink-0 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                                  {fmtDate(c.lastMessageAt)}
                                </span>
                              )}
                            </div>

                            {/* Faculty-Private Priority Badge on Conversation Row */}
                            {priority && (
                              <div className="space-y-1">
                                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_32%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--moss)]">
                                  <ShieldCheck
                                    className="h-3 w-3 shrink-0"
                                    strokeWidth={1.85}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {priority.badgeLabel ||
                                      `Priority · Verified Reviews + Viva (${
                                        priority.vivaScore ?? priority.priorityScore
                                      }/100)`}
                                  </span>
                                </span>

                                {matchedNeeds.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {matchedNeeds.map((need) => (
                                      <span
                                        key={need}
                                        className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-soft)]"
                                      >
                                        {need}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="truncate text-sm font-medium text-[var(--ink)]">
                              {c.subject ?? "(No subject)"}
                            </div>

                            {c.lastPreview && (
                              <p className="truncate text-xs text-[var(--ink-soft)]">
                                {c.lastPreview}
                              </p>
                            )}

                            {hasUnread && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                <span
                                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                                  style={{
                                    background:
                                      "color-mix(in srgb, var(--oxford) 12%, transparent)",
                                    color: "var(--oxford)",
                                  }}
                                >
                                  {c.unreadCount} unread
                                </span>
                              </div>
                            )}
                          </div>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </BezelCard>
          </aside>

          {/* Right Pane: Active Thread or Compose */}
          <div className={`${!isDetailMode ? "hidden lg:block" : "block"} lg:col-span-8`}>
            {isDetailMode && (
              <div className="sticky top-[76px] z-20 mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-raised)]/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
                <a
                  href="#/messages"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  <ArrowLeft className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Back to inbox</span>
                  {totalUnread > 0 && (
                    <span className="ml-1 rounded-full bg-[var(--oxford)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                      {totalUnread}
                    </span>
                  )}
                </a>

                {!compose && (
                  <a
                    href="#/messages/new"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)]"
                  >
                    <PenSquare className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>New</span>
                  </a>
                )}
              </div>
            )}

            <BezelCard innerClassName="p-0 overflow-hidden min-h-[62vh] flex flex-col">
              {compose ? (
                <Compose
                  presetEmail={presetTo}
                  presetRecipientId={presetRecipientId}
                  presetSubject={presetSubject}
                  presetBody={presetBody}
                  onSent={loadList}
                />
              ) : convId != null ? (
                <ConversationView
                  convId={convId}
                  convMeta={activeConv}
                  onRefresh={loadList}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center space-y-4">
                  <div
                    aria-hidden="true"
                    className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--paper-deep)] text-[var(--ink-faint)]"
                  >
                    <MessageSquare className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold text-[var(--ink)]">
                      Select a conversation
                    </h2>
                    <p className="max-w-[42ch] text-sm text-[var(--ink-soft)]">
                      Choose a thread from your inbox or start a new message to a professor, grant officer, or collaborator.
                    </p>
                  </div>
                  <div className="pt-1">
                    <PillLink href="#/messages/new" variant="accent">
                      New message
                    </PillLink>
                  </div>
                </div>
              )}
            </BezelCard>
          </div>
        </div>
      </section>
    </main>
  );
}

// ─── Private Faculty Evaluation Banner + Embedded Agent 1B ───────────────────

function PrivateFacultyEvaluationBanner({
  priority,
  convId,
  onInsertReply,
}: {
  priority: FacultyInboxPriorityDto;
  convId: number;
  onInsertReply: (draftText: string) => void;
}) {
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();
  const [copilot, setCopilot] = useState<CorrespondenceCopilotResponse | null>(null);
  const [busy, setBusy] = useState(false);

  if (!session.signedIn || session.role !== "Faculty" || !priority.priorityQualified) {
    return null;
  }

  const handleRunCopilot = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await aiCorrespondenceCopilot({
        mode: "FACULTY_FIT_SUMMARY",
        conversationId: convId,
      });
      setCopilot(res);
      if (res.draftedMessage) {
        onInsertReply(res.draftedMessage);
      }
      void refreshSubscription();
      toast("Candidate fit summarized and reply draft prepared.", "ok");
    } catch (e) {
      toast(
        e instanceof ApiError ? e.message : "Could not summarize candidate fit.",
        "err"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-b border-[var(--rule)] bg-[color-mix(in_srgb,var(--moss)_6%,var(--paper-deep))] px-5 sm:px-6 py-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--moss)]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span>
                {priority.badgeLabel ||
                  `Priority · Verified Reviews + Viva (${
                    priority.vivaScore ?? priority.priorityScore
                  }/100)`}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--oxford)]">
              <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              <span>Visible only to you</span>
            </span>
          </div>

          <div className="text-xs font-semibold text-[var(--ink)]">
            Private Faculty Evaluation Dossier
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRunCopilot()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxford)_34%,var(--rule))] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)] disabled:opacity-60 transition-colors"
        >
          <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>
            {busy ? "Summarizing fit..." : "Summarize Candidate Fit & Draft Reply"}
          </span>
        </button>
      </div>

      {/* Verified Reviews + Reflection Count + Viva Rubric Scores */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 font-mono text-xs tabular-nums">
        <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-2">
          <div className="font-sans text-[10.5px] text-[var(--ink-faint)]">Verified Reviews</div>
          <div className="mt-0.5 font-semibold text-[var(--moss)]">
            {priority.gateReadCount}/{priority.gateRequiredCount}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-2">
          <div className="font-sans text-[10.5px] text-[var(--ink-faint)]">Reflections</div>
          <div className="mt-0.5 font-semibold text-[var(--ink)]">
            {priority.reflectionCount}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-2">
          <div className="font-sans text-[10.5px] text-[var(--ink-faint)]">Viva Score</div>
          <div className="mt-0.5 font-semibold text-[var(--oxford)]">
            {priority.vivaScore ?? 0}/100
          </div>
        </div>
        <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-2">
          <div className="font-sans text-[10.5px] text-[var(--ink-faint)]">Literature</div>
          <div className="mt-0.5 font-semibold text-[var(--ink)]">
            {priority.literatureScore ?? 0}/100
          </div>
        </div>
        <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-2">
          <div className="font-sans text-[10.5px] text-[var(--ink-faint)]">Technical</div>
          <div className="mt-0.5 font-semibold text-[var(--ink)]">
            {priority.technicalScore ?? 0}/100
          </div>
        </div>
        <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-2">
          <div className="font-sans text-[10.5px] text-[var(--ink-faint)]">Alignment</div>
          <div className="mt-0.5 font-semibold text-[var(--ink)]">
            {priority.alignmentScore ?? 0}/100
          </div>
        </div>
      </div>

      {priority.matchedFacultyNeeds && priority.matchedFacultyNeeds.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[var(--ink-soft)]">
            Matched lab needs:
          </span>
          {priority.matchedFacultyNeeds.map((need) => (
            <span
              key={need}
              className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_26%,var(--rule))] bg-[var(--paper-raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--oxford)]"
            >
              {need}
            </span>
          ))}
        </div>
      )}

      {priority.taskCompletionSummary && (
        <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
          {priority.taskCompletionSummary}
        </p>
      )}

      {/* Embedded Agent 1B Output Panel */}
      {copilot && (
        <div className="rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[var(--paper-raised)] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--oxford)]">
              {copilot.headlineSummary}
            </span>
            <button
              type="button"
              onClick={() => {
                onInsertReply(copilot.draftedMessage);
                toast("Inserted tailored reply into composer.", "ok");
              }}
              className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
            >
              Insert reply draft
            </button>
          </div>

          {copilot.talkingPoints.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--ink-soft)]">
              {copilot.talkingPoints.map((pt, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl bg-[var(--paper)] p-3 text-xs leading-relaxed text-[var(--ink)] whitespace-pre-line ring-1 ring-[var(--rule)]">
            {copilot.draftedMessage}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Conversation Viewer ──────────────────────────────────────────────────────

function ConversationView({
  convId,
  convMeta,
  onRefresh,
}: {
  convId: number;
  convMeta: ConversationDto | null;
  onRefresh: () => void;
}) {
  const { session } = useSession();
  const toast = useToast();
  const myId = session.user?.id ?? null;

  const [detail, setDetail] = useState<ConversationDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [replying, setReplying] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const d = await messagesGet(convId);
      setDetail(d);
      onRefresh();
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load conversation.");
    } finally {
      setLoading(false);
    }
  }, [convId, onRefresh]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (detail) {
      scrollRef.current?.scrollTo({ top: 9e6 });
    }
  }, [detail]);

  const handleReply = async () => {
    if (!body.trim() || replying) return;
    setReplying(true);
    try {
      await messagesReply(convId, { body: body.trim() });
      setBody("");
      await loadDetail();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to send reply.", "err");
    } finally {
      setReplying(false);
    }
  };

  if (loading) return <ThreadSkeleton />;

  if (error) {
    return (
      <div className="p-8">
        <CleanEmptyState
          title="Could not load conversation"
          description={error}
          action={
            <PillButton variant="ghost" onClick={loadDetail}>
              Try again
            </PillButton>
          }
        />
      </div>
    );
  }

  if (!detail) return null;

  const messages: ConversationMessageDto[] = detail.messages ?? [];
  const otherParty = resolveOtherParty(detail, myId) ?? resolveOtherParty(convMeta, myId);
  const roleLabel = resolveRoleLabel(otherParty?.roles);
  const openedAt = messages[0]?.sentAt;

  // STRICT FACULTY-ONLY & PARTICIPANT-OWNED GUARD:
  // Never render priority/evaluation banner unless viewer is signed-in Faculty,
  // is a participant of this conversation, and priorityQualified === true.
  const isOwnFacultyThread =
    session.signedIn &&
    session.role === "Faculty" &&
    myId != null &&
    (detail.recipient?.id === myId || detail.initiator?.id === myId);
  const facultyPriority =
    isOwnFacultyThread && detail.facultyPriority?.priorityQualified === true
      ? detail.facultyPriority
      : null;

  return (
    <div className="flex flex-col flex-1 min-h-[62vh]">
      {/* Thread Header */}
      <header className="px-5 sm:px-6 py-5 border-b border-[var(--rule)] flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-mono text-xs font-bold"
            style={{
              background: "color-mix(in srgb, var(--oxford) 10%, var(--paper))",
              color: "var(--oxford)",
            }}
          >
            {getAcademicInitials(otherParty?.fullName)}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--ink)] leading-snug">
              {detail.subject ?? "(No subject)"}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-soft)]">
              <span className="font-medium text-[var(--ink)]">
                {otherParty?.fullName ?? "Scholar"}
              </span>
              <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 text-[11px] font-medium">
                {roleLabel}
              </span>
              {roleLabel === "Faculty" && otherParty?.id && (
                <a
                  href={`#/faculty/${otherParty.id}`}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                >
                  Open Faculty Hub
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                </a>
              )}
              {roleLabel !== "Faculty" && otherParty?.id && (
                <a
                  href={`#/profile/${otherParty.id}`}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                >
                  View dossier
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        {openedAt && (
          <div className="font-mono text-xs text-[var(--ink-faint)] tabular-nums shrink-0">
            Started {fmtDate(openedAt)}
          </div>
        )}
      </header>

      {/* Private Faculty Evaluation Banner (Strictly Faculty-Only & Priority-Qualified Only) */}
      {facultyPriority && (
        <PrivateFacultyEvaluationBanner
          priority={facultyPriority}
          convId={convId}
          onInsertReply={(draftText) => setBody(draftText)}
        />
      )}

      {/* Message Stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto ledger-scroll bg-[var(--paper)] px-5 sm:px-7 py-6 space-y-5 max-h-[54vh]"
      >
        {messages.length === 0 && (
          <div className="py-10 text-center text-sm text-[var(--ink-faint)]">
            No messages in this thread yet.
          </div>
        )}

        {messages.map((m) => {
          const fromMe = m.sender?.id === myId;
          const senderName = fromMe
            ? "You"
            : m.sender?.fullName ?? otherParty?.fullName ?? "Scholar";
          return (
            <div
              key={m.id}
              className={`flex flex-col ${fromMe ? "items-end" : "items-start"}`}
            >
              <div className="mb-1.5 px-1 text-xs text-[var(--ink-faint)]">
                <span className="font-medium">{senderName}</span>
                {m.sentAt && <span className="font-mono tabular-nums"> · {fmtDate(m.sentAt)}</span>}
              </div>
              <div
                className={`max-w-[85%] sm:max-w-[76%] rounded-2xl px-4 sm:px-5 py-3.5 text-sm leading-relaxed whitespace-pre-line ${
                  fromMe
                    ? "rounded-br-sm bg-[var(--oxford)] text-white"
                    : "rounded-bl-sm bg-[var(--paper-raised)] text-[var(--ink)] ring-1 ring-[var(--rule)]"
                }`}
              >
                {m.body}
              </div>
            </div>
          );
        })}
      </div>

      {/* Reply Composer */}
      <footer className="border-t border-[var(--rule)] bg-[var(--paper-raised)] p-4 sm:p-5 space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="thread-reply-input" className="sr-only">
            Write a reply
          </label>
          <textarea
            id="thread-reply-input"
            rows={3}
            placeholder="Write a reply..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void handleReply();
              }
            }}
            disabled={replying}
            className="w-full resize-y rounded-2xl bg-[var(--paper)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--ink-faint)]">
            Press Ctrl+Enter to send
          </span>
          <PillButton
            variant="accent"
            withIcon={false}
            onClick={handleReply}
            disabled={replying || !body.trim()}
          >
            <span className="inline-flex items-center gap-2">
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {replying ? "Sending..." : "Send reply"}
            </span>
          </PillButton>
        </div>
      </footer>
    </div>
  );
}

// ─── Compose (with CANDIDATE_OUTREACH Grounded Inquiry Copilot) ───────────────

interface StoredComposeDraft {
  to?: string;
  subject?: string;
  body?: string;
  recipientId?: number | null;
}

function readStoredComposeDraft(): StoredComposeDraft | null {
  try {
    const raw = localStorage.getItem(COMPOSE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredComposeDraft;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function Compose({
  presetEmail,
  presetRecipientId,
  presetSubject,
  presetBody,
  onSent,
}: {
  presetEmail: string;
  presetRecipientId: number | null;
  presetSubject: string;
  presetBody: string;
  onSent: () => void;
}) {
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();

  const initialDraft = useMemo(() => readStoredComposeDraft(), []);
  const hasUrlPresets = Boolean(
    presetRecipientId != null || presetEmail || presetSubject || presetBody
  );

  const [recipientId, setRecipientId] = useState<number | null>(
    presetRecipientId ?? (!hasUrlPresets ? initialDraft?.recipientId ?? null : null)
  );
  const [recipientProfile, setRecipientProfile] = useState<PublicUserDto | null>(null);
  const [proactiveGate, setProactiveGate] = useState<GateStatusDto | null>(null);
  const [completedInterviews, setCompletedInterviews] = useState<InterviewSessionDto[]>([]);
  const [attachScorecard, setAttachScorecard] = useState(true);
  const [outreachCopilot, setOutreachCopilot] = useState<CorrespondenceCopilotResponse | null>(
    null
  );
  const [draftingOutreach, setDraftingOutreach] = useState(false);

  const [restoredDraft, setRestoredDraft] = useState<boolean>(
    Boolean(
      !hasUrlPresets &&
        initialDraft &&
        (initialDraft.to ||
          initialDraft.subject ||
          initialDraft.body ||
          initialDraft.recipientId != null)
    )
  );

  const [v, setV] = useState({
    to: presetEmail || (!hasUrlPresets ? initialDraft?.to ?? "" : ""),
    subject: presetSubject || (!hasUrlPresets ? initialDraft?.subject ?? "" : ""),
    body: presetBody || (!hasUrlPresets ? initialDraft?.body ?? "" : ""),
  });
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [gateBlockedMessage, setGateBlockedMessage] = useState<string>("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (presetRecipientId != null || presetEmail || presetSubject || presetBody) {
      setRecipientId(presetRecipientId);
      setV((prev) => ({
        to: presetEmail || prev.to,
        subject: presetSubject || prev.subject,
        body: presetBody || prev.body,
      }));
      setGateBlockedMessage("");
    }
  }, [presetEmail, presetRecipientId, presetSubject, presetBody]);

  useEffect(() => {
    if (recipientId == null) {
      setRecipientProfile(null);
      return;
    }
    let cancelled = false;
    usersGetPublic(recipientId)
      .then((profile) => {
        if (!cancelled) setRecipientProfile(profile);
      })
      .catch(() => {
        if (!cancelled) setRecipientProfile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [recipientId]);

  const isRoleExempt =
    session.signedIn &&
    (session.role === "Admin" ||
      session.role === "Faculty" ||
      session.role === "Funder" ||
      session.role === "Rep");

  useEffect(() => {
    if (recipientId == null || !session.signedIn) {
      setProactiveGate(null);
      setCompletedInterviews([]);
      return;
    }
    let cancelled = false;
    facultyGetGateStatus(Number(recipientId))
      .then((status) => {
        if (!cancelled) setProactiveGate(status);
      })
      .catch(() => {
        if (!cancelled) setProactiveGate(null);
      });

    facultyInterviewsMe(Number(recipientId))
      .then((sessions) => {
        if (!cancelled) {
          setCompletedInterviews(sessions.filter((s) => s.status === "COMPLETED"));
        }
      })
      .catch(() => {
        if (!cancelled) setCompletedInterviews([]);
      });

    return () => {
      cancelled = true;
    };
  }, [recipientId, session.signedIn]);

  const bestInterview = useMemo(() => {
    if (completedInterviews.length === 0) return null;
    return completedInterviews.reduce((best, cur) =>
      (cur.overallScore ?? 0) >= (best.overallScore ?? 0) ? cur : best
    );
  }, [completedInterviews]);

  const showProactiveLock = Boolean(
    proactiveGate && !proactiveGate.dmUnlocked && !isRoleExempt
  );

  const isFacultyRecipient = Boolean(
    recipientId != null &&
      (recipientProfile?.roles?.includes("FACULTY") || proactiveGate != null)
  );

  const handleDraftGroundedInquiry = async () => {
    if (recipientId == null || draftingOutreach) return;
    setDraftingOutreach(true);
    try {
      const res = await aiCorrespondenceCopilot({
        mode: "CANDIDATE_OUTREACH",
        facultyId: recipientId,
        draftContext: v.body.trim() || undefined,
      });
      setOutreachCopilot(res);
      setV((prev) => ({
        ...prev,
        subject: prev.subject.trim() || res.suggestedSubject || prev.subject,
        body: prev.body.trim() || res.draftedMessage || prev.body,
      }));
      void refreshSubscription();
      toast("Grounded inquiry drafted from your reviews.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not draft grounded inquiry.", "err");
    } finally {
      setDraftingOutreach(false);
    }
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(COMPOSE_DRAFT_KEY, JSON.stringify({ ...v, recipientId }));
      setRestoredDraft(true);
      toast("Draft saved to this device.", "info");
    } catch {
      toast("Could not save draft.", "err");
    }
  };

  const clearDraft = () => {
    try {
      localStorage.removeItem(COMPOSE_DRAFT_KEY);
    } catch {}
    setRestoredDraft(false);
    setV({ to: "", subject: "", body: "" });
    if (presetRecipientId == null) setRecipientId(null);
    toast("Cleared saved draft.", "info");
  };

  const handleSend = async () => {
    if (sending) return;
    setFieldErr({});
    setGateBlockedMessage("");
    if (recipientId == null && !v.to.trim()) {
      setFieldErr({ to: "Recipient email is required." });
      return;
    }
    if (!v.subject.trim()) {
      setFieldErr({ subject: "Subject is required." });
      return;
    }
    if (!v.body.trim()) {
      setFieldErr({ body: "Please write your message." });
      return;
    }

    setSending(true);
    try {
      const scorecardId =
        attachScorecard && bestInterview?.id ? bestInterview.id : undefined;
      const payload =
        recipientId != null
          ? {
              recipientId,
              subject: v.subject.trim(),
              body: v.body.trim(),
              ...(scorecardId ? { interviewSessionId: scorecardId } : {}),
            }
          : {
              recipientEmail: v.to.trim(),
              subject: v.subject.trim(),
              body: v.body.trim(),
            };

      const created = await messagesCreate(payload);
      toast("Message sent.", "ok");
      try {
        localStorage.removeItem(COMPOSE_DRAFT_KEY);
      } catch {}
      onSent();
      window.location.hash = `#/messages/${created.id}`;
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 403 && !isRoleExempt) {
          setGateBlockedMessage(
            e.message ||
              "This professor requires you to complete their prerequisite readings before sending a direct message."
          );
        } else if (e.status === 404) {
          setFieldErr({ to: "No account found for that recipient." });
        } else if (e.fieldErrors) {
          setFieldErr(e.fieldErrors);
        } else {
          toast(e.message, "err");
        }
      } else {
        toast("Failed to send message.", "err");
      }
    } finally {
      setSending(false);
    }
  };

  const facultyTargetHref = gateBlockedMessage
    ? extractFacultyRoute(gateBlockedMessage, recipientId)
    : recipientId != null
    ? `#/faculty/${recipientId}`
    : "#/faculty";

  return (
    <div className="p-6 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--rule)]">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink)]">
            New message
          </h2>
          <p className="text-sm text-[var(--ink-soft)]">
            Write directly to a professor, representative, funder, or collaborator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFacultyRecipient && !showProactiveLock && (
            <button
              type="button"
              disabled={draftingOutreach}
              onClick={() => void handleDraftGroundedInquiry()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxford)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper))] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)] disabled:opacity-60 transition-colors"
            >
              <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {draftingOutreach
                  ? "Drafting..."
                  : "Draft Grounded Inquiry from My Reviews"}
              </span>
            </button>
          )}

          {restoredDraft && (
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 text-xs text-[var(--ink-soft)]">
              <span>Saved draft loaded</span>
              <button
                type="button"
                onClick={clearDraft}
                className="inline-flex items-center gap-1 font-semibold text-[var(--oxblood)] hover:underline"
              >
                <Trash2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                Clear
              </button>
            </div>
          )}
        </div>
      </div>

      {outreachCopilot && (
        <div className="rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_6%,var(--paper))] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--oxford)]">
              Correspondence Copilot · {outreachCopilot.headlineSummary}
            </span>
            <button
              type="button"
              onClick={() => {
                setV((prev) => ({
                  ...prev,
                  subject: outreachCopilot.suggestedSubject || prev.subject,
                  body: outreachCopilot.draftedMessage,
                }));
                toast("Inserted grounded draft into composer.", "ok");
              }}
              className="rounded-full bg-[var(--paper-raised)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] ring-1 ring-[var(--rule-strong)] hover:ring-[var(--oxford)]"
            >
              Use drafted message
            </button>
          </div>
          {outreachCopilot.talkingPoints.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--ink-soft)]">
              {outreachCopilot.talkingPoints.map((pt, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Proactive Faculty Prerequisite Reading Gate Callout */}
      {showProactiveLock && proactiveGate && recipientId != null && (
        <div
          role="status"
          className="rounded-2xl p-5 space-y-4"
          style={{
            background: "color-mix(in srgb, var(--oxford) 7%, var(--paper))",
            boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--oxford) 22%, transparent)",
          }}
        >
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-raised)] text-[var(--oxford)] ring-1 ring-[var(--rule)]"
            >
              <Lock className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="text-base font-semibold text-[var(--ink)]">
                Verify required paper reviews before messaging {proactiveGate.facultyName}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                You have completed {proactiveGate.readCount} of {proactiveGate.requiredCount}{" "}
                required {proactiveGate.requiredCount === 1 ? "reading" : "readings"}. Open any missing work directly below:
              </p>

              {proactiveGate.missingMaterials.length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {proactiveGate.missingMaterials.map((m) => (
                    <li key={m.id}>
                      <a
                        href={`#/faculty/${recipientId}?openMaterial=${m.id}`}
                        className="group flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--paper-raised)] px-3.5 py-2.5 text-xs ring-1 ring-[var(--rule)] hover:ring-[var(--oxford)] transition-all"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <BookOpen
                            className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] truncate">
                            {m.title}
                          </span>
                          <span className="text-[var(--ink-faint)] shrink-0">
                            · {formatMaterialType(m.materialType)}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] shrink-0">
                          Verify review
                          <ArrowRight className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-2">
                <PillLink href={`#/faculty/${recipientId}`} variant="accent">
                  Open Faculty Hub
                </PillLink>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fallback 403 Callout */}
      {gateBlockedMessage && (
        <div
          role="alert"
          className="rounded-2xl p-5 space-y-3"
          style={{
            background: "color-mix(in srgb, var(--oxford) 8%, var(--paper))",
            boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--oxford) 26%, transparent)",
          }}
        >
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-raised)] text-[var(--oxford)] ring-1 ring-[var(--rule)]"
            >
              <Lock className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1 space-y-2.5">
              <h3 className="text-base font-semibold text-[var(--ink)]">
                Required readings needed to message this professor
              </h3>
              <p className="text-sm leading-relaxed text-[var(--ink-soft)] whitespace-pre-line">
                {gateBlockedMessage}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <PillLink href={facultyTargetHref} variant="accent">
                  Complete required readings
                </PillLink>
                {facultyTargetHref !== "#/faculty" && (
                  <PillLink href="#/faculty" variant="ghost">
                    Browse all faculty
                  </PillLink>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Readiness Scorecard Attachment */}
      {bestInterview && !showProactiveLock && (
        <label className="flex items-start gap-3 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-4 cursor-pointer">
          <input
            type="checkbox"
            checked={attachScorecard}
            onChange={(e) => setAttachScorecard(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--oxford)]"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Award className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
              <span className="text-xs font-semibold text-[var(--ink)]">
                Attach Verified Viva Scorecard ({bestInterview.overallScore ?? 0}/100)
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
              Shares your verified paper review completion and Viva rubric privately with the professor.
            </p>
          </div>
        </label>
      )}

      {/* Form Fields */}
      <div className="space-y-5">
        {recipientId != null ? (
          <div className="rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--rule-strong)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold"
                style={{
                  background: "color-mix(in srgb, var(--oxford) 12%, var(--paper-raised))",
                  color: "var(--oxford)",
                }}
              >
                {getAcademicInitials(recipientProfile?.fullName ?? `User ${recipientId}`)}
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[var(--ink-faint)]">Recipient</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-[var(--ink)]">
                    {recipientProfile ? recipientProfile.fullName : `User #${recipientId}`}
                  </span>
                  {recipientProfile && (
                    <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                      {resolveRoleLabel(recipientProfile.roles)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
              {recipientProfile?.roles?.includes("FACULTY") && (
                <a
                  href={`#/faculty/${recipientId}`}
                  className="inline-flex items-center gap-1 text-[var(--oxford)] hover:underline"
                >
                  View Faculty Hub
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setRecipientId(null);
                  setProactiveGate(null);
                  setGateBlockedMessage("");
                }}
                className="text-[var(--ink-soft)] hover:text-[var(--ink)] underline"
              >
                Use email instead
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="compose-to" className="block text-sm font-medium text-[var(--ink)]">
              Recipient email
            </label>
            <input
              id="compose-to"
              type="email"
              value={v.to}
              onChange={(e) => {
                setV({ ...v, to: e.target.value });
                setGateBlockedMessage("");
              }}
              placeholder="recipient@university.edu"
              className="w-full rounded-xl bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
            />
            {fieldErr.to && (
              <p role="alert" className="text-xs font-medium" style={{ color: "var(--oxblood)" }}>
                {fieldErr.to}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor="compose-subject" className="block text-sm font-medium text-[var(--ink)]">
            Subject
          </label>
          <input
            id="compose-subject"
            value={v.subject}
            onChange={(e) => setV({ ...v, subject: e.target.value })}
            placeholder="Concise subject line"
            className="w-full rounded-xl bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
          />
          {fieldErr.subject && (
            <p role="alert" className="text-xs font-medium" style={{ color: "var(--oxblood)" }}>
              {fieldErr.subject}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="compose-body" className="block text-sm font-medium text-[var(--ink)]">
            Message
          </label>
          <textarea
            id="compose-body"
            rows={8}
            value={v.body}
            onChange={(e) => setV({ ...v, body: e.target.value })}
            placeholder="Write your message..."
            className="w-full resize-y rounded-xl bg-[var(--paper)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
          />
          {fieldErr.body && (
            <p role="alert" className="text-xs font-medium" style={{ color: "var(--oxblood)" }}>
              {fieldErr.body}
            </p>
          )}
        </div>
      </div>

      {/* Compose Footer */}
      <div className="pt-5 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-4">
        <a
          href="#/messages"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Back to inbox
        </a>

        <div className="flex flex-wrap items-center gap-2.5">
          <PillButton variant="ghost" onClick={saveDraft}>
            <span className="inline-flex items-center gap-1.5">
              <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Save draft
            </span>
          </PillButton>
          <PillButton
            variant="accent"
            withIcon={false}
            onClick={handleSend}
            disabled={sending}
          >
            <span className="inline-flex items-center gap-2">
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {sending ? "Sending..." : "Send message"}
            </span>
          </PillButton>
        </div>
      </div>
    </div>
  );
}
