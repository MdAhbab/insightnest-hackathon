import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "./client";

export type VenueType = "JOURNAL" | "CONFERENCE";
export type SubmissionPlanStatus =
  | "PLANNING"
  | "DRAFTING"
  | "INTERNAL_REVIEW"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "REVISION"
  | "ACCEPTED";
export type AssistMode =
  | "ABSTRACT_AUDIT"
  | "COVER_LETTER"
  | "REVIEWER_CRITIQUE"
  | "KEYWORDS_AND_TITLES";

export interface AcademicVenueDto {
  id: number;
  name: string;
  shortName: string;
  venueType: VenueType;
  publisher?: string | null;
  field?: string | null;
  subfields?: string | null;
  aimsAndScope?: string | null;
  keywords: string[];
  quartileOrTier?: string | null;
  impactMetric?: string | null;
  openAccess: boolean;
  apcUsd?: number | null;
  avgReviewWeeks?: number | null;
  acceptanceRatePct?: number | null;
  nextDeadline?: string | null;
  submissionUrl?: string | null;
  formattingNotes?: string | null;
  // v3 scholarly venue metadata
  issn?: string | null;
  indexing?: string | null;
  reviewModel?: string | null;
  pageOrWordLimit?: string | null;
  templateFormat?: string | null;
  abstractDeadline?: string | null;
  waiverSummary?: string | null;
}

export interface VenueMatchRequest {
  title?: string;
  abstractText?: string;
  keywords?: string;
  venueType?: VenueType | null;
  openAccessOnly?: boolean;
  maxApcUsd?: number | null;
  limit?: number;
}

export interface VenueMatchResultDto {
  fitScore: number;
  matchedKeywords: string[];
  whyItFits: string;
  scopeAdvice: string;
  venue: AcademicVenueDto;
}

export interface VenueMatchResponseDto {
  engine: string;
  extractedKeywords: string[];
  totalCandidatesEvaluated: number;
  matches: VenueMatchResultDto[];
}

export interface PlanMilestoneDto {
  id: string;
  phase: string;
  title: string;
  dueDate: string;
  completed: boolean;
  tips: string;
}

export interface PlanChecklistItemDto {
  id: string;
  label: string;
  checked: boolean;
}

export interface SubmissionPlanDto {
  id: number;
  venueId?: number | null;
  venueName: string;
  venueType?: VenueType | null;
  manuscriptTitle: string;
  abstractText?: string | null;
  targetDeadline?: string | null;
  daysRemaining: number;
  status: SubmissionPlanStatus;
  completedMilestones: number;
  totalMilestones: number;
  progressPct: number;
  milestones: PlanMilestoneDto[];
  checklist: PlanChecklistItemDto[];
  fallbackVenueName?: string | null;
  coAuthors?: string | null;
  manuscriptUrl?: string | null;
  repositoryUrl?: string | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CreateSubmissionPlanRequest {
  venueId?: number | null;
  venueName?: string;
  venueType?: VenueType;
  manuscriptTitle: string;
  abstractText?: string;
  targetDeadline?: string | null;
  fallbackVenueName?: string | null;
  coAuthors?: string | null;
  manuscriptUrl?: string | null;
  repositoryUrl?: string | null;
  notes?: string | null;
}

export interface UpdateSubmissionPlanRequest {
  status?: SubmissionPlanStatus;
  venueId?: number | null;
  venueName?: string;
  venueType?: VenueType | null;
  manuscriptTitle?: string;
  abstractText?: string;
  targetDeadline?: string | null;
  milestones?: PlanMilestoneDto[];
  checklist?: PlanChecklistItemDto[];
  fallbackVenueName?: string | null;
  coAuthors?: string | null;
  manuscriptUrl?: string | null;
  repositoryUrl?: string | null;
  notes?: string | null;
}

export interface ResearcherAssistRequest {
  mode: AssistMode;
  title: string;
  abstractText: string;
  venueName?: string;
  notes?: string;
}

export interface ResearcherAssistResponseDto {
  mode: AssistMode;
  provider: string;
  outputMarkdown: string;
  checklistItems: string[];
  suggestedKeywords: string[];
}

export function publishingListVenues(params?: {
  q?: string;
  venueType?: VenueType | "";
  field?: string;
  openAccessOnly?: boolean;
}): Promise<AcademicVenueDto[]> {
  const sp = new URLSearchParams();
  if (params?.q?.trim()) sp.set("q", params.q.trim());
  if (params?.venueType) sp.set("venueType", params.venueType);
  if (params?.field?.trim()) sp.set("field", params.field.trim());
  if (params?.openAccessOnly) sp.set("openAccessOnly", "true");
  const qs = sp.toString();
  return apiGet<AcademicVenueDto[]>(`/publishing/venues${qs ? `?${qs}` : ""}`);
}

export function publishingCreateVenue(
  body: Partial<AcademicVenueDto>
): Promise<AcademicVenueDto> {
  return apiPost<AcademicVenueDto>("/publishing/venues", body);
}

export function publishingUpdateVenue(
  id: number,
  body: Partial<AcademicVenueDto>
): Promise<AcademicVenueDto> {
  return apiPut<AcademicVenueDto>(`/publishing/venues/${id}`, body);
}

export function publishingDeleteVenue(id: number): Promise<void> {
  return apiDelete<void>(`/publishing/venues/${id}`);
}

export function publishingMatchVenues(body: VenueMatchRequest): Promise<VenueMatchResponseDto> {
  return apiPost<VenueMatchResponseDto>("/publishing/match", body);
}

export function publishingListMyPlans(): Promise<SubmissionPlanDto[]> {
  return apiGet<SubmissionPlanDto[]>("/publishing/plans/me");
}

export function publishingCreatePlan(body: CreateSubmissionPlanRequest): Promise<SubmissionPlanDto> {
  return apiPost<SubmissionPlanDto>("/publishing/plans", body);
}

export function publishingUpdatePlan(
  id: number,
  body: UpdateSubmissionPlanRequest
): Promise<SubmissionPlanDto> {
  return apiPatch<SubmissionPlanDto>(`/publishing/plans/${id}`, body);
}

export function publishingDeletePlan(id: number): Promise<void> {
  return apiDelete<void>(`/publishing/plans/${id}`);
}

export function publishingAssist(body: ResearcherAssistRequest): Promise<ResearcherAssistResponseDto> {
  return apiPost<ResearcherAssistResponseDto>("/publishing/assist", body);
}
