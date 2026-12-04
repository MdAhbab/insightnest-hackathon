import type { AdminAiConfigDto, UpdateAdminAiConfigRequest } from "../api/adminAiApi";
import type {
  BlogCommentDto,
  BlogPostDto,
  CommunityNetworkDto,
  CreateBlogPostPayload,
  SuggestedPersonDto,
} from "../api/communityApi";
import type {
  AccountSettingsDto,
  ConversationDetailDto,
  ConversationDto,
  ProgramDto,
  ResearchProjectDto,
  SavedItemType,
  ScholarshipDto,
  UpdateAccountSettingsRequest,
  UserDto,
} from "../api/endpoints";
import { DEFAULT_USER_PREFERENCES } from "../api/endpoints";
import type {
  CreateFacultyMaterialPayload,
  FacultyDirectoryItemDto,
  FacultyHubDto,
  FacultyMaterialDto,
} from "../api/facultyApi";
import type {
  CreateFundingCampaignPayload,
  CreateFundingPledgePayload,
  CreateLabUpdatePayload,
  FunderLabReportFeedItemDto,
  FunderNdaVaultItemDto,
  FunderWorkspaceDto,
  FundingCampaignDetailDto,
  FundingCampaignStatus,
  FundingCampaignSummaryDto,
  FundingPledgeDto,
  MyFundingPortfolioDto,
  MyPledgeItemDto,
} from "../api/fundingApi";
import type {
  AcademicVenueDto,
  CreateSubmissionPlanRequest,
  PlanChecklistItemDto,
  PlanMilestoneDto,
  SubmissionPlanDto,
  UpdateSubmissionPlanRequest,
} from "../api/publishingApi";
import type { SubscriptionBillingCycle, SubscriptionPerksDto } from "../api/subscriptionApi";
import {
  consumeGuestComputeQuota,
  hasAnyRole,
  projectPublicProfileForViewer,
} from "./accessPolicy";
import {
  handleAdminAiProbe,
  handleAgentCounsellor,
  handleAgentDigest,
  handleAgentLibrarian,
  handleAgentMatchmaker,
  handleApplicationCritic,
  handleCorrespondenceCopilot,
  handleForumGrounding,
  handleGrantDiligence,
  handleInterviewFinish,
  handleInterviewReply,
  handleInterviewStart,
  handlePaperSynthesis,
  handlePublishingAssist,
  handleRebuttalMatrix,
  handleVerifyPaperReview,
} from "./aiWorkflowsEngine";
import { buildAtlasSeed } from "./atlasSeed";
import { buildInitialStaticDatabase, createDefaultSubscription } from "./communitySeed";
import {
  handleAdmissionReadiness,
  handleClassifyText,
  handleDiscoverySearch,
  handleMatchVenues,
  handleResearchClusters,
  handleSimilarEntities,
  handleUniversityRecommendations,
  handleVectorStatus,
} from "./mlEngine";
import {
  computeCandidateReadiness,
  computeDisclosureBreakdown,
  computeFacultyPriority,
  computeGateStatus,
  dateOffsetDays,
  errorResponse,
  generateStaticPdfBlobUrl,
  generateStaticTextBlobUrl,
  isoOffsetDays,
  jsonResponse,
  nextId,
  paginate,
  readKey,
  STATIC_AUTH_KEY,
  STATIC_DB_KEY,
  type StaticDatabase,
  type StoredBlogPost,
  type StoredFacultyMaterial,
  type StoredFundingCampaign,
  type StoredSubmissionPlan,
  type StoredUser,
} from "./types";

interface PersistedOverlay {
  users?: StaticDatabase["users"];
  learnerProfiles?: StaticDatabase["learnerProfiles"];
  facultyProfiles?: StaticDatabase["facultyProfiles"];
  scholarlyProfiles?: StaticDatabase["scholarlyProfiles"];
  preferences?: StaticDatabase["preferences"];
  subscriptions?: StaticDatabase["subscriptions"];
  materialReads?: StaticDatabase["materialReads"];
  interviews?: StaticDatabase["interviews"];
  submissionPlans?: StaticDatabase["submissionPlans"];
  fundingPledges?: StaticDatabase["fundingPledges"];
  fundingNdaUnlocks?: StaticDatabase["fundingNdaUnlocks"];
  fundingLabUpdates?: StaticDatabase["fundingLabUpdates"];
  blogs?: StaticDatabase["blogs"];
  blogComments?: StaticDatabase["blogComments"];
  blogLikes?: StaticDatabase["blogLikes"];
  follows?: StaticDatabase["follows"];
  forumThreads?: StaticDatabase["forumThreads"];
  forumComments?: StaticDatabase["forumComments"];
  resources?: StaticDatabase["resources"];
  webinars?: StaticDatabase["webinars"];
  webinarRegistrations?: StaticDatabase["webinarRegistrations"];
  programApplications?: StaticDatabase["programApplications"];
  scholarshipApplications?: StaticDatabase["scholarshipApplications"];
  researchRequests?: StaticDatabase["researchRequests"];
  savedItems?: StaticDatabase["savedItems"];
  conversations?: StaticDatabase["conversations"];
  notifications?: StaticDatabase["notifications"];
  faqs?: StaticDatabase["faqs"];
  contactMessages?: StaticDatabase["contactMessages"];
  auditLogs?: StaticDatabase["auditLogs"];
  adminAiConfig?: StaticDatabase["adminAiConfig"];
  // Diffs against heavy read-only atlas collections
  extraUniversities?: StaticDatabase["universities"];
  extraPrograms?: StaticDatabase["programs"];
  extraScholarships?: StaticDatabase["scholarships"];
  extraResearchProjects?: StaticDatabase["researchProjects"];
  extraFacultyMaterials?: StaticDatabase["facultyMaterials"];
  deletedFacultyMaterialIds?: number[];
  extraAcademicVenues?: StaticDatabase["academicVenues"];
  deletedAcademicVenueIds?: number[];
  extraFundingCampaigns?: StaticDatabase["fundingCampaigns"];
}

let cachedDb: StaticDatabase | null = null;
let baselineCounts = {
  universities: 0,
  programs: 0,
  scholarships: 0,
  researchProjects: 0,
  facultyMaterials: 0,
  academicVenues: 0,
  fundingCampaigns: 0,
};
const mutatedIds = {
  universities: new Set<number>(),
  programs: new Set<number>(),
  scholarships: new Set<number>(),
  researchProjects: new Set<number>(),
  facultyMaterials: new Set<number>(),
  deletedFacultyMaterials: new Set<number>(),
  academicVenues: new Set<number>(),
  deletedAcademicVenues: new Set<number>(),
  fundingCampaigns: new Set<number>(),
};

