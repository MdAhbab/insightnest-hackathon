import { apiPost } from "./client";

export interface RelatedLibraryItemDto {
  id: number;
  title: string;
  route: string;
  similarityPercent: number;
}

export interface PaperSynthesisResponse {
  materialId: number;
  materialTitle: string;
  providerUsed: string;
  agentSteps: string[];
  methodologicalThesis: string;
  keyAssumptions: string[];
  vulnerableEdgeCases: string[];
  vivaPrepQuestions: string[];
  relatedLibraryResources: RelatedLibraryItemDto[];
  remainingCredits?: number | null;
}

export interface CorrespondenceCopilotResponse {
  mode: "CANDIDATE_OUTREACH" | "FACULTY_FIT_SUMMARY" | string;
  providerUsed: string;
  agentSteps: string[];
  headlineSummary: string;
  suggestedSubject?: string | null;
  draftedMessage: string;
  talkingPoints: string[];
  remainingCredits?: number | null;
}

export interface RecommendedLabOrFacultyDto {
  name: string;
  subtitle: string;
  route: string;
}

export interface ApplicationCriticResponse {
  providerUsed: string;
  agentSteps: string[];
  overallScore: number;
  specificityScore: number;
  alignmentScore: number;
  evidenceScore: number;
  mlReadinessPercent: number;
  recommendedFacultyOrLabs: RecommendedLabOrFacultyDto[];
  strengths: string[];
  revisionActions: string[];
  polishedOpeningExcerpt: string;
  remainingCredits?: number | null;
}

export interface GrantMilestoneCheckDto {
  milestoneTitle: string;
  verificationCheck: string;
}

export interface ComparableCampaignDto {
  id: number;
  title: string;
  similarityPercent: number;
  route: string;
}

export interface GrantDiligenceResponse {
  campaignId: number;
  providerUsed: string;
  agentSteps: string[];
  diligenceVerdict: string;
  verifiabilityScore: number;
  budgetEfficiencyNote: string;
  strengths: string[];
  riskFlags: string[];
  milestoneChecks: GrantMilestoneCheckDto[];
  funderQuestions: string[];
  comparableCampaigns: ComparableCampaignDto[];
  remainingCredits?: number | null;
}

export interface CitedArchiveSourceDto {
  index: number;
  entityType: string;
  entityId: number;
  title: string;
  subtitle: string;
  route: string;
  similarityPercent: number;
}

export interface ForumGroundingResponse {
  threadId: number;
  providerUsed: string;
  agentSteps: string[];
  synthesizedReply: string;
  methodologicalChecklist: string[];
  citedSources: CitedArchiveSourceDto[];
  remainingCredits?: number | null;
}

export interface RebuttalRowDto {
  pointId: string;
  reviewerConcern: string;
  severity: string;
  diplomaticResponse: string;
  manuscriptChange: string;
}

export interface RebuttalMatrixResponse {
  providerUsed: string;
  agentSteps: string[];
  executiveSummary: string;
  rows: RebuttalRowDto[];
  coverNoteToEditor: string;
  remainingCredits?: number | null;
}

export function aiSynthesizePaper(payload: {
  materialId: number;
}): Promise<PaperSynthesisResponse> {
  return apiPost<PaperSynthesisResponse>("/ai-workflows/paper-synthesis", payload);
}

export function aiCorrespondenceCopilot(payload: {
  mode: "CANDIDATE_OUTREACH" | "FACULTY_FIT_SUMMARY";
  facultyId?: number;
  conversationId?: number;
  draftContext?: string;
}): Promise<CorrespondenceCopilotResponse> {
  return apiPost<CorrespondenceCopilotResponse>("/ai-workflows/correspondence-copilot", payload);
}

export function aiCritiqueApplication(payload: {
  targetType: "PROGRAM" | "SCHOLARSHIP";
  targetId: number;
  statementText: string;
  highlightsText?: string;
}): Promise<ApplicationCriticResponse> {
  return apiPost<ApplicationCriticResponse>("/ai-workflows/application-critic", payload);
}

export function aiAuditGrantDiligence(payload: {
  campaignId: number;
  focusArea?: string;
}): Promise<GrantDiligenceResponse> {
  return apiPost<GrantDiligenceResponse>("/ai-workflows/grant-diligence", payload);
}

export function aiGroundForumThread(payload: {
  threadId: number;
  draftPerspective?: string;
}): Promise<ForumGroundingResponse> {
  return apiPost<ForumGroundingResponse>("/ai-workflows/forum-grounding", payload);
}

export function aiBuildRebuttalMatrix(payload: {
  manuscriptTitle: string;
  abstractText?: string;
  targetVenue?: string;
  reviewerComments: string;
}): Promise<RebuttalMatrixResponse> {
  return apiPost<RebuttalMatrixResponse>("/ai-workflows/rebuttal-matrix", payload);
}
