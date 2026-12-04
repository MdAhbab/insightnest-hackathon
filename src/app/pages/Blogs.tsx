import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Bookmark,
  Clock,
  Eye,
  FlaskConical,
  Heart,
  HeartHandshake,
  MessageSquare,
  PenLine,
  Search,
  Tag,
  UserCheck,
  UserPlus,
  X,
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
  type BlogPostDto,
  type CommunityNetworkDto,
  type SuggestedPersonDto,
  blogCategoryLabel,
  blogsCreate,
  blogsList,
  blogsToggleLike,
  communityFollow,
  communityNetwork,
  communityUnfollow,
} from "../api/communityApi";
import {
  getAcademicInitials,
  ScholarlyMarkdown,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { ActionDrawer } from "../components/ActionDrawer";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackLabImageBySeed,
  resolveDisciplineEditorialImage,
} from "../components/EditorialMedia";
import { useToast } from "../components/Toast";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

type FeedTab = "all" | "following" | "saved";
type BlogSortMode = "latest" | "appreciated";

const CATEGORIES: { value: "ALL" | BlogCategory; label: string }[] = [
  { value: "ALL", label: "All categories" },
  { value: "RESEARCH_NOTE", label: "Research Note" },
  { value: "METHODOLOGY", label: "Methodology" },
  { value: "LAB_STORY", label: "Lab Story" },
  { value: "CAREER_GUIDE", label: "Career Guide" },
  { value: "OPEN_SCIENCE", label: "Open Science" },
];

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

function safeBlogDate(iso?: string | null): string {
  if (!iso || !iso.trim()) return "Recent";
  return fmtDate(iso);
}

