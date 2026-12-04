import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Copy,
  Flag,
  FlaskConical,
  Globe,
  GraduationCap,
  Heart,
  HeartHandshake,
  Mail,
  MessageSquare,
  Settings as SettingsIcon,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useRouter } from "../router";
import { useSession, type Role } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  researchList,
  usersGetPublic,
  usersSettingsGet,
  type FacultyProfileDto,
  type LearnerProfileDto,
  type ResearchProjectDto,
  type ScholarlyProfileDto,
} from "../api/endpoints";
import {
  blogCategoryLabel,
  blogsList,
  communityFollow,
  communityUnfollow,
  communityUserNetwork,
  type BlogPostDto,
  type CommunityUserSummaryDto,
  type UserNetworkDto,
} from "../api/communityApi";
import {
  fundingListCampaigns,
  tierLabel,
  type FundingCampaignSummaryDto,
} from "../api/fundingApi";
import {
  CitationBlock,
  formatAffiliationLine,
  getAcademicInitials,
  InstitutionTag,
  OrcidBadge,
  QuartileBadge,
  sanitizeExternalHttpUrl,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { ActionDrawer } from "../components/ActionDrawer";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";

type ProfileTab = "dossier" | "research" | "notes";

interface UnifiedProfileData {
  id: number;
  fullName: string;
  email?: string | null;
  roles: string[];
  joinedAt?: string | null;
  representedUniversityId?: number | null;
  representedUniversityName?: string | null;
  scholarlyProfile: ScholarlyProfileDto | null;
  learnerProfile: LearnerProfileDto | null;
  facultyProfile: FacultyProfileDto | null;
  followerCount: number;
  followingCount: number;
  followedByMe: boolean;
}

function roleFromRoles(roles: string[]): Role {
  if (roles.includes("ADMIN")) return "Admin";
  if (roles.includes("UNIVERSITY_REP")) return "Rep";
  if (roles.includes("FACULTY")) return "Faculty";
  if (roles.includes("FUNDER")) return "Funder";
  return "Learner";
}

function roleTitle(role: Role): string {
  switch (role) {
    case "Learner":
      return "Scholar & Applicant";
    case "Faculty":
      return "Faculty & Principal Investigator";
    case "Rep":
      return "University Representative";
    case "Funder":
      return "Research Funder & Grantmaker";
    default:
      return "Editorial Governance";
  }
}

function refLabel(role: Role, id: number): string {
  const pad = String(id || 0).padStart(4, "0");
  switch (role) {
    case "Learner":
      return `LRN-${pad}`;
    case "Faculty":
      return `FAC-${pad}`;
    case "Rep":
      return `REP-${pad}`;
    case "Funder":
      return `FND-${pad}`;
    default:
      return `ADM-${pad}`;
  }
}

function safeJoinedDate(iso?: string | null): string {
  if (!iso || !iso.trim()) return "Archive member";
  const formatted = fmtDate(iso);
  return /[0-9A-Za-z]/.test(formatted) ? formatted : "Archive member";
}

function parseBibliographyItems(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const byNewline = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\[\d+\]|\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
  if (byNewline.length > 1) return byNewline;
  return raw
    .split(/\s*;\s*/)
    .map((entry) => entry.replace(/^\s*(?:\[\d+\]|\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
}

function parseListItems(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const lines = raw
    .split(/\r?\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);
  return lines;
}

function parseCommaTags(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

export default function Profile() {
  const { params, query } = useRouter();
  const { session } = useSession();
  const toast = useToast();

  const rawId = params.id;
  const isMeRoute = !rawId || rawId === "me";
  const parsedId = isMeRoute ? (session.user?.id ?? 0) : Number(rawId);

  const [tab, setTab] = useState<ProfileTab>(() => {
    const t = query.get("tab");
    if (t === "research" || t === "notes") return t;
    return "dossier";
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [profile, setProfile] = useState<UnifiedProfileData | null>(null);

  const [projects, setProjects] = useState<ResearchProjectDto[]>([]);
  const [campaigns, setCampaigns] = useState<FundingCampaignSummaryDto[]>([]);
  const [blogs, setBlogs] = useState<BlogPostDto[]>([]);
  const [authoredLoading, setAuthoredLoading] = useState(false);

  const [followBusy, setFollowBusy] = useState(false);

  // Network modal state
  const [networkOpen, setNetworkOpen] = useState(false);
  const [networkTab, setNetworkTab] = useState<"followers" | "following">("followers");
  const [networkData, setNetworkData] = useState<UserNetworkDto | null>(null);
  const [networkLoading, setNetworkLoading] = useState(false);

  useEffect(() => {
    const t = query.get("tab");
    if (t === "dossier" || t === "research" || t === "notes") {
      setTab(t);
    }
  }, [query]);

  const loadDossier = useCallback(async () => {
    if (!isMeRoute && (!parsedId || Number.isNaN(parsedId))) {
      setError({ status: 404, message: "Invalid scholar profile identifier." });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let unified: UnifiedProfileData;

      if (isMeRoute) {
        const settings = await usersSettingsGet();
        let followerCount = 0;
        let followingCount = 0;
        if (settings.user.id) {
          try {
            const pub = await usersGetPublic(settings.user.id);
            followerCount = pub.followerCount ?? 0;
            followingCount = pub.followingCount ?? 0;
          } catch {
            // Optional counts when profile is restricted or offline
          }
        }
        unified = {
          id: settings.user.id,
          fullName: settings.user.fullName,
          email: settings.user.email,
          roles: settings.user.roles,
          joinedAt: settings.user.createdAt ?? null,
          representedUniversityId: settings.user.representedUniversityId ?? null,
          representedUniversityName: settings.user.representedUniversityName ?? null,
          scholarlyProfile: settings.scholarlyProfile ?? null,
          learnerProfile: settings.learnerProfile ?? null,
          facultyProfile: settings.facultyProfile ?? null,
          followerCount,
          followingCount,
          followedByMe: false,
        };
      } else {
        const pub = await usersGetPublic(parsedId);
        unified = {
          id: pub.id,
          fullName: pub.fullName,
          email: null,
          roles: pub.roles,
          joinedAt: pub.joinedAt ?? null,
          scholarlyProfile: pub.scholarlyProfile ?? null,
          learnerProfile: pub.learnerProfile ?? null,
          facultyProfile: pub.facultyProfile ?? null,
          followerCount: pub.followerCount ?? 0,
          followingCount: pub.followingCount ?? 0,
          followedByMe: Boolean(pub.followedByMe),
        };
      }

      setProfile(unified);

      if (unified.id) {
        setAuthoredLoading(true);
        const [projRes, campRes, blogRes] = await Promise.allSettled([
          researchList({ page: 0, size: 60 }),
          fundingListCampaigns(),
          blogsList({ authorId: unified.id }),
        ]);

        if (projRes.status === "fulfilled") {
          setProjects(
            projRes.value.content.filter((p) => p.createdBy?.id === unified.id)
          );
        } else {
          setProjects([]);
        }

        if (campRes.status === "fulfilled") {
          setCampaigns(
            campRes.value.filter((c) => c.researcher?.id === unified.id)
          );
        } else {
          setCampaigns([]);
        }

        if (blogRes.status === "fulfilled") {
          setBlogs(blogRes.value);
        } else {
          setBlogs([]);
        }
        setAuthoredLoading(false);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Could not load academic dossier." });
      }
    } finally {
      setLoading(false);
    }
  }, [isMeRoute, parsedId]);

  useEffect(() => {
    void loadDossier();
  }, [loadDossier]);

  const openNetworkDrawer = async (initialTab: "followers" | "following") => {
    if (!profile?.id) return;
    setNetworkTab(initialTab);
    setNetworkOpen(true);
    setNetworkLoading(true);
    try {
      const net = await communityUserNetwork(profile.id);
      setNetworkData(net);
    } catch {
      setNetworkData({ followers: [], following: [] });
    } finally {
      setNetworkLoading(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!profile) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=/profile/${profile.id}`;
      return;
    }
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const res = profile.followedByMe
        ? await communityUnfollow(profile.id)
        : await communityFollow(profile.id);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              followedByMe: res.following,
              followerCount: res.followerCount,
            }
          : prev
      );
      toast(
        res.following
          ? `Following ${profile.fullName}`
          : `Unfollowed ${profile.fullName}`,
        res.following ? "ok" : "info"
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not update follow status.", "err");
    } finally {
      setFollowBusy(false);
    }
  };

  const selectTab = (next: ProfileTab) => {
    setTab(next);
    if (typeof window !== "undefined") {
      const base = isMeRoute ? "#/profile/me" : `#/profile/${parsedId}`;
      window.history.replaceState(null, "", next === "dossier" ? base : `${base}?tab=${next}`);
    }
  };

  const publications = useMemo(() => {
    if (!profile) return [];
    const raw =
      profile.facultyProfile?.publications || profile.learnerProfile?.publications || "";
    return parseBibliographyItems(raw);
  }, [profile]);

  if (loading) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <BezelCard innerClassName="p-8 space-y-4">
          <div className="h-4 w-32 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
          <div className="h-10 w-72 rounded-xl bg-[var(--paper-deep)] motion-safe:animate-pulse" />
          <div className="h-4 w-3/5 rounded-lg bg-[var(--paper-deep)] motion-safe:animate-pulse" />
        </BezelCard>
      </main>
    );
  }

  if (error || !profile) {
    const isMembersOnly = error?.status === 403;
    const isNotFound = error?.status === 404;
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <CleanEmptyState
          title={
            isMembersOnly
              ? "Members-only academic dossier"
              : isNotFound
              ? "Scholar dossier not found"
              : "Could not load dossier"
          }
          description={
            isMembersOnly
              ? "This scholar restricts their academic dossier to signed-in InsightNest members."
              : isNotFound
              ? "The profile you requested does not exist or belongs to a deactivated account."
              : error?.message ?? "Please try loading this profile again."
          }
          action={
            isMembersOnly ? (
              <PillLink
                href={`#/login?next=${encodeURIComponent(`/profile/${parsedId}`)}`}
                variant="accent"
              >
                Sign in to view dossier
              </PillLink>
            ) : isNotFound ? (
              <PillLink href="#/faculty" variant="primary">
                Browse Faculty Directory
              </PillLink>
            ) : (
              <PillButton variant="ghost" withIcon={false} onClick={loadDossier}>
                Retry
              </PillButton>
            )
          }
        />
      </main>
    );
  }

  const role = roleFromRoles(profile.roles);
  const isSelf =
    isMeRoute || Boolean(session.signedIn && session.user?.id === profile.id);
  const ref = refLabel(role, profile.id);
  const sp = profile.scholarlyProfile;
  const lp = profile.learnerProfile;
  const fp = profile.facultyProfile;

  const affiliationLine = formatAffiliationLine([
    sp?.academicTitle,
    sp?.department || fp?.department,
    sp?.institution || profile.representedUniversityName || sp?.funderOrganization,
  ]);

  const statement = sp?.bio || fp?.bio || lp?.bio || "";
  const joinedLabel = safeJoinedDate(profile.joinedAt);
  const joinedYearMatch = joinedLabel.match(/^(\d{4})/);
  const joinedYear = joinedYearMatch ? joinedYearMatch[1] : new Date().getFullYear();

  const externalLinks = [
    { label: "Google Scholar", url: sanitizeExternalHttpUrl(sp?.googleScholarUrl) },
    { label: "GitHub / Code", url: sanitizeExternalHttpUrl(sp?.githubUrl) },
    { label: "Website", url: sanitizeExternalHttpUrl(sp?.websiteUrl || fp?.website) },
    { label: "LinkedIn", url: sanitizeExternalHttpUrl(sp?.linkedInUrl || fp?.linkedIn) },
  ].filter((item): item is { label: string; url: string } => Boolean(item.url));

  const researchAndGrantsCount = projects.length + campaigns.length;

  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-24 sm:px-8 md:pt-28">
      {/* Editorial Academic Dossier Header */}
      <BezelCard innerClassName="surface-academic-aura p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 max-w-3xl">
            {/* Provenance & Availability Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--oxford)]">
                {roleTitle(role)}
              </span>
              <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-faint)]">
                {ref}
              </span>
              {sp?.acceptingStudents && (
                <QuartileBadge tier="Accepting graduate students" />
              )}
            </div>

            {/* Monogram + Editorial Name + Affiliation */}
            <div className="mt-4 flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] font-mono text-lg font-semibold tracking-tight text-[var(--oxford)] sm:h-16 sm:w-16 sm:text-xl">
                {getAcademicInitials(profile.fullName)}
              </div>
              <div className="min-w-0">
                <h1 className="editorial-display text-balance text-3xl text-[var(--ink)] sm:text-4xl lg:text-[2.75rem]">
                  {profile.fullName}
                </h1>
                {affiliationLine && (
                  <p className="mt-1.5 text-sm font-medium text-[var(--ink-soft)] sm:text-base">
                    {affiliationLine}
                  </p>
                )}
                {sp?.intakeNote && (
                  <p className="mt-1 text-xs font-medium text-[var(--moss)]">
                    {sp.intakeNote}
                  </p>
                )}
              </div>
            </div>

            {/* ORCID, External Links & Live Follower / Following Trigger */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {sp?.orcidId && <OrcidBadge orcid={sp.orcidId} />}

              {externalLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--oxford)]"
                >
                  <Globe className="h-3 w-3 text-[var(--ink-faint)]" strokeWidth={1.75} />
                  <span>{link.label}</span>
                  <ArrowUpRight className="h-3 w-3 text-[var(--ink-faint)]" strokeWidth={1.75} />
                </a>
              ))}

              {sp?.hIndex != null && (
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-soft)]">
                  h-index {sp.hIndex}
                </span>
              )}
              {sp?.citationsCount != null && (
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-soft)]">
                  {sp.citationsCount.toLocaleString("en-US")} citations
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => openNetworkDrawer("followers")}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1.5 font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--oxford)]"
              >
                <Users className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  {profile.followerCount}
                </span>
                <span>{profile.followerCount === 1 ? "follower" : "followers"}</span>
              </button>

              <button
                type="button"
                onClick={() => openNetworkDrawer("following")}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1.5 font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--oxford)]"
              >
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  {profile.followingCount}
                </span>
                <span>following</span>
              </button>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {isSelf ? (
              <>
                <PillLink href="#/settings?s=profile" variant="accent">
                  Edit dossier
                </PillLink>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      `${window.location.origin}${window.location.pathname}#/profile/${profile.id}`
                    );
                    toast("Public dossier link copied", "ok");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--paper-elevated)]"
                >
                  <Copy className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                  <span>Copy link</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={followBusy}
                  onClick={handleToggleFollow}
                  aria-pressed={profile.followedByMe}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold transition-all active:scale-[0.98] disabled:opacity-60 ${
                    profile.followedByMe
                      ? "border border-[var(--rule-strong)] bg-[var(--paper-raised)] text-[var(--ink)] hover:bg-[var(--paper-deep)]"
                      : "btn-pill-accent text-white"
                  }`}
                >
                  {profile.followedByMe ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} />
                      <span>Following</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" strokeWidth={1.85} />
                      <span>Follow</span>
                    </>
                  )}
                </button>

                <PillLink
                  href={`#/messages/new?recipientId=${profile.id}`}
                  variant="primary"
                >
                  Message
                </PillLink>

                {role === "Faculty" && (
                  <a
                    href={`#/faculty/${profile.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                  >
                    <GraduationCap className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                    <span>Faculty Hub</span>
                  </a>
                )}
              </>
            )}
          </div>
        </div>
      </BezelCard>

      {/* 3-Tab Scholarly Navigation */}
      <div className="mt-7 border-b border-[var(--rule)] pb-3">
        <ScrollableTabRow ariaLabel="Scholar dossier sections">
          {(
            [
              { id: "dossier", label: "Dossier & CV", count: publications.length || null },
              {
                id: "research",
                label: "Research & Grants",
                count: researchAndGrantsCount,
              },
              { id: "notes", label: "Published Notes", count: blogs.length },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                  active
                    ? "bg-[var(--paper-elevated)] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_38%,var(--rule-strong))]"
                    : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                }`}
              >
                <span>{t.label}</span>
                {t.count != null && t.count > 0 && (
                  <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--ink-soft)]">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </ScrollableTabRow>
      </div>

      {/* Main 8 / 4 Content Grid */}
      <section className="mt-7 grid grid-cols-12 gap-6 lg:gap-8 items-start">
        <article className="col-span-12 space-y-6 lg:col-span-8">
          {tab === "dossier" && (
            <DossierCvTab
              role={role}
              isSelf={isSelf}
              profileId={profile.id}
              statement={statement}
              sp={sp}
              lp={lp}
              fp={fp}
              publications={publications}
              representedUniversityId={profile.representedUniversityId}
              representedUniversityName={profile.representedUniversityName}
            />
          )}

          {tab === "research" && (
            <ResearchAndGrantsTab
              loading={authoredLoading}
              projects={projects}
              campaigns={campaigns}
              isSelf={isSelf}
              role={role}
            />
          )}

          {tab === "notes" && (
            <PublishedNotesTab
              loading={authoredLoading}
              blogs={blogs}
              isSelf={isSelf}
            />
          )}
        </article>

        {/* Right Sticky Rail */}
        <aside className="sticky-rail col-span-12 space-y-5 lg:col-span-4">
          <SideCard title="Dossier record">
            <dl className="mt-2 divide-y divide-[var(--rule)] text-sm">
              <DetailRow label="Reference" value={<span className="font-mono">{ref}</span>} />
              <DetailRow label="Role" value={roleTitle(role)} />
              {(sp?.institution || profile.representedUniversityName) && (
                <DetailRow
                  label="Institution"
                  value={sp?.institution || profile.representedUniversityName}
                />
              )}
              <DetailRow
                label="Joined"
                value={<span className="font-mono tabular-nums">{joinedLabel}</span>}
              />
              {lp?.nationality && <DetailRow label="Nationality" value={lp.nationality} />}
              {sp?.officeHours && <DetailRow label="Office hours" value={sp.officeHours} />}
            </dl>
            {!isSelf && (
              <p className="mt-3 rounded-xl border border-[var(--rule)] bg-[var(--paper-deep)]/60 px-3 py-2 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                Limited cross-stakeholder view: private contact email, exam scores, saved items, applications, funding ledgers, and account controls are restricted to the profile owner and authorized reviewers.
              </p>
            )}
          </SideCard>

          {isSelf && profile.email ? (
            <SideCard title="Account & contact">
              <div className="mt-3 space-y-2 text-xs">
                <div className="text-[var(--ink-faint)]">Verified email</div>
                <div className="break-all font-mono text-[var(--ink)]">{profile.email}</div>
              </div>
              <div className="mt-4 border-t border-[var(--rule)] pt-3.5">
                <a
                  href="#/settings?s=profile"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
                >
                  <SettingsIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Manage dossier &amp; privacy</span>
                </a>
              </div>
            </SideCard>
          ) : (
            <SideCard title="Academic correspondence">
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                Reach out regarding supervision, research collaboration, or methodological questions.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={`#/messages/new?recipientId=${profile.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--paper-deep)]"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Compose message</span>
                </a>
                {role === "Faculty" && (
                  <a
                    href={`#/faculty/${profile.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:text-[var(--oxford)]"
                  >
                    <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Readings &amp; Hub</span>
                  </a>
                )}
              </div>
            </SideCard>
          )}

          <div>
            <div className="mb-2 px-1 text-xs font-semibold text-[var(--ink-faint)]">
              Cite this dossier
            </div>
            <CitationBlock
              title={`${profile.fullName} Academic Dossier`}
              authors={[profile.fullName]}
              year={joinedYear}
              venue={sp?.institution || "InsightNest Scholarly Registry"}
              refCode={ref}
              url={
                typeof window !== "undefined"
                  ? `${window.location.origin}${window.location.pathname}#/profile/${profile.id}`
                  : undefined
              }
            />
          </div>

          {!isSelf && (
            <SideCard title="Moderation">
              <button
                type="button"
                onClick={() => toast("Dossier flagged for editorial review", "info")}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxblood)] hover:underline"
              >
                <Flag className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Report inaccurate credentials</span>
              </button>
            </SideCard>
          )}
        </aside>
      </section>

      {/* Followers / Following Drawer */}
      <ActionDrawer
        open={networkOpen}
        onClose={() => setNetworkOpen(false)}
        kicker="Scholarly Network"
        title={profile.fullName}
      >
        <div className="space-y-5">
          <div className="inline-flex gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
            {(
              [
                {
                  id: "followers",
                  label: `Followers (${networkData ? networkData.followers.length : profile.followerCount})`,
                },
                {
                  id: "following",
                  label: `Following (${networkData ? networkData.following.length : profile.followingCount})`,
                },
              ] as const
            ).map((item) => {
              const active = networkTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNetworkTab(item.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                      : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {networkLoading ? (
            <div className="space-y-3 py-4 motion-safe:animate-pulse">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-[var(--paper-deep)]" />
              ))}
            </div>
          ) : (
            <NetworkList
              people={
                networkTab === "followers"
                  ? networkData?.followers ?? []
                  : networkData?.following ?? []
              }
              emptyLabel={
                networkTab === "followers"
                  ? "No followers recorded yet."
                  : "Not following any scholars yet."
              }
              onNavigate={() => setNetworkOpen(false)}
            />
          )}
        </div>
      </ActionDrawer>
    </main>
  );
}

