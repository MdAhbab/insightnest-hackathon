import type { PublicUserDto } from "../api/endpoints";
import type { StaticDatabase, StoredUser } from "./types";

export type StakeholderRole =
  | "GUEST"
  | "LEARNER"
  | "FACULTY"
  | "UNIVERSITY_REP"
  | "FUNDER"
  | "ADMIN";

export const GUEST_COMPUTE_LIMIT = 3;
const GUEST_QUOTA_KEY = "insightnest.static.guestQuota.v1";

export interface GuestQuotaStatus {
  limit: number;
  used: number;
  remaining: number;
  exhausted: boolean;
}

export function getPrimaryStakeholderRole(user: StoredUser | null): StakeholderRole {
  if (!user || !Array.isArray(user.roles) || user.roles.length === 0) return "GUEST";
  if (user.roles.includes("ADMIN")) return "ADMIN";
  if (user.roles.includes("UNIVERSITY_REP")) return "UNIVERSITY_REP";
  if (user.roles.includes("FACULTY")) return "FACULTY";
  if (user.roles.includes("FUNDER")) return "FUNDER";
  return "LEARNER";
}

export function hasAnyRole(user: StoredUser | null, allowed: StakeholderRole[]): boolean {
  if (!user) return allowed.includes("GUEST");
  if (user.roles.includes("ADMIN") && allowed.includes("ADMIN")) return true;
  return user.roles.some((r) => allowed.includes(r as StakeholderRole));
}

export function getGuestQuotaStatus(): GuestQuotaStatus {
  let used = 0;
  try {
    const raw = localStorage.getItem(GUEST_QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { used?: number; day?: string };
      const today = new Date().toISOString().slice(0, 10);
      if (parsed.day === today && typeof parsed.used === "number") {
        used = Math.max(0, Math.min(GUEST_COMPUTE_LIMIT, parsed.used));
      }
    }
  } catch {
    used = 0;
  }
  const remaining = Math.max(0, GUEST_COMPUTE_LIMIT - used);
  return {
    limit: GUEST_COMPUTE_LIMIT,
    used,
    remaining,
    exhausted: remaining <= 0,
  };
}

export function consumeGuestComputeQuota(featureLabel: string): {
  allowed: boolean;
  status: GuestQuotaStatus;
  message?: string;
} {
  const current = getGuestQuotaStatus();
  if (current.exhausted) {
    return {
      allowed: false,
      status: current,
      message: `Guest preview limit reached (${current.limit}/${current.limit} AI compute runs used today). Sign in with a 1-click showcase persona or free scholar account to unlock 5 monthly Free Scholar credits (or unlimited with Researcher Pro).`,
    };
  }
  const nextUsed = current.used + 1;
  const today = new Date().toISOString().slice(0, 10);
  try {
    localStorage.setItem(GUEST_QUOTA_KEY, JSON.stringify({ used: nextUsed, day: today }));
    window.dispatchEvent(new Event("insightnest:guest-quota-change"));
  } catch {
    // ignore storage errors
  }
  const remaining = Math.max(0, GUEST_COMPUTE_LIMIT - nextUsed);
  return {
    allowed: true,
    status: {
      limit: GUEST_COMPUTE_LIMIT,
      used: nextUsed,
      remaining,
      exhausted: remaining <= 0,
    },
    message:
      remaining === 0
        ? `Final complimentary guest run used for ${featureLabel}. Sign in to continue.`
        : undefined,
  };
}

export function resetGuestComputeQuota(): void {
  try {
    localStorage.removeItem(GUEST_QUOTA_KEY);
    window.dispatchEvent(new Event("insightnest:guest-quota-change"));
  } catch {
    // ignore
  }
}

export interface StakeholderAccessRule {
  role: StakeholderRole;
  label: string;
  publicBrowsing: boolean;
  aiComputeAllowance: string;
  portals: string[];
  capabilities: string[];
}

export const STAKEHOLDER_ACCESS_MATRIX: StakeholderAccessRule[] = [
  {
    role: "GUEST",
    label: "Unauthenticated Visitor",
    publicBrowsing: true,
    aiComputeAllowance: `${GUEST_COMPUTE_LIMIT} complimentary AI/ML compute runs/day`,
    portals: ["Home", "Explore", "Universities", "Programs", "Scholarships", "Faculty", "Funding", "Publishing", "Blogs", "Forums", "Library", "Webinars"],
    capabilities: [
      "Full public Academic Atlas & hybrid RRF search",
      "Read DOI paper outlines, grant disclosures & community threads",
      `Try AI Counsellor, Librarian, Venue Matcher & ML tools (${GUEST_COMPUTE_LIMIT} free runs before sign-in)`,
    ],
  },
  {
    role: "LEARNER",
    label: "Learner / Applicant",
    publicBrowsing: true,
    aiComputeAllowance: "5 monthly AI credits (Free Scholar) or Unlimited (Researcher Pro)",
    portals: ["#/dashboard", "#/messages", "#/digest", "#/ai", "#/publishing", "#/profile", "#/settings"],
    capabilities: [
      "Apply to degree programmes, scholarships & open research labs",
      "Complete DOI paper review verification & AI Viva interviews",
      "Unlock direct faculty correspondence & track deadlines",
    ],
  },
  {
    role: "FACULTY",
    label: "Faculty PI",
    publicBrowsing: true,
    aiComputeAllowance: "Unlimited embedded correspondence & lab workflows",
    portals: ["#/researcher", "#/messages", "#/publishing", "#/funding", "#/profile", "#/settings"],
    capabilities: [
      "Publish research projects, prerequisite DOI papers & private PDFs",
      "View strictly private Priority-Verified Candidate Inbox (owner-only)",
      "Launch funding campaigns & publish lab progress reports",
    ],
  },
  {
    role: "UNIVERSITY_REP",
    label: "University Admissions Rep",
    publicBrowsing: true,
    aiComputeAllowance: "Institutional admissions review & programme curation",
    portals: ["#/rep", "#/messages", "#/profile", "#/settings"],
    capabilities: [
      "Create & manage programmes and admission procedures for assigned university",
      "Review applicant dossiers (Approve, Request Info, Reject)",
      "Correspond directly with prospective degree applicants",
    ],
  },
  {
    role: "FUNDER",
    label: "Research Funder",
    publicBrowsing: true,
    aiComputeAllowance: "Unlimited AI Grant Due-Diligence & Milestone Audits",
    portals: ["#/funder", "#/funding", "#/messages", "#/profile", "#/settings"],
    capabilities: [
      "Commit 0%-fee micro-grants, milestone tranches & lab sponsorships",
      "Unlock Non-Commercial Research NDAs & inspect full protocols",
      "Audit lab progress reports & print 0%-fee grant certificates",
    ],
  },
  {
    role: "ADMIN",
    label: "Platform Administrator",
    publicBrowsing: true,
    aiComputeAllowance: "Full platform governance & AI Cascade Studio control",
    portals: ["#/admin", "#/researcher", "#/rep", "#/funder", "#/messages", "#/settings"],
    capabilities: [
      "Manage user roles, suspensions & institutional assignments",
      "Configure multi-provider AI Cascade Studio & run health probes",
      "Audit logs, venues, FAQs, contact inquiries & catalogue moderation",
    ],
  },
];

