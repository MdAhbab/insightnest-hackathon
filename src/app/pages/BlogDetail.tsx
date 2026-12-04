import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Clock,
  Eye,
  FlaskConical,
  Heart,
  HeartHandshake,
  List,
  MessageSquare,
  Pencil,
  PenLine,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import { researchList, type ResearchProjectDto } from "../api/endpoints";
import {
  fundingListCampaigns,
  type FundingCampaignSummaryDto,
} from "../api/fundingApi";
import {
  type BlogCategory,
  type BlogCommentDto,
  type BlogPostDto,
  blogCategoryLabel,
  blogsAddComment,
  blogsDelete,
  blogsDeleteComment,
  blogsGet,
  blogsListComments,
  blogsToggleLike,
  blogsUpdate,
  communityFollow,
  communityUnfollow,
} from "../api/communityApi";
import {
  CitationBlock,
  extractMarkdownHeadings,
  getAcademicInitials,
  ScholarlyMarkdown,
} from "../components/AcademicPrimitives";
import { ActionDrawer, Confirm } from "../components/ActionDrawer";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import {
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const EDIT_CATEGORIES: { value: BlogCategory; label: string }[] = [
  { value: "RESEARCH_NOTE", label: "Research Note" },
  { value: "METHODOLOGY", label: "Methodology" },
  { value: "LAB_STORY", label: "Lab Story" },
  { value: "CAREER_GUIDE", label: "Career Guide" },
  { value: "OPEN_SCIENCE", label: "Open Science" },
];

function safePostDate(iso?: string | null): string {
  if (!iso || !iso.trim()) return "Recent";
  return fmtDate(iso);
}

export default function BlogDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const { isSaved, toggle: toggleSaved } = useSavedItems();
  const id = Number(params.id);

  const articleRef = useRef<HTMLDivElement>(null);
  const [readProgress, setReadProgress] = useState(0);

  const [post, setPost] = useState<BlogPostDto | null>(null);
  const [comments, setComments] = useState<BlogCommentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  const [likePending, setLikePending] = useState(false);
  const [followPending, setFollowPending] = useState(false);

  const [commentBody, setCommentBody] = useState("");
  const [commentPending, setCommentPending] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [deletingCommentId, setDeletingCommentId] = useState<number | null>(null);

  // Edit & Delete post state
  const [editOpen, setEditOpen] = useState(false);
  const [editTab, setEditTab] = useState<"write" | "preview">("write");
  const [editPending, setEditPending] = useState(false);
  const [editError, setEditError] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState<BlogCategory>("RESEARCH_NOTE");
  const [editInstitution, setEditInstitution] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editProjectId, setEditProjectId] = useState("");
  const [editCampaignId, setEditCampaignId] = useState("");

  const [projectOptions, setProjectOptions] = useState<ResearchProjectDto[]>([]);
  const [campaignOptions, setCampaignOptions] = useState<FundingCampaignSummaryDto[]>([]);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickersLoaded, setPickersLoaded] = useState(false);

  const [deletePostConfirm, setDeletePostConfirm] = useState(false);

  const load = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid blog post identifier." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [article, thread] = await Promise.all([blogsGet(id), blogsListComments(id)]);
      setPost(article);
      setComments(thread);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Could not load academic dispatch." });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Top reading progress hairline tracking
  useEffect(() => {
    let raf = 0;
    const updateProgress = () => {
      const el = articleRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const scrollable = Math.max(1, rect.height - viewportH * 0.45);
      const consumed = Math.max(0, -rect.top + viewportH * 0.25);
      setReadProgress(Math.min(1, Math.max(0, consumed / scrollable)));
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(updateProgress);
    };
    updateProgress();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [post]);

  const headings = useMemo(
    () => extractMarkdownHeadings(post?.bodyMarkdown ?? ""),
    [post?.bodyMarkdown]
  );

  const ensurePickersLoaded = useCallback(async () => {
    if (pickersLoaded) return;
    setPickersLoaded(true);
    const [projRes, campRes] = await Promise.allSettled([
      researchList({ page: 0, size: 60 }),
      fundingListCampaigns(),
    ]);
    if (projRes.status === "fulfilled") setProjectOptions(projRes.value.content);
    if (campRes.status === "fulfilled") setCampaignOptions(campRes.value);
  }, [pickersLoaded]);

  const openEditDrawer = () => {
    if (!post) return;
    setEditTitle(post.title);
    setEditCategory(post.category);
    setEditInstitution(post.institution ?? "");
    setEditSummary(post.summary);
    setEditTags(post.tags.join(", "));
    setEditBody(post.bodyMarkdown);
    setEditProjectId(post.linkedProjectId != null ? String(post.linkedProjectId) : "");
    setEditCampaignId(post.linkedCampaignId != null ? String(post.linkedCampaignId) : "");
    setEditTab("write");
    setEditError("");
    setEditOpen(true);
    void ensurePickersLoaded();
  };

  const handleSaveEdit = async () => {
    if (!post) return;
    if (!editTitle.trim() || !editSummary.trim() || !editBody.trim()) {
      setEditError("Title, summary, and Markdown body are required.");
      return;
    }
    setEditPending(true);
    setEditError("");
    try {
      const updated = await blogsUpdate(post.id, {
        title: editTitle.trim(),
        summary: editSummary.trim(),
        bodyMarkdown: editBody.trim(),
        category: editCategory,
        tags: editTags.trim() || undefined,
        institution: editInstitution.trim() || undefined,
        linkedProjectId: editProjectId ? Number(editProjectId) : null,
        linkedCampaignId: editCampaignId ? Number(editCampaignId) : null,
      });
      setPost(updated);
      setEditOpen(false);
      toast("Dispatch updated", "ok");
    } catch (e) {
      setEditError(e instanceof ApiError ? e.message : "Could not update dispatch.");
    } finally {
      setEditPending(false);
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    try {
      await blogsDelete(post.id);
      toast("Dispatch deleted", "info");
      window.location.hash = "#/blogs";
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not delete dispatch.", "err");
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!post) return;
    try {
      await blogsDeleteComment(post.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setPost((prev) =>
        prev ? { ...prev, commentsCount: Math.max(0, prev.commentsCount - 1) } : prev
      );
      toast("Comment removed", "info");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not delete comment.", "err");
    }
  };

  const handleToggleLike = async () => {
    if (!post) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/blogs/${id}`;
      return;
    }
    if (likePending) return;
    setLikePending(true);
    try {
      const res = await blogsToggleLike(post.id);
      setPost((prev) =>
        prev ? { ...prev, likedByMe: res.liked, likesCount: res.likesCount } : prev
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update appreciation.", "err");
    } finally {
      setLikePending(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!post) return;
    const wasSaved = isSaved("BLOG_POST", post.id);
    await toggleSaved("BLOG_POST", post.id, {
      title: post.title,
      subtitle: post.institution ?? post.author?.fullName ?? "Academic Dispatch",
      route: `#/blogs/${post.id}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed from saved notes" : "Saved note to your reading list",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const handleToggleFollow = async () => {
    if (!post?.author) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/blogs/${id}`;
      return;
    }
    if (followPending) return;
    setFollowPending(true);
    try {
      const res = post.followingAuthor
        ? await communityUnfollow(post.author.id)
        : await communityFollow(post.author.id);
      setPost((prev) =>
        prev
          ? {
              ...prev,
              followingAuthor: res.following,
              authorFollowerCount: res.followerCount,
            }
          : prev
      );
      toast(
        res.following
          ? `Following ${post.author.fullName}`
          : `Unfollowed ${post.author.fullName}`,
        res.following ? "ok" : "info"
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update follow status.", "err");
    } finally {
      setFollowPending(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/blogs/${id}`;
      return;
    }
    setCommentPending(true);
    setCommentError("");
    try {
      const created = await blogsAddComment(id, commentBody.trim());
      setComments((prev) => [...prev, created]);
      setPost((prev) => (prev ? { ...prev, commentsCount: prev.commentsCount + 1 } : prev));
      setCommentBody("");
      toast("Comment posted", "ok");
    } catch (e) {
      setCommentError(e instanceof ApiError ? e.message : "Failed to post comment.");
    } finally {
      setCommentPending(false);
    }
  };

  const filteredProjects = useMemo(() => {
    const term = pickerSearch.trim().toLowerCase();
    if (!term) return projectOptions;
    return projectOptions.filter(
      (p) =>
        p.title.toLowerCase().includes(term) ||
        (p.institution ?? "").toLowerCase().includes(term) ||
        String(p.id) === editProjectId
    );
  }, [projectOptions, pickerSearch, editProjectId]);

  const filteredCampaigns = useMemo(() => {
    const term = pickerSearch.trim().toLowerCase();
    if (!term) return campaignOptions;
    return campaignOptions.filter(
      (c) =>
        c.title.toLowerCase().includes(term) ||
        (c.institution ?? "").toLowerCase().includes(term) ||
        String(c.id) === editCampaignId
    );
  }, [campaignOptions, pickerSearch, editCampaignId]);

  if (loading) {
    return (
      <main className="min-h-[100dvh] pb-28 pt-28 sm:pt-32">
        <div
          className="mx-auto max-w-[1280px] space-y-6 px-5 sm:px-8 motion-safe:animate-pulse"
          aria-busy="true"
        >
          <div className="h-4 w-32 rounded-full bg-[var(--paper-deep)]" />
          <div className="h-10 w-3/4 rounded-xl bg-[var(--paper-deep)]" />
          <div className="h-5 w-2/3 rounded bg-[var(--paper-deep)]" />
        </div>
      </main>
    );
  }

  if (error || !post) {
    return (
      <main className="min-h-[100dvh] pb-28 pt-28 sm:pt-32">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <a
            href="#/blogs"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.7} />
            <span>Back to Academic blogs</span>
          </a>
          <div className="mt-10">
            <CleanEmptyState
              title={error?.status === 404 ? "Article not found" : "Unable to load article"}
              description={error?.message ?? "This dispatch may have been moved or removed."}
              action={
                <PillLink href="#/blogs" variant="primary">
                  Back to academic blogs
                </PillLink>
              }
            />
          </div>
        </div>
      </main>
    );
  }

  const authorName = post.author?.fullName ?? "Researcher";
  const isFacultyAuthor = Boolean(post.author?.roles?.includes("FACULTY"));
  const isSelfAuthor = Boolean(session.signedIn && session.user?.id === post.author?.id);
  const isAdmin = Boolean(session.signedIn && session.user?.roles?.includes("ADMIN"));
  const canManagePost = isSelfAuthor || isAdmin;

  const authorHref = isFacultyAuthor
    ? `#/faculty/${post.author?.id}`
    : post.author
    ? `#/profile/${post.author.id}`
    : undefined;

  const saved = isSaved("BLOG_POST", post.id);
  const refCode = `BLG-${String(post.id).padStart(4, "0")}`;
  const dateDisplay = safePostDate(post.createdAt);
  const pubYear = dateDisplay.match(/^(\d{4})/)?.[1] ?? new Date().getFullYear();

  return (
    <main className="min-h-[100dvh] pb-28 pt-28 sm:pt-32">
      {/* Fixed Reading Progress Hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[75] h-[3px] bg-transparent"
      >
        <div
          className="h-full origin-left transition-transform duration-150 ease-out"
          style={{
            transform: `scaleX(${readProgress})`,
            background: "linear-gradient(90deg, var(--oxford) 0%, #4F46E5 55%, var(--moss) 100%)",
          }}
        />
      </div>

      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Back Link */}
        <a
          href="#/blogs"
          className="group inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--ink-soft)] transition-all hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
        >
          <ArrowLeft
            className="h-3.5 w-3.5 text-[var(--oxford)] transition-transform group-hover:-translate-x-0.5"
            strokeWidth={1.7}
          />
          <span>Back to Academic blogs</span>
        </a>

        {/* 8 / 4 Journal Layout */}
        <div className="mt-8 grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {/* Primary Reading Column (8 cols) */}
          <article ref={articleRef} className="min-w-0 lg:col-span-8">
            <motion.header
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: FLUID_EASE }}
            >
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-semibold text-[var(--oxford)]">
                  {blogCategoryLabel(post.category)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[var(--ink-soft)] tabular-nums">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.7} />
                  {post.readMinutes} min read
                </span>
                <span className="text-[var(--ink-faint)]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                  {dateDisplay}
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                  ({refCode})
                </span>
              </div>

              <h1 className="editorial-display mt-4 max-w-[26ch] text-balance text-3xl text-[var(--ink)] sm:text-[2.75rem]">
                {post.title}
              </h1>

              <p className="mt-4 max-w-[65ch] text-lg leading-relaxed text-[var(--ink-soft)]">
                {post.summary}
              </p>

              {/* Author & Action Bar */}
              <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-y border-[var(--rule)] py-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] font-mono text-sm font-semibold text-[var(--oxford)]">
                    {getAcademicInitials(authorName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      {authorHref ? (
                        <a
                          href={authorHref}
                          className="truncate transition-colors hover:text-[var(--oxford)]"
                        >
                          {authorName}
                        </a>
                      ) : (
                        <span className="truncate">{authorName}</span>
                      )}
                      {isFacultyAuthor && (
                        <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--oxford)]">
                          Faculty
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-[var(--ink-soft)]">
                      {post.institution ?? "InsightNest Scholar"} ·{" "}
                      <span className="font-mono tabular-nums">{post.authorFollowerCount}</span>{" "}
                      {post.authorFollowerCount === 1 ? "follower" : "followers"}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {post.author && !isSelfAuthor && (
                    <button
                      type="button"
                      disabled={followPending}
                      onClick={handleToggleFollow}
                      aria-pressed={post.followingAuthor}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.97] disabled:opacity-60 ${
                        post.followingAuthor
                          ? "bg-[var(--paper-deep)] text-[var(--ink)] ring-1 ring-[var(--rule)]"
                          : "bg-[var(--ink)] text-[var(--paper)]"
                      }`}
                    >
                      {post.followingAuthor ? (
                        <>
                          <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleBookmark}
                    aria-pressed={saved}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.97] ${
                      saved
                        ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                        : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Bookmark
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      fill={saved ? "currentColor" : "none"}
                    />
                    <span>{saved ? "Saved" : "Bookmark"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={likePending}
                    onClick={handleToggleLike}
                    aria-pressed={post.likedByMe}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 font-mono text-xs font-semibold tabular-nums transition-all active:scale-[0.97] disabled:opacity-60 ${
                      post.likedByMe
                        ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                        : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Heart
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      fill={post.likedByMe ? "currentColor" : "none"}
                    />
                    <span>{post.likesCount}</span>
                  </button>

                  {canManagePost && (
                    <>
                      <button
                        type="button"
                        onClick={openEditDrawer}
                        aria-label="Edit dispatch"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 py-2 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletePostConfirm(true)}
                        aria-label="Delete dispatch"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[var(--paper-raised)] px-3 py-2 text-xs font-semibold text-[var(--oxblood)] transition-colors hover:bg-[color-mix(in_srgb,var(--oxblood)_10%,var(--paper-raised))]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.header>

            {/* Documentary Editorial Figure Plate */}
            <figure className="mt-7 overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
              <div className="aspect-[21/9] max-h-[260px] w-full overflow-hidden">
                <img
                  src={resolveDisciplineEditorialImage(
                    `${post.category} ${post.tags.join(" ")} ${post.title}`,
                    post.id
                  )}
                  alt={`${post.title} editorial dispatch plate`}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = fallbackLabImageBySeed(post.id);
                  }}
                  className="h-full w-full object-cover"
                />
              </div>
              <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-2 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                <span className="truncate">
                  {refCode} · {blogCategoryLabel(post.category)}
                  {post.institution ? ` · ${post.institution}` : ""}
                </span>
                <span className="shrink-0">{post.readMinutes} min read</span>
              </figcaption>
            </figure>

            {/* 65ch Journal-Grade Scholarly Markdown Prose */}
            <div className="mt-8 max-w-[65ch]">
              <ScholarlyMarkdown content={post.bodyMarkdown} />
            </div>

            {/* Topic Tags & Appreciation Footer */}
            <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-6">
              <div className="flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <a
                    key={tag}
                    href={`#/blogs?tag=${encodeURIComponent(tag)}`}
                    className="rounded-full bg-[var(--paper-deep)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
                  >
                    #{tag}
                  </a>
                ))}
              </div>

              <button
                type="button"
                disabled={likePending}
                onClick={handleToggleLike}
                aria-pressed={post.likedByMe}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-mono text-xs font-semibold tabular-nums transition-all active:scale-[0.97] ${
                  post.likedByMe
                    ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                    : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                }`}
              >
                <Heart
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  fill={post.likedByMe ? "currentColor" : "none"}
                />
                <span>
                  {post.likesCount} {post.likesCount === 1 ? "appreciation" : "appreciations"}
                </span>
              </button>
            </div>

            {/* Discussion Comments */}
            <section className="mt-14 border-t border-[var(--rule)] pt-10">
              <div className="flex items-center gap-2.5">
                <h2 className="serif text-2xl font-medium tracking-tight text-[var(--ink)]">
                  Peer discussion
                </h2>
                <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--ink-soft)]">
                  {comments.length}
                </span>
              </div>

              <div className="mt-6">
                {session.signedIn ? (
                  <BezelCard innerClassName="p-5 sm:p-6">
                    <form onSubmit={handlePostComment} className="space-y-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <label
                          htmlFor="blog-comment"
                          className="text-sm font-medium text-[var(--ink)]"
                        >
                          Add a scholarly note or question
                        </label>
                        <span className="text-xs text-[var(--ink-faint)]">
                          Posting as {session.name}
                        </span>
                      </div>
                      <textarea
                        id="blog-comment"
                        rows={3}
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        placeholder="Share a methodological question, replication observation, or related reference..."
                        className="w-full rounded-xl bg-[var(--paper)] p-3.5 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                      />
                      {commentError && (
                        <div role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                          {commentError}
                        </div>
                      )}
                      <div className="flex justify-end">
                        <PillButton
                          type="submit"
                          variant="accent"
                          withIcon={false}
                          disabled={commentPending || !commentBody.trim()}
                        >
                          {commentPending ? "Posting..." : "Post comment"}
                        </PillButton>
                      </div>
                    </form>
                  </BezelCard>
                ) : (
                  <BezelCard innerClassName="p-6 text-center">
                    <MessageSquare
                      className="mx-auto h-5 w-5 text-[var(--oxford)]"
                      strokeWidth={1.7}
                    />
                    <p className="mt-2.5 text-sm text-[var(--ink-soft)]">
                      Sign in to contribute to peer discussion or follow {authorName}.
                    </p>
                    <div className="mt-4 flex justify-center">
                      <PillLink href={`#/login?next=/blogs/${id}`} variant="primary">
                        Sign in to join discussion
                      </PillLink>
                    </div>
                  </BezelCard>
                )}
              </div>

              {comments.length === 0 ? (
                <p className="mt-8 text-sm text-[var(--ink-soft)]">
                  No comments yet. Start a peer discussion on this dispatch.
                </p>
              ) : (
                <ul className="mt-8 divide-y divide-[var(--rule)]">
                  {comments.map((comment) => {
                    const isFac = Boolean(comment.author?.roles?.includes("FACULTY"));
                    const name = comment.author?.fullName ?? "Scholar";
                    const cHref = isFac
                      ? `#/faculty/${comment.author?.id}`
                      : comment.author
                      ? `#/profile/${comment.author.id}`
                      : undefined;
                    const canDeleteComment = Boolean(
                      session.signedIn &&
                        (comment.author?.id === session.user?.id || isSelfAuthor || isAdmin)
                    );

                    return (
                      <li key={comment.id} className="py-5 first:pt-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] font-mono text-xs font-semibold text-[var(--oxford)]">
                              {getAcademicInitials(name)}
                            </div>
                            {cHref ? (
                              <a
                                href={cHref}
                                className="truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                              >
                                {name}
                              </a>
                            ) : (
                              <span className="truncate text-sm font-semibold text-[var(--ink)]">
                                {name}
                              </span>
                            )}
                            {isFac && (
                              <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--oxford)]">
                                Faculty
                              </span>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                              {safePostDate(comment.createdAt)}
                            </span>
                            {canDeleteComment && (
                              <button
                                type="button"
                                onClick={() => setDeletingCommentId(comment.id)}
                                aria-label="Delete comment"
                                className="rounded-full p-1 text-[var(--ink-faint)] transition-colors hover:text-[var(--oxblood)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-2.5 pl-10 text-[15px] leading-relaxed text-[var(--ink)] whitespace-pre-line">
                          {comment.body}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </article>

          {/* Desktop Sticky Margin Rail (4 cols) */}
          <aside className="min-w-0 space-y-5 lg:col-span-4 lg:sticky lg:top-24">
            {headings.length > 0 && (
              <BezelCard innerClassName="p-5 sm:p-6">
                <div className="flex items-center gap-2 border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--ink-faint)]">
                  <List className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                  <span>On this page</span>
                </div>
                <nav aria-label="Article table of contents" className="mt-3">
                  <ul className="space-y-1.5 text-xs">
                    {headings.map((h) => (
                      <li key={h.id} style={{ paddingLeft: h.level > 2 ? "0.75rem" : 0 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const target = document.getElementById(h.id);
                            target?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                          className="w-full truncate py-1 text-left font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
                        >
                          {h.text}
                        </button>
                      </li>
                    ))}
                  </ul>
                </nav>
              </BezelCard>
            )}

            {post.linkedProjectId && (
              <a href={`#/research/${post.linkedProjectId}`} className="group block">
                <BezelCard interactive innerClassName="p-5 sm:p-6 space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                    <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Linked research project</span>
                  </div>
                  <h3 className="serif text-lg font-medium leading-snug text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors">
                    {post.linkedProjectTitle ?? `Research Project #${post.linkedProjectId}`}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)]">
                    <span>Inspect lab &amp; open roles</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.7} />
                  </span>
                </BezelCard>
              </a>
            )}

            {post.linkedCampaignId && (
              <a href={`#/funding/${post.linkedCampaignId}`} className="group block">
                <BezelCard interactive innerClassName="p-5 sm:p-6 space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                    <HeartHandshake className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Linked funding campaign</span>
                  </div>
                  <h3 className="serif text-lg font-medium leading-snug text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors">
                    {post.linkedCampaignTitle ?? `Funding Campaign #${post.linkedCampaignId}`}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)]">
                    <span>Inspect disclosure &amp; fund</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.7} />
                  </span>
                </BezelCard>
              </a>
            )}

            <div>
              <div className="mb-2 px-1 text-xs font-semibold text-[var(--ink-faint)]">
                Cite this dispatch
              </div>
              <CitationBlock
                title={post.title}
                authors={[authorName]}
                year={pubYear}
                venue={post.institution ?? "InsightNest Academic Dispatches"}
                refCode={refCode}
                url={
                  typeof window !== "undefined"
                    ? `${window.location.origin}${window.location.pathname}#/blogs/${post.id}`
                    : undefined
                }
              />
            </div>
          </aside>
        </div>
      </div>

      {/* Edit Dispatch Drawer */}
      <ActionDrawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        kicker="Edit Dispatch"
        title="Update published note"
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
            <label htmlFor="edit-blog-title" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Title <span className="text-[var(--oxblood)]">*</span>
            </label>
            <input
              id="edit-blog-title"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="edit-blog-cat" className="block text-[13px] font-medium text-[var(--ink-soft)]">
                Category
              </label>
              <select
                id="edit-blog-cat"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as BlogCategory)}
                className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              >
                {EDIT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="edit-blog-inst" className="block text-[13px] font-medium text-[var(--ink-soft)]">
                Institution or lab
              </label>
              <input
                id="edit-blog-inst"
                value={editInstitution}
                onChange={(e) => setEditInstitution(e.target.value)}
                className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-blog-sum" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Summary <span className="text-[var(--oxblood)]">*</span>
            </label>
            <input
              id="edit-blog-sum"
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-blog-tags" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Topic tags
            </label>
            <input
              id="edit-blog-tags"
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                  editTab === "write"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                <PenLine className="h-3 w-3" strokeWidth={1.75} />
                <span>Write</span>
              </button>
              <button
                type="button"
                onClick={() => setEditTab("preview")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                  editTab === "preview"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                <Eye className="h-3 w-3" strokeWidth={1.75} />
                <span>Preview</span>
              </button>
            </div>

            {editTab === "write" ? (
              <textarea
                rows={9}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full rounded-xl bg-[var(--paper)] p-3.5 text-[16px] leading-relaxed text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              />
            ) : (
              <div className="min-h-[200px] rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                <ScholarlyMarkdown content={editBody} />
              </div>
            )}
          </div>

          <div className="space-y-3.5 border-t border-[var(--rule)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink-faint)]">
                Linked project or campaign
              </span>
              <input
                type="search"
                aria-label="Filter projects and campaigns"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Filter..."
                className="h-8 w-40 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)] focus:border-[var(--oxford)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="edit-proj-sel" className="block text-[13px] font-medium text-[var(--ink-soft)]">
                  Linked research project
                </label>
                <select
                  id="edit-proj-sel"
                  value={editProjectId}
                  onChange={(e) => setEditProjectId(e.target.value)}
                  className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                >
                  <option value="">None linked</option>
                  {filteredProjects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="edit-camp-sel" className="block text-[13px] font-medium text-[var(--ink-soft)]">
                  Linked funding campaign
                </label>
                <select
                  id="edit-camp-sel"
                  value={editCampaignId}
                  onChange={(e) => setEditCampaignId(e.target.value)}
                  className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                >
                  <option value="">None linked</option>
                  {filteredCampaigns.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </ActionDrawer>

      <Confirm
        open={deletePostConfirm}
        onClose={() => setDeletePostConfirm(false)}
        onConfirm={handleDeletePost}
        title="Delete this dispatch?"
        body="This published note and its peer discussion comments will be permanently removed."
        confirmLabel="Delete dispatch"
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
        title="Delete this comment?"
        body="This comment will be permanently removed from the discussion."
        confirmLabel="Delete comment"
        danger
      />
    </main>
  );
}