export default function Blogs() {
  const { query: routeQuery } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const { isSaved, toggle: toggleSaved } = useSavedItems();

  const [feedTab, setFeedTab] = useState<FeedTab>(() => {
    const f = routeQuery.get("feed");
    if (f === "following" || f === "saved") return f;
    return "all";
  });
  const [sortMode, setSortMode] = useState<BlogSortMode>("latest");

  const [query, setQuery] = useState(routeQuery.get("q") ?? "");
  const debouncedQuery = useDebouncedValue(query, 240);
  const [category, setCategory] = useState<"ALL" | BlogCategory>("ALL");
  const [activeTag, setActiveTag] = useState(routeQuery.get("tag") ?? "");

  const [posts, setPosts] = useState<BlogPostDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [network, setNetwork] = useState<CommunityNetworkDto | null>(null);
  const [networkLoading, setNetworkLoading] = useState(true);
  const [followBusyIds, setFollowBusyIds] = useState<Record<number, boolean>>({});
  const [likeBusyIds, setLikeBusyIds] = useState<Record<number, boolean>>({});

  // Publish Post drawer state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTab, setComposeTab] = useState<"write" | "preview">("write");
  const [composePending, setComposePending] = useState(false);
  const [composeError, setComposeError] = useState("");
  const [title, setTitle] = useState("");
  const [postCategory, setPostCategory] = useState<BlogCategory>("RESEARCH_NOTE");
  const [institution, setInstitution] = useState("");
  const [summary, setSummary] = useState("");
  const [tags, setTags] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [linkedProjectId, setLinkedProjectId] = useState("");
  const [linkedCampaignId, setLinkedCampaignId] = useState("");

  // Searchable Project & Campaign picker options
  const [projectOptions, setProjectOptions] = useState<ResearchProjectDto[]>([]);
  const [campaignOptions, setCampaignOptions] = useState<FundingCampaignSummaryDto[]>([]);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickersLoaded, setPickersLoaded] = useState(false);

  useEffect(() => {
    const t = routeQuery.get("tag");
    if (t != null) setActiveTag(t);
    const qParam = routeQuery.get("q");
    if (qParam != null) setQuery(qParam);
  }, [routeQuery]);

  const loadBlogs = useCallback(async () => {
    if (feedTab === "following" && !session.signedIn) {
      setPosts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await blogsList({
        q: debouncedQuery,
        category,
        tag: activeTag || undefined,
        followingOnly: feedTab === "following" ? true : undefined,
        sort: sortMode === "appreciated" ? "likes" : "newest",
      });
      setPosts(data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load academic blogs.");
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, category, activeTag, feedTab, sortMode, session.signedIn]);

  const loadNetwork = useCallback(async () => {
    setNetworkLoading(true);
    try {
      const data = await communityNetwork();
      setNetwork(data);
    } catch {
      // Keep sidebar non-fatal
    } finally {
      setNetworkLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBlogs();
  }, [loadBlogs]);

  useEffect(() => {
    void loadNetwork();
  }, [loadNetwork, session.signedIn]);

  const ensurePickerCatalogLoaded = useCallback(async () => {
    if (pickersLoaded) return;
    setPickersLoaded(true);
    const [projRes, campRes] = await Promise.allSettled([
      researchList({ page: 0, size: 60 }),
      fundingListCampaigns(),
    ]);
    if (projRes.status === "fulfilled") {
      setProjectOptions(projRes.value.content);
    }
    if (campRes.status === "fulfilled") {
      setCampaignOptions(campRes.value);
    }
  }, [pickersLoaded]);

  const openComposer = () => {
    setComposeOpen(true);
    setComposeTab("write");
    setComposeError("");
    void ensurePickerCatalogLoaded();
  };

  const visiblePosts = useMemo(() => {
    if (feedTab === "saved") {
      return posts.filter((p) => isSaved("BLOG_POST", p.id));
    }
    return posts;
  }, [posts, feedTab, isSaved]);

  const savedBlogCount = useMemo(
    () => posts.filter((p) => isSaved("BLOG_POST", p.id)).length,
    [posts, isSaved]
  );

  const filteredProjects = useMemo(() => {
    const term = pickerSearch.trim().toLowerCase();
    if (!term) return projectOptions;
    return projectOptions.filter(
      (p) =>
        p.title.toLowerCase().includes(term) ||
        (p.institution ?? "").toLowerCase().includes(term) ||
        (p.lab ?? "").toLowerCase().includes(term) ||
        String(p.id) === linkedProjectId
    );
  }, [projectOptions, pickerSearch, linkedProjectId]);

  const filteredCampaigns = useMemo(() => {
    const term = pickerSearch.trim().toLowerCase();
    if (!term) return campaignOptions;
    return campaignOptions.filter(
      (c) =>
        c.title.toLowerCase().includes(term) ||
        (c.institution ?? "").toLowerCase().includes(term) ||
        (c.lab ?? "").toLowerCase().includes(term) ||
        String(c.id) === linkedCampaignId
    );
  }, [campaignOptions, pickerSearch, linkedCampaignId]);

  const estReadMinutes = useMemo(() => {
    const words = bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 200));
  }, [bodyMarkdown]);

  const handleToggleLike = async (post: BlogPostDto) => {
    if (!session.signedIn) {
      window.location.hash = "#/login?next=/blogs";
      return;
    }
    if (likeBusyIds[post.id]) return;
    setLikeBusyIds((prev) => ({ ...prev, [post.id]: true }));
    try {
      const res = await blogsToggleLike(post.id);
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, likedByMe: res.liked, likesCount: res.likesCount }
            : item
        )
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update appreciation.", "err");
    } finally {
      setLikeBusyIds((prev) => ({ ...prev, [post.id]: false }));
    }
  };

  const handleToggleBookmark = async (post: BlogPostDto) => {
    const wasSaved = isSaved("BLOG_POST", post.id);
    await toggleSaved("BLOG_POST", post.id, {
      title: post.title,
      subtitle: post.institution ?? post.author?.fullName ?? "Academic Dispatch",
      route: `#/blogs/${post.id}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed note from saved items" : "Saved note to your reading list",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const handleToggleFollow = async (person: SuggestedPersonDto) => {
    if (!session.signedIn) {
      window.location.hash = "#/login?next=/blogs";
      return;
    }
    if (followBusyIds[person.userId]) return;
    setFollowBusyIds((prev) => ({ ...prev, [person.userId]: true }));
    try {
      const res = person.following
        ? await communityUnfollow(person.userId)
        : await communityFollow(person.userId);
      setNetwork((prev) => {
        if (!prev) return prev;
        const delta = res.following ? 1 : -1;
        return {
          ...prev,
          followingCount: Math.max(0, prev.followingCount + delta),
          suggestedPeople: prev.suggestedPeople.map((p) =>
            p.userId === person.userId
              ? { ...p, following: res.following, followerCount: res.followerCount }
              : p
          ),
        };
      });
      setPosts((prev) =>
        prev.map((post) =>
          post.author?.id === person.userId
            ? { ...post, followingAuthor: res.following, authorFollowerCount: res.followerCount }
            : post
        )
      );
      toast(
        res.following ? `Following ${person.fullName}` : `Unfollowed ${person.fullName}`,
        res.following ? "ok" : "info"
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update follow status.", "err");
    } finally {
      setFollowBusyIds((prev) => ({ ...prev, [person.userId]: false }));
    }
  };

  const handlePublish = async () => {
    if (!title.trim() || !summary.trim() || !bodyMarkdown.trim()) {
      setComposeError("Title, summary, and Markdown body are required.");
      return;
    }
    setComposePending(true);
    setComposeError("");
    try {
      const created = await blogsCreate({
        title: title.trim(),
        summary: summary.trim(),
        bodyMarkdown: bodyMarkdown.trim(),
        category: postCategory,
        tags: tags.trim() || undefined,
        institution: institution.trim() || undefined,
        linkedProjectId: linkedProjectId ? Number(linkedProjectId) : null,
        linkedCampaignId: linkedCampaignId ? Number(linkedCampaignId) : null,
      });
      toast("Dispatch published to Academic Blogs", "ok");
      setComposeOpen(false);
      setTitle("");
      setSummary("");
      setTags("");
      setBodyMarkdown("");
      setLinkedProjectId("");
      setLinkedCampaignId("");
      setPickerSearch("");
      void loadBlogs();
      window.location.hash = `#/blogs/${created.id}`;
    } catch (e) {
      setComposeError(e instanceof ApiError ? e.message : "Failed to publish blog post.");
    } finally {
      setComposePending(false);
    }
  };

  const resetFilters = () => {
    setQuery("");
    setCategory("ALL");
    setActiveTag("");
    setFeedTab("all");
  };

  const hasFilters = Boolean(
    query.trim() || category !== "ALL" || activeTag || feedTab !== "all"
  );
  const topPeople = (network?.suggestedPeople ?? []).slice(0, 5);
  const circles = network?.activeCircles ?? [];

  return (
    <main className="min-h-[100dvh] pb-24 pt-28 sm:pt-32">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Editorial Header with Documentary Publishing Desk Plate */}
        <motion.header
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: FLUID_EASE }}
          className="grid grid-cols-1 items-center gap-6 border-b border-[var(--rule)] pb-8 lg:grid-cols-12"
        >
          <div className="max-w-[62ch] lg:col-span-8">
            <h1 className="editorial-display text-3xl text-[var(--ink)] sm:text-5xl">
              Academic blogs &amp; field notes
            </h1>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-soft)]">
              Reproducible methods, laboratory dispatches, and peer research guides authored by InsightNest faculty and scholars.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <PillLink href="#/forums" variant="ghost">
                Q&amp;A Forums
              </PillLink>
              {session.signedIn ? (
                <PillButton variant="accent" onClick={openComposer}>
                  Write a post
                </PillButton>
              ) : (
                <PillLink href="#/login?next=/blogs" variant="accent">
                  Write a post
                </PillLink>
              )}
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="relative aspect-[21/9] overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/10]">
              <img
                src={EDITORIAL_GALLERY.publishingDesk}
                alt="Editorial desk with field notebooks, scholarly manuscripts, and laboratory annotations"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = fallbackLabImageBySeed("academic-blogs");
                }}
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
              >
                <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                  Peer field notes · BibTeX &amp; RIS citable
                </span>
              </div>
            </div>
          </div>
        </motion.header>

        {/* Feed Tabs + Sort + Search Bar */}
        <div className="mt-7 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <ScrollableTabRow ariaLabel="Blog feed views">
              {(
                [
                  { id: "all", label: "All dispatches" },
                  {
                    id: "following",
                    label: network?.followingCount
                      ? `Following (${network.followingCount})`
                      : "Following",
                  },
                  {
                    id: "saved",
                    label: savedBlogCount > 0 ? `Saved notes (${savedBlogCount})` : "Saved notes",
                  },
                ] as const
              ).map((t) => {
                const active = feedTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFeedTab(t.id)}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_38%,var(--rule-strong))]"
                        : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </ScrollableTabRow>

            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative min-w-[220px] flex-1 sm:w-72">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-faint)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  aria-label="Search blogs and lab notes"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search articles, methods, authors..."
                  className="h-10 w-full rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] pl-10 pr-9 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none transition-colors focus:border-[var(--oxford)]"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              {/* Sort Toggle */}
              <div
                role="group"
                aria-label="Sort dispatches"
                className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
              >
                {(
                  [
                    { id: "latest", label: "Latest" },
                    { id: "appreciated", label: "Most appreciated" },
                  ] as const
                ).map((s) => {
                  const active = sortMode === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSortMode(s.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Scrollable Category Pills */}
          <ScrollableTabRow ariaLabel="Blog category filters">
            {CATEGORIES.map((c) => {
              const active = category === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  aria-pressed={active}
                  data-active={active ? "true" : undefined}
                  onClick={() => setCategory(c.value)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}

            {activeTag && (
              <button
                type="button"
                onClick={() => setActiveTag("")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
              >
                <Tag className="h-3 w-3" strokeWidth={1.75} />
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

        {/* 8 / 4 Editorial Feed + Network Sidebar */}
        <div className="mt-9 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Main Feed (8 cols) */}
          <div className="min-w-0 space-y-5 lg:col-span-8">
            {loading ? (
              <div className="space-y-5" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <BezelCard key={i} innerClassName="p-6 sm:p-8">
                    <div className="space-y-4 motion-safe:animate-pulse">
                      <div className="h-3 w-36 rounded-full bg-[var(--paper-deep)]" />
                      <div className="h-7 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
                      <div className="h-4 w-full rounded bg-[var(--paper-deep)]" />
                      <div className="h-4 w-3/4 rounded bg-[var(--paper-deep)]" />
                    </div>
                  </BezelCard>
                ))}
              </div>
            ) : error ? (
              <CleanEmptyState
                title="Unable to load dispatches"
                description={error}
                action={
                  <PillButton variant="primary" withIcon={false} onClick={loadBlogs}>
                    Try again
                  </PillButton>
                }
              />
            ) : (feedTab === "following" || feedTab === "saved") && !session.signedIn ? (
              <CleanEmptyState
                title={
                  feedTab === "following"
                    ? "Sign in to follow scholars"
                    : "Sign in to view saved notes"
                }
                description="Your followed authors and bookmarked dispatches sync across devices once signed in."
                action={
                  <PillLink href="#/login?next=/blogs" variant="accent">
                    Sign in
                  </PillLink>
                }
              />
            ) : visiblePosts.length === 0 ? (
              <CleanEmptyState
                title={
                  feedTab === "saved"
                    ? "No saved notes yet"
                    : feedTab === "following"
                    ? "No dispatches from followed scholars yet"
                    : "No dispatches match your filters"
                }
                description={
                  feedTab === "saved"
                    ? "Bookmark research notes and methodology guides using the ribbon icon on any card."
                    : feedTab === "following"
                    ? "Follow faculty and peers in the right-hand directory to populate your personal feed."
                    : "Try broadening your search terms or clearing the selected category and topic filters."
                }
                action={
                  <PillButton variant="primary" withIcon={false} onClick={resetFilters}>
                    Show all dispatches
                  </PillButton>
                }
              />
            ) : (
              visiblePosts.map((post, idx) => {
                const authorName = post.author?.fullName ?? "Researcher";
                const isFaculty = Boolean(post.author?.roles?.includes("FACULTY"));
                const isFunder = Boolean(post.author?.roles?.includes("FUNDER"));
                const authorHref = isFaculty
                  ? `#/faculty/${post.author?.id}`
                  : post.author
                  ? `#/profile/${post.author.id}`
                  : undefined;
                const saved = isSaved("BLOG_POST", post.id);

                return (
                  <motion.article
                    key={post.id}
                    initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.38,
                      delay: Math.min(idx * 0.035, 0.18),
                      ease: FLUID_EASE,
                    }}
                  >
                    <BezelCard interactive innerClassName="group p-6 sm:p-7">
                      {/* Category + Read Time + Linked Provenance */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-[var(--oxford)]">
                            {blogCategoryLabel(post.category)}
                          </span>
                          <span className="text-[var(--ink-faint)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[var(--ink-soft)] tabular-nums">
                            <Clock className="h-3.5 w-3.5" strokeWidth={1.7} />
                            {post.readMinutes} min read
                          </span>
                          <span className="text-[var(--ink-faint)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                            {safeBlogDate(post.createdAt)}
                          </span>
                        </div>

                        {(post.linkedProjectId || post.linkedCampaignId) && (
                          <div className="flex items-center gap-1.5">
                            {post.linkedProjectId && (
                              <a
                                href={`#/research/${post.linkedProjectId}`}
                                className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                              >
                                <FlaskConical className="h-3 w-3" strokeWidth={1.7} />
                                <span>Lab project</span>
                              </a>
                            )}
                            {post.linkedCampaignId && (
                              <a
                                href={`#/funding/${post.linkedCampaignId}`}
                                className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                              >
                                <HeartHandshake className="h-3 w-3" strokeWidth={1.7} />
                                <span>Grant</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Editorial Headline + Documentary Field Note Thumbnail */}
                      <div className="mt-3.5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <h2 className="serif text-xl font-medium tracking-tight leading-snug text-[var(--ink)] sm:text-2xl">
                            <a
                              href={`#/blogs/${post.id}`}
                              className="transition-colors hover:text-[var(--oxford)]"
                            >
                              {post.title}
                            </a>
                          </h2>

                          <p className="mt-2.5 line-clamp-2 max-w-[62ch] text-[15px] leading-relaxed text-[var(--ink-soft)]">
                            {post.summary}
                          </p>
                        </div>

                        <a
                          href={`#/blogs/${post.id}`}
                          className="block aspect-[21/9] w-full shrink-0 overflow-hidden rounded-[12px] border border-[var(--rule)] bg-[var(--paper-deep)] sm:aspect-[16/10] sm:w-40"
                          aria-hidden="true"
                          tabIndex={-1}
                        >
                          <img
                            src={resolveDisciplineEditorialImage(
                              `${post.category} ${post.tags.join(" ")} ${post.title}`,
                              post.id
                            )}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = fallbackLabImageBySeed(post.id);
                            }}
                            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.02]"
                          />
                        </a>
                      </div>

                      {post.tags.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {post.tags.slice(0, 4).map((tag) => {
                            const selected = activeTag.toLowerCase() === tag.toLowerCase();
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => setActiveTag(selected ? "" : tag)}
                                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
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

                      {/* Author Monogram + Bookmark + Appreciation + Comments */}
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] font-mono text-xs font-semibold text-[var(--oxford)]">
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
                              {isFaculty && (
                                <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--oxford)]">
                                  Faculty
                                </span>
                              )}
                              {!isFaculty && isFunder && (
                                <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_11%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-medium text-[var(--moss)]">
                                  Funder
                                </span>
                              )}
                            </div>
                            <div className="truncate text-xs text-[var(--ink-faint)]">
                              {post.institution ?? "InsightNest Scholar"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleBookmark(post)}
                            aria-pressed={saved}
                            aria-label={saved ? "Remove bookmark" : "Save dispatch"}
                            title={saved ? "Saved in reading list" : "Bookmark dispatch"}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all active:scale-[0.97] ${
                              saved
                                ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                                : "text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                            }`}
                          >
                            <Bookmark
                              className="h-3.5 w-3.5"
                              strokeWidth={1.75}
                              fill={saved ? "currentColor" : "none"}
                            />
                            <span className="hidden sm:inline">{saved ? "Saved" : "Save"}</span>
                          </button>

                          <button
                            type="button"
                            disabled={!!likeBusyIds[post.id]}
                            onClick={() => handleToggleLike(post)}
                            aria-pressed={post.likedByMe}
                            aria-label={
                              post.likedByMe
                                ? `Remove appreciation (${post.likesCount})`
                                : `Appreciate (${post.likesCount})`
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold tabular-nums transition-all active:scale-[0.97] ${
                              post.likedByMe
                                ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                                : "text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                            }`}
                          >
                            <Heart
                              className="h-3.5 w-3.5"
                              strokeWidth={1.75}
                              fill={post.likedByMe ? "currentColor" : "none"}
                            />
                            <span>{post.likesCount}</span>
                          </button>

                          <a
                            href={`#/blogs/${post.id}`}
                            aria-label={`${post.commentsCount} comments`}
                            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-[var(--ink-soft)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                          >
                            <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>{post.commentsCount}</span>
                          </a>
                        </div>
                      </div>
                    </BezelCard>
                  </motion.article>
                );
              })
            )}
          </div>

          {/* Right Rail (4 cols) */}
          <aside className="min-w-0 space-y-6 lg:col-span-4 lg:sticky lg:top-24">
            <BezelCard innerClassName="p-6">
              <div className="flex items-baseline justify-between gap-2 border-b border-[var(--rule)] pb-3.5">
                <h2 className="serif text-lg font-medium text-[var(--ink)]">Scholars to follow</h2>
                {session.signedIn && network && (
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                    {network.followingCount} following
                  </span>
                )}
              </div>

              {networkLoading ? (
                <div className="mt-4 space-y-3.5 motion-safe:animate-pulse" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-11 rounded-xl bg-[var(--paper-deep)]" />
                  ))}
                </div>
              ) : topPeople.length === 0 ? (
                <p className="mt-4 text-sm text-[var(--ink-soft)]">
                  Suggested scholars appear here as community authors publish notes.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--rule)]">
                  {topPeople.map((person) => {
                    const isFaculty = person.roles.includes("FACULTY");
                    const profileHref = isFaculty
                      ? `#/faculty/${person.userId}`
                      : `#/profile/${person.userId}`;
                    const busy = Boolean(followBusyIds[person.userId]);

                    return (
                      <li
                        key={person.userId}
                        className="flex items-center justify-between gap-3 py-3.5 first:pt-3 last:pb-1"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)] font-mono text-xs font-semibold text-[var(--oxford)]">
                            {getAcademicInitials(person.fullName)}
                          </div>
                          <div className="min-w-0">
                            <a
                              href={profileHref}
                              className="block truncate text-sm font-semibold text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
                            >
                              {person.fullName}
                            </a>
                            <div className="truncate text-xs text-[var(--ink-soft)]">
                              {person.department || person.headline}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleFollow(person)}
                          aria-pressed={person.following}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.97] disabled:opacity-60 ${
                            person.following
                              ? "bg-[var(--paper-deep)] text-[var(--ink)] ring-1 ring-[var(--rule)]"
                              : "bg-[var(--ink)] text-[var(--paper)]"
                          }`}
                        >
                          {person.following ? (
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
                      </li>
                    );
                  })}
                </ul>
              )}
            </BezelCard>

            {circles.length > 0 && (
              <BezelCard innerClassName="p-6">
                <h2 className="serif border-b border-[var(--rule)] pb-3 text-lg font-medium text-[var(--ink)]">
                  Research circles
                </h2>
                <div className="mt-3.5 space-y-2">
                  {circles.map((circle) => {
                    const selected = activeTag.toLowerCase() === circle.topic.toLowerCase();
                    return (
                      <button
                        key={circle.name}
                        type="button"
                        onClick={() => setActiveTag(selected ? "" : circle.topic)}
                        className={`w-full rounded-2xl p-3.5 text-left transition-all ${
                          selected
                            ? "bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                            : "bg-[var(--paper)] ring-1 ring-[var(--rule)] hover:ring-[var(--rule-strong)]"
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              selected ? "text-[var(--oxford)]" : "text-[var(--ink)]"
                            }`}
                          >
                            {circle.name}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-faint)]">
                            {circle.membersCount} scholars
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ink-soft)]">
                          {circle.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </BezelCard>
            )}
          </aside>
        </div>
      </div>

      {/* Write a Post ActionDrawer */}
      <ActionDrawer
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        kicker="Scholarly Publishing"
        title="Write a dispatch"
        footer={
          <>
            <PillButton variant="ghost" withIcon={false} onClick={() => setComposeOpen(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={composePending}
              onClick={handlePublish}
            >
              {composePending ? "Publishing..." : `Publish (${estReadMinutes} min read)`}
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
            <label htmlFor="blog-title" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Title <span className="text-[var(--oxblood)]">*</span>
            </label>
            <input
              id="blog-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Calibrating low-cost hydrological sensors during monsoon floods"
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="blog-category"
                className="block text-[13px] font-medium text-[var(--ink-soft)]"
              >
                Category
              </label>
              <select
                id="blog-category"
                value={postCategory}
                onChange={(e) => setPostCategory(e.target.value as BlogCategory)}
                className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              >
                {CATEGORIES.filter((c) => c.value !== "ALL").map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="blog-institution"
                className="block text-[13px] font-medium text-[var(--ink-soft)]"
              >
                Institution or lab
              </label>
              <input
                id="blog-institution"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Optional, e.g. BUET Water & Flood Lab"
                className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="blog-summary" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Abstract / Feed summary <span className="text-[var(--oxblood)]">*</span>
            </label>
            <input
              id="blog-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Two-sentence overview displayed on feed cards."
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="blog-tags" className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Topic tags
            </label>
            <input
              id="blog-tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Comma-separated, e.g. hydrology, calibration, open-science"
              className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
            />
          </div>

          {/* Write | Preview Markdown Editor */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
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
              <span className="font-mono text-xs tabular-nums text-[var(--ink-faint)]">
                Est. {estReadMinutes} min read
              </span>
            </div>

            {composeTab === "write" ? (
              <textarea
                id="blog-body"
                rows={9}
                value={bodyMarkdown}
                onChange={(e) => setBodyMarkdown(e.target.value)}
                placeholder="Write with ## section headings, fenced ```code``` blocks, Markdown tables, and > blockquotes..."
                className="w-full rounded-xl bg-[var(--paper)] p-3.5 text-[16px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
              />
            ) : (
              <div className="min-h-[220px] rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4 sm:p-5">
                {bodyMarkdown.trim() ? (
                  <ScholarlyMarkdown content={bodyMarkdown} />
                ) : (
                  <p className="text-sm text-[var(--ink-faint)]">
                    Enter Markdown in the Write tab to preview formatted headings, tables, and code blocks.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Searchable Project & Campaign Select Pickers */}
          <div className="space-y-4 border-t border-[var(--rule)] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink-faint)]">
                Link lab project or grant campaign (optional)
              </span>
              <input
                type="search"
                aria-label="Filter projects and campaigns"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Filter options..."
                className="h-8 w-44 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--oxford)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="blog-project-select"
                  className="block text-[13px] font-medium text-[var(--ink-soft)]"
                >
                  Linked research project
                </label>
                <select
                  id="blog-project-select"
                  value={linkedProjectId}
                  onChange={(e) => setLinkedProjectId(e.target.value)}
                  className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                >
                  <option value="">None linked</option>
                  {filteredProjects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title} {p.institution ? `(${p.institution})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="blog-campaign-select"
                  className="block text-[13px] font-medium text-[var(--ink-soft)]"
                >
                  Linked funding campaign
                </label>
                <select
                  id="blog-campaign-select"
                  value={linkedCampaignId}
                  onChange={(e) => setLinkedCampaignId(e.target.value)}
                  className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                >
                  <option value="">None linked</option>
                  {filteredCampaigns.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.title} (${c.raisedAmountUsd.toLocaleString("en-US")} / $
                      {c.goalAmountUsd.toLocaleString("en-US")})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </ActionDrawer>
    </main>
  );
}
