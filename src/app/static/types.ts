import type { PageResponse } from "../api/client";
import type {
  AdminAiConfigDto,
} from "../api/adminAiApi";
import type {
  BlogCategory,
  BlogCommentDto,
  CommunityUserSummaryDto,
  ResearchCircleDto,
} from "../api/communityApi";
import type {
  AuditLogDto,
  ContactMessageDto,
  ConversationMessageDto,
  FacultyInboxPriorityDto,
  FacultyProfileDto,
  FaqDto,
  ForumCommentDto,
  ForumThreadDto,
  LearnerProfileDto,
  NotificationDto,
  ProgramApplicationDto,
  ProgramDto,
  ResearchProjectDto,
  ResearchRequestDto,
  ResourceDto,
  SavedItemDto,
  ScholarlyProfileDto,
  ScholarshipApplicationDto,
  ScholarshipDto,
  ShowcasePersonaDto,
  UniversityDto,
  UserDto,
  UserPreferencesDto,
  WebinarDto,
  WebinarRegistrationDto,
} from "../api/endpoints";
import type {
  CandidateReadinessDto,
  FacultyMaterialType,
  GateStatusDto,
  InterviewSessionDto,
} from "../api/facultyApi";
import type {
  BudgetItemDto,
  DisclosurePillarDto,
  DisclosureTier,
  FundingCampaignStatus,
  FundingLabUpdateDto,
  FundingType,
  FundingUserSummaryDto,
  MilestoneItemDto,
} from "../api/fundingApi";
import type {
  AcademicVenueDto,
  SubmissionPlanDto,
} from "../api/publishingApi";
import type { SubscriptionPerksDto } from "../api/subscriptionApi";

export const STATIC_AUTH_KEY = "insightnest.auth.v2";
export const STATIC_DB_KEY = "insightnest.static.db.v1";

export interface StoredUser extends UserDto {
  password?: string;
}

