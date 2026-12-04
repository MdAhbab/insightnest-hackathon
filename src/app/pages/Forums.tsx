import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Eye,
  MessageSquare,
  PenLine,
  Search,
  Tags,
  X,
} from "lucide-react";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  mlClassifyAcademicText,
  type TextClassificationDto,
} from "../api/mlApi";
import { PROTOTYPE_MODE } from "../api/prototype";
import {
  type ForumQaThreadDto,
  forumThreadToggleUpvote,
  forumThreadsCreateQa,
  forumThreadsListQa,
  parseThreadTags,
} from "../api/forumQaApi";
import {
  getAcademicInitials,
  ScholarlyMarkdown,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { ActionDrawer } from "../components/ActionDrawer";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import { useToast } from "../components/Toast";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

type StatusFilter = "ALL" | "SOLVED" | "OPEN";
type SortMode = "RECENT" | "UPVOTED";

const PAGE_SIZE = 10;

const STRUCTURED_CATEGORIES = [
  "Methodology",
  "Admissions",
  "Scholarships",
  "Research",
  "Publishing",
  "Open Science",
] as const;

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

function safeForumDate(iso?: string | null): string {
  if (!iso || !iso.trim()) return "Recent";
  return fmtDate(iso);
}

function stripMarkdownPreview(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/```[\s\S]*?```/g, " [code snippet] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/#{1,6}\s+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^>\s?/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export default function Forums() {
  const { query: routeQuery } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const reduceMotion = useReducedMotion();

  const [items, setItems] = useState<ForumQaThreadDto[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [upvotingIds, setUpvotingIds] = useState<Record<number, boolean>>({});

  // Server-synced filtering & sorting state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [activeCategory, setActiveCategory] = useState<string>(
    routeQuery.get("category") ?? "ALL"
  );
  const [activeTag, setActiveTag] = useState<string>(routeQuery.get("tag") ?? "");
  const [searchQuery, setSearchQuery] = useState(routeQuery.get("q") ?? "");
  const debouncedQuery = useDebouncedValue(searchQuery, 260);
  const [sortMode, setSortMode] = useState<SortMode>("RECENT");

  const [discoveredCategories, setDiscoveredCategories] = useState<string[]>([]);
  const [discoveredTags, setDiscoveredTags] = useState<{ label: string; count: number }[]>([]);

  // Compose drawer state
  const [composing, setComposing] = useState(false);
  const [composeTab, setComposeTab] = useState<"write" | "preview">("write");
  const [composeTitle, setComposeTitle] = useState("");
  const [composeCategory, setComposeCategory] = useState<string>("Methodology");
  const [composeTags, setComposeTags] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composePending, setComposePending] = useState(false);
  const [composeError, setComposeError] = useState("");

  // Multinomial Naive Bayes Auto-Tagger state
  const [nbSuggestion, setNbSuggestion] = useState<TextClassificationDto | null>(null);
  const [nbPending, setNbPending] = useState(false);
  const debouncedComposeTitle = useDebouncedValue(composeTitle, 380);
  const debouncedComposeBody = useDebouncedValue(composeBody, 380);

  const runNaiveBayesClassify = useCallback(async (titleVal: string, bodyVal: string) => {
    const combined = `${titleVal} ${bodyVal}`.trim();
    if (!combined) return;
    setNbPending(true);
    try {
      const res = await mlClassifyAcademicText({
        title: titleVal.trim() || undefined,
        text: bodyVal.trim() || titleVal.trim(),
      });
      setNbSuggestion(res);
    } catch {
      // Keep quiet on background auto-classify
    } finally {
      setNbPending(false);
    }
  }, []);

  useEffect(() => {
    if (!composing) return;
    const combined = `${debouncedComposeTitle} ${debouncedComposeBody}`.trim();
    if (combined.length < 18) {
      setNbSuggestion(null);
      return;
    }
    void runNaiveBayesClassify(debouncedComposeTitle, debouncedComposeBody);
  }, [composing, debouncedComposeTitle, debouncedComposeBody, runNaiveBayesClassify]);

  const applySuggestedTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    setComposeTags((prev) => {
      const existing = parseThreadTags(prev);
      if (existing.some((t) => t.toLowerCase() === clean.toLowerCase())) return prev;
      return existing.length > 0 ? `${existing.join(", ")}, ${clean}` : clean;
    });
  };

  useEffect(() => {
    const tagParam = routeQuery.get("tag");
    if (tagParam != null) setActiveTag(tagParam);
    const qParam = routeQuery.get("q");
    if (qParam != null) setSearchQuery(qParam);
    const catParam = routeQuery.get("category");
    if (catParam != null) setActiveCategory(catParam || "ALL");
  }, [routeQuery]);

  // Reset pagination to page 0 when filters or sort change
  useEffect(() => {
    setPage(0);
  }, [debouncedQuery, activeCategory, activeTag, statusFilter, sortMode]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await forumThreadsListQa({
        page,
        size: PAGE_SIZE,
        q: debouncedQuery.trim() || undefined,
        category: activeCategory === "ALL" ? undefined : activeCategory,
        tag: activeTag || undefined,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        sort: sortMode === "UPVOTED" ? "upvotes" : "recent",
      });

      let content = data.content ?? [];
      if (PROTOTYPE_MODE) {
        // Prototype fallback filtering so static demo behaves identically
        const qLow = debouncedQuery.trim().toLowerCase();
        const catLow = activeCategory.toLowerCase();
        const tagLow = activeTag.toLowerCase();
        content = content.filter((t) => {
          if (statusFilter === "SOLVED" && t.acceptedCommentId == null) return false;
          if (statusFilter === "OPEN" && t.acceptedCommentId != null) return false;
          if (activeCategory !== "ALL" && (t.category ?? "").toLowerCase() !== catLow) {
            return false;
          }
          if (tagLow) {
            const tTags = parseThreadTags(t.tags).map((x) => x.toLowerCase());
            if (!tTags.includes(tagLow)) return false;
          }
          if (qLow) {
            const hay = `${t.title} ${t.body ?? ""} ${t.category ?? ""} ${t.tags ?? ""}`.toLowerCase();
            if (!hay.includes(qLow)) return false;
          }
          return true;
        });
        if (sortMode === "UPVOTED") {
          content = [...content].sort((a, b) => (b.upvoteCount ?? 0) - (a.upvoteCount ?? 0));
        }
      }

      setItems(content);
      setTotalElements(
        PROTOTYPE_MODE ? content.length : (data.page?.totalElements ?? content.length)
      );
      setTotalPages(PROTOTYPE_MODE ? 1 : Math.max(1, data.page?.totalPages ?? 1));

      // Populate sidebar facets from returned threads
      setDiscoveredCategories((prev) => {
        const merged = new Set(prev);
        for (const t of content) {
          if (t.category && t.category.trim()) merged.add(t.category.trim());
        }
        return Array.from(merged);
      });

      setDiscoveredTags((prev) => {
        if (prev.length > 0 && (debouncedQuery || activeCategory !== "ALL" || activeTag)) {
          return prev;
        }
        const counts = new Map<string, { label: string; count: number }>();
        for (const t of content) {
          for (const tag of parseThreadTags(t.tags)) {
            const key = tag.toLowerCase();
            const existing = counts.get(key);
            if (existing) existing.count += 1;
            else counts.set(key, { label: tag, count: 1 });
          }
        }
        const next = Array.from(counts.values())
          .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
          .slice(0, 12);
        return next.length > 0 ? next : prev;
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load forum discussions.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, activeCategory, activeTag, statusFilter, sortMode]);

  useEffect(() => {
    void load();
  }, [load]);

  const categoryChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of STRUCTURED_CATEGORIES) map.set(c.toLowerCase(), c);
    for (const c of discoveredCategories) {
      if (!map.has(c.toLowerCase())) map.set(c.toLowerCase(), c);
    }
    return Array.from(map.values());
  }, [discoveredCategories]);

  const handleUpvote = async (threadId: number) => {
    if (!session.signedIn) {
      toast("Sign in to upvote academic Q&A threads", "info");
      window.location.hash = "#/login?next=/forums";
      return;
    }
    if (upvotingIds[threadId]) return;
    setUpvotingIds((prev) => ({ ...prev, [threadId]: true }));
    try {
      const res = await forumThreadToggleUpvote(threadId);
      setItems((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? { ...t, upvotedByMe: res.upvoted, upvoteCount: res.upvoteCount }
            : t
        )
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update upvote.", "err");
    } finally {
      setUpvotingIds((prev) => ({ ...prev, [threadId]: false }));
    }
  };

  const handleCompose = async () => {
    if (!composeTitle.trim() || !composeBody.trim()) {
      setComposeError("Question title and details are required.");
      return;
    }
    setComposePending(true);
    setComposeError("");
    try {
      const created = await forumThreadsCreateQa({
        title: composeTitle.trim(),
        body: composeBody.trim(),
        category: composeCategory.trim() || "Methodology",
        tags: composeTags.trim() || undefined,
      });
      toast("Question posted to Academic Q&A", "ok");
      setComposing(false);
      setComposeTitle("");
      setComposeCategory("Methodology");
      setComposeTags("");
      setComposeBody("");
      void load();
      if (created?.id) {
        window.location.hash = `#/forums/${created.id}`;
      }
    } catch (e) {
      setComposeError(e instanceof ApiError ? e.message : "Failed to post question.");
    } finally {
      setComposePending(false);
    }
  };

  const resetFilters = () => {
    setStatusFilter("ALL");
    setActiveCategory("ALL");
    setActiveTag("");
    setSearchQuery("");
    setSortMode("RECENT");
    setPage(0);
  };

  const hasFilters = Boolean(
    statusFilter !== "ALL" ||
      activeCategory !== "ALL" ||
      activeTag !== "" ||
      searchQuery.trim() !== ""
  );

  return (
    <main className="min-h-[100dvh] pb-24 pt-28 sm:pt-32">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Editorial Q&A Header */}
        <motion.header
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: FLUID_EASE }}
          className="flex flex-col justify-between gap-6 border-b border-[var(--rule)] pb-8 md:flex-row md:items-end"
        >
          <div className="max-w-[62ch]">
            <h1 className="editorial-display text-3xl text-[var(--ink)] sm:text-5xl">
              Academic Q&amp;A forums
            </h1>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-soft)]">
              Ask methodology questions, compare experimental designs, and review accepted solutions verified by faculty and researchers.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <PillLink href="#/blogs" variant="ghost">
              Academic Blogs
            </PillLink>
            {session.signedIn ? (
              <PillButton
                variant="accent"
                onClick={() => {
                  setComposeTab("write");
                  setComposeError("");
                  setComposing(true);
                }}
              >
                Ask a question
              </PillButton>
            ) : (
              <PillLink href="#/login?next=/forums" variant="accent">
                Ask a question
              </PillLink>
            )}
          </div>
        </motion.header>

        {/* Server-Backed Search, Status & Sort Controls */}
        <div className="mt-7 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-md">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-faint)]"
                strokeWidth={1.7}
                aria-hidden="true"
              />
              <input
                aria-label="Search forum questions"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search questions, methods, or keywords..."
                className="h-11 w-full rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] pl-11 pr-10 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none transition-colors focus:border-[var(--oxford)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.7} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Status Filter */}
              <div
                role="group"
                aria-label="Filter by resolution status"
                className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
              >
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "SOLVED", label: "Solved" },
                    { id: "OPEN", label: "Open" },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(opt.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Sort Mode */}
              <div
                role="group"
                aria-label="Sort questions"
                className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
              >
                {(
                  [
                    { id: "RECENT", label: "Recent" },
                    { id: "UPVOTED", label: "Top upvoted" },
                  ] as const
                ).map((mode) => {
                  const active = sortMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSortMode(mode.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Scrollable Category Strip */}
          <ScrollableTabRow ariaLabel="Question categories">
            <button
              type="button"
              aria-pressed={activeCategory === "ALL"}
              data-active={activeCategory === "ALL" ? "true" : undefined}
              onClick={() => setActiveCategory("ALL")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                activeCategory === "ALL"
                  ? "bg-[var(--ink)] text-[var(--paper)]"
                  : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
              }`}
            >
              All categories
            </button>
            {categoryChoices.map((cat) => {
              const active = activeCategory.toLowerCase() === cat.toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  data-active={active ? "true" : undefined}
                  onClick={() => setActiveCategory(active ? "ALL" : cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                  }`}
                >
                  {cat}
                </button>
              );
            })}

            {activeTag && (
              <button
                type="button"
                onClick={() => setActiveTag("")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
              >
                <span>#{activeTag}</span>
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)]"
              >
                Reset
              </button>
            )}
          </ScrollableTabRow>
        </div>

        {/* 8 / 4 Scholarly Q&A Grid */}
        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Main Thread List (8 cols) */}
          <div className="min-w-0 space-y-4 lg:col-span-8">
            {loading ? (
              <div className="space-y-4" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <BezelCard key={i} innerClassName="p-5 sm:p-6">
                    <div className="flex items-start gap-4 motion-safe:animate-pulse">
                      <div className="h-14 w-13 shrink-0 rounded-2xl bg-[var(--paper-deep)]" />
                      <div className="flex-1 space-y-3">
                        <div className="h-3.5 w-32 rounded-full bg-[var(--paper-deep)]" />
                        <div className="h-6 w-3/4 rounded-lg bg-[var(--paper-deep)]" />
                        <div className="h-4 w-5/6 rounded bg-[var(--paper-deep)]" />
                      </div>
                    </div>
                  </BezelCard>
                ))}
              </div>
            ) : error ? (
              <CleanEmptyState
                title="Unable to load discussions"
                description={error}
                action={
                  <PillButton variant="primary" withIcon={false} onClick={load}>
                    Try again
                  </PillButton>
                }
              />
            ) : items.length === 0 ? (
              <CleanEmptyState
                title={hasFilters ? "No questions match your filters" : "No questions posted yet"}
                description={
                  hasFilters
                    ? "Try broadening your search keywords or clearing the active category and status filters."
                    : "Start the first academic discussion by asking a methodology or admissions question."
                }
                action={
                  hasFilters ? (
                    <PillButton variant="primary" withIcon={false} onClick={resetFilters}>
                      Clear filters
                    </PillButton>
                  ) : session.signedIn ? (
                    <PillButton variant="accent" onClick={() => setComposing(true)}>
                      Ask a question
                    </PillButton>
                  ) : undefined
                }
              />
            ) : (
              <>
                {items.map((thread, idx) => {
                  const tags = parseThreadTags(thread.tags).slice(0, 4);
                  const isSolved = thread.acceptedCommentId != null;
                  const upvoted = Boolean(thread.upvotedByMe);
                  const upvoteCount = thread.upvoteCount ?? 0;
                  const upvotePending = Boolean(upvotingIds[thread.id]);
                  const replyCount = thread.replyCount ?? 0;
                  const authorName = thread.author?.fullName ?? "Scholar";
                  const authorRoles = thread.author?.roles ?? [];
                  const isFaculty = authorRoles.includes("FACULTY");
                  const isFunder = authorRoles.includes("FUNDER");
                  const authorHref = isFaculty
                    ? `#/faculty/${thread.author?.id}`
                    : thread.author?.id
                    ? `#/profile/${thread.author.id}`
                    : undefined;
                  const excerpt = stripMarkdownPreview(thread.body);

                  return (
                    <motion.article
                      key={thread.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.35,
                        delay: Math.min(idx * 0.03, 0.16),
                        ease: FLUID_EASE,
                      }}
                    >
                      <BezelCard interactive innerClassName="p-5 sm:p-6">
                        <div className="flex items-start gap-4 sm:gap-5">
                          {/* Upvote Counter */}
                          <button
                            type="button"
                            onClick={() => handleUpvote(thread.id)}
                            disabled={upvotePending}
                            aria-pressed={upvoted}
                            aria-label={
                              upvoted
                                ? `Remove upvote (${upvoteCount})`
                                : `Upvote question (${upvoteCount})`
                            }
                            className={`flex w-13 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl py-2.5 transition-all active:scale-[0.96] disabled:opacity-60 ${
                              upvoted
                                ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                                : "bg-[var(--paper-deep)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                            }`}
                          >
                            <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
                            <span className="font-mono text-xs font-semibold tabular-nums">
                              {upvoteCount}
                            </span>
                          </button>

                          {/* Question Body */}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {isSolved && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-2.5 py-0.5 font-semibold text-[var(--moss)] ring-1 ring-[color-mix(in_srgb,var(--moss)_30%,transparent)]">
                                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  <span>Solved</span>
                                </span>
                              )}
                              {thread.category && (
                                <button
                                  type="button"
                                  onClick={() => setActiveCategory(thread.category!)}
                                  className="font-semibold text-[var(--oxford)] hover:underline"
                                >
                                  {thread.category}
                                </button>
                              )}
                              <span className="text-[var(--ink-faint)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                                {safeForumDate(thread.lastReplyAt ?? thread.createdAt)}
                              </span>
                            </div>

                            <h2 className="serif mt-2 text-lg font-medium tracking-tight leading-snug text-[var(--ink)] sm:text-xl">
                              <a
                                href={`#/forums/${thread.id}`}
                                className="transition-colors hover:text-[var(--oxford)]"
                              >
                                {thread.title}
                              </a>
                            </h2>

                            {excerpt && (
                              <p className="mt-2 line-clamp-2 max-w-[65ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                                {excerpt}
                              </p>
                            )}

                            {tags.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {tags.map((tag) => {
                                  const selected = activeTag.toLowerCase() === tag.toLowerCase();
                                  return (
                                    <button
                                      key={tag}
                                      type="button"
                                      onClick={() => setActiveTag(selected ? "" : tag)}
                                      className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-colors ${
                                        selected
                                          ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                                          : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                                      }`}
                                    >
                                      #{tag}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Author & Replies Footer */}
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3">
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--paper-deep)] font-mono text-[10.5px] font-semibold text-[var(--oxford)]">
                                  {getAcademicInitials(authorName)}
                                </div>
                                {authorHref ? (
                                  <a
                                    href={authorHref}
                                    className="truncate text-xs font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                                  >
                                    {authorName}
                                  </a>
                                ) : (
                                  <span className="truncate text-xs font-semibold text-[var(--ink)]">
                                    {authorName}
                                  </span>
                                )}
                                {isFaculty && (
                                  <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 text-[10.5px] font-medium text-[var(--oxford)]">
                                    Faculty
                                  </span>
                                )}
                                {!isFaculty && isFunder && (
                                  <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2 py-0.5 text-[10.5px] font-medium text-[var(--moss)]">
                                    Funder
                                  </span>
                                )}
                              </div>

                              <a
                                href={`#/forums/${thread.id}`}
                                className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
                              >
                                <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.7} />
                                <span>
                                  {replyCount} {replyCount === 1 ? "answer" : "answers"}
                                </span>
                              </a>
                            </div>
                          </div>
                        </div>
                      </BezelCard>
                    </motion.article>
                  );
                })}

                {/* Server Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                    <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                      Page {page + 1} of {totalPages} · {totalElements} discussions
                    </span>
                    <div className="flex items-center gap-2">
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        disabled={page === 0}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Previous
                        </span>
                      </PillButton>
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        disabled={page + 1 >= totalPages}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          Next
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>
                      </PillButton>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right Scholarly Sidebar (4 cols) */}
          <aside className="min-w-0 space-y-6 lg:col-span-4 lg:sticky lg:top-24">
            <BezelCard innerClassName="p-6 space-y-4">
              <h2 className="serif border-b border-[var(--rule)] pb-3 text-lg font-medium text-[var(--ink)]">
                How Q&amp;A verification works
              </h2>
              <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                <li>
                  <strong className="font-semibold text-[var(--ink)]">1. Reproducible context:</strong>{" "}
                  State your dataset, study level, or experimental constraints using Markdown or code blocks.
                </li>
                <li>
                  <strong className="font-semibold text-[var(--ink)]">2. Accepted solutions:</strong>{" "}
                  Question authors and verified faculty can pin the authoritative answer at the top of a thread.
                </li>
                <li>
                  <strong className="font-semibold text-[var(--ink)]">3. Faculty &amp; Funder badges:</strong>{" "}
                  Institutional supervisors and grant officers carry verified role credentials.
                </li>
              </ul>
            </BezelCard>

            {discoveredTags.length > 0 && (
              <BezelCard innerClassName="p-6">
                <h2 className="serif border-b border-[var(--rule)] pb-3 text-lg font-medium text-[var(--ink)]">
                  Popular topic tags
                </h2>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {discoveredTags.map((tag) => {
                    const selected = activeTag.toLowerCase() === tag.label.toLowerCase();
                    return (
                      <button
                        key={tag.label}
                        type="button"
                        onClick={() => setActiveTag(selected ? "" : tag.label)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                          selected
                            ? "bg-[var(--oxford)] text-white"
                            : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <span>#{tag.label}</span>
                        <span className="font-mono text-[10.5px] opacity-75 tabular-nums">
                          {tag.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </BezelCard>
            )}

            <BezelCard innerClassName="p-6 space-y-3">
              <h2 className="serif text-lg font-medium text-[var(--ink)]">
                Related scholarly tools
              </h2>
              <div className="space-y-2 pt-1">
                <a
                  href="#/resources/librarian"
                  className="flex items-center justify-between rounded-xl border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <BookOpen className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                    Ask the Archive Librarian
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
                <a
                  href="#/resources"
                  className="flex items-center justify-between rounded-xl border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <BookOpen className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                    Browse Open Academic Library
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              </div>
            </BezelCard>
          </aside>
        </div>
      </div>

      {/* Ask a Question ActionDrawer */}
      <ActionDrawer
        open={composing}
        onClose={() => setComposing(false)}
        kicker="Academic Q&A"
        title="Ask a question"
        footer={
          <>
            <PillButton variant="ghost" withIcon={false} onClick={() => setComposing(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={composePending}
              onClick={handleCompose}
            >
              {composePending ? "Posting..." : "Post question"}
            </PillButton>
          </>
        }
      >
        <div className="space-y-5">
          {composeError && (
            <div
              role="alert"
              className="rounded-xl bg-[color-mix(in_srgb,var(--oxblood)_10%,var(--paper-raised))] px-4 py-3 text-sm font-medium text-[var(--oxblood)] ring-1 ring-[color-mix(in_srgb,var(--oxblood)_30%,transparent)]"
            >
              {composeError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="forum-title" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Question title <span className="text-[var(--oxblood)]">*</span>
            </label>
            <input
              id="forum-title"
              value={composeTitle}
              onChange={(e) => setComposeTitle(e.target.value)}
              placeholder="How do you validate out-of-distribution hydrological time series?"
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          {/* Structured Category Pills */}
          <div className="space-y-2">
            <span className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Category
            </span>
            <div className="flex flex-wrap gap-2">
              {STRUCTURED_CATEGORIES.map((cat) => {
                const active = composeCategory.toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setComposeCategory(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--oxford)] text-white"
                        : "bg-[var(--paper)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="forum-tags" className="block text-[13px] font-medium text-[var(--ink-soft)]">
                Topic tags
              </label>
              <button
                type="button"
                disabled={nbPending || (!composeTitle.trim() && !composeBody.trim())}
                onClick={() => void runNaiveBayesClassify(composeTitle, composeBody)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline disabled:opacity-45"
              >
                <Tags className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {nbPending
                    ? "Classifying..."
                    : "Suggest Category & Tags (Naive Bayes)"}
                </span>
              </button>
            </div>
            <input
              id="forum-tags"
              value={composeTags}
              onChange={(e) => setComposeTags(e.target.value)}
              placeholder="Comma-separated, e.g. ml, statistics, reproducibility"
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          {/* Multinomial Naive Bayes Auto-Suggestion Strip */}
          {nbSuggestion && (
            <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/70 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  Discipline: {nbSuggestion.primaryDiscipline.replace(/\u2014/g, " - ")}
                </span>
                <span className="rounded-full bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                  {Math.round(nbSuggestion.confidencePercent)}% confidence
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {nbSuggestion.suggestedCategory && (
                  <button
                    type="button"
                    onClick={() => setComposeCategory(nbSuggestion.suggestedCategory)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      composeCategory.toLowerCase() ===
                      nbSuggestion.suggestedCategory.toLowerCase()
                        ? "border-[var(--moss)] bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                        : "border-[var(--oxford)] bg-[var(--paper-raised)] text-[var(--oxford)] hover:bg-[var(--oxford)] hover:text-white"
                    }`}
                  >
                    Category: {nbSuggestion.suggestedCategory}
                  </button>
                )}

                {nbSuggestion.suggestedTags.map((tag) => {
                  const activeTags = parseThreadTags(composeTags).map((t) => t.toLowerCase());
                  const added = activeTags.includes(tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => applySuggestedTag(tag)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        added
                          ? "bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                          : "border border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                      }`}
                    >
                      {added ? `#${tag}` : `+ #${tag}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Write | Preview Markdown */}
          <div className="space-y-2.5">
            <div className="inline-flex rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
              <button
                type="button"
                onClick={() => setComposeTab("write")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                  composeTab === "write"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                <PenLine className="h-3 w-3" strokeWidth={1.75} />
                <span>Write</span>
              </button>
              <button
                type="button"
                onClick={() => setComposeTab("preview")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                  composeTab === "preview"
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                <Eye className="h-3 w-3" strokeWidth={1.75} />
                <span>Preview</span>
              </button>
            </div>

            {composeTab === "write" ? (
              <textarea
                id="forum-body"
                rows={7}
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Include your experimental context, assumptions, and code or equations (Markdown supported)..."
                className="w-full rounded-xl bg-[var(--paper)] p-3.5 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              />
            ) : (
              <div className="min-h-[180px] rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                {composeBody.trim() ? (
                  <ScholarlyMarkdown content={composeBody} />
                ) : (
                  <p className="text-sm text-[var(--ink-faint)]">
                    Enter your question in the Write tab to preview formatted Markdown.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </ActionDrawer>
    </main>
  );
}