function DossierCvTab({
  role,
  isSelf,
  profileId,
  statement,
  sp,
  lp,
  fp,
  publications,
  representedUniversityId,
  representedUniversityName,
}: {
  role: Role;
  isSelf: boolean;
  profileId: number;
  statement: string;
  sp: ScholarlyProfileDto | null;
  lp: LearnerProfileDto | null;
  fp: FacultyProfileDto | null;
  publications: string[];
  representedUniversityId?: number | null;
  representedUniversityName?: string | null;
}) {
  const courses = parseListItems(fp?.taughtCourses);
  const projectLines = parseListItems(lp?.projects);
  const keywordTags = [
    ...parseCommaTags(fp?.researchInterests),
    ...parseCommaTags(lp?.hobbies),
    ...parseCommaTags(sp?.funderFocusAreas),
  ];

  const hasAnySection = Boolean(
    statement ||
      lp?.educationHistory ||
      publications.length > 0 ||
      projectLines.length > 0 ||
      courses.length > 0 ||
      keywordTags.length > 0 ||
      fp?.expertise ||
      lp?.cgpa ||
      lp?.ieltsScore ||
      sp?.officeHours ||
      sp?.funderOrganization ||
      sp?.funderTicketRange ||
      representedUniversityName
  );

  if (!hasAnySection) {
    return (
      <CleanEmptyState
        title={isSelf ? "Complete your academic dossier" : "No extended CV entries yet"}
        description={
          isSelf
            ? "Add your scholarly statement, education history, selected publications, and ORCID iD from settings."
            : "This member has not published extended curriculum vitae notes yet."
        }
        action={
          isSelf ? (
            <PillLink href="#/settings?s=profile" variant="accent">
              Edit dossier
            </PillLink>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {statement && (
        <BezelCard>
          <SectionHeading title="Scholarly statement" />
          <p className="mt-3 max-w-[65ch] whitespace-pre-line text-[15.5px] leading-7 text-[var(--ink-soft)]">
            {statement}
          </p>
        </BezelCard>
      )}

      {/* Funder Philanthropy Mandate */}
      {role === "Funder" &&
        (sp?.funderOrganization || sp?.funderTicketRange || sp?.funderFocusAreas) && (
          <BezelCard>
            <SectionHeading
              title="Grantmaking & philanthropy mandate"
              action={
                isSelf ? (
                  <a
                    href="#/funder"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <span>Open Funder Portal</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                ) : (
                  <a
                    href="#/funding"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <span>Research Funding</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                )
              }
            />
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sp?.funderOrganization && (
                <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                  <div className="text-xs font-medium text-[var(--ink-faint)]">
                    Grantmaking body
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--ink)]">
                    {sp.funderOrganization}
                  </div>
                </div>
              )}
              {sp?.funderTicketRange && (
                <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-4">
                  <div className="text-xs font-medium text-[var(--ink-faint)]">
                    Typical grant range
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--oxford)]">
                    {sp.funderTicketRange}
                  </div>
                </div>
              )}
            </div>
          </BezelCard>
        )}

      {/* Rep Institutional Binding */}
      {role === "Rep" && (representedUniversityName || sp?.institution) && (
        <BezelCard>
          <SectionHeading
            title="Represented institution"
            action={
              isSelf ? (
                <a
                  href="#/rep"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                >
                  <span>Representative Portal</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              ) : undefined
            }
          />
          <div className="mt-4">
            <InstitutionTag
              name={representedUniversityName || sp?.institution || ""}
              subtitle={sp?.department || "Admissions & Scholarships Desk"}
              universityId={representedUniversityId}
            />
          </div>
        </BezelCard>
      )}

      {/* Admin Governance Card */}
      {role === "Admin" && isSelf && (
        <BezelCard>
          <SectionHeading
            title="Platform governance"
            action={
              <a
                href="#/admin"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                <span>Open Admin Portal</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </a>
            }
          />
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
            Oversees university catalogues, academic venue verification, research funding governance, and community moderation.
          </p>
        </BezelCard>
      )}

      {/* Education & Academic Standing */}
      {(lp?.educationHistory || lp?.cgpa || lp?.ieltsScore) && (
        <BezelCard>
          <SectionHeading title="Education & academic standing" />
          {lp?.educationHistory && (
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[var(--ink-soft)] sm:text-[15px]">
              {lp.educationHistory}
            </p>
          )}
          {(lp?.cgpa || lp?.ieltsScore) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {lp.cgpa && (
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink)]">
                  CGPA: {lp.cgpa}
                </span>
              )}
              {lp.ieltsScore && (
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink)]">
                  Proficiency: {lp.ieltsScore}
                </span>
              )}
            </div>
          )}
        </BezelCard>
      )}

      {/* Numbered Bibliography */}
      {publications.length > 0 && (
        <BezelCard>
          <SectionHeading
            title="Selected publications"
            action={
              <span className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                {publications.length} {publications.length === 1 ? "entry" : "entries"}
              </span>
            }
          />
          <ol className="mt-4 divide-y divide-[var(--rule)]">
            {publications.map((pub, idx) => (
              <li key={idx} className="flex items-start gap-3.5 py-3.5 first:pt-2 last:pb-1">
                <span className="mt-0.5 shrink-0 rounded-md bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--oxford)]">
                  [{idx + 1}]
                </span>
                <p className="text-sm leading-relaxed text-[var(--ink)]">{pub}</p>
              </li>
            ))}
          </ol>
        </BezelCard>
      )}

      {/* Learner Projects */}
      {projectLines.length > 0 && (
        <BezelCard>
          <SectionHeading title="Research projects & thesis work" />
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[var(--ink-soft)]">
            {projectLines.map((line, idx) => (
              <li key={idx} className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
                {line}
              </li>
            ))}
          </ul>
        </BezelCard>
      )}

      {/* Faculty Expertise, Courses & Office Hours */}
      {(fp?.expertise || courses.length > 0 || sp?.officeHours) && (
        <BezelCard>
          <SectionHeading
            title="Teaching & supervision"
            action={
              role === "Faculty" ? (
                <a
                  href={`#/faculty/${profileId}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--oxford)] hover:underline"
                >
                  <span>Prerequisite readings</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </a>
              ) : undefined
            }
          />
          <div className="mt-4 space-y-4">
            {fp?.expertise && (
              <div>
                <div className="text-xs font-semibold text-[var(--ink-faint)]">Primary expertise</div>
                <p className="mt-1 text-sm text-[var(--ink)]">{fp.expertise}</p>
              </div>
            )}
            {courses.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-[var(--ink-faint)]">Taught courses</div>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {courses.map((c, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium text-[var(--ink)]"
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {sp?.officeHours && (
              <div>
                <div className="text-xs font-semibold text-[var(--ink-faint)]">Office hours</div>
                <p className="mt-1 font-mono text-xs text-[var(--ink)]">{sp.officeHours}</p>
              </div>
            )}
          </div>
        </BezelCard>
      )}

      {/* Research Interests & Focus Tags */}
      {keywordTags.length > 0 && (
        <BezelCard>
          <SectionHeading title="Research focus & keywords" />
          <div className="mt-4 flex flex-wrap gap-2">
            {keywordTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 text-xs font-medium text-[var(--ink)]"
              >
                {tag}
              </span>
            ))}
          </div>
        </BezelCard>
      )}
    </div>
  );
}

function ResearchAndGrantsTab({
  loading,
  projects,
  campaigns,
  isSelf,
  role,
}: {
  loading: boolean;
  projects: ResearchProjectDto[];
  campaigns: FundingCampaignSummaryDto[];
  isSelf: boolean;
  role: Role;
}) {
  if (loading) {
    return (
      <BezelCard innerClassName="p-6 space-y-3 motion-safe:animate-pulse">
        <div className="h-5 w-44 rounded bg-[var(--paper-deep)]" />
        <div className="h-16 rounded-xl bg-[var(--paper-deep)]" />
      </BezelCard>
    );
  }

  if (projects.length === 0 && campaigns.length === 0) {
    return (
      <CleanEmptyState
        title="No authored research projects or funding campaigns"
        description="Active lab recruitment openings and milestone-backed research campaigns led by this scholar appear here."
        action={
          isSelf && role === "Faculty" ? (
            <PillLink href="#/researcher" variant="accent">
              Open PI Portal
            </PillLink>
          ) : (
            <PillLink href="#/research" variant="ghost">
              Explore Research Projects
            </PillLink>
          )
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {projects.length > 0 && (
        <section className="space-y-3.5">
          <h2 className="serif text-xl font-medium text-[var(--ink)]">
            Research projects ({projects.length})
          </h2>
          {projects.map((p) => (
            <BezelCard key={p.id} interactive innerClassName="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--oxford)]">
                  <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {p.field || "Research Lab"}
                </span>
                <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)]">
                  {p.status ?? "OPEN"}
                </span>
              </div>
              <h3 className="mt-2 text-lg font-semibold text-[var(--ink)]">
                <a href={`#/research/${p.id}`} className="hover:text-[var(--oxford)] transition-colors">
                  {p.title}
                </a>
              </h3>
              {p.description && (
                <p className="mt-1.5 line-clamp-2 text-sm text-[var(--ink-soft)]">
                  {p.description}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3 text-xs text-[var(--ink-faint)]">
                <span>{formatAffiliationLine([p.lab, p.institution]) || "InsightNest Lab"}</span>
                {p.openings != null && (
                  <span className="font-mono font-medium text-[var(--ink)]">
                    {p.openings} {p.openings === 1 ? "opening" : "openings"}
                  </span>
                )}
              </div>
            </BezelCard>
          ))}
        </section>
      )}

      {campaigns.length > 0 && (
        <section className="space-y-3.5">
          <h2 className="serif text-xl font-medium text-[var(--ink)]">
            Research funding campaigns ({campaigns.length})
          </h2>
          {campaigns.map((c) => (
            <BezelCard key={c.id} interactive innerClassName="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--oxford)]">
                  <HeartHandshake className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {c.field || "Sponsored Research"}
                </span>
                <QuartileBadge
                  tier={
                    c.ndaRequiredForDeepDetails
                      ? `${tierLabel(c.disclosureTier)} · ${c.disclosureScore}/100 (NDA)`
                      : `${tierLabel(c.disclosureTier)} · ${c.disclosureScore}/100`
                  }
                />
              </div>
              <h3 className="mt-2 text-lg font-semibold text-[var(--ink)]">
                <a href={`#/funding/${c.id}`} className="hover:text-[var(--oxford)] transition-colors">
                  {c.title}
                </a>
              </h3>
              {c.tagline && (
                <p className="mt-1.5 line-clamp-2 text-sm text-[var(--ink-soft)]">{c.tagline}</p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3 text-xs">
                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                  ${c.raisedAmountUsd.toLocaleString("en-US")} / $
                  {c.goalAmountUsd.toLocaleString("en-US")} ({c.progressPct}%)
                </span>
                <span className="font-mono text-[var(--ink-faint)]">
                  {c.backersCount} {c.backersCount === 1 ? "funder" : "funders"}
                </span>
              </div>
            </BezelCard>
          ))}
        </section>
      )}
    </div>
  );
}

function PublishedNotesTab({
  loading,
  blogs,
  isSelf,
}: {
  loading: boolean;
  blogs: BlogPostDto[];
  isSelf: boolean;
}) {
  if (loading) {
    return (
      <BezelCard innerClassName="p-6 space-y-3 motion-safe:animate-pulse">
        <div className="h-5 w-40 rounded bg-[var(--paper-deep)]" />
        <div className="h-16 rounded-xl bg-[var(--paper-deep)]" />
      </BezelCard>
    );
  }

  if (blogs.length === 0) {
    return (
      <CleanEmptyState
        title="No published notes yet"
        description="Methodological dispatches, field notes, and open-science essays authored by this scholar appear here."
        action={
          <PillLink href="#/blogs" variant={isSelf ? "accent" : "ghost"}>
            {isSelf ? "Write a dispatch" : "Browse Academic Blogs"}
          </PillLink>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {blogs.map((post) => (
        <BezelCard key={post.id} interactive innerClassName="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold text-[var(--oxford)]">
              {blogCategoryLabel(post.category)}
            </span>
            <span className="text-[var(--ink-faint)]" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[var(--ink-soft)] tabular-nums">
              <Clock className="h-3 w-3" strokeWidth={1.75} />
              {post.readMinutes} min read
            </span>
            {post.createdAt && (
              <>
                <span className="text-[var(--ink-faint)]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                  {fmtDate(post.createdAt)}
                </span>
              </>
            )}
          </div>
          <h3 className="serif mt-2.5 text-xl font-medium tracking-tight text-[var(--ink)]">
            <a href={`#/blogs/${post.id}`} className="hover:text-[var(--oxford)] transition-colors">
              {post.title}
            </a>
          </h3>
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
            {post.summary}
          </p>
          <div className="mt-4 flex items-center gap-4 border-t border-[var(--rule)] pt-3 text-xs text-[var(--ink-faint)]">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Heart className="h-3.5 w-3.5" strokeWidth={1.75} />
              {post.likesCount}
            </span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
              {post.commentsCount}
            </span>
          </div>
        </BezelCard>
      ))}
    </div>
  );
}

function NetworkList({
  people,
  emptyLabel,
  onNavigate,
}: {
  people: CommunityUserSummaryDto[];
  emptyLabel: string;
  onNavigate: () => void;
}) {
  if (people.length === 0) {
    return <p className="py-6 text-sm text-[var(--ink-soft)]">{emptyLabel}</p>;
  }

  return (
    <ul className="divide-y divide-[var(--rule)]">
      {people.map((person) => {
        const personRole = roleFromRoles(person.roles ?? []);
        return (
          <li key={person.id} className="flex items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-deep)] font-mono text-xs font-semibold text-[var(--oxford)]">
                {getAcademicInitials(person.fullName)}
              </div>
              <div className="min-w-0">
                <a
                  href={`#/profile/${person.id}`}
                  onClick={onNavigate}
                  className="block truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--oxford)]"
                >
                  {person.fullName}
                </a>
                <span className="text-xs text-[var(--ink-faint)]">{roleTitle(personRole)}</span>
              </div>
            </div>
            <a
              href={`#/profile/${person.id}`}
              onClick={onNavigate}
              className="shrink-0 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--rule-strong)]"
            >
              View
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3">
      <h2 className="serif text-lg font-medium tracking-tight text-[var(--ink)] sm:text-xl">
        {title}
      </h2>
      {action}
    </header>
  );
}

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <BezelCard innerClassName="p-5 sm:p-6">
      <h3 className="border-b border-[var(--rule)] pb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
        {title}
      </h3>
      {children}
    </BezelCard>
  );
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-xs font-medium text-[var(--ink-faint)]">{label}</dt>
      <dd className="min-w-0 break-words text-right text-xs font-semibold text-[var(--ink)]">
        {value}
      </dd>
    </div>
  );
}
