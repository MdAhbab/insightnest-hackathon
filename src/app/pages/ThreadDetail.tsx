import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Eye,
  MessageSquare,
  Pencil,
  PenLine,
  Trash2,
} from "lucide-react";
import {
  aiGroundForumThread,
  type ForumGroundingResponse,
} from "../api/aiWorkflowsApi";
import { ApiError } from "../api/client";
import { forumCommentsCreate, type ForumCommentDto } from "../api/endpoints";
import { fmtDate } from "../api/format";
import { useSubscription } from "../providers/SubscriptionProvider";
import {
  type ForumQaThreadDto,
  forumCommentToggleAccept,
  forumCommentsDeleteQa,
  forumCommentsListSafe,
  forumThreadToggleUpvote,
  forumThreadsDeleteQa,
  forumThreadsGetQa,
  forumThreadsUpdateQa,
  parseThreadTags,
} from "../api/forumQaApi";
import {
  getAcademicInitials,
  ScholarlyMarkdown,
} from "../components/AcademicPrimitives";
import { ActionDrawer, Confirm } from "../components/ActionDrawer";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import { useToast } from "../components/Toast";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const THREAD_CATEGORIES = [
  "Methodology",
  "Admissions",
  "Scholarships",
  "Research",
  "Publishing",
  "Open Science",
] as const;

function safeThreadDate(iso?: string | null): string {
  if (!iso || !iso.trim()) return "Recent";
  return fmtDate(iso);
}