function mergeById<T extends { id: number }>(base: T[], overrides?: T[], deletedIds?: number[]): T[] {
  const deleted = new Set(deletedIds ?? []);
  const map = new Map<number, T>();
  for (const item of base) {
    if (!deleted.has(item.id)) map.set(item.id, item);
  }
  for (const item of overrides ?? []) {
    if (!deleted.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

function getDb(): StaticDatabase {
  if (cachedDb) return cachedDb;
  const atlas = buildAtlasSeed();
  const base = buildInitialStaticDatabase(atlas);
  baselineCounts = {
    universities: base.universities.length,
    programs: base.programs.length,
    scholarships: base.scholarships.length,
    researchProjects: base.researchProjects.length,
    facultyMaterials: base.facultyMaterials.length,
    academicVenues: base.academicVenues.length,
    fundingCampaigns: base.fundingCampaigns.length,
  };

  try {
    const raw = localStorage.getItem(STATIC_DB_KEY);
    if (raw) {
      const ov = JSON.parse(raw) as PersistedOverlay;
      if (ov.users) base.users = ov.users;
      if (ov.learnerProfiles) base.learnerProfiles = { ...base.learnerProfiles, ...ov.learnerProfiles };
      if (ov.facultyProfiles) base.facultyProfiles = { ...base.facultyProfiles, ...ov.facultyProfiles };
      if (ov.scholarlyProfiles) base.scholarlyProfiles = { ...base.scholarlyProfiles, ...ov.scholarlyProfiles };
      if (ov.preferences) base.preferences = { ...base.preferences, ...ov.preferences };
      if (ov.subscriptions) base.subscriptions = { ...base.subscriptions, ...ov.subscriptions };
      if (ov.materialReads) base.materialReads = ov.materialReads;
      if (ov.interviews) base.interviews = ov.interviews;
      if (ov.submissionPlans) base.submissionPlans = ov.submissionPlans;
      if (ov.fundingPledges) base.fundingPledges = ov.fundingPledges;
      if (ov.fundingNdaUnlocks) base.fundingNdaUnlocks = ov.fundingNdaUnlocks;
      if (ov.fundingLabUpdates) base.fundingLabUpdates = ov.fundingLabUpdates;
      if (ov.blogs) base.blogs = ov.blogs;
      if (ov.blogComments) base.blogComments = ov.blogComments;
      if (ov.blogLikes) base.blogLikes = ov.blogLikes;
      if (ov.follows) base.follows = ov.follows;
      if (ov.forumThreads) base.forumThreads = ov.forumThreads;
      if (ov.forumComments) base.forumComments = ov.forumComments;
      if (ov.resources) base.resources = ov.resources;
      if (ov.webinars) base.webinars = ov.webinars;
      if (ov.webinarRegistrations) base.webinarRegistrations = ov.webinarRegistrations;
      if (ov.programApplications) base.programApplications = ov.programApplications;
      if (ov.scholarshipApplications) base.scholarshipApplications = ov.scholarshipApplications;
      if (ov.researchRequests) base.researchRequests = ov.researchRequests;
      if (ov.savedItems) base.savedItems = ov.savedItems;
      if (ov.conversations) base.conversations = ov.conversations;
      if (ov.notifications) base.notifications = ov.notifications;
      if (ov.faqs) base.faqs = ov.faqs;
      if (ov.contactMessages) base.contactMessages = ov.contactMessages;
      if (ov.auditLogs) base.auditLogs = ov.auditLogs;
      if (ov.adminAiConfig) base.adminAiConfig = ov.adminAiConfig;

      if (ov.extraUniversities) {
        ov.extraUniversities.forEach((u) => mutatedIds.universities.add(u.id));
        base.universities = mergeById(base.universities, ov.extraUniversities);
      }
      if (ov.extraPrograms) {
        ov.extraPrograms.forEach((p) => mutatedIds.programs.add(p.id));
        base.programs = mergeById(base.programs, ov.extraPrograms);
      }
      if (ov.extraScholarships) {
        ov.extraScholarships.forEach((s) => mutatedIds.scholarships.add(s.id));
        base.scholarships = mergeById(base.scholarships, ov.extraScholarships);
      }
      if (ov.extraResearchProjects) {
        ov.extraResearchProjects.forEach((r) => mutatedIds.researchProjects.add(r.id));
        base.researchProjects = mergeById(base.researchProjects, ov.extraResearchProjects);
      }
      if (ov.deletedFacultyMaterialIds) {
        ov.deletedFacultyMaterialIds.forEach((id) => mutatedIds.deletedFacultyMaterials.add(id));
      }
      if (ov.extraFacultyMaterials || ov.deletedFacultyMaterialIds) {
        (ov.extraFacultyMaterials ?? []).forEach((m) => mutatedIds.facultyMaterials.add(m.id));
        base.facultyMaterials = mergeById(
          base.facultyMaterials,
          ov.extraFacultyMaterials,
          ov.deletedFacultyMaterialIds
        );
      }
      if (ov.deletedAcademicVenueIds) {
        ov.deletedAcademicVenueIds.forEach((id) => mutatedIds.deletedAcademicVenues.add(id));
      }
      if (ov.extraAcademicVenues || ov.deletedAcademicVenueIds) {
        (ov.extraAcademicVenues ?? []).forEach((v) => mutatedIds.academicVenues.add(v.id));
        base.academicVenues = mergeById(
          base.academicVenues,
          ov.extraAcademicVenues,
          ov.deletedAcademicVenueIds
        );
      }
      if (ov.extraFundingCampaigns) {
        ov.extraFundingCampaigns.forEach((c) => mutatedIds.fundingCampaigns.add(c.id));
        base.fundingCampaigns = mergeById(base.fundingCampaigns, ov.extraFundingCampaigns);
      }
    }
  } catch {
    // Fallback cleanly to fresh initial database
  }

  cachedDb = base;
  return cachedDb;
}

function persistDb(): void {
  if (!cachedDb) return;
  const db = cachedDb;
  const overlay: PersistedOverlay = {
    users: db.users,
    learnerProfiles: db.learnerProfiles,
    facultyProfiles: db.facultyProfiles,
    scholarlyProfiles: db.scholarlyProfiles,
    preferences: db.preferences,
    subscriptions: db.subscriptions,
    materialReads: db.materialReads,
    interviews: db.interviews,
    submissionPlans: db.submissionPlans,
    fundingPledges: db.fundingPledges,
    fundingNdaUnlocks: db.fundingNdaUnlocks,
    fundingLabUpdates: db.fundingLabUpdates,
    blogs: db.blogs,
    blogComments: db.blogComments,
    blogLikes: db.blogLikes,
    follows: db.follows,
    forumThreads: db.forumThreads,
    forumComments: db.forumComments,
    resources: db.resources,
    webinars: db.webinars,
    webinarRegistrations: db.webinarRegistrations,
    programApplications: db.programApplications,
    scholarshipApplications: db.scholarshipApplications,
    researchRequests: db.researchRequests,
    savedItems: db.savedItems,
    conversations: db.conversations,
    notifications: db.notifications,
    faqs: db.faqs,
    contactMessages: db.contactMessages,
    auditLogs: db.auditLogs,
    adminAiConfig: db.adminAiConfig,
    extraUniversities: db.universities.filter((u) => mutatedIds.universities.has(u.id)),
    extraPrograms: db.programs.filter((p) => mutatedIds.programs.has(p.id)),
    extraScholarships: db.scholarships.filter((s) => mutatedIds.scholarships.has(s.id)),
    extraResearchProjects: db.researchProjects.filter((r) => mutatedIds.researchProjects.has(r.id)),
    extraFacultyMaterials: db.facultyMaterials.filter((m) => mutatedIds.facultyMaterials.has(m.id)),
    deletedFacultyMaterialIds: Array.from(mutatedIds.deletedFacultyMaterials),
    extraAcademicVenues: db.academicVenues.filter((v) => mutatedIds.academicVenues.has(v.id)),
    deletedAcademicVenueIds: Array.from(mutatedIds.deletedAcademicVenues),
    extraFundingCampaigns: db.fundingCampaigns.filter((c) => mutatedIds.fundingCampaigns.has(c.id)),
  };
  try {
    localStorage.setItem(STATIC_DB_KEY, JSON.stringify(overlay));
  } catch {
    // Keep operating cleanly in memory if browser storage quota is tight
  }
}

export function resetStaticDatabase(): void {
  cachedDb = null;
  try {
    localStorage.removeItem(STATIC_DB_KEY);
  } catch {
    // ignore
  }
}

function getCurrentUser(db: StaticDatabase): StoredUser | null {
  try {
    const raw = localStorage.getItem(STATIC_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: { id?: number; email?: string } };
    if (parsed?.user?.id != null) {
      const byId = db.users.find((u) => u.id === parsed.user!.id);
      if (byId) return byId;
    }
    if (parsed?.user?.email) {
      const email = parsed.user.email.toLowerCase();
      return db.users.find((u) => u.email.toLowerCase() === email) ?? null;
    }
  } catch {
    // ignore
  }
  return null;
}

function toUserDto(u: StoredUser): UserDto {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    roles: [...u.roles],
    enabled: u.enabled ?? true,
    suspended: u.suspended ?? false,
    status: u.suspended ? "SUSPENDED" : "ACTIVE",
    createdAt: u.createdAt,
    representedUniversityId: u.representedUniversityId ?? null,
    representedUniversityName: u.representedUniversityName ?? null,
  };
}

function buildAuthPayload(u: StoredUser) {
  const stamp = Date.now().toString(36);
  return {
    accessToken: `in-static-access-${u.id}-${stamp}`,
    refreshToken: `in-static-refresh-${u.id}-${stamp}`,
    user: toUserDto(u),
  };
}

function pushAudit(
  db: StaticDatabase,
  actor: StoredUser | null,
  action: string,
  entityType: string,
  entityId?: number,
  details?: string
) {
  db.auditLogs.unshift({
    id: nextId(db.auditLogs),
    actorName: actor?.fullName ?? "System",
    action,
    entityType,
    entityId,
    details,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 150) db.auditLogs.length = 150;
}

function parseJsonBody<T = Record<string, any>>(init: RequestInit): T {
  if (typeof init.body === "string" && init.body.trim()) {
    try {
      return JSON.parse(init.body) as T;
    } catch {
      return {} as T;
    }
  }
  return {} as T;
}

function sortByParam<T extends Record<string, any>>(items: T[], sortParam: string | null): T[] {
  if (!sortParam) return items;
  const [field, rawDir] = sortParam.split(",");
  const dir = (rawDir ?? "asc").toLowerCase() === "desc" ? -1 : 1;
  return [...items].sort((a, b) => {
    const va = a[field];
    const vb = b[field];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });
}

function hydrateMaterial(
  db: StaticDatabase,
  m: StoredFacultyMaterial,
  viewerId: number | null
): FacultyMaterialDto {
  let readerCount = 0;
  for (const rec of Object.values(db.materialReads)) {
    if (rec.materialId === m.id) readerCount += 1;
  }
  const myRead = viewerId != null ? db.materialReads[readKey(viewerId, m.id)] : undefined;
  return {
    id: m.id,
    facultyId: m.facultyId,
    facultyName: m.facultyName,
    title: m.title,
    materialType: m.materialType,
    publicationYear: m.publicationYear ?? null,
    venue: m.venue ?? null,
    summary: m.summary,
    keyTakeaways: m.keyTakeaways ?? null,
    contentText: m.contentText,
    externalUrl: m.externalUrl ?? null,
    doi: m.doi ?? null,
    sectionOutline: m.sectionOutline,
    fileName: m.fileName ?? null,
    hasUploadedFile: m.hasUploadedFile,
    requiredForContact: m.requiredForContact,
    estimatedReadMinutes: m.estimatedReadMinutes,
    displayOrder: m.displayOrder,
    readerCount,
    readByMe: Boolean(myRead),
    readAt: myRead?.readAt ?? null,
    myReflectionNote: myRead?.reflectionNote ?? null,
    myComprehensionScore: myRead?.comprehensionScore ?? null,
    myReviewVerified: Boolean(myRead?.reviewVerified),
    myMatchedSections: myRead?.matchedSections ?? [],
    myJudgeFeedback: myRead?.judgeFeedback ?? null,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

function hydrateCampaignSummary(
  db: StaticDatabase,
  c: StoredFundingCampaign
): FundingCampaignSummaryDto {
  const { score, tier } = computeDisclosureBreakdown(c, true, true);
  const progressPct =
    c.goalAmountUsd > 0 ? Math.min(100, Math.round((c.raisedAmountUsd / c.goalAmountUsd) * 100)) : 0;
  const updatesCount = db.fundingLabUpdates.filter((u) => u.campaignId === c.id).length;
  return {
    id: c.id,
    title: c.title,
    tagline: c.tagline ?? null,
    field: c.field ?? null,
    institution: c.institution ?? null,
    lab: c.lab ?? null,
    researcher: c.researcher,
    linkedProjectId: c.linkedProjectId ?? null,
    linkedProjectTitle: c.linkedProjectTitle ?? null,
    goalAmountUsd: c.goalAmountUsd,
    raisedAmountUsd: c.raisedAmountUsd,
    progressPct,
    backersCount: c.backersCount,
    status: c.status,
    deadline: c.deadline ?? null,
    imageUrl: c.imageUrl ?? null,
    publicSummary: c.publicSummary ?? null,
    ndaRequiredForDeepDetails: c.ndaRequiredForDeepDetails,
    disclosureScore: score,
    disclosureTier: tier,
    budgetItemCount: c.budgetItems.length,
    milestoneCount: c.milestones.length,
    updatesCount,
    createdAt: c.createdAt,
  };
}

function hydrateCampaignDetail(
  db: StaticDatabase,
  c: StoredFundingCampaign,
  viewer: StoredUser | null
): FundingCampaignDetailDto {
  const isOwner = Boolean(
    viewer && (viewer.id === c.researcher?.id || viewer.roles.includes("ADMIN"))
  );
  const ndaRecord = viewer
    ? db.fundingNdaUnlocks.find((u) => u.userId === viewer.id && u.campaignId === c.id)
    : undefined;
  const ndaUnlocked = !c.ndaRequiredForDeepDetails || isOwner || Boolean(ndaRecord);
  const { score, tier, breakdown } = computeDisclosureBreakdown(c, ndaUnlocked, isOwner);
  const progressPct =
    c.goalAmountUsd > 0 ? Math.min(100, Math.round((c.raisedAmountUsd / c.goalAmountUsd) * 100)) : 0;

  const recentPledges: FundingPledgeDto[] = db.fundingPledges
    .filter((p) => p.campaignId === c.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 12)
    .map((p) => ({
      id: p.id,
      campaignId: p.campaignId,
      funderId: p.anonymous ? null : p.funderId,
      funderName: p.anonymous ? "Anonymous Science Patron" : p.funderName,
      anonymous: p.anonymous,
      amountUsd: p.amountUsd,
      fundingType: p.fundingType,
      milestoneLabel: p.milestoneLabel ?? null,
      note: p.note ?? null,
      createdAt: p.createdAt,
      updatedRaisedAmountUsd: c.raisedAmountUsd,
      updatedBackersCount: c.backersCount,
      campaignStatus: c.status,
    }));

  const labUpdates = db.fundingLabUpdates
    .filter((u) => u.campaignId === c.id)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return {
    id: c.id,
    title: c.title,
    tagline: c.tagline ?? null,
    field: c.field ?? null,
    institution: c.institution ?? null,
    lab: c.lab ?? null,
    researcher: c.researcher,
    linkedProjectId: c.linkedProjectId ?? null,
    linkedProjectTitle: c.linkedProjectTitle ?? null,
    goalAmountUsd: c.goalAmountUsd,
    raisedAmountUsd: c.raisedAmountUsd,
    progressPct,
    backersCount: c.backersCount,
    status: c.status,
    deadline: c.deadline ?? null,
    imageUrl: c.imageUrl ?? null,
    publicSummary: c.publicSummary ?? null,
    budgetBreakdownJson: JSON.stringify(c.budgetItems),
    budgetItems: c.budgetItems,
    milestonesJson: JSON.stringify(c.milestones),
    milestones: c.milestones,
    methodologyDisclosure: ndaUnlocked ? (c.methodologyDisclosure ?? null) : null,
    ethicsAndRisksDisclosure: ndaUnlocked ? (c.ethicsAndRisksDisclosure ?? null) : null,
    preliminaryFindings: ndaUnlocked ? (c.preliminaryFindings ?? null) : null,
    dataRepoUrl: c.dataRepoUrl ?? null,
    ndaRequiredForDeepDetails: c.ndaRequiredForDeepDetails,
    ndaUnlocked,
    ndaAcceptedAt: ndaRecord?.acceptedAt ?? null,
    isOwner,
    deepDetailsNotice: ndaUnlocked
      ? null
      : "Deep experimental protocols, biosafety notes, and pilot findings are protected under a 1-click Non-Commercial Research Evaluation NDA.",
    disclosureScore: score,
    disclosureTier: tier,
    disclosureBreakdown: breakdown,
    recentPledges,
    labUpdates,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function hydrateBlog(
  db: StaticDatabase,
  post: StoredBlogPost,
  viewerId: number | null
): BlogPostDto {
  const likes = db.blogLikes[post.id] ?? [];
  const commentsCount = db.blogComments.filter((c) => c.postId === post.id).length;
  const authorId = post.author?.id ?? 0;
  const authorFollowerCount = db.follows.filter((f) => f.followeeId === authorId).length;
  const followingAuthor =
    viewerId != null && db.follows.some((f) => f.followerId === viewerId && f.followeeId === authorId);
  return {
    id: post.id,
    title: post.title,
    summary: post.summary,
    bodyMarkdown: post.bodyMarkdown,
    category: post.category,
    tags: post.tags,
    readMinutes: post.readMinutes,
    author: post.author,
    authorFollowerCount,
    institution: post.institution ?? null,
    linkedProjectId: post.linkedProjectId ?? null,
    linkedProjectTitle: post.linkedProjectTitle ?? null,
    linkedCampaignId: post.linkedCampaignId ?? null,
    linkedCampaignTitle: post.linkedCampaignTitle ?? null,
    likesCount: likes.length,
    commentsCount,
    likedByMe: viewerId != null && likes.includes(viewerId),
    followingAuthor,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

function buildConversationDto(
  db: StaticDatabase,
  conv: StaticDatabase["conversations"][number],
  viewer: StoredUser,
  includeMessages: boolean
): ConversationDetailDto {
  const initiator = db.users.find((u) => u.id === conv.initiatorId);
  const recipient = db.users.find((u) => u.id === conv.recipientId);
  const other = conv.initiatorId === viewer.id ? recipient : initiator;

  // Strictly faculty-private priority metadata: visible ONLY when viewer.id === recipientId (the faculty member)
  const viewerIsFacultyRecipient =
    recipient != null &&
    recipient.id === viewer.id &&
    recipient.roles.includes("FACULTY") &&
    initiator != null &&
    initiator.id !== viewer.id;

  const facultyPriority = viewerIsFacultyRecipient
    ? computeFacultyPriority(db, viewer.id, initiator.id)
    : null;
  const candidateReadiness = viewerIsFacultyRecipient
    ? computeCandidateReadiness(db, viewer.id, initiator.id)
    : null;

  const base: ConversationDto = {
    id: conv.id,
    subject: conv.subject,
    initiator: initiator ? { id: initiator.id, fullName: initiator.fullName, roles: initiator.roles } : null,
    recipient: recipient ? { id: recipient.id, fullName: recipient.fullName, roles: recipient.roles } : null,
    otherParty: other ? { id: other.id, fullName: other.fullName, roles: other.roles } : null,
    candidateReadiness,
    facultyPriority,
    unreadCount: conv.unreadByUser[viewer.id] ?? 0,
    createdAt: conv.createdAt,
    lastMessageAt: conv.lastMessageAt,
    lastPreview: conv.lastPreview,
  };

  return includeMessages ? { ...base, messages: conv.messages } : base;
}

function generateDefaultPlanStages(deadline?: string | null): {
  milestones: PlanMilestoneDto[];
  checklist: PlanChecklistItemDto[];
} {
  const targetMs = deadline ? new Date(deadline).getTime() : Date.now() + 75 * 86_400_000;
  const isoBefore = (daysBefore: number) =>
    new Date(Math.max(Date.now() + 86_400_000, targetMs - daysBefore * 86_400_000))
      .toISOString()
      .slice(0, 10);

  return {
    milestones: [
      { id: "m1", phase: "Phase 1", title: "Literature synthesis & problem scope", dueDate: isoBefore(56), completed: true, tips: "Lock novelty claims against the 3 closest prior works." },
      { id: "m2", phase: "Phase 2", title: "Experiments, ablations & error bars", dueDate: isoBefore(42), completed: false, tips: "Run multi-seed evaluations and log leakage-free splits." },
      { id: "m3", phase: "Phase 3", title: "Methods & results full draft", dueDate: isoBefore(28), completed: false, tips: "Include limitations and compute/budget transparency." },
      { id: "m4", phase: "Phase 4", title: "Figures, tables & bibliography formatting", dueDate: isoBefore(18), completed: false, tips: "Verify template compliance and page limits." },
      { id: "m5", phase: "Phase 5", title: "Internal co-author & PI review", dueDate: isoBefore(10), completed: false, tips: "Address methodological edge cases before freeze." },
      { id: "m6", phase: "Phase 6", title: "Reproducibility checklist & code archive", dueDate: isoBefore(5), completed: false, tips: "Deposit anonymized artifact and dataset hashes." },
      { id: "m7", phase: "Phase 7", title: "Portal submission & cover letter", dueDate: isoBefore(1), completed: false, tips: "Upload camera-ready PDF 24h before deadline." },
    ],
    checklist: [
      { id: "c1", label: "Confirm aims & scope match target venue", checked: true },
      { id: "c2", label: "Verify double-blind anonymization (if required)", checked: false },
      { id: "c3", label: "Check APC waiver or open-access compliance", checked: false },
      { id: "c4", label: "Validate ORCID iDs and co-author approvals", checked: false },
      { id: "c5", label: "Attach ethics / IRB statement and data availability note", checked: false },
    ],
  };
}

function computePlanMetrics(plan: StoredSubmissionPlan): SubmissionPlanDto {
  const completedMilestones = plan.milestones.filter((m) => m.completed).length;
  const totalMilestones = Math.max(1, plan.milestones.length);
  const progressPct = Math.round((completedMilestones / totalMilestones) * 100);
  const daysRemaining = plan.targetDeadline
    ? Math.max(0, Math.ceil((new Date(plan.targetDeadline).getTime() - Date.now()) / 86_400_000))
    : 45;
  return {
    ...plan,
    completedMilestones,
    totalMilestones,
    progressPct,
    daysRemaining,
  };
}

export async function staticRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const db = getDb();
  const url = new URL(path, "https://insightnest.static");
  const p = url.pathname;
  const sp = url.searchParams;
  const method = (init.method ?? "GET").toUpperCase();
  const user = getCurrentUser(db);
  const body = parseJsonBody<Record<string, any>>(init);

  // ─── Auth ───────────────────────────────────────────────────────────────────
  if (p === "/auth/personas" && method === "GET") {
    return jsonResponse(db.personas);
  }

  if (p === "/auth/persona-login" && method === "POST") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const target = db.users.find((u) => u.email.toLowerCase() === email);
    if (!target) return errorResponse(404, "Showcase persona account not found.");
    if (target.suspended) return errorResponse(403, "This account is currently suspended.");
    return jsonResponse(buildAuthPayload(target));
  }

  if (p === "/auth/login" && method === "POST") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const target = db.users.find((u) => u.email.toLowerCase() === email);
    if (!target) {
      return errorResponse(401, "Invalid email or password. Try a 1-click showcase persona or register a new account.");
    }
    if (target.suspended || target.enabled === false) {
      return errorResponse(403, "This account is currently suspended or deactivated.");
    }
    const valid =
      !target.password ||
      password === target.password ||
      password === "Admin@123";
    if (!valid) {
      return errorResponse(401, "Invalid email or password.");
    }
    return jsonResponse(buildAuthPayload(target));
  }

  if (p === "/auth/register" && method === "POST") {
    const fullName = String(body.fullName ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const role = String(body.role ?? "LEARNER").toUpperCase();
    if (!fullName || !email || password.length < 6) {
      return errorResponse(400, "Please provide full name, a valid email, and a password of at least 6 characters.");
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return errorResponse(409, "An account with this email already exists.");
    }
    const allowedRegisterRoles = ["LEARNER", "FACULTY", "UNIVERSITY_REP", "FUNDER"];
    const finalRole = allowedRegisterRoles.includes(role) ? role : "LEARNER";
    const id = nextId(db.users);
    const created: StoredUser = {
      id,
      fullName,
      email,
      password,
      roles: [finalRole],
      enabled: true,
      suspended: false,
      createdAt: new Date().toISOString(),
      representedUniversityId: finalRole === "UNIVERSITY_REP" ? db.universities[0]?.id ?? null : null,
      representedUniversityName: finalRole === "UNIVERSITY_REP" ? db.universities[0]?.name ?? null : null,
    };
    db.users.push(created);
    db.preferences[id] = { ...DEFAULT_USER_PREFERENCES };
    db.scholarlyProfiles[id] = {
      academicTitle: finalRole === "FACULTY" ? "Faculty Researcher" : finalRole === "FUNDER" ? "Grant Officer" : "Scholar",
      institution: created.representedUniversityName ?? "Independent Scholar",
      acceptingStudents: finalRole === "FACULTY",
      bio: "",
    };
    if (finalRole === "LEARNER") {
      db.learnerProfiles[id] = { id, bio: "", educationHistory: "", cgpa: "", ieltsScore: "" };
    }
    if (finalRole === "FACULTY") {
      db.facultyProfiles[id] = { id, department: "", researchInterests: "", expertise: "", bio: "" };
    }
    db.subscriptions[id] = createDefaultSubscription(id, false);
    db.notifications.unshift({
      id: nextId(db.notifications),
      userId: id,
      title: "Welcome to InsightNest",
      message: "Your scholar dossier is active with 5 complimentary monthly AI workflow credits.",
      readAt: null,
      createdAt: new Date().toISOString(),
    });
    pushAudit(db, created, "USER_REGISTERED", "USER", id, `Registered as ${finalRole}`);
    persistDb();
    return jsonResponse(buildAuthPayload(created), 201);
  }

  if (p === "/auth/refresh" && method === "POST") {
    if (!user) return errorResponse(401, "Session expired.");
    return jsonResponse(buildAuthPayload(user));
  }

  if (p === "/auth/logout" && method === "POST") {
    return jsonResponse({}, 200);
  }

  // ─── Subscriptions ──────────────────────────────────────────────────────────
  if (p === "/subscriptions/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in to view your subscription.");
    const sub = db.subscriptions[user.id] ?? createDefaultSubscription(user.id, false);
    db.subscriptions[user.id] = sub;
    return jsonResponse(sub);
  }

  if (p === "/subscriptions/activate" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to upgrade your plan.");
    const cycle = (String(body.billingCycle ?? "MONTHLY").toUpperCase() as SubscriptionBillingCycle);
    const existing = db.subscriptions[user.id] ?? createDefaultSubscription(user.id, false);
    const monthlyPriceUsd = cycle === "PPP_SCHOLAR" ? 5 : cycle === "ANNUAL" ? 12 : 16;
    const upgraded: SubscriptionPerksDto = {
      ...existing,
      plan: "RESEARCHER_PRO",
      billingCycle: cycle,
      active: true,
      isPro: true,
      monthlyPriceUsd,
      aiCreditsLimit: null,
      aiCreditsRemaining: null,
      unlimitedAi: true,
      whatIfSimulatorUnlocked: true,
      fullExportBundleUnlocked: true,
      earlyAlertsUnlocked: true,
      rebuttalMatrixUnlocked: true,
      activatedAt: new Date().toISOString(),
      renewsAt: isoOffsetDays(cycle === "ANNUAL" ? 365 : 30),
      perks: [
        "Unlimited embedded AI workflows (Paper Synthesis, SOP Critic, Rebuttal Matrix)",
        "Interactive ML Admission Readiness What-If Simulator",
        "Early 30-day Deadline Sentinel alerts & full JSON/BibTeX export",
        "Regional PPP scholarship pricing where eligible",
      ],
    };
    db.subscriptions[user.id] = upgraded;
    pushAudit(db, user, "SUBSCRIPTION_ACTIVATED", "SUBSCRIPTION", user.id, `Activated RESEARCHER_PRO (${cycle})`);
    persistDb();
    return jsonResponse(upgraded);
  }

  if (p === "/subscriptions/cancel" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const existing = db.subscriptions[user.id];
    const downgraded = createDefaultSubscription(user.id, false);
    if (existing) {
      downgraded.pppEligible = existing.pppEligible;
      downgraded.pppReason = existing.pppReason;
    }
    db.subscriptions[user.id] = downgraded;
    pushAudit(db, user, "SUBSCRIPTION_CANCELED", "SUBSCRIPTION", user.id, "Switched back to FREE_SCHOLAR");
    persistDb();
    return jsonResponse(downgraded);
  }

  // ─── Users, Public Profiles & Settings ──────────────────────────────────────
  if (p === "/users/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse(toUserDto(user));
  }

  const publicUserMatch = p.match(/^\/users\/(\d+)\/public$/);
  if (publicUserMatch && method === "GET") {
    const targetId = Number(publicUserMatch[1]);
    const target = db.users.find((u) => u.id === targetId);
    if (!target) return errorResponse(404, "Scholar dossier not found.");
    const projected = projectPublicProfileForViewer(db, target, user);
    if (projected.status !== 200) {
      return errorResponse(projected.status, projected.message);
    }
    return jsonResponse(projected.body);
  }

  if (p === "/users/me/settings") {
    if (!user) return errorResponse(401, "Please sign in.");
    if (method === "PUT") {
      const req = body as UpdateAccountSettingsRequest;
      if (req.fullName && req.fullName.trim()) {
        user.fullName = req.fullName.trim();
        // Sync auth storage copy too
        try {
          const stored = JSON.parse(localStorage.getItem(STATIC_AUTH_KEY) ?? "null");
          if (stored?.user?.id === user.id) {
            stored.user.fullName = user.fullName;
            localStorage.setItem(STATIC_AUTH_KEY, JSON.stringify(stored));
          }
        } catch {}
      }
      if (req.scholarlyProfile) {
        db.scholarlyProfiles[user.id] = {
          ...(db.scholarlyProfiles[user.id] ?? { acceptingStudents: false }),
          ...req.scholarlyProfile,
        };
      }
      if (req.learnerProfile) {
        db.learnerProfiles[user.id] = {
          ...(db.learnerProfiles[user.id] ?? { id: user.id }),
          ...req.learnerProfile,
        };
      }
      if (req.facultyProfile) {
        db.facultyProfiles[user.id] = {
          ...(db.facultyProfiles[user.id] ?? { id: user.id }),
          ...req.facultyProfile,
        };
      }
      if (req.preferences) {
        db.preferences[user.id] = {
          ...(db.preferences[user.id] ?? DEFAULT_USER_PREFERENCES),
          ...req.preferences,
        };
      }
      persistDb();
    }
    const dto: AccountSettingsDto = {
      user: toUserDto(user),
      scholarlyProfile: db.scholarlyProfiles[user.id] ?? { acceptingStudents: false },
      learnerProfile: db.learnerProfiles[user.id] ?? null,
      facultyProfile: db.facultyProfiles[user.id] ?? null,
      preferences: db.preferences[user.id] ?? { ...DEFAULT_USER_PREFERENCES },
      activeSessionCount: 1,
    };
    return jsonResponse(dto);
  }

  if (p === "/users/me/export" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse({
      exportedAt: new Date().toISOString(),
      user: toUserDto(user),
      scholarlyProfile: db.scholarlyProfiles[user.id] ?? null,
      learnerProfile: db.learnerProfiles[user.id] ?? null,
      facultyProfile: db.facultyProfiles[user.id] ?? null,
      preferences: db.preferences[user.id] ?? DEFAULT_USER_PREFERENCES,
      savedItems: db.savedItems.filter((s) => s.userId === user.id),
      programApplications: db.programApplications.filter((a) => a.learner?.id === user.id),
      scholarshipApplications: db.scholarshipApplications.filter((a) => a.learner?.id === user.id),
      blogPosts: db.blogs.filter((b) => b.author?.id === user.id),
      forumThreads: db.forumThreads.filter((t) => t.author?.id === user.id),
    });
  }

  if (p === "/users/me/sessions/revoke-all" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse({ revokedCount: 1 });
  }

  if (p === "/users/me/password" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    if (body.newPassword) user.password = String(body.newPassword);
    persistDb();
    return jsonResponse({}, 204);
  }

  if (p === "/users/me/deactivate" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse({ status: "DEACTIVATED" });
  }

  if (p === "/users/me/institution" && method === "PATCH") {
    if (!user) return errorResponse(401, "Please sign in.");
    if (!hasAnyRole(user, ["UNIVERSITY_REP", "ADMIN"])) {
      return errorResponse(403, "Only University Representatives or Administrators can bind an institution.");
    }
    const uni = body.universityId != null ? db.universities.find((u) => u.id === Number(body.universityId)) : null;
    user.representedUniversityId = uni?.id ?? null;
    user.representedUniversityName = uni?.name ?? null;
    persistDb();
    return jsonResponse(toUserDto(user));
  }

  if (p === "/users" && method === "GET") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) {
      return errorResponse(403, "Administrator permission required to view user directory.");
    }
    let list = db.users.map(toUserDto);
    const q = sp.get("q")?.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (u) =>
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.representedUniversityName ?? "").toLowerCase().includes(q)
      );
    }
    const role = sp.get("role");
    if (role && role !== "ALL") {
      list = list.filter((u) => u.roles.includes(role));
    }
    return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
  }

  const userStatusMatch = p.match(/^\/users\/(\d+)\/status$/);
  if (userStatusMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    const target = db.users.find((u) => u.id === Number(userStatusMatch[1]));
    if (!target) return errorResponse(404, "User not found.");
    target.suspended = Boolean(body.suspended);
    pushAudit(db, user, target.suspended ? "USER_SUSPENDED" : "USER_REINSTATED", "USER", target.id, target.email);
    persistDb();
    return jsonResponse(toUserDto(target));
  }

  const userRolesMatch = p.match(/^\/users\/(\d+)\/roles$/);
  if (userRolesMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    const target = db.users.find((u) => u.id === Number(userRolesMatch[1]));
    if (!target) return errorResponse(404, "User not found.");
    if (Array.isArray(body.roles) && body.roles.length > 0) target.roles = body.roles;
    if ("representedUniversityId" in body) {
      const uni = body.representedUniversityId != null
        ? db.universities.find((u) => u.id === Number(body.representedUniversityId))
        : null;
      target.representedUniversityId = uni?.id ?? null;
      target.representedUniversityName = uni?.name ?? null;
    }
    pushAudit(db, user, "USER_ROLES_UPDATED", "USER", target.id, `Roles: ${target.roles.join(", ")}`);
    persistDb();
    return jsonResponse(toUserDto(target));
  }

  const userDeleteMatch = p.match(/^\/users\/(\d+)$/);
  if (userDeleteMatch && method === "DELETE") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    const targetId = Number(userDeleteMatch[1]);
    db.users = db.users.filter((u) => u.id !== targetId);
    pushAudit(db, user, "USER_DELETED", "USER", targetId);
    persistDb();
    return jsonResponse({}, 204);
  }

  // ─── Learner / Faculty Profile ──────────────────────────────────────────────
  if (p === "/profile/learner") {
    if (!user) return errorResponse(401, "Please sign in.");
    if (method === "PUT") {
      db.learnerProfiles[user.id] = { ...(db.learnerProfiles[user.id] ?? { id: user.id }), ...body };
      persistDb();
    }
    return jsonResponse(db.learnerProfiles[user.id] ?? { id: user.id });
  }

  if (p === "/profile/faculty") {
    if (!user) return errorResponse(401, "Please sign in.");
    if (method === "PUT") {
      if (!hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
      db.facultyProfiles[user.id] = { ...(db.facultyProfiles[user.id] ?? { id: user.id }), ...body };
      persistDb();
    }
    return jsonResponse(db.facultyProfiles[user.id] ?? { id: user.id });
  }

  if (p === "/profile/faculty/availability" && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) {
      return errorResponse(403, "Faculty role required to update student intake availability.");
    }
    db.scholarlyProfiles[user.id] = {
      ...(db.scholarlyProfiles[user.id] ?? { acceptingStudents: true }),
      acceptingStudents: Boolean(body.acceptingStudents),
      intakeNote: body.intakeNote ?? db.scholarlyProfiles[user.id]?.intakeNote ?? null,
    };
    persistDb();
    return jsonResponse(db.scholarlyProfiles[user.id]);
  }

  // ─── Universities ───────────────────────────────────────────────────────────
  if (p === "/universities") {
    if (method === "GET") {
      const includeArchived = sp.get("includeArchived") === "true";
      let list = db.universities.filter((u) => includeArchived || !u.archived);
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((u) =>
          `${u.name} ${u.city} ${u.country} ${(u.tags ?? []).join(" ")} ${(u.departments ?? []).join(" ")} ${u.description ?? ""}`
            .toLowerCase()
            .includes(q)
        );
      }
      const country = sp.get("country")?.trim().toLowerCase();
      if (country && country !== "all") {
        list = list.filter((u) => u.country.toLowerCase().includes(country));
      }
      list = sortByParam(list, sp.get("sort") ?? "ranking,asc");
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["ADMIN", "UNIVERSITY_REP"])) {
        return errorResponse(403, "Administrator or University Rep role required.");
      }
      const created: StaticDatabase["universities"][number] = {
        id: nextId(db.universities),
        name: String(body.name ?? "New University"),
        country: String(body.country ?? "Global"),
        city: String(body.city ?? ""),
        ranking: body.ranking != null ? Number(body.ranking) : null,
        website: body.website ?? "",
        description: body.description ?? "",
        foundedYear: body.foundedYear != null ? Number(body.foundedYear) : null,
        studentCount: body.studentCount != null ? Number(body.studentCount) : null,
        tags: Array.isArray(body.tags) ? body.tags : [],
        departments: Array.isArray(body.departments) ? body.departments : [],
        imageUrl: body.imageUrl ?? null,
        archived: false,
        createdAt: new Date().toISOString(),
      };
      db.universities.unshift(created);
      mutatedIds.universities.add(created.id);
      pushAudit(db, user, "UNIVERSITY_CREATED", "UNIVERSITY", created.id, created.name);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const uniMatch = p.match(/^\/universities\/(\d+)$/);
  if (uniMatch) {
    const id = Number(uniMatch[1]);
    const uni = db.universities.find((u) => u.id === id);
    if (!uni) return errorResponse(404, "University not found.");
    if (method === "GET") return jsonResponse(uni);
    if (method === "PUT") {
      if (!user || !hasAnyRole(user, ["ADMIN", "UNIVERSITY_REP"])) {
        return errorResponse(403, "Permission denied.");
      }
      Object.assign(uni, body, { id });
      mutatedIds.universities.add(id);
      pushAudit(db, user, "UNIVERSITY_UPDATED", "UNIVERSITY", id, uni.name);
      persistDb();
      return jsonResponse(uni);
    }
  }

  // ─── Programs & Applications ────────────────────────────────────────────────
  if (p === "/programs/facets" && method === "GET") {
    const active = db.programs.filter((pr) => !pr.archived);
    const types = Array.from(new Set(active.map((pr) => pr.type).filter(Boolean) as string[])).sort();
    const departments = Array.from(new Set(active.map((pr) => pr.department).filter(Boolean) as string[])).sort();
    const countries = Array.from(new Set(active.map((pr) => pr.university?.country).filter(Boolean) as string[])).sort();
    return jsonResponse({ types, departments, countries });
  }

  if (p === "/programs/applications/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse(db.programApplications.filter((a) => a.learner?.id === user.id));
  }

  if (p === "/programs/applications" && method === "GET") {
    if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "ADMIN"])) {
      return errorResponse(403, "University Representative or Administrator role required.");
    }
    let list = [...db.programApplications];
    const reqUniId = sp.get("universityId")
      ? Number(sp.get("universityId"))
      : !user.roles.includes("ADMIN") && user.representedUniversityId
        ? user.representedUniversityId
        : null;
    if (reqUniId != null) {
      list = list.filter((a) => a.program?.university?.id === reqUniId);
    }
    const status = sp.get("status");
    if (status && status !== "ALL") list = list.filter((a) => a.status === status);
    return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
  }

  const progAppWithdrawMatch = p.match(/^\/programs\/applications\/(\d+)\/withdraw$/);
  if (progAppWithdrawMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const app = db.programApplications.find((a) => a.id === Number(progAppWithdrawMatch[1]));
    if (!app) return errorResponse(404, "Application not found.");
    if (app.learner?.id !== user.id && !user.roles.includes("ADMIN")) {
      return errorResponse(403, "You can only withdraw your own application.");
    }
    app.status = "WITHDRAWN";
    app.updatedAt = new Date().toISOString();
    persistDb();
    return jsonResponse(app);
  }

  const progAppIdMatch = p.match(/^\/programs\/applications\/(\d+)$/);
  if (progAppIdMatch) {
    if (!user) return errorResponse(401, "Please sign in.");
    const app = db.programApplications.find((a) => a.id === Number(progAppIdMatch[1]));
    if (!app) return errorResponse(404, "Application not found.");
    if (method === "PUT") {
      if (app.learner?.id !== user.id && !user.roles.includes("ADMIN")) {
        return errorResponse(403, "You can only edit your own application.");
      }
      Object.assign(app, body, { status: "PENDING", updatedAt: new Date().toISOString() });
      persistDb();
      return jsonResponse(app);
    }
    if (method === "PATCH") {
      if (!hasAnyRole(user, ["UNIVERSITY_REP", "ADMIN"])) {
        return errorResponse(403, "Only University Representatives or Admins can review applications.");
      }
      if (body.status) app.status = body.status;
      if (body.notes !== undefined) app.notes = body.notes;
      app.updatedAt = new Date().toISOString();
      if (app.learner?.id) {
        db.notifications.unshift({
          id: nextId(db.notifications),
          userId: app.learner.id,
          title: `Programme Application ${app.status}`,
          message: `Your application to ${app.program.name} was updated to ${app.status}.`,
          readAt: null,
          createdAt: new Date().toISOString(),
        });
      }
      pushAudit(db, user, "PROGRAM_APP_REVIEWED", "PROGRAM_APPLICATION", app.id, `Status -> ${app.status}`);
      persistDb();
      return jsonResponse(app);
    }
  }

  const progApplyMatch = p.match(/^\/programs\/(\d+)\/apply$/);
  if (progApplyMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to submit an application.");
    if (!hasAnyRole(user, ["LEARNER", "ADMIN"])) {
      return errorResponse(403, "Only Learners can apply to degree programmes.");
    }
    const program = db.programs.find((pr) => pr.id === Number(progApplyMatch[1]));
    if (!program) return errorResponse(404, "Programme not found.");
    if (
      db.programApplications.some(
        (a) => a.program.id === program.id && a.learner?.id === user.id && a.status !== "WITHDRAWN"
      )
    ) {
      return errorResponse(409, "You already have an active application for this programme.");
    }
    const created = {
      id: nextId(db.programApplications),
      status: "PENDING",
      statementOfPurpose: body.statementOfPurpose ?? body.statement ?? "",
      educationSummary: body.educationSummary ?? "",
      supportingDocumentPath: body.supportingDocumentPath ?? undefined,
      program,
      learner: { id: user.id, fullName: user.fullName, email: user.email, roles: user.roles },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.programApplications.unshift(created);
    persistDb();
    return jsonResponse(created, 201);
  }

  const progArchiveMatch = p.match(/^\/programs\/(\d+)\/archive$/);
  if (progArchiveMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "ADMIN"])) return errorResponse(403, "Permission denied.");
    const prog = db.programs.find((pr) => pr.id === Number(progArchiveMatch[1]));
    if (!prog) return errorResponse(404, "Programme not found.");
    prog.archived = Boolean(body.archived);
    mutatedIds.programs.add(prog.id);
    persistDb();
    return jsonResponse(prog);
  }

  if (p === "/programs") {
    if (method === "GET") {
      const includeArchived = sp.get("includeArchived") === "true";
      let list = db.programs.filter((pr) => includeArchived || !pr.archived);
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((pr) =>
          `${pr.name} ${pr.department ?? ""} ${pr.type ?? ""} ${pr.university?.name ?? ""} ${pr.university?.country ?? ""} ${pr.description ?? ""}`
            .toLowerCase()
            .includes(q)
        );
      }
      const type = sp.get("type")?.trim().toLowerCase();
      if (type && type !== "all") list = list.filter((pr) => (pr.type ?? "").toLowerCase().includes(type));
      const dept = sp.get("department")?.trim().toLowerCase();
      if (dept && dept !== "all") list = list.filter((pr) => (pr.department ?? "").toLowerCase().includes(dept));
      const country = sp.get("country")?.trim().toLowerCase();
      if (country && country !== "all") {
        list = list.filter((pr) => (pr.university?.country ?? "").toLowerCase().includes(country));
      }
      const universityId = sp.get("universityId");
      if (universityId) list = list.filter((pr) => pr.university?.id === Number(universityId));
      if (sp.get("openOnly") === "true") {
        const now = Date.now();
        list = list.filter((pr) => !pr.applicationDeadline || new Date(pr.applicationDeadline).getTime() >= now);
      }
      list = sortByParam(list, sp.get("sort"));
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "ADMIN"])) {
        return errorResponse(403, "University Representative or Admin role required.");
      }
      const uniId = body.universityId ?? user.representedUniversityId ?? db.universities[0]?.id;
      const uni = db.universities.find((u) => u.id === Number(uniId));
      const created: ProgramDto = {
        id: nextId(db.programs),
        name: String(body.name ?? "New Programme"),
        type: body.type ?? "MSc",
        department: body.department ?? "Interdisciplinary Studies",
        duration: body.duration ?? "2 years",
        tuition: body.tuition ?? "See institution",
        description: body.description ?? "",
        applicationProcedure: body.applicationProcedure ?? null,
        officialUrl: body.officialUrl ?? null,
        applicationDeadline: body.applicationDeadline ?? dateOffsetDays(60),
        imageUrl: body.imageUrl ?? uni?.imageUrl ?? null,
        archived: false,
        createdAt: new Date().toISOString(),
        university: uni
          ? { id: uni.id, name: uni.name, country: uni.country, city: uni.city, imageUrl: uni.imageUrl }
          : null,
      };
      db.programs.unshift(created);
      mutatedIds.programs.add(created.id);
      pushAudit(db, user, "PROGRAM_CREATED", "PROGRAM", created.id, created.name);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const progMatch = p.match(/^\/programs\/(\d+)$/);
  if (progMatch) {
    const id = Number(progMatch[1]);
    const prog = db.programs.find((pr) => pr.id === id);
    if (!prog) return errorResponse(404, "Programme not found.");
    if (method === "GET") return jsonResponse(prog);
    if (method === "PUT") {
      if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "ADMIN"])) return errorResponse(403, "Permission denied.");
      if (body.universityId != null) {
        const uni = db.universities.find((u) => u.id === Number(body.universityId));
        if (uni) {
          prog.university = { id: uni.id, name: uni.name, country: uni.country, city: uni.city, imageUrl: uni.imageUrl };
        }
      }
      Object.assign(prog, body, { id });
      mutatedIds.programs.add(id);
      persistDb();
      return jsonResponse(prog);
    }
  }

  // ─── Scholarships & Applications ────────────────────────────────────────────
  if (p === "/scholarships/facets" && method === "GET") {
    const active = db.scholarships.filter((s) => !s.archived);
    const regions = Array.from(new Set(active.map((s) => s.region).filter(Boolean) as string[])).sort();
    const levels = Array.from(new Set(active.map((s) => s.level).filter(Boolean) as string[])).sort();
    const currencies = Array.from(new Set(active.map((s) => s.currency).filter(Boolean) as string[])).sort();
    return jsonResponse({ regions, levels, currencies });
  }

  if (p === "/scholarships/applications/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse(db.scholarshipApplications.filter((a) => a.learner?.id === user.id));
  }

  if (p === "/scholarships/applications" && method === "GET") {
    if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "FUNDER", "ADMIN"])) {
      return errorResponse(403, "Reviewer permission required.");
    }
    let list = [...db.scholarshipApplications];
    const status = sp.get("status");
    if (status && status !== "ALL") list = list.filter((a) => a.status === status);
    return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
  }

  const scholAppWithdrawMatch = p.match(/^\/scholarships\/applications\/(\d+)\/withdraw$/);
  if (scholAppWithdrawMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const app = db.scholarshipApplications.find((a) => a.id === Number(scholAppWithdrawMatch[1]));
    if (!app) return errorResponse(404, "Application not found.");
    if (app.learner?.id !== user.id && !user.roles.includes("ADMIN")) return errorResponse(403, "Forbidden.");
    app.status = "WITHDRAWN";
    app.updatedAt = new Date().toISOString();
    persistDb();
    return jsonResponse(app);
  }

  const scholAppIdMatch = p.match(/^\/scholarships\/applications\/(\d+)$/);
  if (scholAppIdMatch) {
    if (!user) return errorResponse(401, "Please sign in.");
    const app = db.scholarshipApplications.find((a) => a.id === Number(scholAppIdMatch[1]));
    if (!app) return errorResponse(404, "Application not found.");
    if (method === "PUT") {
      if (app.learner?.id !== user.id && !user.roles.includes("ADMIN")) return errorResponse(403, "Forbidden.");
      Object.assign(app, body, { status: "PENDING", updatedAt: new Date().toISOString() });
      persistDb();
      return jsonResponse(app);
    }
    if (method === "PATCH") {
      if (!hasAnyRole(user, ["UNIVERSITY_REP", "FUNDER", "ADMIN"])) return errorResponse(403, "Forbidden.");
      if (body.status) app.status = body.status;
      if (body.notes !== undefined) app.notes = body.notes;
      app.updatedAt = new Date().toISOString();
      persistDb();
      return jsonResponse(app);
    }
  }

  const scholApplyMatch = p.match(/^\/scholarships\/(\d+)\/apply$/);
  if (scholApplyMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to apply for scholarships.");
    if (!hasAnyRole(user, ["LEARNER", "ADMIN"])) {
      return errorResponse(403, "Only Learners can apply for scholarships.");
    }
    const scholarship = db.scholarships.find((s) => s.id === Number(scholApplyMatch[1]));
    if (!scholarship) return errorResponse(404, "Scholarship not found.");
    if (
      db.scholarshipApplications.some(
        (a) => a.scholarship.id === scholarship.id && a.learner?.id === user.id && a.status !== "WITHDRAWN"
      )
    ) {
      return errorResponse(409, "You already have an active application for this scholarship.");
    }
    const created = {
      id: nextId(db.scholarshipApplications),
      status: "PENDING",
      personalStatement: body.personalStatement ?? body.statement ?? "",
      educationSummary: body.educationSummary ?? "",
      supportingDocumentPath: body.supportingDocumentPath ?? undefined,
      scholarship,
      learner: { id: user.id, fullName: user.fullName, email: user.email, roles: user.roles },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.scholarshipApplications.unshift(created);
    persistDb();
    return jsonResponse(created, 201);
  }

  const scholArchiveMatch = p.match(/^\/scholarships\/(\d+)\/archive$/);
  if (scholArchiveMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "FUNDER", "ADMIN"])) return errorResponse(403, "Forbidden.");
    const s = db.scholarships.find((x) => x.id === Number(scholArchiveMatch[1]));
    if (!s) return errorResponse(404, "Scholarship not found.");
    s.archived = Boolean(body.archived);
    mutatedIds.scholarships.add(s.id);
    persistDb();
    return jsonResponse(s);
  }

  if (p === "/scholarships") {
    if (method === "GET") {
      const includeArchived = sp.get("includeArchived") === "true";
      let list = db.scholarships.filter((s) => includeArchived || !s.archived);
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((s) =>
          `${s.title} ${s.funder ?? ""} ${s.region ?? ""} ${s.level ?? ""} ${s.description ?? ""} ${s.eligibility ?? ""}`
            .toLowerCase()
            .includes(q)
        );
      }
      const region = sp.get("region")?.trim().toLowerCase();
      if (region && region !== "all") list = list.filter((s) => (s.region ?? "").toLowerCase().includes(region));
      const level = sp.get("level")?.trim().toLowerCase();
      if (level && level !== "all") list = list.filter((s) => (s.level ?? "").toLowerCase().includes(level));
      if (sp.get("openOnly") === "true") {
        const now = Date.now();
        list = list.filter((s) => !s.deadline || new Date(s.deadline).getTime() >= now);
      }
      list = sortByParam(list, sp.get("sort"));
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "FUNDER", "ADMIN"])) return errorResponse(403, "Forbidden.");
      const created: ScholarshipDto = {
        id: nextId(db.scholarships),
        title: String(body.title ?? "New Fellowship"),
        funder: body.funder ?? user.fullName,
        region: body.region ?? "Global",
        level: body.level ?? "PhD",
        amount: body.amount != null ? Number(body.amount) : 25000,
        currency: body.currency ?? "USD",
        deadline: body.deadline ?? dateOffsetDays(45),
        description: body.description ?? "",
        eligibility: body.eligibility ?? "",
        applicationProcedure: body.applicationProcedure ?? null,
        officialUrl: body.officialUrl ?? null,
        imageUrl: body.imageUrl ?? null,
        archived: false,
        createdAt: new Date().toISOString(),
      };
      db.scholarships.unshift(created);
      mutatedIds.scholarships.add(created.id);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const scholMatch = p.match(/^\/scholarships\/(\d+)$/);
  if (scholMatch) {
    const id = Number(scholMatch[1]);
    const s = db.scholarships.find((x) => x.id === id);
    if (!s) return errorResponse(404, "Scholarship not found.");
    if (method === "GET") return jsonResponse(s);
    if (method === "PUT") {
      if (!user || !hasAnyRole(user, ["UNIVERSITY_REP", "FUNDER", "ADMIN"])) return errorResponse(403, "Forbidden.");
      Object.assign(s, body, { id });
      mutatedIds.scholarships.add(id);
      persistDb();
      return jsonResponse(s);
    }
  }

  // ─── Research Projects & Join Requests ──────────────────────────────────────
  if (p === "/research/requests/owned" && method === "GET") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) {
      return errorResponse(403, "Faculty or Administrator role required.");
    }
    const isAdmin = user.roles.includes("ADMIN");
    const owned = db.researchRequests
      .filter((r) => {
        const proj = db.researchProjects.find((pr) => pr.id === r.project.id);
        return isAdmin || proj?.createdBy?.id === user.id;
      })
      .map((r) => {
        const proj = db.researchProjects.find((pr) => pr.id === r.project.id);
        const ownerFacultyId = proj?.createdBy?.id;
        // Strictly owner-only facultyPriority
        const isFacultyOwner = ownerFacultyId === user.id && r.requester?.id != null;
        return {
          ...r,
          candidateReadiness:
            isFacultyOwner && r.requester?.id
              ? computeCandidateReadiness(db, user.id, r.requester.id)
              : null,
          facultyPriority:
            isFacultyOwner && r.requester?.id
              ? computeFacultyPriority(db, user.id, r.requester.id)
              : null,
        };
      })
      .sort((a, b) => (b.facultyPriority?.priorityScore ?? 0) - (a.facultyPriority?.priorityScore ?? 0));
    return jsonResponse(owned);
  }

  const researchReqMatch = p.match(/^\/research\/requests\/(\d+)$/);
  if (researchReqMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
    const req = db.researchRequests.find((r) => r.id === Number(researchReqMatch[1]));
    if (!req) return errorResponse(404, "Join request not found.");
    if (body.status) req.status = body.status;
    if (req.requester?.id) {
      db.notifications.unshift({
        id: nextId(db.notifications),
        userId: req.requester.id,
        title: `Research Request ${req.status}`,
        message: `Your request to join "${req.project.title}" was marked ${req.status}.`,
        readAt: null,
        createdAt: new Date().toISOString(),
      });
    }
    persistDb();
    return jsonResponse(req);
  }

  const researchJoinMatch = p.match(/^\/research\/projects\/(\d+)\/join$/);
  if (researchJoinMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to request joining a research lab.");
    const project = db.researchProjects.find((pr) => pr.id === Number(researchJoinMatch[1]));
    if (!project) return errorResponse(404, "Research project not found.");
    if (db.researchRequests.some((r) => r.project.id === project.id && r.requester?.id === user.id)) {
      return errorResponse(409, "You have already submitted a join request for this project.");
    }
    const created = {
      id: nextId(db.researchRequests),
      status: "PENDING",
      message: String(body.message ?? ""),
      skills: body.skills ?? "",
      interviewSessionId: body.interviewSessionId ?? null,
      project: { id: project.id, title: project.title },
      requester: { id: user.id, fullName: user.fullName, email: user.email },
      createdAt: new Date().toISOString(),
    };
    db.researchRequests.unshift(created);
    if (project.createdBy?.id) {
      db.notifications.unshift({
        id: nextId(db.notifications),
        userId: project.createdBy.id,
        title: "New Lab Join Request",
        message: `${user.fullName} requested to join "${project.title}".`,
        readAt: null,
        createdAt: new Date().toISOString(),
      });
    }
    persistDb();
    return jsonResponse(created, 201);
  }

  const researchStatusMatch = p.match(/^\/research\/projects\/(\d+)\/status$/);
  if (researchStatusMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
    const proj = db.researchProjects.find((pr) => pr.id === Number(researchStatusMatch[1]));
    if (!proj) return errorResponse(404, "Project not found.");
    if (body.status) proj.status = body.status;
    mutatedIds.researchProjects.add(proj.id);
    persistDb();
    return jsonResponse(proj);
  }

  if (p === "/research/projects") {
    if (method === "GET") {
      let list = [...db.researchProjects];
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((pr) =>
          `${pr.title} ${pr.field ?? ""} ${pr.lab ?? ""} ${pr.institution ?? ""} ${pr.tags ?? ""} ${pr.requiredSkills ?? ""} ${pr.description ?? ""} ${pr.pi ?? ""}`
            .toLowerCase()
            .includes(q)
        );
      }
      const status = sp.get("status");
      if (status && status !== "ALL") list = list.filter((pr) => pr.status === status);
      const field = sp.get("field")?.trim().toLowerCase();
      if (field && field !== "all") list = list.filter((pr) => (pr.field ?? "").toLowerCase().includes(field));
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
      const created: ResearchProjectDto = {
        id: nextId(db.researchProjects),
        title: String(body.title ?? "New Research Project"),
        description: body.description ?? "",
        requiredSkills: body.requiredSkills ?? "",
        tags: body.tags ?? "",
        status: body.status ?? "OPEN",
        lab: body.lab ?? `${user.fullName} Research Group`,
        institution: body.institution ?? db.scholarlyProfiles[user.id]?.institution ?? "InsightNest Partner Lab",
        openings: body.openings != null ? Number(body.openings) : 2,
        field: body.field ?? "Computer Science",
        deadline: body.deadline ?? dateOffsetDays(45),
        pi: user.fullName,
        createdBy: { id: user.id, fullName: user.fullName, roles: user.roles },
        createdAt: new Date().toISOString(),
        imageUrl: body.imageUrl ?? null,
      };
      db.researchProjects.unshift(created);
      mutatedIds.researchProjects.add(created.id);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const researchIdMatch = p.match(/^\/research\/projects\/(\d+)$/);
  if (researchIdMatch) {
    const id = Number(researchIdMatch[1]);
    const proj = db.researchProjects.find((pr) => pr.id === id);
    if (!proj) return errorResponse(404, "Research project not found.");
    if (method === "GET") return jsonResponse(proj);
    if (method === "PUT") {
      if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Permission denied.");
      Object.assign(proj, body, { id });
      mutatedIds.researchProjects.add(id);
      persistDb();
      return jsonResponse(proj);
    }
  }

  // ─── Faculty Directory, Hubs, Materials & Interviews ────────────────────────
  if (p === "/faculty/materials/me" && method === "GET") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
    const mine = db.facultyMaterials
      .filter((m) => m.facultyId === user.id)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((m) => hydrateMaterial(db, m, user.id));
    return jsonResponse(mine);
  }

  if (p === "/faculty/materials/upload" && method === "POST") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
    const fd = init.body instanceof FormData ? init.body : null;
    const file = fd?.get("file");
    const fileName = file instanceof File ? file.name : String(body.fileName ?? "private-manuscript.pdf");
    const title = String(fd?.get("title") ?? body.title ?? fileName.replace(/\.[^.]+$/, ""));
    const materialType = String(fd?.get("materialType") ?? body.materialType ?? "PAPER") as StoredFacultyMaterial["materialType"];
    const doi = String(fd?.get("doi") ?? body.doi ?? "").trim() || `10.48550/arXiv.2026.${nextId(db.facultyMaterials)}`;
    const created: StoredFacultyMaterial = {
      id: nextId(db.facultyMaterials),
      facultyId: user.id,
      facultyName: user.fullName,
      title,
      materialType,
      publicationYear: Number(fd?.get("publicationYear") ?? body.publicationYear ?? 2026),
      venue: String(fd?.get("venue") ?? body.venue ?? "Peer-Reviewed Manuscript"),
      summary: String(fd?.get("summary") ?? body.summary ?? "Private full-text manuscript uploaded for AI comprehension verification."),
      keyTakeaways: String(fd?.get("keyTakeaways") ?? body.keyTakeaways ?? "• Full private PDF indexed for section-level review verification."),
      contentText: String(
        fd?.get("contentText") ??
          body.contentText ??
          "Full-text manuscript indexed privately for InsightNest DOI review verification. Covers experimental methodology, empirical ablations, calibration results, and limitations."
      ),
      externalUrl: String(fd?.get("externalUrl") ?? body.externalUrl ?? `https://doi.org/${doi}`),
      doi,
      sectionOutline: [
        "1. Introduction & Motivation",
        "2. Methodology & Experimental Design",
        "3. Quantitative Results & Ablations",
        "4. Limitations & Open Problems",
      ],
      fileName,
      hasUploadedFile: true,
      requiredForContact: String(fd?.get("requiredForContact") ?? body.requiredForContact ?? "true") !== "false",
      estimatedReadMinutes: Number(fd?.get("estimatedReadMinutes") ?? body.estimatedReadMinutes ?? 10),
      displayOrder: db.facultyMaterials.filter((m) => m.facultyId === user.id).length,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.facultyMaterials.push(created);
    mutatedIds.facultyMaterials.add(created.id);
    persistDb();
    return jsonResponse(hydrateMaterial(db, created, user.id), 201);
  }

  if (p === "/faculty/materials" && method === "POST") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
    const payload = body as CreateFacultyMaterialPayload;
    const doi = payload.doi?.trim() || `10.48550/insightnest.2026.${nextId(db.facultyMaterials)}`;
    const created: StoredFacultyMaterial = {
      id: nextId(db.facultyMaterials),
      facultyId: user.id,
      facultyName: user.fullName,
      title: payload.title,
      materialType: payload.materialType ?? "PAPER",
      publicationYear: payload.publicationYear ?? 2026,
      venue: payload.venue ?? "Preprint",
      summary: payload.summary,
      keyTakeaways: payload.keyTakeaways ?? null,
      contentText: payload.contentText ?? payload.summary,
      externalUrl: payload.externalUrl || `https://doi.org/${doi}`,
      doi,
      sectionOutline:
        payload.sectionOutline && payload.sectionOutline.length > 0
          ? payload.sectionOutline
          : ["1. Introduction", "2. Methodology", "3. Empirical Results", "4. Limitations"],
      fileName: null,
      hasUploadedFile: false,
      requiredForContact: Boolean(payload.requiredForContact),
      estimatedReadMinutes: payload.estimatedReadMinutes ?? 8,
      displayOrder: db.facultyMaterials.filter((m) => m.facultyId === user.id).length,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.facultyMaterials.push(created);
    mutatedIds.facultyMaterials.add(created.id);
    persistDb();
    return jsonResponse(hydrateMaterial(db, created, user.id), 201);
  }

  const matMarkReadMatch = p.match(/^\/faculty\/materials\/(\d+)\/mark-read$/);
  if (matMarkReadMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to record reading progress.");
    const mat = db.facultyMaterials.find((m) => m.id === Number(matMarkReadMatch[1]));
    if (!mat) return errorResponse(404, "Material not found.");
    const key = readKey(user.id, mat.id);
    const existing = db.materialReads[key];
    db.materialReads[key] = {
      userId: user.id,
      materialId: mat.id,
      readAt: new Date().toISOString(),
      reflectionNote: body.reflectionNote ?? existing?.reflectionNote ?? null,
      comprehensionScore: existing?.comprehensionScore ?? 80,
      reviewVerified: existing?.reviewVerified ?? true,
      matchedSections: existing?.matchedSections ?? mat.sectionOutline.slice(0, 2),
      judgeFeedback: existing?.judgeFeedback ?? "Reading progress recorded.",
    };
    persistDb();
    return jsonResponse(computeGateStatus(db, mat.facultyId, user.id));
  }

  const matVerifyMatch = p.match(/^\/faculty\/materials\/(\d+)\/verify-review$/);
  if (matVerifyMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to verify your paper review.");
    const res = handleVerifyPaperReview(db, Number(matVerifyMatch[1]), String(body.reviewText ?? ""), user.id);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  const matIdMatch = p.match(/^\/faculty\/materials\/(\d+)$/);
  if (matIdMatch) {
    const id = Number(matIdMatch[1]);
    const mat = db.facultyMaterials.find((m) => m.id === id);
    if (!mat) return errorResponse(404, "Material not found.");
    if (!user || (mat.facultyId !== user.id && !user.roles.includes("ADMIN"))) {
      return errorResponse(403, "Only the owning faculty member can modify this material.");
    }
    if (method === "PUT") {
      Object.assign(mat, body, { id, updatedAt: new Date().toISOString() });
      mutatedIds.facultyMaterials.add(id);
      persistDb();
      return jsonResponse(hydrateMaterial(db, mat, user.id));
    }
    if (method === "DELETE") {
      db.facultyMaterials = db.facultyMaterials.filter((m) => m.id !== id);
      mutatedIds.deletedFacultyMaterials.add(id);
      persistDb();
      return jsonResponse({}, 204);
    }
  }

  if (p === "/faculty/interview/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    const facultyIdParam = sp.get("facultyId") ? Number(sp.get("facultyId")) : null;
    const list = db.interviews
      .filter((s) => s.candidateId === user.id && (facultyIdParam == null || s.facultyId === facultyIdParam))
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    return jsonResponse(list);
  }

  const interviewStartMatch = p.match(/^\/faculty\/(\d+)\/interview\/start$/);
  if (interviewStartMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to begin an AI Viva interview.");
    const res = handleInterviewStart(db, Number(interviewStartMatch[1]), body.topicFocus, user.id);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  const interviewReplyMatch = p.match(/^\/faculty\/interview\/(\d+)\/reply$/);
  if (interviewReplyMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const res = handleInterviewReply(db, Number(interviewReplyMatch[1]), String(body.message ?? ""), user.id);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  const interviewFinishMatch = p.match(/^\/faculty\/interview\/(\d+)\/finish$/);
  if (interviewFinishMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const res = handleInterviewFinish(db, Number(interviewFinishMatch[1]), user.id);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  const facultyGateMatch = p.match(/^\/faculty\/(\d+)\/gate-status$/);
  if (facultyGateMatch && method === "GET") {
    return jsonResponse(computeGateStatus(db, Number(facultyGateMatch[1]), user?.id ?? null));
  }

  if (p === "/faculty" && method === "GET") {
    const q = sp.get("q")?.trim().toLowerCase() ?? "";
    const faculties = db.users.filter((u) => u.roles.includes("FACULTY") && !u.suspended);
    const items: FacultyDirectoryItemDto[] = faculties
      .map((fac) => {
        const profile = db.facultyProfiles[fac.id] ?? null;
        const scholarly = db.scholarlyProfiles[fac.id] ?? null;
        const projects = db.researchProjects.filter((pr) => pr.createdBy?.id === fac.id);
        const labs = Array.from(new Set(projects.map((pr) => pr.lab).filter(Boolean) as string[]));
        const materials = db.facultyMaterials.filter((m) => m.facultyId === fac.id);
        const gate = computeGateStatus(db, fac.id, user?.id ?? null);
        return {
          userId: fac.id,
          fullName: fac.fullName,
          institution: scholarly?.institution ?? projects[0]?.institution ?? null,
          labs,
          profile,
          scholarlyProfile: scholarly,
          projects,
          totalMaterialsCount: materials.length,
          requiredMaterialsCount: gate.requiredCount,
          readRequiredCount: gate.readCount,
          dmUnlocked: gate.dmUnlocked,
          authenticatedView: Boolean(user),
        };
      })
      .filter((item) => {
        if (!q) return true;
        const hay = `${item.fullName} ${item.institution ?? ""} ${item.labs.join(" ")} ${item.profile?.department ?? ""} ${item.profile?.researchInterests ?? ""} ${item.profile?.expertise ?? ""} ${item.projects.map((pr) => pr.title).join(" ")}`.toLowerCase();
        return hay.includes(q);
      });
    return jsonResponse(items);
  }

  const facultyHubMatch = p.match(/^\/faculty\/(\d+)$/);
  if (facultyHubMatch && method === "GET") {
    const facId = Number(facultyHubMatch[1]);
    const fac = db.users.find((u) => u.id === facId && u.roles.includes("FACULTY"));
    if (!fac) return errorResponse(404, "Faculty profile not found.");
    const projects = db.researchProjects.filter((pr) => pr.createdBy?.id === fac.id);
    const labs = Array.from(new Set(projects.map((pr) => pr.lab).filter(Boolean) as string[]));
    const materials = db.facultyMaterials
      .filter((m) => m.facultyId === fac.id)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((m) => hydrateMaterial(db, m, user?.id ?? null));
    const hub: FacultyHubDto = {
      userId: fac.id,
      fullName: fac.fullName,
      institution: db.scholarlyProfiles[fac.id]?.institution ?? projects[0]?.institution ?? null,
      labs,
      profile: db.facultyProfiles[fac.id] ?? null,
      scholarlyProfile: db.scholarlyProfiles[fac.id] ?? null,
      projects,
      materials,
      gateStatus: computeGateStatus(db, fac.id, user?.id ?? null),
      geminiConfigured: true,
    };
    return jsonResponse(hub);
  }

  // ─── Funding Campaigns, Pledges, NDA & Funder Portal ────────────────────────
  if (p === "/funding/pledges/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    const myPledges: MyPledgeItemDto[] = db.fundingPledges
      .filter((pl) => pl.funderId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((pl) => {
        const c = db.fundingCampaigns.find((x) => x.id === pl.campaignId);
        const disc = c ? computeDisclosureBreakdown(c, true, true) : { score: 85, tier: "VERIFIED" as const };
        const unlocked = db.fundingNdaUnlocks.some((u) => u.userId === user.id && u.campaignId === pl.campaignId);
        return {
          pledgeId: pl.id,
          grantRef: pl.grantRef,
          campaignId: pl.campaignId,
          campaignTitle: c?.title ?? "Research Grant",
          institution: c?.institution ?? null,
          labName: c?.lab ?? null,
          field: c?.field ?? null,
          researcherId: c?.researcher?.id ?? null,
          researcherName: c?.researcher?.fullName ?? null,
          campaignStatus: c?.status ?? "ACTIVE",
          disclosureScore: disc.score,
          disclosureTier: disc.tier,
          ndaUnlocked: unlocked || !c?.ndaRequiredForDeepDetails,
          campaignGoalUsd: c?.goalAmountUsd ?? 0,
          campaignRaisedUsd: c?.raisedAmountUsd ?? 0,
          amountUsd: pl.amountUsd,
          fundingType: pl.fundingType,
          milestoneLabel: pl.milestoneLabel ?? null,
          anonymous: pl.anonymous,
          note: pl.note ?? null,
          createdAt: pl.createdAt,
        };
      });
    const portfolio: MyFundingPortfolioDto = {
      totalFundedUsd: myPledges.reduce((sum, x) => sum + x.amountUsd, 0),
      pledgesCount: myPledges.length,
      campaignsSupportedCount: new Set(myPledges.map((x) => x.campaignId)).size,
      pledges: myPledges,
    };
    return jsonResponse(portfolio);
  }

  if (p === "/funding/workspace/me" && method === "GET") {
    if (!user || !hasAnyRole(user, ["FUNDER", "ADMIN"])) {
      return errorResponse(403, "Research Funder or Administrator role required.");
    }
    const myPledgesRaw = db.fundingPledges
      .filter((pl) => pl.funderId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const pledges: MyPledgeItemDto[] = myPledgesRaw.map((pl) => {
      const c = db.fundingCampaigns.find((x) => x.id === pl.campaignId);
      const disc = c ? computeDisclosureBreakdown(c, true, true) : { score: 85, tier: "VERIFIED" as const };
      const unlocked = db.fundingNdaUnlocks.some((u) => u.userId === user.id && u.campaignId === pl.campaignId);
      return {
        pledgeId: pl.id,
        grantRef: pl.grantRef,
        campaignId: pl.campaignId,
        campaignTitle: c?.title ?? "Research Grant",
        institution: c?.institution ?? null,
        labName: c?.lab ?? null,
        field: c?.field ?? null,
        researcherId: c?.researcher?.id ?? null,
        researcherName: c?.researcher?.fullName ?? null,
        campaignStatus: c?.status ?? "ACTIVE",
        disclosureScore: disc.score,
        disclosureTier: disc.tier,
        ndaUnlocked: unlocked || !c?.ndaRequiredForDeepDetails,
        campaignGoalUsd: c?.goalAmountUsd ?? 0,
        campaignRaisedUsd: c?.raisedAmountUsd ?? 0,
        amountUsd: pl.amountUsd,
        fundingType: pl.fundingType,
        milestoneLabel: pl.milestoneLabel ?? null,
        anonymous: pl.anonymous,
        note: pl.note ?? null,
        createdAt: pl.createdAt,
      };
    });

    const backedIds = new Set(pledges.map((pl) => pl.campaignId));
    const shortlistedIds = new Set(
      db.savedItems
        .filter((s) => s.userId === user.id && s.itemType === "FUNDING_CAMPAIGN")
        .map((s) => s.itemId)
    );
    const shortlistedCampaigns = db.fundingCampaigns
      .filter((c) => shortlistedIds.has(c.id))
      .map((c) => hydrateCampaignSummary(db, c));

    const ndaVault: FunderNdaVaultItemDto[] = db.fundingNdaUnlocks
      .filter((u) => u.userId === user.id)
      .map((u) => {
        const c = db.fundingCampaigns.find((x) => x.id === u.campaignId);
        const disc = c ? computeDisclosureBreakdown(c, true, true) : { score: 88, tier: "VERIFIED" as const };
        return {
          campaignId: u.campaignId,
          campaignTitle: c?.title ?? "Research Campaign",
          institution: c?.institution ?? null,
          lab: c?.lab ?? null,
          researcherName: c?.researcher?.fullName ?? null,
          researcherId: c?.researcher?.id ?? null,
          disclosureScore: disc.score,
          acceptedAt: u.acceptedAt,
        };
      });

    const labReportsFeed: FunderLabReportFeedItemDto[] = db.fundingLabUpdates
      .filter((u) => backedIds.has(u.campaignId) || shortlistedIds.has(u.campaignId))
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
      .map((u) => {
        const c = db.fundingCampaigns.find((x) => x.id === u.campaignId);
        return {
          id: u.id,
          campaignId: u.campaignId,
          campaignTitle: c?.title ?? "Research Campaign",
          institution: c?.institution ?? null,
          authorName: u.author?.fullName ?? c?.researcher?.fullName ?? null,
          title: u.title,
          summary: u.whatWeDid,
          findings: u.findings,
          spendSummary: u.spendSummary,
          nextMilestone: u.nextMilestone,
          relation: backedIds.has(u.campaignId) ? "BACKED" : "SHORTLISTED",
          createdAt: u.createdAt ?? new Date().toISOString(),
        };
      });

    const totalCommittedUsd = pledges.reduce((s, p) => s + p.amountUsd, 0);
    const completedMilestonesFundedCount = Array.from(backedIds).reduce((sum, cid) => {
      const c = db.fundingCampaigns.find((x) => x.id === cid);
      return sum + (c ? c.milestones.filter((m) => m.completed).length : 0);
    }, 0);
    const weightedDisclosureAvg =
      totalCommittedUsd > 0
        ? Math.round(pledges.reduce((s, p) => s + p.disclosureScore * p.amountUsd, 0) / totalCommittedUsd)
        : 90;

    const workspace: FunderWorkspaceDto = {
      totalCommittedUsd,
      activeGrantsCount: backedIds.size,
      pledgesCount: pledges.length,
      completedMilestonesFundedCount,
      weightedDisclosureAvg,
      unlockedNdaCount: ndaVault.length,
      shortlistedCount: shortlistedCampaigns.length,
      pledges,
      ndaVault,
      labReportsFeed,
      shortlistedCampaigns,
    };
    return jsonResponse(workspace);
  }

  const fundPledgeMatch = p.match(/^\/funding\/campaigns\/(\d+)\/pledge$/);
  if (fundPledgeMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to commit research funding.");
    const c = db.fundingCampaigns.find((x) => x.id === Number(fundPledgeMatch[1]));
    if (!c) return errorResponse(404, "Funding campaign not found.");
    const payload = body as CreateFundingPledgePayload;
    const amountUsd = Math.max(50, Number(payload.amountUsd ?? 0));
    const id = nextId(db.fundingPledges);
    const grantRef = `IN-GR-2026-${String(1000 + id)}`;
    c.raisedAmountUsd += amountUsd;
    c.backersCount += 1;
    if (c.raisedAmountUsd >= c.goalAmountUsd) c.status = "FUNDED";
    c.updatedAt = new Date().toISOString();
    mutatedIds.fundingCampaigns.add(c.id);
    const stored = {
      id,
      grantRef,
      campaignId: c.id,
      funderId: user.id,
      funderName: user.fullName,
      anonymous: Boolean(payload.anonymous),
      amountUsd,
      fundingType: payload.fundingType ?? "MICRO_GRANT",
      milestoneLabel: payload.milestoneLabel ?? null,
      note: payload.note ?? null,
      createdAt: new Date().toISOString(),
    };
    db.fundingPledges.unshift(stored);
    if (c.researcher?.id) {
      db.notifications.unshift({
        id: nextId(db.notifications),
        userId: c.researcher.id,
        title: "New 0%-Fee Grant Pledge",
        message: `${stored.anonymous ? "An anonymous patron" : user.fullName} pledged $${amountUsd.toLocaleString()} to "${c.title}".`,
        readAt: null,
        createdAt: new Date().toISOString(),
      });
    }
    pushAudit(db, user, "FUNDING_PLEDGE_CREATED", "FUNDING_CAMPAIGN", c.id, `$${amountUsd} (${grantRef})`);
    persistDb();
    return jsonResponse(
      {
        ...stored,
        funderName: stored.anonymous ? "Anonymous Science Patron" : stored.funderName,
        updatedRaisedAmountUsd: c.raisedAmountUsd,
        updatedBackersCount: c.backersCount,
        campaignStatus: c.status,
      },
      201
    );
  }

  const fundNdaMatch = p.match(/^\/funding\/campaigns\/(\d+)\/unlock-nda$/);
  if (fundNdaMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to accept the Non-Commercial Research NDA.");
    const c = db.fundingCampaigns.find((x) => x.id === Number(fundNdaMatch[1]));
    if (!c) return errorResponse(404, "Funding campaign not found.");
    if (!db.fundingNdaUnlocks.some((u) => u.userId === user.id && u.campaignId === c.id)) {
      db.fundingNdaUnlocks.push({ userId: user.id, campaignId: c.id, acceptedAt: new Date().toISOString() });
      pushAudit(db, user, "NDA_ACCEPTED", "FUNDING_CAMPAIGN", c.id, c.title);
      persistDb();
    }
    return jsonResponse(hydrateCampaignDetail(db, c, user));
  }

  const fundUpdateMatch = p.match(/^\/funding\/campaigns\/(\d+)\/updates$/);
  if (fundUpdateMatch && method === "POST") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) {
      return errorResponse(403, "Only the campaign Principal Investigator or Admin can publish lab updates.");
    }
    const c = db.fundingCampaigns.find((x) => x.id === Number(fundUpdateMatch[1]));
    if (!c) return errorResponse(404, "Funding campaign not found.");
    const payload = body as CreateLabUpdatePayload;
    const created = {
      id: nextId(db.fundingLabUpdates),
      campaignId: c.id,
      author: { id: user.id, fullName: user.fullName, roles: user.roles },
      title: payload.title,
      whatWeDid: payload.whatWeDid,
      findings: payload.findings ?? null,
      spendSummary: payload.spendSummary ?? null,
      nextMilestone: payload.nextMilestone ?? null,
      createdAt: new Date().toISOString(),
    };
    db.fundingLabUpdates.unshift(created);
    persistDb();
    return jsonResponse(created, 201);
  }

  const fundStatusMatch = p.match(/^\/funding\/campaigns\/(\d+)\/status$/);
  if (fundStatusMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Permission denied.");
    const c = db.fundingCampaigns.find((x) => x.id === Number(fundStatusMatch[1]));
    if (!c) return errorResponse(404, "Funding campaign not found.");
    c.status = body.status as FundingCampaignStatus;
    c.updatedAt = new Date().toISOString();
    mutatedIds.fundingCampaigns.add(c.id);
    persistDb();
    return jsonResponse(hydrateCampaignDetail(db, c, user));
  }

  if (p === "/funding/campaigns") {
    if (method === "GET") {
      let list = db.fundingCampaigns.map((c) => hydrateCampaignSummary(db, c));
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((c) =>
          `${c.title} ${c.tagline ?? ""} ${c.field ?? ""} ${c.institution ?? ""} ${c.lab ?? ""} ${c.publicSummary ?? ""} ${c.researcher?.fullName ?? ""}`
            .toLowerCase()
            .includes(q)
        );
      }
      const field = sp.get("field")?.trim().toLowerCase();
      if (field && field !== "all") list = list.filter((c) => (c.field ?? "").toLowerCase().includes(field));
      const minDisc = Number(sp.get("minDisclosure") ?? 0);
      if (minDisc > 0) list = list.filter((c) => c.disclosureScore >= minDisc);
      const sort = sp.get("sort") ?? "disclosure";
      if (sort === "raised") list.sort((a, b) => b.raisedAmountUsd - a.raisedAmountUsd);
      else if (sort === "deadline") list.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
      else if (sort === "newest") list.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
      else list.sort((a, b) => b.disclosureScore - a.disclosureScore);
      return jsonResponse(list);
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["FACULTY", "ADMIN"])) return errorResponse(403, "Faculty role required.");
      const payload = body as CreateFundingCampaignPayload;
      const linkedProj = payload.linkedProjectId
        ? db.researchProjects.find((pr) => pr.id === payload.linkedProjectId)
        : null;
      const budgetItems =
        payload.budgetItems ??
        (payload.budgetBreakdownJson ? JSON.parse(payload.budgetBreakdownJson) : []);
      const milestones =
        payload.milestones ??
        (payload.milestonesJson ? JSON.parse(payload.milestonesJson) : []);
      const created: StoredFundingCampaign = {
        id: nextId(db.fundingCampaigns),
        title: payload.title,
        tagline: payload.tagline ?? null,
        field: payload.field ?? "Interdisciplinary Science",
        institution: payload.institution ?? db.scholarlyProfiles[user.id]?.institution ?? null,
        lab: payload.lab ?? `${user.fullName} Lab`,
        researcher: { id: user.id, fullName: user.fullName, roles: user.roles },
        linkedProjectId: linkedProj?.id ?? null,
        linkedProjectTitle: linkedProj?.title ?? null,
        goalAmountUsd: Number(payload.goalAmountUsd ?? 25000),
        raisedAmountUsd: 0,
        backersCount: 0,
        status: "ACTIVE",
        deadline: payload.deadline ?? dateOffsetDays(60),
        imageUrl: payload.imageUrl ?? null,
        publicSummary: payload.publicSummary ?? null,
        budgetItems,
        milestones,
        methodologyDisclosure: payload.methodologyDisclosure ?? null,
        ethicsAndRisksDisclosure: payload.ethicsAndRisksDisclosure ?? null,
        preliminaryFindings: payload.preliminaryFindings ?? null,
        dataRepoUrl: payload.dataRepoUrl ?? null,
        ndaRequiredForDeepDetails: Boolean(payload.ndaRequiredForDeepDetails),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.fundingCampaigns.unshift(created);
      mutatedIds.fundingCampaigns.add(created.id);
      persistDb();
      return jsonResponse(hydrateCampaignDetail(db, created, user), 201);
    }
  }

  const fundIdMatch = p.match(/^\/funding\/campaigns\/(\d+)$/);
  if (fundIdMatch) {
    const id = Number(fundIdMatch[1]);
    const c = db.fundingCampaigns.find((x) => x.id === id);
    if (!c) return errorResponse(404, "Funding campaign not found.");
    if (method === "GET") return jsonResponse(hydrateCampaignDetail(db, c, user));
    if (method === "PUT") {
      if (!user || (c.researcher?.id !== user.id && !user.roles.includes("ADMIN"))) {
        return errorResponse(403, "Permission denied.");
      }
      Object.assign(c, body, { id, updatedAt: new Date().toISOString() });
      mutatedIds.fundingCampaigns.add(id);
      persistDb();
      return jsonResponse(hydrateCampaignDetail(db, c, user));
    }
  }

  // ─── Publishing Hub ─────────────────────────────────────────────────────────
  if (p === "/publishing/venues") {
    if (method === "GET") {
      let list = [...db.academicVenues];
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((v) =>
          `${v.name} ${v.shortName} ${v.publisher ?? ""} ${v.field ?? ""} ${v.subfields ?? ""} ${v.keywords.join(" ")}`
            .toLowerCase()
            .includes(q)
        );
      }
      const vt = sp.get("venueType");
      if (vt) list = list.filter((v) => v.venueType === vt);
      const field = sp.get("field")?.trim().toLowerCase();
      if (field && field !== "all") list = list.filter((v) => (v.field ?? "").toLowerCase().includes(field));
      if (sp.get("openAccessOnly") === "true") list = list.filter((v) => v.openAccess);
      return jsonResponse(list);
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Administrator role required.");
      const created: AcademicVenueDto = {
        id: nextId(db.academicVenues),
        name: String(body.name ?? "New Venue"),
        shortName: String(body.shortName ?? "NV"),
        venueType: body.venueType ?? "JOURNAL",
        publisher: body.publisher ?? null,
        field: body.field ?? null,
        subfields: body.subfields ?? null,
        aimsAndScope: body.aimsAndScope ?? null,
        keywords: Array.isArray(body.keywords) ? body.keywords : [],
        quartileOrTier: body.quartileOrTier ?? "Q1",
        impactMetric: body.impactMetric ?? null,
        openAccess: Boolean(body.openAccess),
        apcUsd: body.apcUsd ?? 0,
        avgReviewWeeks: body.avgReviewWeeks ?? 8,
        acceptanceRatePct: body.acceptanceRatePct ?? 25,
        nextDeadline: body.nextDeadline ?? dateOffsetDays(90),
        submissionUrl: body.submissionUrl ?? null,
        formattingNotes: body.formattingNotes ?? null,
      };
      db.academicVenues.unshift(created);
      mutatedIds.academicVenues.add(created.id);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const venueIdMatch = p.match(/^\/publishing\/venues\/(\d+)$/);
  if (venueIdMatch) {
    const id = Number(venueIdMatch[1]);
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Administrator role required.");
    const venue = db.academicVenues.find((v) => v.id === id);
    if (!venue) return errorResponse(404, "Venue not found.");
    if (method === "PUT") {
      Object.assign(venue, body, { id });
      mutatedIds.academicVenues.add(id);
      persistDb();
      return jsonResponse(venue);
    }
    if (method === "DELETE") {
      db.academicVenues = db.academicVenues.filter((v) => v.id !== id);
      mutatedIds.deletedAcademicVenues.add(id);
      persistDb();
      return jsonResponse({}, 204);
    }
  }

  if (p === "/publishing/match" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Venue Matcher");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    return jsonResponse(handleMatchVenues(db, body));
  }

  if (p === "/publishing/assist" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Publishing Assistant");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    return jsonResponse(handlePublishingAssist(db, body as any));
  }

  if (p === "/publishing/plans/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in to view submission plans.");
    return jsonResponse(db.submissionPlans.filter((pl) => pl.userId === user.id).map(computePlanMetrics));
  }

  if (p === "/publishing/plans" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to create a submission plan.");
    const payload = body as CreateSubmissionPlanRequest;
    const venue = payload.venueId ? db.academicVenues.find((v) => v.id === payload.venueId) : null;
    const deadline = payload.targetDeadline ?? venue?.nextDeadline ?? dateOffsetDays(75);
    const { milestones, checklist } = generateDefaultPlanStages(deadline);
    const created: StoredSubmissionPlan = {
      id: nextId(db.submissionPlans),
      userId: user.id,
      venueId: venue?.id ?? null,
      venueName: payload.venueName || venue?.name || "Target Academic Venue",
      venueType: payload.venueType ?? venue?.venueType ?? "JOURNAL",
      manuscriptTitle: payload.manuscriptTitle,
      abstractText: payload.abstractText ?? null,
      targetDeadline: deadline,
      daysRemaining: 60,
      status: "PLANNING",
      completedMilestones: 1,
      totalMilestones: milestones.length,
      progressPct: Math.round((1 / milestones.length) * 100),
      milestones,
      checklist,
      fallbackVenueName: payload.fallbackVenueName ?? null,
      coAuthors: payload.coAuthors ?? null,
      manuscriptUrl: payload.manuscriptUrl ?? null,
      repositoryUrl: payload.repositoryUrl ?? null,
      notes: payload.notes ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.submissionPlans.unshift(created);
    persistDb();
    return jsonResponse(computePlanMetrics(created), 201);
  }

  const planIdMatch = p.match(/^\/publishing\/plans\/(\d+)$/);
  if (planIdMatch) {
    if (!user) return errorResponse(401, "Please sign in.");
    const id = Number(planIdMatch[1]);
    const plan = db.submissionPlans.find((pl) => pl.id === id && pl.userId === user.id);
    if (!plan) return errorResponse(404, "Submission plan not found.");
    if (method === "PATCH") {
      Object.assign(plan, body as UpdateSubmissionPlanRequest, { updatedAt: new Date().toISOString() });
      persistDb();
      return jsonResponse(computePlanMetrics(plan));
    }
    if (method === "DELETE") {
      db.submissionPlans = db.submissionPlans.filter((pl) => pl.id !== id);
      persistDb();
      return jsonResponse({}, 204);
    }
  }

  // ─── Community & Blogs ──────────────────────────────────────────────────────
  if (p === "/community/network" && method === "GET") {
    const people: SuggestedPersonDto[] = db.users
      .filter((u) => !u.suspended && u.id !== user?.id)
      .slice(0, 12)
      .map((u) => {
        const spProfile = db.scholarlyProfiles[u.id];
        const fp = db.facultyProfiles[u.id];
        return {
          userId: u.id,
          fullName: u.fullName,
          roles: u.roles,
          headline: spProfile?.academicTitle ?? fp?.expertise ?? "Academic Researcher",
          department: fp?.department ?? spProfile?.department ?? spProfile?.institution ?? "Research",
          openToCollaborate: Boolean(spProfile?.acceptingStudents ?? true),
          followerCount: db.follows.filter((f) => f.followeeId === u.id).length,
          blogCount: db.blogs.filter((b) => b.author?.id === u.id).length,
          projectCount: db.researchProjects.filter((pr) => pr.createdBy?.id === u.id).length,
          following: Boolean(user && db.follows.some((f) => f.followerId === user.id && f.followeeId === u.id)),
        };
      });

    const net: CommunityNetworkDto = {
      suggestedPeople: people,
      activeCircles: db.researchCircles,
      followingCount: user ? db.follows.filter((f) => f.followerId === user.id).length : 0,
      followerCount: user ? db.follows.filter((f) => f.followeeId === user.id).length : 0,
    };
    return jsonResponse(net);
  }

  const userNetMatch = p.match(/^\/community\/users\/(\d+)\/network$/);
  if (userNetMatch && method === "GET") {
    const uid = Number(userNetMatch[1]);
    const followers = db.follows
      .filter((f) => f.followeeId === uid)
      .map((f) => db.users.find((u) => u.id === f.followerId))
      .filter(Boolean)
      .map((u) => ({ id: u!.id, fullName: u!.fullName, roles: u!.roles }));
    const following = db.follows
      .filter((f) => f.followerId === uid)
      .map((f) => db.users.find((u) => u.id === f.followeeId))
      .filter(Boolean)
      .map((u) => ({ id: u!.id, fullName: u!.fullName, roles: u!.roles }));
    return jsonResponse({ followers, following });
  }

  const followMatch = p.match(/^\/community\/follow\/(\d+)$/);
  if (followMatch) {
    if (!user) return errorResponse(401, "Please sign in to follow researchers.");
    const targetId = Number(followMatch[1]);
    if (method === "POST") {
      if (!db.follows.some((f) => f.followerId === user.id && f.followeeId === targetId)) {
        db.follows.push({ followerId: user.id, followeeId: targetId });
        persistDb();
      }
      return jsonResponse({
        following: true,
        followerCount: db.follows.filter((f) => f.followeeId === targetId).length,
      });
    }
    if (method === "DELETE") {
      db.follows = db.follows.filter((f) => !(f.followerId === user.id && f.followeeId === targetId));
      persistDb();
      return jsonResponse({
        following: false,
        followerCount: db.follows.filter((f) => f.followeeId === targetId).length,
      });
    }
  }

  const blogLikeMatch = p.match(/^\/blogs\/(\d+)\/like$/);
  if (blogLikeMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to like articles.");
    const postId = Number(blogLikeMatch[1]);
    const arr = db.blogLikes[postId] ?? [];
    const idx = arr.indexOf(user.id);
    let liked = false;
    if (idx >= 0) {
      arr.splice(idx, 1);
    } else {
      arr.push(user.id);
      liked = true;
    }
    db.blogLikes[postId] = arr;
    persistDb();
    return jsonResponse({ liked, likesCount: arr.length });
  }

  const blogCommentDelMatch = p.match(/^\/blogs\/(\d+)\/comments\/(\d+)$/);
  if (blogCommentDelMatch && method === "DELETE") {
    if (!user) return errorResponse(401, "Please sign in.");
    const commentId = Number(blogCommentDelMatch[2]);
    const c = db.blogComments.find((x) => x.id === commentId);
    if (c && c.author?.id !== user.id && !user.roles.includes("ADMIN")) {
      return errorResponse(403, "You can only delete your own comments.");
    }
    db.blogComments = db.blogComments.filter((x) => x.id !== commentId);
    persistDb();
    return jsonResponse({}, 204);
  }

  const blogCommentsMatch = p.match(/^\/blogs\/(\d+)\/comments$/);
  if (blogCommentsMatch) {
    const postId = Number(blogCommentsMatch[1]);
    if (method === "GET") {
      return jsonResponse(db.blogComments.filter((c) => c.postId === postId));
    }
    if (method === "POST") {
      if (!user) return errorResponse(401, "Please sign in to comment.");
      const created: BlogCommentDto = {
        id: nextId(db.blogComments),
        postId,
        author: { id: user.id, fullName: user.fullName, roles: user.roles },
        body: String(body.body ?? ""),
        createdAt: new Date().toISOString(),
      };
      db.blogComments.push(created);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  if (p === "/blogs") {
    if (method === "GET") {
      let list = db.blogs.map((b) => hydrateBlog(db, b, user?.id ?? null));
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((b) =>
          `${b.title} ${b.summary} ${b.tags.join(" ")} ${b.author?.fullName ?? ""} ${b.institution ?? ""}`
            .toLowerCase()
            .includes(q)
        );
      }
      const cat = sp.get("category");
      if (cat && cat !== "ALL") list = list.filter((b) => b.category === cat);
      const tag = sp.get("tag")?.trim().toLowerCase();
      if (tag) list = list.filter((b) => b.tags.some((t) => t.toLowerCase().includes(tag)));
      const authorId = sp.get("authorId");
      if (authorId) list = list.filter((b) => b.author?.id === Number(authorId));
      if (sp.get("followingOnly") === "true" && user) {
        list = list.filter((b) => b.followingAuthor);
      }
      const sort = sp.get("sort");
      if (sort === "popular" || sort === "likes") list.sort((a, b) => b.likesCount - a.likesCount);
      else list.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
      return jsonResponse(list);
    }
    if (method === "POST") {
      if (!user) return errorResponse(401, "Please sign in to publish a note.");
      const payload = body as CreateBlogPostPayload;
      const tags = (payload.tags ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const linkedProj = payload.linkedProjectId
        ? db.researchProjects.find((pr) => pr.id === payload.linkedProjectId)
        : null;
      const linkedCamp = payload.linkedCampaignId
        ? db.fundingCampaigns.find((c) => c.id === payload.linkedCampaignId)
        : null;
      const created: StoredBlogPost = {
        id: nextId(db.blogs),
        title: payload.title,
        summary: payload.summary,
        bodyMarkdown: payload.bodyMarkdown,
        category: payload.category ?? "RESEARCH_NOTE",
        tags,
        readMinutes: Math.max(2, Math.round(payload.bodyMarkdown.split(/\s+/).length / 180)),
        author: { id: user.id, fullName: user.fullName, roles: user.roles },
        institution: payload.institution ?? db.scholarlyProfiles[user.id]?.institution ?? null,
        linkedProjectId: linkedProj?.id ?? null,
        linkedProjectTitle: linkedProj?.title ?? null,
        linkedCampaignId: linkedCamp?.id ?? null,
        linkedCampaignTitle: linkedCamp?.title ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.blogs.unshift(created);
      persistDb();
      return jsonResponse(hydrateBlog(db, created, user.id), 201);
    }
  }

  const blogIdMatch = p.match(/^\/blogs\/(\d+)$/);
  if (blogIdMatch) {
    const id = Number(blogIdMatch[1]);
    const post = db.blogs.find((b) => b.id === id);
    if (!post) return errorResponse(404, "Article not found.");
    if (method === "GET") return jsonResponse(hydrateBlog(db, post, user?.id ?? null));
    if (method === "PUT") {
      if (!user || (post.author?.id !== user.id && !user.roles.includes("ADMIN"))) {
        return errorResponse(403, "Forbidden.");
      }
      const tags = typeof body.tags === "string"
        ? body.tags.split(",").map((s: string) => s.trim()).filter(Boolean)
        : post.tags;
      Object.assign(post, body, { id, tags, updatedAt: new Date().toISOString() });
      persistDb();
      return jsonResponse(hydrateBlog(db, post, user.id));
    }
    if (method === "DELETE") {
      if (!user || (post.author?.id !== user.id && !user.roles.includes("ADMIN"))) {
        return errorResponse(403, "Forbidden.");
      }
      db.blogs = db.blogs.filter((b) => b.id !== id);
      persistDb();
      return jsonResponse({}, 204);
    }
  }

  // ─── Forums Q&A ─────────────────────────────────────────────────────────────
  const forumUpvoteMatch = p.match(/^\/forums\/threads\/(\d+)\/upvote$/);
  if (forumUpvoteMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to upvote discussions.");
    const t = db.forumThreads.find((x) => x.id === Number(forumUpvoteMatch[1]));
    if (!t) return errorResponse(404, "Thread not found.");
    const idx = t.upvoterIds.indexOf(user.id);
    let upvoted = false;
    if (idx >= 0) t.upvoterIds.splice(idx, 1);
    else {
      t.upvoterIds.push(user.id);
      upvoted = true;
    }
    t.upvoteCount = t.upvoterIds.length;
    persistDb();
    return jsonResponse({ upvoted, upvoteCount: t.upvoteCount });
  }

  const forumAcceptMatch = p.match(/^\/forums\/threads\/(\d+)\/comments\/(\d+)\/accept$/);
  if (forumAcceptMatch && method === "PATCH") {
    if (!user) return errorResponse(401, "Please sign in.");
    const t = db.forumThreads.find((x) => x.id === Number(forumAcceptMatch[1]));
    if (!t) return errorResponse(404, "Thread not found.");
    const commentId = Number(forumAcceptMatch[2]);
    if (t.author?.id !== user.id && !hasAnyRole(user, ["FACULTY", "ADMIN"])) {
      return errorResponse(403, "Only the thread author, Faculty, or Admin can accept an answer.");
    }
    t.acceptedCommentId = t.acceptedCommentId === commentId ? null : commentId;
    persistDb();
    return jsonResponse({ ...t, upvotedByMe: t.upvoterIds.includes(user.id) });
  }

  const forumCommentDelMatch = p.match(/^\/forums\/threads\/(\d+)\/comments\/(\d+)$/);
  if (forumCommentDelMatch && method === "DELETE") {
    if (!user) return errorResponse(401, "Please sign in.");
    const threadId = Number(forumCommentDelMatch[1]);
    const commentId = Number(forumCommentDelMatch[2]);
    const c = db.forumComments.find((x) => x.id === commentId);
    if (c && c.author?.id !== user.id && !user.roles.includes("ADMIN")) {
      return errorResponse(403, "You can only delete your own replies.");
    }
    db.forumComments = db.forumComments.filter((x) => x.id !== commentId);
    const t = db.forumThreads.find((x) => x.id === threadId);
    if (t) {
      t.replyCount = db.forumComments.filter((x) => x.threadId === threadId).length;
      if (t.acceptedCommentId === commentId) t.acceptedCommentId = null;
    }
    persistDb();
    return jsonResponse({}, 204);
  }

  const forumCommentsMatch = p.match(/^\/forums\/threads\/(\d+)\/comments$/);
  if (forumCommentsMatch) {
    const threadId = Number(forumCommentsMatch[1]);
    if (method === "GET") {
      return jsonResponse(db.forumComments.filter((c) => c.threadId === threadId));
    }
    if (method === "POST") {
      if (!user) return errorResponse(401, "Please sign in to post a reply.");
      const created = {
        id: nextId(db.forumComments),
        threadId,
        body: String(body.body ?? ""),
        author: { id: user.id, fullName: user.fullName, roles: user.roles },
        createdAt: new Date().toISOString(),
      };
      db.forumComments.push(created);
      const t = db.forumThreads.find((x) => x.id === threadId);
      if (t) {
        t.replyCount = (t.replyCount ?? 0) + 1;
        t.lastReplyAt = created.createdAt;
      }
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  if (p === "/forums/threads") {
    if (method === "GET") {
      let list = db.forumThreads.map((t) => ({
        ...t,
        replyCount: db.forumComments.filter((c) => c.threadId === t.id).length,
        upvoteCount: t.upvoterIds.length,
        upvotedByMe: Boolean(user && t.upvoterIds.includes(user.id)),
      }));
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((t) =>
          `${t.title} ${t.body ?? ""} ${t.category ?? ""} ${t.tags ?? ""}`.toLowerCase().includes(q)
        );
      }
      const cat = sp.get("category");
      if (cat && cat !== "ALL") list = list.filter((t) => (t.category ?? "").toLowerCase() === cat.toLowerCase());
      const tag = sp.get("tag")?.trim().toLowerCase();
      if (tag) list = list.filter((t) => (t.tags ?? "").toLowerCase().includes(tag));
      const status = sp.get("status")?.toUpperCase();
      if (status === "SOLVED") list = list.filter((t) => t.acceptedCommentId != null);
      if (status === "UNSOLVED" || status === "OPEN") list = list.filter((t) => t.acceptedCommentId == null);
      const sort = sp.get("sort");
      if (sort === "votes" || sort === "top") list.sort((a, b) => (b.upvoteCount ?? 0) - (a.upvoteCount ?? 0));
      else if (sort === "active") list.sort((a, b) => (b.lastReplyAt ?? b.createdAt ?? "").localeCompare(a.lastReplyAt ?? a.createdAt ?? ""));
      else list.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      if (!user) return errorResponse(401, "Please sign in to start a discussion.");
      const created = {
        id: nextId(db.forumThreads),
        title: String(body.title ?? ""),
        body: String(body.body ?? ""),
        category: body.category ?? "Research and Publications",
        tags: body.tags ?? "",
        author: { id: user.id, fullName: user.fullName, roles: user.roles },
        replyCount: 0,
        upvoteCount: 1,
        upvoterIds: [user.id],
        acceptedCommentId: null,
        createdAt: new Date().toISOString(),
        lastReplyAt: new Date().toISOString(),
      };
      db.forumThreads.unshift(created);
      persistDb();
      return jsonResponse({ ...created, upvotedByMe: true }, 201);
    }
  }

  const forumIdMatch = p.match(/^\/forums\/threads\/(\d+)$/);
  if (forumIdMatch) {
    const id = Number(forumIdMatch[1]);
    const t = db.forumThreads.find((x) => x.id === id);
    if (!t) return errorResponse(404, "Thread not found.");
    if (method === "GET") {
      return jsonResponse({
        ...t,
        replyCount: db.forumComments.filter((c) => c.threadId === t.id).length,
        upvoteCount: t.upvoterIds.length,
        upvotedByMe: Boolean(user && t.upvoterIds.includes(user.id)),
      });
    }
    if (method === "PUT") {
      if (!user || (t.author?.id !== user.id && !user.roles.includes("ADMIN"))) return errorResponse(403, "Forbidden.");
      Object.assign(t, body, { id });
      persistDb();
      return jsonResponse({ ...t, upvotedByMe: t.upvoterIds.includes(user.id) });
    }
    if (method === "DELETE") {
      if (!user || (t.author?.id !== user.id && !user.roles.includes("ADMIN"))) return errorResponse(403, "Forbidden.");
      db.forumThreads = db.forumThreads.filter((x) => x.id !== id);
      db.forumComments = db.forumComments.filter((c) => c.threadId !== id);
      persistDb();
      return jsonResponse({}, 204);
    }
  }

  // ─── Resources ──────────────────────────────────────────────────────────────
  if (p === "/resources/upload" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to upload resources.");
    const fd = init.body instanceof FormData ? init.body : null;
    const file = fd?.get("file");
    const fileName = file instanceof File ? file.name : "resource.pdf";
    const fileSize = file instanceof File ? file.size : 420_000;
    const created = {
      id: nextId(db.resources),
      title: String(fd?.get("title") ?? fileName),
      description: String(fd?.get("description") ?? "Uploaded scholarly resource."),
      fileName,
      fileSize,
      publicAccess: String(fd?.get("publicAccess") ?? "true") !== "false",
      uploader: { id: user.id, fullName: user.fullName },
      author: String(fd?.get("author") ?? user.fullName),
      year: Number(fd?.get("year") ?? 2026),
      pages: Number(fd?.get("pages") ?? 18),
      field: String(fd?.get("field") ?? "Research Methods"),
      resourceType: String(fd?.get("resourceType") ?? "PDF"),
      createdAt: new Date().toISOString(),
      previewText: `Resource: ${String(fd?.get("title") ?? fileName)}\nUploaded by ${user.fullName}\n\n${String(fd?.get("description") ?? "")}`,
    };
    db.resources.unshift(created);
    persistDb();
    return jsonResponse(created, 201);
  }

  if (p === "/resources" && method === "GET") {
    let list = [...db.resources];
    const q = sp.get("q")?.trim().toLowerCase();
    if (q) {
      list = list.filter((r) =>
        `${r.title} ${r.author ?? ""} ${r.field ?? ""} ${r.description ?? ""}`.toLowerCase().includes(q)
      );
    }
    const field = sp.get("field")?.trim().toLowerCase();
    if (field && field !== "all") list = list.filter((r) => (r.field ?? "").toLowerCase().includes(field));
    const rt = sp.get("resourceType");
    if (rt && rt !== "ALL") list = list.filter((r) => r.resourceType === rt);
    return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
  }

  const resIdMatch = p.match(/^\/resources\/(\d+)$/);
  if (resIdMatch) {
    const id = Number(resIdMatch[1]);
    const r = db.resources.find((x) => x.id === id);
    if (!r) return errorResponse(404, "Resource not found.");
    if (method === "GET") return jsonResponse(r);
    if (method === "DELETE") {
      if (!user || (r.uploader?.id !== user.id && !user.roles.includes("ADMIN"))) return errorResponse(403, "Forbidden.");
      db.resources = db.resources.filter((x) => x.id !== id);
      persistDb();
      return jsonResponse({}, 204);
    }
  }

  // ─── Webinars ───────────────────────────────────────────────────────────────
  if (p === "/webinars/registrations/me" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    return jsonResponse(db.webinarRegistrations.filter((r) => r.userId === user.id));
  }

  const webRegMatch = p.match(/^\/webinars\/(\d+)\/(register|cancel)$/);
  if (webRegMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to register for webinars.");
    const webId = Number(webRegMatch[1]);
    const action = webRegMatch[2];
    const w = db.webinars.find((x) => x.id === webId);
    if (!w) return errorResponse(404, "Webinar not found.");
    let reg = db.webinarRegistrations.find((r) => r.userId === user.id && r.webinar.id === webId);
    if (reg) {
      reg.status = action === "cancel" ? "CANCELED" : "REGISTERED";
    } else {
      reg = {
        id: nextId(db.webinarRegistrations),
        userId: user.id,
        status: action === "cancel" ? "CANCELED" : "REGISTERED",
        webinar: { id: w.id, title: w.title, scheduledAt: w.scheduledAt },
        createdAt: new Date().toISOString(),
      };
      db.webinarRegistrations.unshift(reg);
    }
    persistDb();
    return jsonResponse(reg);
  }

  if (p === "/webinars") {
    if (method === "GET") {
      let list = [...db.webinars];
      const q = sp.get("q")?.trim().toLowerCase();
      if (q) {
        list = list.filter((w) =>
          `${w.title} ${w.description ?? ""} ${w.speakerAffiliation ?? ""} ${w.host?.fullName ?? ""}`.toLowerCase().includes(q)
        );
      }
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["FACULTY", "UNIVERSITY_REP", "FUNDER", "ADMIN"])) {
        return errorResponse(403, "Host role required.");
      }
      const created = {
        id: nextId(db.webinars),
        title: String(body.title ?? "New Colloquium"),
        description: body.description ?? "",
        scheduledAt: body.scheduledAt ?? isoOffsetDays(14),
        durationMinutes: Number(body.durationMinutes ?? 60),
        status: body.status ?? "SCHEDULED",
        meetingLink: body.meetingLink ?? "https://insightnest.org/colloquium-live",
        host: { id: user.id, fullName: user.fullName },
        speakerAffiliation: body.speakerAffiliation ?? db.scholarlyProfiles[user.id]?.institution ?? null,
        imageUrl: body.imageUrl ?? null,
        createdAt: new Date().toISOString(),
      };
      db.webinars.unshift(created);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const webIdMatch = p.match(/^\/webinars\/(\d+)$/);
  if (webIdMatch) {
    const id = Number(webIdMatch[1]);
    const w = db.webinars.find((x) => x.id === id);
    if (!w) return errorResponse(404, "Webinar not found.");
    if (method === "GET") return jsonResponse(w);
    if (method === "PUT") {
      if (!user || !hasAnyRole(user, ["FACULTY", "UNIVERSITY_REP", "FUNDER", "ADMIN"])) return errorResponse(403, "Forbidden.");
      Object.assign(w, body, { id });
      persistDb();
      return jsonResponse(w);
    }
  }

  // ─── Saved Items ────────────────────────────────────────────────────────────
  if (p === "/saved-items") {
    if (!user) return errorResponse(401, "Please sign in to access saved items.");
    if (method === "GET") {
      return jsonResponse(db.savedItems.filter((s) => s.userId === user.id));
    }
    if (method === "POST") {
      const itemType = String(body.itemType) as SavedItemType;
      const itemId = Number(body.itemId);
      const existing = db.savedItems.find(
        (s) => s.userId === user.id && s.itemType === itemType && s.itemId === itemId
      );
      if (existing) return jsonResponse(existing);
      let title = "Saved Item";
      let subtitle: string | null = null;
      let deadline: string | null = null;
      let route: string | null = null;
      if (itemType === "UNIVERSITY") {
        const u = db.universities.find((x) => x.id === itemId);
        if (u) { title = u.name; subtitle = `${u.city}, ${u.country}`; route = `#/universities/${u.id}`; }
      } else if (itemType === "PROGRAM") {
        const pr = db.programs.find((x) => x.id === itemId);
        if (pr) { title = pr.name; subtitle = pr.university?.name ?? null; deadline = pr.applicationDeadline ?? null; route = `#/programs/${pr.id}`; }
      } else if (itemType === "SCHOLARSHIP") {
        const s = db.scholarships.find((x) => x.id === itemId);
        if (s) { title = s.title; subtitle = s.funder ?? null; deadline = s.deadline ?? null; route = `#/scholarships/${s.id}`; }
      } else if (itemType === "RESEARCH_PROJECT") {
        const pr = db.researchProjects.find((x) => x.id === itemId);
        if (pr) { title = pr.title; subtitle = pr.institution ?? null; deadline = pr.deadline ?? null; route = `#/research/${pr.id}`; }
      } else if (itemType === "FUNDING_CAMPAIGN") {
        const c = db.fundingCampaigns.find((x) => x.id === itemId);
        if (c) { title = c.title; subtitle = c.institution ?? null; deadline = c.deadline ?? null; route = `#/funding/${c.id}`; }
      } else if (itemType === "RESOURCE") {
        const r = db.resources.find((x) => x.id === itemId);
        if (r) { title = r.title; subtitle = r.author ?? null; route = `#/resources/${r.id}`; }
      } else if (itemType === "WEBINAR") {
        const w = db.webinars.find((x) => x.id === itemId);
        if (w) { title = w.title; subtitle = w.speakerAffiliation ?? null; deadline = w.scheduledAt ?? null; route = `#/webinars/${w.id}`; }
      } else if (itemType === "BLOG_POST") {
        const b = db.blogs.find((x) => x.id === itemId);
        if (b) { title = b.title; subtitle = b.author?.fullName ?? null; route = `#/blogs/${b.id}`; }
      } else if (itemType === "VENUE") {
        const v = db.academicVenues.find((x) => x.id === itemId);
        if (v) { title = v.name; subtitle = v.publisher ?? null; deadline = v.nextDeadline ?? null; route = "#/publishing"; }
      }
      const created = {
        id: nextId(db.savedItems),
        userId: user.id,
        itemType,
        itemId,
        title,
        subtitle,
        deadline,
        route,
        createdAt: new Date().toISOString(),
      };
      db.savedItems.unshift(created);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const savedDelMatch = p.match(/^\/saved-items\/(\d+)$/);
  if (savedDelMatch && method === "DELETE") {
    if (!user) return errorResponse(401, "Please sign in.");
    const id = Number(savedDelMatch[1]);
    db.savedItems = db.savedItems.filter((s) => !(s.id === id && s.userId === user.id));
    persistDb();
    return jsonResponse({}, 204);
  }

  // ─── Notifications ──────────────────────────────────────────────────────────
  if (p === "/notifications/read-all" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const now = new Date().toISOString();
    db.notifications.filter((n) => n.userId === user.id && !n.readAt).forEach((n) => { n.readAt = now; });
    persistDb();
    return jsonResponse({}, 204);
  }

  const notifReadMatch = p.match(/^\/notifications\/(\d+)\/read$/);
  if (notifReadMatch && method === "PATCH") {
    if (!user) return errorResponse(401, "Please sign in.");
    const n = db.notifications.find((x) => x.id === Number(notifReadMatch[1]) && x.userId === user.id);
    if (!n) return errorResponse(404, "Notification not found.");
    n.readAt = new Date().toISOString();
    persistDb();
    return jsonResponse(n);
  }

  if (p === "/notifications" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    const mine = db.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    return jsonResponse(paginate(mine, sp.get("page"), sp.get("size")));
  }

  // ─── Direct Messages & Faculty-Private Priority Inbox ───────────────────────
  if (p === "/messages/unread-count" && method === "GET") {
    if (!user) return jsonResponse({ unreadCount: 0 });
    const unreadCount = db.conversations
      .filter((c) => c.initiatorId === user.id || c.recipientId === user.id)
      .reduce((sum, c) => sum + (c.unreadByUser[user.id] ?? 0), 0);
    return jsonResponse({ unreadCount });
  }

  const msgReplyMatch = p.match(/^\/messages\/(\d+)\/reply$/);
  if (msgReplyMatch && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const conv = db.conversations.find((c) => c.id === Number(msgReplyMatch[1]));
    if (!conv || (conv.initiatorId !== user.id && conv.recipientId !== user.id)) {
      return errorResponse(404, "Conversation not found.");
    }
    const msg = {
      id: nextId(conv.messages),
      body: String(body.body ?? ""),
      sender: { id: user.id, fullName: user.fullName, roles: user.roles },
      sentAt: new Date().toISOString(),
      readByRecipient: false,
    };
    conv.messages.push(msg);
    conv.lastMessageAt = msg.sentAt;
    conv.lastPreview = msg.body.slice(0, 140);
    const otherId = conv.initiatorId === user.id ? conv.recipientId : conv.initiatorId;
    conv.unreadByUser[otherId] = (conv.unreadByUser[otherId] ?? 0) + 1;
    persistDb();
    return jsonResponse(msg, 201);
  }

  const msgIdMatch = p.match(/^\/messages\/(\d+)$/);
  if (msgIdMatch && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in.");
    const conv = db.conversations.find((c) => c.id === Number(msgIdMatch[1]));
    if (!conv || (conv.initiatorId !== user.id && conv.recipientId !== user.id)) {
      return errorResponse(404, "Conversation not found.");
    }
    conv.unreadByUser[user.id] = 0;
    persistDb();
    return jsonResponse(buildConversationDto(db, conv, user, true));
  }

  if (p === "/messages") {
    if (!user) return errorResponse(401, "Please sign in to access messages.");
    if (method === "GET") {
      let list = db.conversations
        .filter((c) => c.initiatorId === user.id || c.recipientId === user.id)
        .map((c) => buildConversationDto(db, c, user, false));
      const filter = sp.get("filter");
      if (filter === "PRIORITY") list = list.filter((c) => c.facultyPriority?.priorityQualified);
      if (filter === "UNREAD") list = list.filter((c) => (c.unreadCount ?? 0) > 0);
      list.sort((a, b) => {
        const pa = a.facultyPriority?.priorityQualified ? 1 : 0;
        const pb = b.facultyPriority?.priorityQualified ? 1 : 0;
        if (pa !== pb) return pb - pa;
        const sa = a.facultyPriority?.priorityScore ?? 0;
        const sb = b.facultyPriority?.priorityScore ?? 0;
        if (pa === 1 && sa !== sb) return sb - sa;
        return (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "");
      });
      return jsonResponse(paginate(list, sp.get("page"), sp.get("size")));
    }
    if (method === "POST") {
      const recipient =
        (body.recipientId != null ? db.users.find((u) => u.id === Number(body.recipientId)) : null) ??
        (body.recipientEmail
          ? db.users.find((u) => u.email.toLowerCase() === String(body.recipientEmail).trim().toLowerCase())
          : null);
      if (!recipient) return errorResponse(404, "Recipient not found.");
      if (recipient.id === user.id) return errorResponse(400, "You cannot message yourself.");

      // Respect DM privacy setting
      const recPrefs = db.preferences[recipient.id];
      if (
        recPrefs?.allowDirectMessages === "FOLLOWING_ONLY" &&
        !user.roles.includes("ADMIN") &&
        !db.follows.some((f) => f.followerId === recipient.id && f.followeeId === user.id)
      ) {
        return errorResponse(403, `${recipient.fullName} restricts direct messages to scholars they follow.`);
      }

      // Enforce faculty reading gate when a learner initiates contact with faculty
      if (recipient.roles.includes("FACULTY") && user.roles.includes("LEARNER")) {
        const gate = computeGateStatus(db, recipient.id, user.id);
        if (!gate.dmUnlocked) {
          return errorResponse(
            403,
            `Complete the ${gate.missingMaterials.length} required reading(s) in ${recipient.fullName}'s Faculty Hub before messaging.`
          );
        }
      }

      const now = new Date().toISOString();
      const firstMsg = {
        id: 1,
        body: String(body.body ?? ""),
        sender: { id: user.id, fullName: user.fullName, roles: user.roles },
        sentAt: now,
        readByRecipient: false,
      };
      const conv = {
        id: nextId(db.conversations),
        subject: String(body.subject ?? "Academic Inquiry"),
        initiatorId: user.id,
        recipientId: recipient.id,
        interviewSessionId: body.interviewSessionId ?? null,
        unreadByUser: { [user.id]: 0, [recipient.id]: 1 },
        createdAt: now,
        lastMessageAt: now,
        lastPreview: firstMsg.body.slice(0, 140),
        messages: [firstMsg],
      };
      db.conversations.unshift(conv);
      persistDb();
      return jsonResponse(buildConversationDto(db, conv, user, true), 201);
    }
  }

  // ─── FAQs & Contact ─────────────────────────────────────────────────────────
  if (p === "/faqs") {
    if (method === "GET") return jsonResponse(db.faqs.filter((f) => f.active !== false));
    if (method === "POST") {
      if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
      const created = { id: nextId(db.faqs), question: String(body.question ?? ""), answer: String(body.answer ?? ""), active: true };
      db.faqs.push(created);
      persistDb();
      return jsonResponse(created, 201);
    }
  }

  const faqIdMatch = p.match(/^\/faqs\/(\d+)$/);
  if (faqIdMatch && method === "PUT") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    const f = db.faqs.find((x) => x.id === Number(faqIdMatch[1]));
    if (!f) return errorResponse(404, "FAQ not found.");
    Object.assign(f, body);
    persistDb();
    return jsonResponse(f);
  }

  if (p === "/contact") {
    if (method === "POST") {
      const created = {
        id: nextId(db.contactMessages),
        name: String(body.name ?? ""),
        email: String(body.email ?? ""),
        subject: String(body.subject ?? ""),
        message: String(body.message ?? ""),
        status: "NEW",
        createdAt: new Date().toISOString(),
      };
      db.contactMessages.unshift(created);
      persistDb();
      return jsonResponse({}, 204);
    }
    if (method === "GET") {
      if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
      return jsonResponse(paginate(db.contactMessages, sp.get("page"), sp.get("size")));
    }
  }

  const contactStatusMatch = p.match(/^\/contact\/(\d+)\/status$/);
  if (contactStatusMatch && method === "PATCH") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    const m = db.contactMessages.find((x) => x.id === Number(contactStatusMatch[1]));
    if (!m) return errorResponse(404, "Message not found.");
    m.status = body.status;
    persistDb();
    return jsonResponse(m);
  }

  // ─── Discovery & Classical ML ───────────────────────────────────────────────
  if (p === "/discovery/search" && method === "GET") {
    return jsonResponse(
      handleDiscoverySearch(db, {
        q: sp.get("q") ?? "",
        type: sp.get("type") ?? "ALL",
        limit: sp.get("limit") ? Number(sp.get("limit")) : 30,
        offset: sp.get("offset") ? Number(sp.get("offset")) : 0,
      })
    );
  }

  const uniRecMatch = p.match(/^\/discovery\/universities\/(\d+)\/recommendations$/);
  if (uniRecMatch && method === "GET") {
    return jsonResponse(handleUniversityRecommendations(db, Number(uniRecMatch[1]), user?.id ?? null));
  }

  if (p === "/ml/vector-status" && method === "GET") {
    return jsonResponse(handleVectorStatus(db));
  }

  const mlSimMatch = p.match(/^\/ml\/similar\/([^/]+)\/(\d+)$/);
  if (mlSimMatch && method === "GET") {
    return jsonResponse(
      handleSimilarEntities(db, decodeURIComponent(mlSimMatch[1]), Number(mlSimMatch[2]), Number(sp.get("limit") ?? 4))
    );
  }

  if (p === "/ml/clusters" && method === "GET") {
    return jsonResponse(handleResearchClusters(db, Number(sp.get("k") ?? 4)));
  }

  if (p === "/ml/admission-readiness" && method === "POST") {
    const hasWhatIf =
      body.hypotheticalCgpa != null ||
      body.hypotheticalIelts != null ||
      (body.extraPublications ?? 0) > 0 ||
      (body.extraProjects ?? 0) > 0;
    if (!user && hasWhatIf) {
      const gate = consumeGuestComputeQuota("Admission Readiness Simulator");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    const sub = user ? db.subscriptions[user.id] : null;
    const isPro = Boolean(sub?.isPro && sub?.active);
    return jsonResponse(handleAdmissionReadiness(db, body as any, user?.id ?? null, isPro));
  }

  if (p === "/ml/classify-text" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Discipline Classifier");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    return jsonResponse(handleClassifyText(body as any));
  }

  // ─── Embedded AI Workflows ──────────────────────────────────────────────────
  if (p === "/ai-workflows/paper-synthesis" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Paper Methodology Synthesis");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    const res = handlePaperSynthesis(db, body as any, user?.id ?? null);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  if (p === "/ai-workflows/correspondence-copilot" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to use Correspondence Copilot.");
    const res = handleCorrespondenceCopilot(db, body as any, user.id);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  if (p === "/ai-workflows/application-critic" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("SOP & Programme Fit Critic");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    const res = handleApplicationCritic(db, body as any, user?.id ?? null);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  if (p === "/ai-workflows/grant-diligence" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Grant Due-Diligence Auditor");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    const res = handleGrantDiligence(db, body as any, user?.id ?? null);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  if (p === "/ai-workflows/forum-grounding" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Forum Vector-RAG Grounding");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    const res = handleForumGrounding(db, body as any, user?.id ?? null);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  if (p === "/ai-workflows/rebuttal-matrix" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in to build a Reviewer Rebuttal Matrix.");
    const res = handleRebuttalMatrix(db, body as any, user.id);
    if (res.status === 200) persistDb();
    return jsonResponse(res.body, res.status);
  }

  // ─── Scholar Agents ─────────────────────────────────────────────────────────
  if (p === "/agent/counsellor" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Academic Counsellor");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    return jsonResponse(handleAgentCounsellor(db, body as any, user?.id ?? null));
  }

  if (p === "/agent/matchmaker" && method === "GET") {
    return jsonResponse(handleAgentMatchmaker(db, user?.id ?? null));
  }

  if (p === "/agent/librarian" && method === "POST") {
    if (!user) {
      const gate = consumeGuestComputeQuota("Archive Librarian");
      if (!gate.allowed) return errorResponse(401, gate.message ?? "Sign in to continue.");
    }
    return jsonResponse(handleAgentLibrarian(db, body as any));
  }

  if (p === "/agent/digest" && method === "GET") {
    if (!user) return errorResponse(401, "Please sign in to view your Deadline Sentinel digest.");
    return jsonResponse(handleAgentDigest(db, user.id));
  }

  if (p === "/agent/sentinel/run" && method === "POST") {
    if (!user) return errorResponse(401, "Please sign in.");
    const digest = handleAgentDigest(db, user.id);
    db.notifications.unshift({
      id: nextId(db.notifications),
      userId: user.id,
      title: "Deadline Sentinel Digest Ready",
      message: `${digest.urgent.length} urgent deadline(s) and ${digest.approaching.length} approaching opportunities identified.`,
      readAt: null,
      createdAt: new Date().toISOString(),
    });
    persistDb();
    return jsonResponse(digest);
  }

  // ─── Admin Stats, Audit & AI Cascade Studio ─────────────────────────────────
  if (p === "/admin/stats" && method === "GET") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    return jsonResponse({
      users: db.users.length,
      universities: db.universities.length,
      programs: db.programs.length,
      scholarships: db.scholarships.length,
      researchProjects: db.researchProjects.length,
      resources: db.resources.length,
      webinars: db.webinars.length,
      threads: db.forumThreads.length,
      fundingCampaigns: db.fundingCampaigns.length,
      academicVenues: db.academicVenues.length,
      blogPosts: db.blogs.length,
      facultyProfiles: db.users.filter((u) => u.roles.includes("FACULTY")).length,
      pendingProgramApplications: db.programApplications.filter((a) => a.status === "PENDING").length,
      pendingScholarshipApplications: db.scholarshipApplications.filter((a) => a.status === "PENDING").length,
      pendingJoinRequests: db.researchRequests.filter((r) => r.status === "PENDING").length,
      newContactMessages: db.contactMessages.filter((m) => m.status === "NEW").length,
    });
  }

  if (p === "/admin/audit-logs" && method === "GET") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    return jsonResponse(paginate(db.auditLogs, sp.get("page"), sp.get("size")));
  }

  if (p === "/admin/test-users" && method === "DELETE") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    return jsonResponse({ deletedUsers: 0 });
  }

  if (p === "/admin/ai-config") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    if (method === "GET") return jsonResponse(db.adminAiConfig);
    if (method === "PUT") {
      const req = body as UpdateAdminAiConfigRequest;
      const cfg: AdminAiConfigDto = db.adminAiConfig;
      if (req.enabled !== undefined) cfg.enabled = req.enabled;
      if (req.providerOrder) cfg.providerOrder = req.providerOrder;
      if (req.geminiModels) cfg.geminiModels = req.geminiModels;
      if (req.groqModels) cfg.groqModels = req.groqModels;
      if (req.temperature !== undefined) cfg.temperature = req.temperature;
      if (req.timeoutSeconds !== undefined) cfg.timeoutSeconds = req.timeoutSeconds;
      if (req.clearGeminiPrimaryKey) { cfg.geminiPrimaryConfigured = false; cfg.geminiPrimaryKeyMasked = null; }
      else if (req.geminiPrimaryKey) { cfg.geminiPrimaryConfigured = true; cfg.geminiPrimaryKeyMasked = `AIza••••${req.geminiPrimaryKey.slice(-4)}`; }
      if (req.clearGeminiFallbackKey) { cfg.geminiFallbackConfigured = false; cfg.geminiFallbackKeyMasked = null; }
      else if (req.geminiFallbackKey) { cfg.geminiFallbackConfigured = true; cfg.geminiFallbackKeyMasked = `AIza••••${req.geminiFallbackKey.slice(-4)}`; }
      if (req.clearGroqPrimaryKey) { cfg.groqPrimaryConfigured = false; cfg.groqPrimaryKeyMasked = null; }
      else if (req.groqPrimaryKey) { cfg.groqPrimaryConfigured = true; cfg.groqPrimaryKeyMasked = `gsk_••••${req.groqPrimaryKey.slice(-4)}`; }
      if (req.clearGroqFallbackKey) { cfg.groqFallbackConfigured = false; cfg.groqFallbackKeyMasked = null; }
      else if (req.groqFallbackKey) { cfg.groqFallbackConfigured = true; cfg.groqFallbackKeyMasked = `gsk_••••${req.groqFallbackKey.slice(-4)}`; }
      cfg.updatedAt = new Date().toISOString();
      pushAudit(db, user, "AI_CONFIG_UPDATED", "ADMIN_AI_CONFIG", 1, `Providers: ${cfg.providerOrder.join(" -> ")}`);
      persistDb();
      return jsonResponse(cfg);
    }
  }

  if (p === "/admin/ai-config/test" && method === "POST") {
    if (!user || !hasAnyRole(user, ["ADMIN"])) return errorResponse(403, "Admin role required.");
    const probe = handleAdminAiProbe(db);
    db.adminAiConfig.totalCallsSucceeded += 1;
    db.adminAiConfig.lastActiveProvider = probe.resolvedProvider;
    db.adminAiConfig.lastActiveModel = probe.resolvedModel;
    persistDb();
    return jsonResponse(probe);
  }

  return errorResponse(404, `Endpoint not found in static catalog: ${method} ${p}`);
}

export async function staticDownloadUrl(path: string): Promise<string> {
  const db = getDb();
  const url = new URL(path, "https://insightnest.static");
  const p = url.pathname;
  const user = getCurrentUser(db);

  // Copyright-Safe DOI Policy: raw faculty private PDFs are restricted strictly to the owning faculty/admin
  const facMatDownload = p.match(/^\/faculty\/materials\/(\d+)\/download$/);
  if (facMatDownload) {
    const mat = db.facultyMaterials.find((m) => m.id === Number(facMatDownload[1]));
    if (!mat) throw new Error("Material not found.");
    if (!user || (mat.facultyId !== user.id && !user.roles.includes("ADMIN"))) {
      throw new Error(
        "Private faculty PDFs are stored strictly for AI comprehension verification. Please open the official DOI link to view the published article."
      );
    }
    return generateStaticPdfBlobUrl(mat.title, [
      `Author / PI: ${mat.facultyName}`,
      `Venue: ${mat.venue ?? "Manuscript"} (${mat.publicationYear ?? 2026})`,
      `DOI: ${mat.doi ?? "Pending"}`,
      "",
      "Abstract:",
      ...mat.summary.match(/.{1,86}/g) ?? [mat.summary],
      "",
      "Section Outline:",
      ...mat.sectionOutline,
    ]);
  }

  const resDownload = p.match(/^\/resources\/(\d+)\/download$/);
  if (resDownload) {
    const res = db.resources.find((r) => r.id === Number(resDownload[1]));
    if (!res) throw new Error("Resource not found.");
    if (res.publicAccess === false && !user) {
      throw new Error("Please sign in to access this members-only archive resource.");
    }
    const ext = (res.fileName ?? "").split(".").pop()?.toLowerCase() ?? "pdf";
    if (["txt", "md", "csv", "json"].includes(ext)) {
      const content =
        res.previewText ??
        `# ${res.title}\nAuthor: ${res.author ?? "InsightNest Archive"}\nField: ${res.field ?? "General"}\n\n${res.description ?? ""}`;
      return generateStaticTextBlobUrl(content);
    }
    const lines = [
      `Author: ${res.author ?? "InsightNest Scholarly Archive"}`,
      `Field: ${res.field ?? "Interdisciplinary"} | Year: ${res.year ?? 2026} | Pages: ${res.pages ?? 20}`,
      "",
      ...(res.description?.match(/.{1,86}/g) ?? []),
      "",
      ...(res.previewText?.split(/\r?\n/).slice(0, 14) ?? []),
    ];
    return generateStaticPdfBlobUrl(res.title, lines);
  }

  return generateStaticPdfBlobUrl("InsightNest Document", ["Static archive preview document."]);
}