/**
 * Uniform, limited-access cross-stakeholder profile projection.
 * Ensures every stakeholder (and unauthenticated guest) sees only the appropriate
 * public academic dossier fields and never private credentials or role-restricted data.
 */
export function projectPublicProfileForViewer(
  db: StaticDatabase,
  target: StoredUser,
  viewer: StoredUser | null
): { status: 200; body: PublicUserDto } | { status: 403 | 404; message: string } {
  if (target.suspended || target.enabled === false) {
    return { status: 404, message: "Scholar profile not found." };
  }

  const isSelf = viewer != null && viewer.id === target.id;
  const isAdmin = viewer != null && viewer.roles.includes("ADMIN");
  const targetPrefs = db.preferences[target.id];

  // Respect MEMBERS_ONLY dossier visibility for unauthenticated guests
  if (!isSelf && !isAdmin && !viewer && targetPrefs?.profileVisibility === "MEMBERS_ONLY") {
    return {
      status: 403,
      message: "This scholar restricts their academic dossier to signed-in InsightNest members.",
    };
  }

  // Determine whether viewer is an authorized academic reviewer for a learner's exam credentials
  const hasActiveReviewRelationship =
    viewer != null &&
    (isAdmin ||
      (viewer.roles.includes("FACULTY") &&
        (db.researchRequests.some(
          (r) =>
            r.requester?.id === target.id &&
            db.researchProjects.some((p) => p.id === r.project.id && p.createdBy?.id === viewer.id)
        ) ||
          db.conversations.some(
            (c) =>
              (c.initiatorId === target.id && c.recipientId === viewer.id) ||
              (c.recipientId === target.id && c.initiatorId === viewer.id)
          ))) ||
      (viewer.roles.includes("UNIVERSITY_REP") &&
        db.programApplications.some(
          (a) =>
            a.learner?.id === target.id &&
            a.program?.university?.id === viewer.representedUniversityId
        )));

  const rawLearner = db.learnerProfiles[target.id];
  const rawFaculty = db.facultyProfiles[target.id];
  const rawScholarly = db.scholarlyProfiles[target.id];

  // Uniform limited-access learner projection: redact personal exam scores & demographics
  // from peers, guests, and unrelated stakeholders.
  const learnerProfile =
    target.roles.includes("LEARNER") && rawLearner
      ? isSelf || hasActiveReviewRelationship
        ? { ...rawLearner }
        : {
            id: rawLearner.id,
            bio: rawLearner.bio,
            educationHistory: rawLearner.educationHistory,
            projects: rawLearner.projects,
            publications: rawLearner.publications,
            socialLinks: rawLearner.socialLinks,
            // Redacted for limited-access cross-stakeholder views:
            cgpa: undefined,
            ieltsScore: undefined,
            nationality: undefined,
            hobbies: undefined,
          }
      : null;

  // Public faculty academic dossier (never leaks private inbox priority or private PDFs)
  const facultyProfile =
    target.roles.includes("FACULTY") && rawFaculty ? { ...rawFaculty } : null;

  // Scholarly metadata: redact funder ticket range from unauthenticated guests
  const scholarlyProfile = rawScholarly
    ? {
        ...rawScholarly,
        funderTicketRange:
          isSelf || isAdmin || viewer != null ? rawScholarly.funderTicketRange : null,
      }
    : null;

  const followerCount = db.follows.filter((f) => f.followeeId === target.id).length;
  const followingCount = db.follows.filter((f) => f.followerId === target.id).length;
  const followedByMe =
    viewer != null && db.follows.some((f) => f.followerId === viewer.id && f.followeeId === target.id);

  return {
    status: 200,
    body: {
      id: target.id,
      fullName: target.fullName,
      roles: target.roles,
      joinedAt: target.createdAt,
      learnerProfile,
      facultyProfile,
      scholarlyProfile,
      followerCount,
      followingCount,
      followedByMe,
    },
  };
}