export interface StoredFacultyMaterial {
  id: number;
  facultyId: number;
  facultyName: string;
  title: string;
  materialType: FacultyMaterialType;
  publicationYear?: number | null;
  venue?: string | null;
  summary: string;
  keyTakeaways?: string | null;
  contentText: string;
  externalUrl?: string | null;
  doi?: string | null;
  sectionOutline: string[];
  fileName?: string | null;
  hasUploadedFile: boolean;
  requiredForContact: boolean;
  estimatedReadMinutes: number;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialReadRecord {
  userId: number;
  materialId: number;
  readAt: string;
  reflectionNote?: string | null;
  comprehensionScore?: number | null;
  reviewVerified: boolean;
  matchedSections: string[];
  judgeFeedback?: string | null;
}

export interface StoredFundingCampaign {
  id: number;
  title: string;
  tagline?: string | null;
  field?: string | null;
  institution?: string | null;
  lab?: string | null;
  researcher: FundingUserSummaryDto | null;
  linkedProjectId?: number | null;
  linkedProjectTitle?: string | null;
  goalAmountUsd: number;
  raisedAmountUsd: number;
  backersCount: number;
  status: FundingCampaignStatus;
  deadline?: string | null;
  imageUrl?: string | null;
  publicSummary?: string | null;
  budgetItems: BudgetItemDto[];
  milestones: MilestoneItemDto[];
  methodologyDisclosure?: string | null;
  ethicsAndRisksDisclosure?: string | null;
  preliminaryFindings?: string | null;
  dataRepoUrl?: string | null;
  ndaRequiredForDeepDetails: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredFundingPledge {
  id: number;
  grantRef: string;
  campaignId: number;
  funderId: number | null;
  funderName: string;
  anonymous: boolean;
  amountUsd: number;
  fundingType: FundingType;
  milestoneLabel?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface FundingNdaUnlock {
  userId: number;
  campaignId: number;
  acceptedAt: string;
}

export interface StoredBlogPost {
  id: number;
  title: string;
  summary: string;
  bodyMarkdown: string;
  category: BlogCategory;
  tags: string[];
  readMinutes: number;
  author: CommunityUserSummaryDto | null;
  institution?: string | null;
  linkedProjectId?: number | null;
  linkedProjectTitle?: string | null;
  linkedCampaignId?: number | null;
  linkedCampaignTitle?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredForumThread extends ForumThreadDto {
  upvoterIds: number[];
}

export interface StoredForumComment extends ForumCommentDto {
  threadId: number;
}

export interface StoredResource extends ResourceDto {
  previewText?: string;
}

export interface StoredSavedItem extends SavedItemDto {
  userId: number;
}

export interface StoredNotification extends NotificationDto {
  userId: number;
}

export interface StoredWebinarRegistration extends WebinarRegistrationDto {
  userId: number;
}

export interface StoredSubmissionPlan extends SubmissionPlanDto {
  userId: number;
}

export interface StoredConversation {
  id: number;
  subject: string;
  initiatorId: number;
  recipientId: number;
  interviewSessionId?: number | null;
  unreadByUser: Record<number, number>;
  createdAt: string;
  lastMessageAt: string;
  lastPreview: string;
  messages: ConversationMessageDto[];
}

export interface AtlasSeedBundle {
  universities: UniversityDto[];
  programs: ProgramDto[];
  scholarships: ScholarshipDto[];
  atlasFacultyUsers: StoredUser[];
  atlasFacultyProfiles: Record<number, FacultyProfileDto>;
  atlasScholarlyProfiles: Record<number, ScholarlyProfileDto>;
  researchProjects: ResearchProjectDto[];
  facultyMaterials: StoredFacultyMaterial[];
  academicVenues: AcademicVenueDto[];
  fundingCampaigns: StoredFundingCampaign[];
}

export interface StaticDatabase {
  personas: ShowcasePersonaDto[];
  users: StoredUser[];
  learnerProfiles: Record<number, LearnerProfileDto>;
  facultyProfiles: Record<number, FacultyProfileDto>;
  scholarlyProfiles: Record<number, ScholarlyProfileDto>;
  preferences: Record<number, UserPreferencesDto>;
  subscriptions: Record<number, SubscriptionPerksDto>;
  universities: UniversityDto[];
  programs: ProgramDto[];
  scholarships: ScholarshipDto[];
  researchProjects: ResearchProjectDto[];
  facultyMaterials: StoredFacultyMaterial[];
  materialReads: Record<string, MaterialReadRecord>;
  interviews: InterviewSessionDto[];
  academicVenues: AcademicVenueDto[];
  submissionPlans: StoredSubmissionPlan[];
  fundingCampaigns: StoredFundingCampaign[];
  fundingPledges: StoredFundingPledge[];
  fundingNdaUnlocks: FundingNdaUnlock[];
  fundingLabUpdates: FundingLabUpdateDto[];
  blogs: StoredBlogPost[];
  blogComments: BlogCommentDto[];
  blogLikes: Record<number, number[]>;
  follows: Array<{ followerId: number; followeeId: number }>;
  researchCircles: ResearchCircleDto[];
  forumThreads: StoredForumThread[];
  forumComments: StoredForumComment[];
  resources: StoredResource[];
  webinars: WebinarDto[];
  webinarRegistrations: StoredWebinarRegistration[];
  programApplications: ProgramApplicationDto[];
  scholarshipApplications: ScholarshipApplicationDto[];
  researchRequests: ResearchRequestDto[];
  savedItems: StoredSavedItem[];
  conversations: StoredConversation[];
  notifications: StoredNotification[];
  faqs: FaqDto[];
  contactMessages: ContactMessageDto[];
  auditLogs: AuditLogDto[];
  adminAiConfig: AdminAiConfigDto;
}

const DAY_MS = 86_400_000;

export function isoOffsetDays(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

export function dateOffsetDays(days: number): string {
  return isoOffsetDays(days).slice(0, 10);
}

export function nextId(items: Array<{ id?: number | null }>): number {
  let max = 0;
  for (const item of items) {
    if (typeof item.id === "number" && item.id > max) {
      max = item.id;
    }
  }
  return max + 1;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: status === 204 ? undefined : { "Content-Type": "application/json" },
  });
}

export function errorResponse(
  status: number,
  message: string,
  fieldErrors?: Record<string, string>
): Response {
  const errors = fieldErrors
    ? Object.entries(fieldErrors).map(([field, defaultMessage]) => ({ field, defaultMessage }))
    : undefined;
  return jsonResponse(
    {
      timestamp: new Date().toISOString(),
      status,
      error: status === 404 ? "Not Found" : status === 402 ? "Payment Required" : "Error",
      message,
      ...(errors ? { errors } : {}),
    },
    status
  );
}

export function paginate<T>(
  items: T[],
  pageParam?: string | null,
  sizeParam?: string | null
): PageResponse<T> {
  const size = Math.max(1, Math.min(200, Number(sizeParam ?? 20) || 20));
  const number = Math.max(0, Number(pageParam ?? 0) || 0);
  const start = number * size;
  return {
    content: items.slice(start, start + size),
    page: {
      size,
      number,
      totalElements: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / size)),
    },
  };
}

export function readKey(userId: number, materialId: number): string {
  return `${userId}:${materialId}`;
}

export function computeDisclosureBreakdown(
  c: StoredFundingCampaign,
  ndaUnlocked: boolean,
  isOwner: boolean
): { score: number; tier: DisclosureTier; breakdown: DisclosurePillarDto[] } {
  const deepVisible = !c.ndaRequiredForDeepDetails || ndaUnlocked || isOwner;
  const hasSummary = Boolean(c.publicSummary && c.publicSummary.trim().length >= 40);
  const hasBudget = Array.isArray(c.budgetItems) && c.budgetItems.length >= 2;
  const hasMilestones = Array.isArray(c.milestones) && c.milestones.length >= 2;
  const hasMethodology = Boolean(c.methodologyDisclosure && c.methodologyDisclosure.trim().length >= 40);
  const hasEthics = Boolean(c.ethicsAndRisksDisclosure && c.ethicsAndRisksDisclosure.trim().length >= 25);
  const hasFindings = Boolean(c.preliminaryFindings && c.preliminaryFindings.trim().length >= 25);
  const hasRepo = Boolean(c.dataRepoUrl && c.dataRepoUrl.trim().length >= 8);

  const pillars: DisclosurePillarDto[] = [
    {
      key: "summary",
      level: 1,
      label: "Public Scientific Abstract",
      maxPoints: 15,
      earnedPoints: hasSummary ? 15 : 5,
      disclosed: hasSummary,
      ndaProtected: false,
      detail: hasSummary ? "Clear public rationale and scientific scope published." : "Brief summary provided.",
    },
    {
      key: "budget",
      level: 1,
      label: "Itemized Line-Item Budget",
      maxPoints: 20,
      earnedPoints: hasBudget ? 20 : 0,
      disclosed: hasBudget,
      ndaProtected: false,
      detail: hasBudget ? `${c.budgetItems.length} transparent budget line items disclosed.` : "Budget table incomplete.",
    },
    {
      key: "milestones",
      level: 2,
      label: "Tranche Milestone Deliverables",
      maxPoints: 20,
      earnedPoints: hasMilestones ? 20 : 0,
      disclosed: hasMilestones,
      ndaProtected: false,
      detail: hasMilestones ? `${c.milestones.length} auditable milestone gates defined.` : "Milestone plan pending.",
    },
    {
      key: "methodology",
      level: 2,
      label: "Experimental Protocol & Methodology",
      maxPoints: 15,
      earnedPoints: hasMethodology ? 15 : 0,
      disclosed: hasMethodology,
      ndaProtected: Boolean(c.ndaRequiredForDeepDetails && !deepVisible),
      detail: hasMethodology
        ? deepVisible
          ? "Full experimental design and validation protocol visible."
          : "Filed under Non-Commercial Research NDA; 1-click unlock available."
        : "Methodology notes pending.",
    },
    {
      key: "ethics",
      level: 3,
      label: "Ethics, Biosafety & Risk Mitigation",
      maxPoints: 10,
      earnedPoints: hasEthics ? 10 : 0,
      disclosed: hasEthics,
      ndaProtected: Boolean(c.ndaRequiredForDeepDetails && !deepVisible),
      detail: hasEthics ? "IRB / environmental governance and failure mitigation documented." : "Risk register pending.",
    },
    {
      key: "findings",
      level: 3,
      label: "Preliminary Pilot Evidence",
      maxPoints: 10,
      earnedPoints: hasFindings ? 10 : 0,
      disclosed: hasFindings,
      ndaProtected: Boolean(c.ndaRequiredForDeepDetails && !deepVisible),
      detail: hasFindings ? "Baseline measurements or pilot trials attached." : "Pilot data not yet posted.",
    },
    {
      key: "repo",
      level: 4,
      label: "Open Data & Code Repository",
      maxPoints: 10,
      earnedPoints: hasRepo ? 10 : 0,
      disclosed: hasRepo,
      ndaProtected: false,
      detail: hasRepo ? "Public reproducibility repository linked." : "Repository link pending.",
    },
  ];

  const score = pillars.reduce((sum, p) => sum + p.earnedPoints, 0);
  const tier: DisclosureTier =
    score >= 90 ? "OPEN_SCIENCE" : score >= 75 ? "VERIFIED" : score >= 55 ? "STRUCTURED" : "BASIC";
  return { score, tier, breakdown: pillars };
}

export function computeGateStatus(
  db: StaticDatabase,
  facultyId: number,
  viewerId: number | null
): GateStatusDto {
  const faculty = db.users.find((u) => u.id === facultyId);
  const facultyName = faculty?.fullName ?? "Faculty Member";
  const required = db.facultyMaterials.filter(
    (m) => m.facultyId === facultyId && m.requiredForContact
  );
  if (viewerId == null || viewerId === facultyId) {
    return {
      facultyId,
      facultyName,
      requiredCount: required.length,
      readCount: viewerId === facultyId ? required.length : 0,
      dmUnlocked: viewerId === facultyId || required.length === 0,
      missingMaterials:
        viewerId === facultyId
          ? []
          : required.map((m) => ({ id: m.id, title: m.title, materialType: m.materialType })),
    };
  }
  const missing = required.filter((m) => !db.materialReads[readKey(viewerId, m.id)]);
  const readCount = required.length - missing.length;
  return {
    facultyId,
    facultyName,
    requiredCount: required.length,
    readCount,
    dmUnlocked: missing.length === 0,
    missingMaterials: missing.map((m) => ({
      id: m.id,
      title: m.title,
      materialType: m.materialType,
    })),
  };
}

export function computeCandidateReadiness(
  db: StaticDatabase,
  facultyId: number,
  candidateId: number
): CandidateReadinessDto {
  const gate = computeGateStatus(db, facultyId, candidateId);
  const completedInterviews = db.interviews
    .filter((s) => s.facultyId === facultyId && s.candidateId === candidateId && s.status === "COMPLETED")
    .sort((a, b) => (b.overallScore ?? 0) - (a.overallScore ?? 0));
  const best = completedInterviews[0];
  return {
    gateReadCount: gate.readCount,
    gateRequiredCount: gate.requiredCount,
    dmUnlocked: gate.dmUnlocked,
    bestInterviewScore: best?.overallScore ?? null,
    literatureScore: best?.literatureScore ?? null,
    technicalScore: best?.technicalScore ?? null,
    alignmentScore: best?.alignmentScore ?? null,
    readinessBrief: best?.readinessBrief ?? null,
    interviewSessionId: best?.id ?? null,
  };
}

export function computeFacultyPriority(
  db: StaticDatabase,
  facultyId: number,
  candidateId: number
): FacultyInboxPriorityDto | null {
  const gate = computeGateStatus(db, facultyId, candidateId);
  const materials = db.facultyMaterials.filter((m) => m.facultyId === facultyId);
  let reflectionCount = 0;
  let verifiedCount = 0;
  for (const m of materials) {
    const rec = db.materialReads[readKey(candidateId, m.id)];
    if (rec?.reflectionNote && rec.reflectionNote.trim().length > 0) reflectionCount += 1;
    if (rec?.reviewVerified) verifiedCount += 1;
  }

  const completedInterviews = db.interviews
    .filter((s) => s.facultyId === facultyId && s.candidateId === candidateId && s.status === "COMPLETED")
    .sort((a, b) => (b.overallScore ?? 0) - (a.overallScore ?? 0));
  const best = completedInterviews[0];

  const hasVerifiedReads = gate.requiredCount === 0 || (gate.dmUnlocked && (verifiedCount > 0 || gate.readCount >= gate.requiredCount));
  const hasViva = Boolean(best && (best.overallScore ?? 0) >= 70);
  const priorityQualified = hasVerifiedReads && hasViva;

  const facultyProfile = db.facultyProfiles[facultyId];
  const learnerProfile = db.learnerProfiles[candidateId];
  const needTokens = `${facultyProfile?.researchInterests ?? ""} ${facultyProfile?.expertise ?? ""}`
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const candidateBlob = `${learnerProfile?.projects ?? ""} ${learnerProfile?.publications ?? ""} ${learnerProfile?.bio ?? ""}`.toLowerCase();
  const matchedNeeds = needTokens.filter((t) =>
    t.toLowerCase().split(/\s+/).some((w) => w.length > 3 && candidateBlob.includes(w))
  );

  const vivaScore = best?.overallScore ?? null;
  const priorityScore = priorityQualified
    ? Math.min(99, Math.round((vivaScore ?? 85) * 0.72 + Math.min(28, gate.readCount * 10 + reflectionCount * 4)))
    : Math.min(68, gate.readCount * 18 + reflectionCount * 8);

  return {
    priorityQualified,
    priorityScore,
    badgeLabel: priorityQualified ? "Priority Prep Verified" : null,
    gateReadCount: gate.readCount,
    gateRequiredCount: gate.requiredCount,
    reflectionCount,
    vivaScore,
    literatureScore: best?.literatureScore ?? null,
    technicalScore: best?.technicalScore ?? null,
    alignmentScore: best?.alignmentScore ?? null,
    interviewSessionId: best?.id ?? null,
    vivaCompletedAt: best?.completedAt ?? null,
    matchedFacultyNeeds: matchedNeeds.slice(0, 4),
    taskCompletionSummary: priorityQualified
      ? `Verified ${gate.readCount}/${gate.requiredCount} required works and scored ${vivaScore}/100 in AI Viva.`
      : gate.dmUnlocked
        ? `Completed ${gate.readCount}/${gate.requiredCount} required readings; AI Viva not yet completed.`
        : `Completed ${gate.readCount}/${gate.requiredCount} required prerequisite readings.`,
  };
}

function escapePdfText(s: string): string {
  return s.replace(/[^\x20-\x7E]/g, " ").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function generateStaticPdfBlobUrl(title: string, lines: string[]): string {
  const safeTitle = escapePdfText(title).slice(0, 82);
  const safeLines = lines.slice(0, 26).map((l) => escapePdfText(l).slice(0, 92));
  const commands = [
    "BT",
    "/F1 16 Tf 50 750 Td",
    `(${safeTitle}) Tj`,
    "/F1 10 Tf 0 -24 Td",
    "(InsightNest Open Scholarly Archive - Static Preview Document) Tj",
    "0 -18 Td",
    ...safeLines.flatMap((line) => [`(${line}) Tj`, "0 -15 Td"]),
    "ET",
  ];
  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((obj, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
}

export function generateStaticTextBlobUrl(content: string, mime = "text/plain;charset=utf-8"): string {
  return URL.createObjectURL(new Blob([content], { type: mime }));
}
