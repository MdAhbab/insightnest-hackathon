import {
  apiDelete,
  apiDownloadUrl,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  apiUpload,
} from "./client";
import type {
  FacultyProfileDto,
  ResearchProjectDto,
  ScholarlyProfileDto,
} from "./endpoints";

export type FacultyMaterialType =
  | "PAPER"
  | "LAB_GUIDE"
  | "PREPRINT"
  | "SYLLABUS"
  | "READING_LIST";

export interface CandidateReadinessDto {
  gateReadCount: number;
  gateRequiredCount: number;
  dmUnlocked: boolean;
  bestInterviewScore?: number | null;
  literatureScore?: number | null;
  technicalScore?: number | null;
  alignmentScore?: number | null;
  readinessBrief?: string | null;
  interviewSessionId?: number | null;
}

export interface MissingMaterialDto {
  id: number;
  title: string;
  materialType: FacultyMaterialType;
}

export interface GateStatusDto {
  facultyId: number;
  facultyName: string;
  requiredCount: number;
  readCount: number;
  dmUnlocked: boolean;
  missingMaterials: MissingMaterialDto[];
}

export interface FacultyMaterialDto {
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
  sectionOutline?: string[];
  fileName?: string | null;
  hasUploadedFile: boolean;
  requiredForContact: boolean;
  estimatedReadMinutes: number;
  displayOrder: number;
  readerCount?: number;
  readByMe: boolean;
  readAt?: string | null;
  myReflectionNote?: string | null;
  myComprehensionScore?: number | null;
  myReviewVerified?: boolean;
  myMatchedSections?: string[];
  myJudgeFeedback?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface FacultyDirectoryItemDto {
  userId: number;
  fullName: string;
  institution?: string | null;
  labs: string[];
  profile?: FacultyProfileDto | null;
  scholarlyProfile?: ScholarlyProfileDto | null;
  projects: ResearchProjectDto[];
  totalMaterialsCount: number;
  requiredMaterialsCount: number;
  readRequiredCount: number;
  dmUnlocked: boolean;
  authenticatedView: boolean;
}

export interface FacultyHubDto {
  userId: number;
  fullName: string;
  institution?: string | null;
  labs: string[];
  profile?: FacultyProfileDto | null;
  scholarlyProfile?: ScholarlyProfileDto | null;
  projects: ResearchProjectDto[];
  materials: FacultyMaterialDto[];
  gateStatus: GateStatusDto;
  geminiConfigured: boolean;
}

export interface CreateFacultyMaterialPayload {
  title: string;
  materialType: FacultyMaterialType;
  publicationYear?: number | null;
  venue?: string;
  summary: string;
  keyTakeaways?: string;
  contentText?: string;
  externalUrl?: string;
  doi?: string;
  sectionOutline?: string[];
  requiredForContact: boolean;
  estimatedReadMinutes?: number | null;
}

export interface PaperReviewVerdictDto {
  materialId: number;
  verified: boolean;
  comprehensionScore: number;
  matchedSections: string[];
  missingSections: string[];
  abstractCopyPasteDetected: boolean;
  feedback: string;
  providerUsed: string;
  gateStatus: GateStatusDto;
}

export type InterviewSessionStatus = "ACTIVE" | "COMPLETED";
export type InterviewSpeaker = "FACULTY_AI" | "CANDIDATE";

export interface InterviewTurnDto {
  id: number;
  turnIndex: number;
  speaker: InterviewSpeaker;
  message: string;
  createdAt?: string | null;
}

export interface InterviewSessionDto {
  id: number;
  candidateId: number;
  candidateName: string;
  facultyId: number;
  facultyName: string;
  facultyDepartment?: string | null;
  status: InterviewSessionStatus;
  provider: "gemini" | "local-simulator" | string;
  topicFocus?: string | null;
  overallScore?: number | null;
  literatureScore?: number | null;
  technicalScore?: number | null;
  alignmentScore?: number | null;
  feedbackSummary?: string | null;
  readinessBrief?: string | null;
  createdAt?: string | null;
  completedAt?: string | null;
  turns: InterviewTurnDto[];
}

export function facultyList(q?: string): Promise<FacultyDirectoryItemDto[]> {
  const sp = new URLSearchParams();
  if (q && q.trim()) sp.set("q", q.trim());
  const qs = sp.toString();
  return apiGet<FacultyDirectoryItemDto[]>(`/faculty${qs ? `?${qs}` : ""}`);
}

export function facultyGetHub(facultyId: number): Promise<FacultyHubDto> {
  return apiGet<FacultyHubDto>(`/faculty/${facultyId}`);
}

export function facultyGetGateStatus(facultyId: number): Promise<GateStatusDto> {
  return apiGet<GateStatusDto>(`/faculty/${facultyId}/gate-status`);
}

export function facultyMaterialsMe(): Promise<FacultyMaterialDto[]> {
  return apiGet<FacultyMaterialDto[]>("/faculty/materials/me");
}

export function facultyMaterialCreate(
  payload: CreateFacultyMaterialPayload
): Promise<FacultyMaterialDto> {
  return apiPost<FacultyMaterialDto>("/faculty/materials", payload);
}

export function facultyMaterialUpdate(
  id: number,
  payload: Partial<CreateFacultyMaterialPayload>
): Promise<FacultyMaterialDto> {
  return apiPut<FacultyMaterialDto>(`/faculty/materials/${id}`, payload);
}

export function facultyMaterialUpload(
  formData: FormData
): Promise<FacultyMaterialDto> {
  return apiUpload<FacultyMaterialDto>("/faculty/materials/upload", formData);
}

export function facultyMaterialDelete(id: number): Promise<void> {
  return apiDelete<void>(`/faculty/materials/${id}`);
}

export function facultyMaterialDownload(id: number): Promise<string> {
  return apiDownloadUrl(`/faculty/materials/${id}/download`);
}

export function facultyMaterialMarkRead(
  id: number,
  reflectionNote?: string
): Promise<GateStatusDto> {
  return apiPost<GateStatusDto>(`/faculty/materials/${id}/mark-read`, {
    reflectionNote: reflectionNote?.trim() || undefined,
  });
}

export function facultyMaterialVerifyReview(
  id: number,
  reviewText: string
): Promise<PaperReviewVerdictDto> {
  return apiPost<PaperReviewVerdictDto>(`/faculty/materials/${id}/verify-review`, {
    reviewText: reviewText.trim(),
  });
}

export function facultyAvailabilityUpdate(payload: {
  acceptingStudents: boolean;
  intakeNote?: string;
}): Promise<ScholarlyProfileDto> {
  return apiPatch<ScholarlyProfileDto>("/profile/faculty/availability", payload);
}

export function facultyInterviewStart(
  facultyId: number,
  topicFocus?: string
): Promise<InterviewSessionDto> {
  return apiPost<InterviewSessionDto>(`/faculty/${facultyId}/interview/start`, {
    topicFocus: topicFocus?.trim() || undefined,
  });
}

export function facultyInterviewReply(
  sessionId: number,
  message: string
): Promise<InterviewSessionDto> {
  return apiPost<InterviewSessionDto>(`/faculty/interview/${sessionId}/reply`, {
    message,
  });
}

export function facultyInterviewFinish(
  sessionId: number
): Promise<InterviewSessionDto> {
  return apiPost<InterviewSessionDto>(`/faculty/interview/${sessionId}/finish`);
}

export function facultyInterviewsMe(
  facultyId?: number
): Promise<InterviewSessionDto[]> {
  const qs = facultyId != null ? `?facultyId=${facultyId}` : "";
  return apiGet<InterviewSessionDto[]>(`/faculty/interview/me${qs}`);
}

export function formatMaterialType(type: FacultyMaterialType): string {
  switch (type) {
    case "PAPER":
      return "Paper";
    case "LAB_GUIDE":
      return "Lab Guide";
    case "PREPRINT":
      return "Preprint";
    case "SYLLABUS":
      return "Syllabus";
    case "READING_LIST":
      return "Reading List";
    default:
      return type;
  }
}