export default function ThreadDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const id = Number(params.id);

  const [thread, setThread] = useState<ForumQaThreadDto | null>(null);
  const [comments, setComments] = useState<ForumCommentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  const [reply, setReply] = useState("");
  const [replyTab, setReplyTab] = useState<"write" | "preview">("write");
  const [replyPending, setReplyPending] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [upvotePending, setUpvotePending] = useState(false);
  const [acceptPendingId, setAcceptPendingId] = useState<number | null>(null);

  // Embedded Agent 4A: Archive Literature Grounding state
  const [groundingPending, setGroundingPending] = useState(false);
  const [groundingError, setGroundingError] = useState("");
  const [groundingNeedPro, setGroundingNeedPro] = useState(false);
  const [groundingResult, setGroundingResult] = useState<ForumGroundingResponse | null>(null);

  // Edit & Delete thread / comment state
  const [editOpen, setEditOpen] = useState(false);
  const [editTab, setEditTab] = useState<"write" | "preview">("write");
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("Methodology");
  const [editTags, setEditTags] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editPending, setEditPending] = useState(false);
  const [editError, setEditError] = useState("");

  const [deleteThreadConfirm, setDeleteThreadConfirm] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<number | null>(null);

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid discussion identifier." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setGroundingResult(null);
    setGroundingError("");
    setGroundingNeedPro(false);
    try {
      const [t, c] = await Promise.all([forumThreadsGetQa(id), forumCommentsListSafe(id)]);
      setThread(t);
      setComments(c);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Failed to load discussion thread." });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Pin Accepted Solution FIRST at the top of answers
  const orderedComments = useMemo(() => {
    const acceptedId = thread?.acceptedCommentId;
    if (acceptedId == null) return comments;
    const accepted = comments.filter((c) => c.id === acceptedId);
    const others = comments.filter((c) => c.id !== acceptedId);
    return [...accepted, ...others];
  }, [comments, thread?.acceptedCommentId]);

  const handleUpvote = async () => {
    if (!thread) return;
    if (!session.signedIn) {
      toast("Sign in to upvote this question", "info");
      window.location.hash = `#/login?next=/forums/${thread.id}`;
      return;
    }
    if (upvotePending) return;
    setUpvotePending(true);
    try {
      const res = await forumThreadToggleUpvote(thread.id);
      setThread((prev) =>
        prev ? { ...prev, upvotedByMe: res.upvoted, upvoteCount: res.upvoteCount } : prev
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update upvote.", "err");
    } finally {
      setUpvotePending(false);
    }
  };

  const handleAcceptToggle = async (commentId: number) => {
    if (!thread) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/forums/${thread.id}`;
      return;
    }
    if (acceptPendingId != null) return;
    setAcceptPendingId(commentId);
    try {
      const updated = await forumCommentToggleAccept(thread.id, commentId);
      setThread(updated);
      toast(
        updated.acceptedCommentId === commentId
          ? "Pinned as accepted solution"
          : "Accepted solution removed",
        "ok"
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update accepted solution.", "err");
    } finally {
      setAcceptPendingId(null);
    }
  };

  const handleGroundReply = async () => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/forums/${id}`;
      return;
    }
    setGroundingPending(true);
    setGroundingError("");
    setGroundingNeedPro(false);
    try {
      const res = await aiGroundForumThread({
        threadId: id,
        draftPerspective: reply.trim() || undefined,
      });
      setGroundingResult(res);
      void refreshSubscription();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 402 || e.status === 403) {
          setGroundingNeedPro(true);
        }
        setGroundingError(e.message.replace(/\u2014/g, " - "));
      } else {
        setGroundingError("Could not retrieve archive literature grounding right now.");
      }
    } finally {
      setGroundingPending(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/forums/${id}`;
      return;
    }
    setReplyPending(true);
    setReplyError("");
    try {
      const newComment = await forumCommentsCreate(id, { body: reply.trim() });
      setComments((prev) => [...prev, newComment]);
      setReply("");
      setReplyTab("write");
      toast("Answer posted", "ok");
    } catch (e) {
      setReplyError(e instanceof ApiError ? e.message : "Failed to post answer.");
    } finally {
      setReplyPending(false);
    }
  };

  const openEditDrawer = () => {
    if (!thread) return;
    setEditTitle(thread.title);
    setEditCategory(thread.category || "Methodology");
    setEditTags(thread.tags ?? "");
    setEditBody(thread.body ?? "");
    setEditTab("write");
    setEditError("");
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!thread) return;
    if (!editTitle.trim() || !editBody.trim()) {
      setEditError("Question title and details are required.");
      return;
    }
    setEditPending(true);
    setEditError("");
    try {
      const updated = await forumThreadsUpdateQa(thread.id, {
        title: editTitle.trim(),
        body: editBody.trim(),
        category: editCategory.trim() || undefined,
        tags: editTags.trim() || undefined,
      });
      setThread(updated);
      setEditOpen(false);
      toast("Question updated", "ok");
    } catch (e) {
      setEditError(e instanceof ApiError ? e.message : "Could not update question.");
    } finally {
      setEditPending(false);
    }
  };

  const handleDeleteThread = async () => {
    if (!thread) return;
    try {
      await forumThreadsDeleteQa(thread.id);
      toast("Question deleted", "info");
      window.location.hash = "#/forums";
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not delete question.", "err");
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!thread) return;
    try {
      await forumCommentsDeleteQa(thread.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      if (thread.acceptedCommentId === commentId) {
        setThread((prev) => (prev ? { ...prev, acceptedCommentId: null } : prev));
      }
      toast("Answer deleted", "info");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not delete answer.", "err");
    }
  };

  const scrollToElement = (elId: string) => {
    const el = document.getElementById(elId);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loading) {
    return (
      <main className="min-h-[100dvh] pb-28 pt-28 sm:pt-32">
        <div
          className="mx-auto max-w-[960px] space-y-6 px-5 sm:px-8 motion-safe:animate-pulse"
          aria-busy="true"
        >
          <div className="h-4 w-32 rounded-full bg-[var(--paper-deep)]" />
          <BezelCard innerClassName="p-6 sm:p-8 space-y-4">
            <div className="h-4 w-40 rounded-full bg-[var(--paper-deep)]" />
            <div className="h-9 w-4/5 rounded-xl bg-[var(--paper-deep)]" />
            <div className="h-4 w-full rounded bg-[var(--paper-deep)]" />
          </BezelCard>
        </div>
      </main>
    );
  }

  if (error || !thread) {
    return (
      <main className="min-h-[100dvh] pb-28 pt-28 sm:pt-32">
        <div className="mx-auto max-w-[960px] px-5 sm:px-8">
          <a
            href="#/forums"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.7} />
            <span>Back to Academic Q&amp;A</span>
          </a>
          <div className="mt-10">
            <CleanEmptyState
              title={error?.status === 404 ? "Question not found" : "Unable to load question"}
              description={error?.message ?? "This discussion could not be found."}
              action={
                error?.status === 404 ? (
                  <PillLink href="#/forums" variant="primary">
                    Back to Academic Q&amp;A
                  </PillLink>
                ) : (
                  <PillButton variant="primary" withIcon={false} onClick={loadDetail}>
                    Try again
                  </PillButton>
                )
              }
            />
          </div>
        </div>
      </main>
    );
  }

  const totalReplies = comments.length;
  const tags = parseThreadTags(thread.tags);
  const upvoteCount = thread.upvoteCount ?? 0;
  const upvoted = Boolean(thread.upvotedByMe);
  const isSolved = thread.acceptedCommentId != null;

  const authorName = thread.author?.fullName ?? "Scholar";
  const authorRoles = thread.author?.roles ?? [];
  const isFacultyAuthor = authorRoles.includes("FACULTY");
  const isFunderAuthor = authorRoles.includes("FUNDER");
  const authorHref = isFacultyAuthor
    ? `#/faculty/${thread.author?.id}`
    : thread.author?.id
    ? `#/profile/${thread.author.id}`
    : undefined;

  const userRoles = session.user?.roles ?? [];
  const isAdmin = Boolean(session.signedIn && userRoles.includes("ADMIN"));
  const isThreadAuthor = Boolean(
    session.signedIn && session.user?.id != null && thread.author?.id === session.user.id
  );
  const canManageThread = isThreadAuthor || isAdmin;
  const canAcceptAnswer = Boolean(
    session.signedIn && (isThreadAuthor || userRoles.includes("FACULTY") || isAdmin)
  );

  return (
    <main className="min-h-[100dvh] pb-28 pt-28 sm:pt-32">
      <div className="mx-auto max-w-[960px] px-5 sm:px-8">
        <a
          href="#/forums"
          className="group inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--ink-soft)] transition-all hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
        >
          <ArrowLeft
            className="h-3.5 w-3.5 text-[var(--oxford)] transition-transform group-hover:-translate-x-0.5"
            strokeWidth={1.7}
          />
          <span>Back to Academic Q&amp;A</span>
        </a>

        {/* Opening Question Card */}
        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: FLUID_EASE }}
          className="mt-6"
        >
          <BezelCard innerClassName="p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                {isSolved && (
                  <button
                    type="button"
                    onClick={() => scrollToElement(`comment-${thread.acceptedCommentId}`)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-3 py-1 font-semibold text-[var(--moss)] ring-1 ring-[color-mix(in_srgb,var(--moss)_32%,transparent)] transition-opacity hover:opacity-85"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Solved · Jump to accepted answer</span>
                  </button>
                )}
                {thread.category && (
                  <a
                    href={`#/forums?category=${encodeURIComponent(thread.category)}`}
                    className="font-semibold text-[var(--oxford)] hover:underline"
                  >
                    {thread.category}
                  </a>
                )}
                <span className="text-[var(--ink-faint)]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                  {safeThreadDate(thread.createdAt)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleUpvote}
                  disabled={upvotePending}
                  aria-pressed={upvoted}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-mono text-xs font-semibold tabular-nums transition-all active:scale-[0.97] disabled:opacity-60 ${
                    upvoted
                      ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                      : "bg-[var(--paper-deep)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                  }`}
                >
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{upvoted ? "Upvoted" : "Upvote"}</span>
                  <span>{upvoteCount}</span>
                </button>

                {canManageThread && (
                  <>
                    <button
                      type="button"
                      onClick={openEditDrawer}
                      aria-label="Edit question"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteThreadConfirm(true)}
                      aria-label="Delete question"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[var(--paper-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--oxblood)] hover:bg-[color-mix(in_srgb,var(--oxblood)_10%,var(--paper-raised))]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Delete</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <h1 className="editorial-display mt-4 text-balance text-2xl text-[var(--ink)] sm:text-[2.25rem]">
              {thread.title}
            </h1>

            <div className="mt-4 flex items-center gap-2.5 text-sm text-[var(--ink-soft)]">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] font-mono text-xs font-semibold text-[var(--oxford)]">
                {getAcademicInitials(authorName)}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span>Asked by</span>
                {authorHref ? (
                  <a
                    href={authorHref}
                    className="font-semibold text-[var(--ink)] hover:text-[var(--oxford)] hover:underline"
                  >
                    {authorName}
                  </a>
                ) : (
                  <strong className="font-semibold text-[var(--ink)]">{authorName}</strong>
                )}
                {isFacultyAuthor && (
                  <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--oxford)]">
                    Faculty
                  </span>
                )}
                {!isFacultyAuthor && isFunderAuthor && (
                  <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--moss)]">
                    Funder
                  </span>
                )}
              </div>
            </div>

            <div className="mt-6 border-t border-[var(--rule)] pt-6 max-w-[65ch]">
              <ScholarlyMarkdown content={thread.body || "No additional details provided."} />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-5">
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <a
                    key={tag}
                    href={`#/forums?tag=${encodeURIComponent(tag)}`}
                    className="rounded-full bg-[var(--paper-deep)] px-3 py-1 text-xs font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
                  >
                    #{tag}
                  </a>
                ))}
              </div>

              <button
                type="button"
                onClick={() => scrollToElement("reply-composer")}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--paper-deep)]"
              >
                Write an answer
              </button>
            </div>
          </BezelCard>
        </motion.section>

        {/* Answers Section (Accepted Solution Pinned First) */}
        <section className="mt-11">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="serif text-2xl font-medium tracking-tight text-[var(--ink)]">
                Answers &amp; peer replies
              </h2>
              <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--ink-soft)]">
                {totalReplies}
              </span>
            </div>
            {canAcceptAnswer && totalReplies > 0 && (
              <span className="text-xs text-[var(--ink-faint)]">
                Accepted answers are pinned at the top of this thread
              </span>
            )}
          </div>

          {orderedComments.length === 0 ? (
            <div className="mt-6">
              <CleanEmptyState
                title="No answers yet"
                description="Share methodology advice, cited papers, or a step-by-step solution below."
              />
            </div>
          ) : (
            <ul className="mt-6 space-y-5">
              {orderedComments.map((comment, idx) => {
                const cRoles = comment.author?.roles ?? [];
                const isFac = cRoles.includes("FACULTY");
                const isFnd = cRoles.includes("FUNDER");
                const isAccepted =
                  thread.acceptedCommentId != null && thread.acceptedCommentId === comment.id;
                const isBusy = acceptPendingId === comment.id;
                const commenterName = comment.author?.fullName ?? "Scholar";
                const commenterHref = isFac
                  ? `#/faculty/${comment.author?.id}`
                  : comment.author?.id
                  ? `#/profile/${comment.author.id}`
                  : undefined;

                const canDeleteAnswer = Boolean(
                  session.signedIn &&
                    (comment.author?.id === session.user?.id || isThreadAuthor || isAdmin)
                );

                return (
                  <li key={comment.id ?? idx} id={`comment-${comment.id}`} className="scroll-mt-28">
                    <div
                      className="bezel-outer"
                      style={
                        isAccepted
                          ? {
                              background: "color-mix(in srgb, var(--moss) 11%, transparent)",
                              boxShadow:
                                "inset 0 0 0 1px color-mix(in srgb, var(--moss) 42%, transparent)",
                            }
                          : undefined
                      }
                    >
                      <div
                        className="bezel-inner p-6 sm:p-7"
                        style={
                          isAccepted
                            ? {
                                boxShadow:
                                  "inset 0 0 0 1px color-mix(in srgb, var(--moss) 32%, transparent), var(--bezel-shadow)",
                              }
                            : undefined
                        }
                      >
                        {isAccepted && (
                          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--rule)] pb-3.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--moss)_13%,var(--paper-raised))] px-3 py-1 text-xs font-semibold text-[var(--moss)]">
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>
                                {isFac ? "Pinned · Accepted faculty solution" : "Pinned · Accepted solution"}
                              </span>
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] font-mono text-xs font-semibold text-[var(--oxford)]">
                              {getAcademicInitials(commenterName)}
                            </div>
                            {commenterHref ? (
                              <a
                                href={commenterHref}
                                className="truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)] hover:underline"
                              >
                                {commenterName}
                              </a>
                            ) : (
                              <span className="truncate text-sm font-semibold text-[var(--ink)]">
                                {commenterName}
                              </span>
                            )}
                            {isFac && (
                              <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--oxford)]">
                                Faculty
                              </span>
                            )}
                            {!isFac && isFnd && (
                              <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--moss)]">
                                Funder
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                              {safeThreadDate(comment.createdAt)}
                            </span>
                            {canDeleteAnswer && comment.id != null && (
                              <button
                                type="button"
                                onClick={() => setDeletingCommentId(comment.id)}
                                aria-label="Delete answer"
                                className="rounded-full p-1 text-[var(--ink-faint)] transition-colors hover:text-[var(--oxblood)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 max-w-[65ch]">
                          <ScholarlyMarkdown content={comment.body || ""} />
                        </div>

                        {canAcceptAnswer && comment.id != null && (
                          <div className="mt-5 flex justify-end border-t border-[var(--rule)] pt-4">
                            <button
                              type="button"
                              onClick={() => handleAcceptToggle(comment.id)}
                              disabled={isBusy}
                              aria-pressed={isAccepted}
                              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.97] disabled:opacity-60 ${
                                isAccepted
                                  ? "bg-[color-mix(in_srgb,var(--moss)_14%,var(--paper-raised))] text-[var(--moss)] ring-1 ring-[color-mix(in_srgb,var(--moss)_40%,transparent)]"
                                  : "text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>
                                {isBusy
                                  ? "Saving..."
                                  : isAccepted
                                  ? "Accepted solution"
                                  : "Accept solution"}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Answer Composer */}
        <section id="reply-composer" className="mt-12 scroll-mt-28 space-y-5">
          {session.signedIn && (
            <BezelCard innerClassName="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                    Vector-RAG Literature Grounding
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                    Retrieve semantically matched archive papers, faculty guides, and methodological checks before posting your reply.
                  </p>
                </div>
                <PillButton
                  type="button"
                  variant="ghost"
                  withIcon={false}
                  disabled={groundingPending}
                  onClick={() => void handleGroundReply()}
                  className="shrink-0 !text-xs"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                    <span>
                      {groundingPending
                        ? "Searching archive vectors..."
                        : "Ground Reply in Archive Literature"}
                    </span>
                  </span>
                </PillButton>
              </div>

              {groundingError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_8%,var(--paper))] px-3.5 py-2.5 text-xs text-[var(--oxblood)] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{groundingError}</span>
                  {groundingNeedPro && (
                    <a
                      href="#/pricing"
                      className="font-semibold text-[var(--oxford)] underline underline-offset-2"
                    >
                      Upgrade to Researcher Pro -&gt;
                    </a>
                  )}
                </div>
              )}

              {groundingResult && (
                <div className="space-y-4 border-t border-[var(--rule)] pt-4">
                  {groundingResult.citedSources.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Retrieved archive sources
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {groundingResult.citedSources.map((src) => (
                          <a
                            key={`${src.entityType}-${src.entityId}-${src.index}`}
                            href={src.route}
                            className="group flex items-start justify-between gap-2.5 rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-3 text-left transition-colors hover:border-[var(--oxford)]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[11px] font-bold text-[var(--oxford)] tabular-nums">
                                  [{src.index}]
                                </span>
                                <span className="truncate text-xs font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)]">
                                  {src.title.replace(/\u2014/g, " - ")}
                                </span>
                              </div>
                              {src.subtitle && (
                                <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
                                  {src.subtitle.replace(/\u2014/g, " - ")}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--oxford)] tabular-nums">
                              {Math.round(src.similarityPercent)}%
                              <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} />
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {groundingResult.methodologicalChecklist.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Methodological checklist
                      </div>
                      <ul className="space-y-1">
                        {groundingResult.methodologicalChecklist.map((chk, idx) => (
                          <li key={idx} className="text-xs leading-relaxed text-[var(--ink-soft)]">
                            · {chk.replace(/\u2014/g, " - ")}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {groundingResult.synthesizedReply && (
                    <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--ink)]">
                          Literature-grounded draft reply
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setReply(groundingResult.synthesizedReply.replace(/\u2014/g, " - "));
                            setReplyTab("write");
                            toast("Loaded literature-grounded draft into reply composer", "ok");
                          }}
                          className="rounded-full bg-[var(--oxford)] px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                        >
                          Use as Reply Draft
                        </button>
                      </div>
                      <div className="text-xs leading-relaxed text-[var(--ink-soft)]">
                        <ScholarlyMarkdown
                          content={groundingResult.synthesizedReply.replace(/\u2014/g, " - ")}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </BezelCard>
          )}

          {session.signedIn ? (
            <BezelCard innerClassName="p-6 sm:p-7">
              <form onSubmit={handleReply} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label
                      htmlFor="thread-reply"
                      className="serif text-lg font-medium text-[var(--ink)]"
                    >
                      Contribute an answer
                    </label>
                    <p className="text-xs text-[var(--ink-faint)]">
                      Posting as {session.name} · Markdown &amp; code blocks supported
                    </p>
                  </div>
                  <div className="inline-flex rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
                    <button
                      type="button"
                      onClick={() => setReplyTab("write")}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                        replyTab === "write"
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)]"
                      }`}
                    >
                      <PenLine className="h-3 w-3" strokeWidth={1.75} />
                      <span>Write</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTab("preview")}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                        replyTab === "preview"
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)]"
                      }`}
                    >
                      <Eye className="h-3 w-3" strokeWidth={1.75} />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>

                {replyTab === "write" ? (
                  <textarea
                    id="thread-reply"
                    rows={5}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Provide methodological reasoning, literature references, or reproducible snippets..."
                    className="w-full rounded-xl bg-[var(--paper)] p-4 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                  />
                ) : (
                  <div className="min-h-[140px] rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                    {reply.trim() ? (
                      <ScholarlyMarkdown content={reply} />
                    ) : (
                      <p className="text-sm text-[var(--ink-faint)]">
                        Write your answer first to preview formatted Markdown.
                      </p>
                    )}
                  </div>
                )}

                {replyError && (
                  <div role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                    {replyError}
                  </div>
                )}
                <div className="flex justify-end">
                  <PillButton
                    type="submit"
                    variant="accent"
                    withIcon={false}
                    disabled={replyPending || !reply.trim()}
                  >
                    {replyPending ? "Posting..." : "Post answer"}
                  </PillButton>
                </div>
              </form>
            </BezelCard>
          ) : (
            <BezelCard innerClassName="p-7 text-center">
              <MessageSquare
                className="mx-auto h-5 w-5 text-[var(--oxford)]"
                strokeWidth={1.7}
              />
              <p className="mt-2.5 text-sm text-[var(--ink-soft)]">
                Sign in to contribute an answer or upvote this question.
              </p>
              <div className="mt-4 flex justify-center">
                <PillLink href={`#/login?next=/forums/${id}`} variant="primary">
                  Sign in to answer
                </PillLink>
              </div>
            </BezelCard>
          )}
        </section>
      </div>

      {/* Edit Question Drawer */}
      <ActionDrawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        kicker="Edit Question"
        title="Update discussion question"
        footer={
          <>
            <PillButton variant="ghost" withIcon={false} onClick={() => setEditOpen(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={editPending}
              onClick={handleSaveEdit}
            >
              {editPending ? "Saving..." : "Save changes"}
            </PillButton>
          </>
        }
      >
        <div className="space-y-5">
          {editError && (
            <div
              role="alert"
              className="rounded-xl bg-[color-mix(in_srgb,var(--oxblood)_10%,var(--paper-raised))] px-4 py-3 text-sm font-medium text-[var(--oxblood)] ring-1 ring-[color-mix(in_srgb,var(--oxblood)_30%,transparent)]"
            >
              {editError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="edit-q-title" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Question title <span className="text-[var(--oxblood)]">*</span>
            </label>
            <input
              id="edit-q-title"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Category
            </span>
            <div className="flex flex-wrap gap-2">
              {THREAD_CATEGORIES.map((cat) => {
                const active = editCategory.toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setEditCategory(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--oxford)] text-white"
                        : "bg-[var(--paper)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)]"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-q-tags" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Topic tags
            </label>
            <input
              id="edit-q-tags"
              value={editTags}
              onChange={(e) => setEditTags(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          <div className="space-y-2.5">
            <div className="inline-flex rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
              <button
                type="button"
                onClick={() => setEditTab("write")}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                  editTab === "write"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)]"
                }`}
              >
                <PenLine className="h-3 w-3" strokeWidth={1.75} />
                <span>Write</span>
              </button>
              <button
                type="button"
                onClick={() => setEditTab("preview")}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                  editTab === "preview"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)]"
                }`}
              >
                <Eye className="h-3 w-3" strokeWidth={1.75} />
                <span>Preview</span>
              </button>
            </div>

            {editTab === "write" ? (
              <textarea
                rows={7}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full rounded-xl bg-[var(--paper)] p-3.5 text-[16px] leading-relaxed text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              />
            ) : (
              <div className="min-h-[160px] rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                <ScholarlyMarkdown content={editBody} />
              </div>
            )}
          </div>
        </div>
      </ActionDrawer>

      <Confirm
        open={deleteThreadConfirm}
        onClose={() => setDeleteThreadConfirm(false)}
        onConfirm={handleDeleteThread}
        title="Delete this question?"
        body="This discussion thread and all contributed answers will be permanently deleted."
        confirmLabel="Delete question"
        danger
      />

      <Confirm
        open={deletingCommentId != null}
        onClose={() => setDeletingCommentId(null)}
        onConfirm={() => {
          if (deletingCommentId != null) {
            void handleDeleteComment(deletingCommentId);
          }
        }}
        title="Delete this answer?"
        body="This answer will be permanently removed from the discussion."
        confirmLabel="Delete answer"
        danger
      />
    </main>
  );
}
