/**
 * Typed API endpoint functions for InsightNest (v3 contract).
 * Preserves 100% of v1/v2 exports while adding all v3 DTOs & client functions.
 */

import {
  apiGet,
  apiPost,
  apiPut,
  apiPatch,
  apiDelete,
  apiAuthPost,
  apiUpload,
  apiDownloadUrl,
  type PageResponse,
} from "./client";
import { generateStaticPdfBlobUrl } from "../static/types";
import type { CandidateReadinessDto } from "./facultyApi";

// ─── Shared ───────────────────────────────────────────────────────────────────

export type { PageResponse, CandidateReadinessDto };

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  roles: string[]; // "LEARNER" | "FACULTY" | "UNIVERSITY_REP" | "FUNDER" | "ADMIN"
  enabled?: boolean;
  suspended?: boolean;
  createdAt?: string;
  representedUniversityId?: number | null;
  representedUniversityName?: string | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export function authRegister(payload: {
  fullName: string;
  email: string;
  password: string;
  role: "LEARNER" | "FACULTY" | "UNIVERSITY_REP" | "FUNDER";
}): Promise<AuthResponse> {
  return apiAuthPost<AuthResponse>("/auth/register", payload);
}

export function authLogin(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return apiAuthPost<AuthResponse>("/auth/login", payload);
}

export interface ShowcasePersonaDto {
  email: string;
  fullName: string;
  role: "LEARNER" | "FACULTY" | "UNIVERSITY_REP" | "FUNDER" | "ADMIN" | string;
  roleLabel: string;
  title: string;
  affiliation: string;
  highlight: string;
}

export function authListPersonas(): Promise<ShowcasePersonaDto[]> {
  return apiGet<ShowcasePersonaDto[]>("/auth/personas");
}

export function authPersonaLogin(payload: { email: string }): Promise<AuthResponse> {
  return apiAuthPost<AuthResponse>("/auth/persona-login", payload);
}

export function authRefresh(payload: { refreshToken: string }): Promise<AuthResponse> {
  return apiAuthPost<AuthResponse>("/auth/refresh", payload);
}

export function authLogout(payload: { refreshToken: string }): Promise<void> {
  return apiPost<void>("/auth/logout", payload);
}

// ─── Users, Scholarly Profile & Account Settings ──────────────────────────────

export interface UserDto {
  id: number;
  fullName: string;
  email: string;
  roles: string[];
  enabled?: boolean;
  suspended?: boolean;
  status?: string;
  createdAt?: string;
  representedUniversityId?: number | null;
  representedUniversityName?: string | null;
}

export interface ScholarlyProfileDto {
  academicTitle?: string | null;
  institution?: string | null;
  department?: string | null;
  orcidId?: string | null;
  googleScholarUrl?: string | null;
  githubUrl?: string | null;
  websiteUrl?: string | null;
  linkedInUrl?: string | null;
  acceptingStudents: boolean;
  intakeNote?: string | null;
  officeHours?: string | null;
  hIndex?: number | null;
  citationsCount?: number | null;
  funderOrganization?: string | null;
  funderFocusAreas?: string | null;
  funderTicketRange?: string | null;
  bio?: string | null;
}

export interface UserPreferencesDto {
  inAppNotifications: boolean;
  sentinelEnabled: boolean;
  sentinelHorizonDays: number;
  digestCadence: "WEEKLY" | "OFF";
  notifyDirectMessages: boolean;
  notifyApplicationUpdates: boolean;
  notifyCommunityActivity: boolean;
  profileVisibility: "PUBLIC" | "MEMBERS_ONLY";
  showInCommunityDirectory: boolean;
  allowDirectMessages: "ANYONE" | "FOLLOWING_ONLY";
  autoFillApplications: boolean;
  defaultStatementTemplate: string;
  counsellorStyle: "ACADEMIC" | "CONCISE" | "DETAILED";
  defaultAnonymousPledge: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferencesDto = {
  inAppNotifications: true,
  sentinelEnabled: true,
  sentinelHorizonDays: 14,
  digestCadence: "WEEKLY",
  notifyDirectMessages: true,
  notifyApplicationUpdates: true,
  notifyCommunityActivity: true,
  profileVisibility: "PUBLIC",
  showInCommunityDirectory: true,
  allowDirectMessages: "ANYONE",
  autoFillApplications: true,
  defaultStatementTemplate: "",
  counsellorStyle: "ACADEMIC",
  defaultAnonymousPledge: false,
};

export interface AccountSettingsDto {
  user: UserDto;
  scholarlyProfile: ScholarlyProfileDto;
  learnerProfile?: LearnerProfileDto | null;
  facultyProfile?: FacultyProfileDto | null;
  preferences: UserPreferencesDto;
  activeSessionCount: number;
}

export interface UpdateAccountSettingsRequest {
  fullName?: string;
  scholarlyProfile?: Partial<ScholarlyProfileDto>;
  learnerProfile?: Partial<LearnerProfileDto>;
  facultyProfile?: Partial<FacultyProfileDto>;
  preferences?: Partial<UserPreferencesDto>;
}

export interface AccountDossierExport {
  user: UserDto;
  scholarlyProfile?: ScholarlyProfileDto | null;
  learnerProfile?: LearnerProfileDto | null;
  facultyProfile?: FacultyProfileDto | null;
  preferences?: UserPreferencesDto | null;
  savedItems?: SavedItemDto[];
  programApplications?: ProgramApplicationDto[];
  scholarshipApplications?: ScholarshipApplicationDto[];
  blogPosts?: unknown[];
  forumThreads?: unknown[];
  [key: string]: unknown;
}

export interface PublicUserDto {
  id: number;
  fullName: string;
  roles: string[];
  joinedAt?: string;
  learnerProfile?: LearnerProfileDto | null;
  facultyProfile?: FacultyProfileDto | null;
  scholarlyProfile?: ScholarlyProfileDto | null;
  followerCount?: number;
  followingCount?: number;
  followedByMe?: boolean;
}

export function usersMe(): Promise<UserDto> {
  return apiGet<UserDto>("/users/me");
}

export function usersGetPublic(id: number): Promise<PublicUserDto> {
  return apiGet<PublicUserDto>(`/users/${id}/public`);
}

export function usersList(params?: {
  page?: number;
  size?: number;
  q?: string;
  role?: string;
}): Promise<PageResponse<UserDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.role && params.role !== "ALL") sp.set("role", params.role);
  const qs = sp.toString();
  return apiGet<PageResponse<UserDto>>(`/users${qs ? `?${qs}` : ""}`);
}

export function usersPatchStatus(id: number, suspended: boolean): Promise<UserDto> {
  return apiPatch<UserDto>(`/users/${id}/status`, { suspended });
}

export function usersPatchRoles(
  id: number,
  payload: { roles: string[]; representedUniversityId?: number | null }
): Promise<UserDto> {
  return apiPatch<UserDto>(`/users/${id}/roles`, payload);
}

export function usersPatchMyInstitution(payload: {
  universityId: number | null;
}): Promise<UserDto> {
  return apiPatch<UserDto>("/users/me/institution", payload);
}

export function usersDelete(id: number): Promise<void> {
  return apiDelete<void>(`/users/${id}`);
}

export function usersChangePassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  return apiPost<void>("/users/me/password", payload);
}

export function usersSettingsGet(): Promise<AccountSettingsDto> {
  return apiGet<AccountSettingsDto>("/users/me/settings");
}
export const accountSettingsGet = usersSettingsGet;

export function usersSettingsUpdate(
  payload: UpdateAccountSettingsRequest
): Promise<AccountSettingsDto> {
  return apiPut<AccountSettingsDto>("/users/me/settings", payload);
}
export const accountSettingsPut = usersSettingsUpdate;

export function usersExportDossier(): Promise<AccountDossierExport> {
  return apiGet<AccountDossierExport>("/users/me/export");
}
export const accountExportDossier = usersExportDossier;

export function usersRevokeAllSessions(): Promise<{ revokedCount: number }> {
  return apiPost<{ revokedCount: number }>("/users/me/sessions/revoke-all");
}

export function usersDeactivate(payload: {
  currentPassword: string;
}): Promise<{ status: "DEACTIVATED" | string }> {
  return apiPost<{ status: "DEACTIVATED" | string }>("/users/me/deactivate", payload);
}
export const usersDeactivateAccount = usersDeactivate;

// ─── Profile ──────────────────────────────────────────────────────────────────

export interface LearnerProfileDto {
  id?: number;
  educationHistory?: string;
  cgpa?: string;
  ieltsScore?: string;
  projects?: string;
  publications?: string;
  hobbies?: string;
  nationality?: string;
  socialLinks?: string;
  bio?: string;
}

export interface FacultyProfileDto {
  id?: number;
  expertise?: string;
  researchInterests?: string;
  department?: string;
  website?: string;
  linkedIn?: string;
  taughtCourses?: string;
  publications?: string;
  bio?: string;
}

export function learnerProfileGet(): Promise<LearnerProfileDto> {
  return apiGet<LearnerProfileDto>("/profile/learner");
}

export function learnerProfilePut(data: LearnerProfileDto): Promise<LearnerProfileDto> {
  return apiPut<LearnerProfileDto>("/profile/learner", data);
}

export function facultyProfileGet(): Promise<FacultyProfileDto> {
  return apiGet<FacultyProfileDto>("/profile/faculty");
}

export function facultyProfilePut(data: FacultyProfileDto): Promise<FacultyProfileDto> {
  return apiPut<FacultyProfileDto>("/profile/faculty", data);
}

export function facultyAvailabilityPatch(payload: {
  acceptingStudents: boolean;
  intakeNote?: string;
}): Promise<ScholarlyProfileDto> {
  return apiPatch<ScholarlyProfileDto>("/profile/faculty/availability", payload);
}

// ─── Universities ─────────────────────────────────────────────────────────────

export interface UniversityDto {
  imageUrl?: string | null;
  id: number;
  name: string;
  country: string;
  city: string;
  ranking?: number | null;
  website?: string;
  description?: string;
  archived?: boolean;
  createdAt?: string;
  foundedYear?: number | null;
  studentCount?: number | null;
  tags?: string[] | null;
  departments?: string[] | null;
}

export function universitiesList(params?: {
  page?: number;
  size?: number;
  q?: string;
  country?: string;
  includeArchived?: boolean;
  sort?: string;
}): Promise<PageResponse<UniversityDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.country) sp.set("country", params.country);
  if (params?.includeArchived) sp.set("includeArchived", "true");
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  return apiGet<PageResponse<UniversityDto>>(`/universities${qs ? `?${qs}` : ""}`);
}

export function universitiesGet(id: number): Promise<UniversityDto> {
  return apiGet<UniversityDto>(`/universities/${id}`);
}

export function universitiesCreate(data: Partial<UniversityDto>): Promise<UniversityDto> {
  return apiPost<UniversityDto>("/universities", data);
}

export function universitiesUpdate(id: number, data: Partial<UniversityDto>): Promise<UniversityDto> {
  return apiPut<UniversityDto>(`/universities/${id}`, data);
}

// ─── Programs ─────────────────────────────────────────────────────────────────

export interface ProgramDto {
  imageUrl?: string | null;
  id: number;
  name: string;
  type?: string;
  department?: string;
  duration?: string;
  description?: string;
  applicationProcedure?: string | null;
  officialUrl?: string | null;
  applicationDeadline?: string | null;
  archived?: boolean;
  createdAt?: string;
  university?: {
    id: number;
    name: string;
    country?: string;
    city?: string;
    imageUrl?: string | null;
  } | null;
  tuition?: string | null;
}

export function programsList(params?: {
  page?: number;
  size?: number;
  q?: string;
  type?: string;
  department?: string;
  country?: string;
  openOnly?: boolean;
  includeArchived?: boolean;
  universityId?: number;
  sort?: string;
}): Promise<PageResponse<ProgramDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.type) sp.set("type", params.type);
  if (params?.department) sp.set("department", params.department);
  if (params?.country) sp.set("country", params.country);
  if (params?.openOnly) sp.set("openOnly", "true");
  if (params?.includeArchived) sp.set("includeArchived", "true");
  if (params?.universityId != null) sp.set("universityId", String(params.universityId));
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  return apiGet<PageResponse<ProgramDto>>(`/programs${qs ? `?${qs}` : ""}`);
}

export interface ProgramFacetsDto {
  types: string[];
  departments: string[];
  countries?: string[];
}

export function programsFacets(): Promise<ProgramFacetsDto> {
  return apiGet<ProgramFacetsDto>("/programs/facets");
}

export function programsGet(id: number): Promise<ProgramDto> {
  return apiGet<ProgramDto>(`/programs/${id}`);
}

export function programsCreate(data: Partial<ProgramDto> & { universityId?: number }): Promise<ProgramDto> {
  return apiPost<ProgramDto>("/programs", data);
}

export function programsUpdate(
  id: number,
  data: Partial<ProgramDto> & { universityId?: number }
): Promise<ProgramDto> {
  return apiPut<ProgramDto>(`/programs/${id}`, data);
}

export function programsArchive(id: number, archived: boolean): Promise<ProgramDto> {
  return apiPatch<ProgramDto>(`/programs/${id}/archive`, { archived });
}

// ─── Program Applications ─────────────────────────────────────────────────────

export interface ProgramApplicationDto {
  id: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_INFO" | "WITHDRAWN" | string;
  educationSummary?: string;
  statementOfPurpose?: string;
  supportingDocumentPath?: string;
  notes?: string;
  program: ProgramDto;
  learner?: { id: number; fullName: string; email?: string; roles?: string[] };
  createdAt: string;
  updatedAt?: string;
}

export function programApply(
  id: number,
  payload: {
    statement: string;
    educationSummary?: string;
    supportingDocumentPath?: string;
  }
): Promise<ProgramApplicationDto> {
  return apiPost<ProgramApplicationDto>(`/programs/${id}/apply`, {
    statementOfPurpose: payload.statement,
    educationSummary: payload.educationSummary ?? payload.statement,
    ...(payload.supportingDocumentPath
      ? { supportingDocumentPath: payload.supportingDocumentPath }
      : {}),
  });
}

export function programApplicationsMe(): Promise<ProgramApplicationDto[]> {
  return apiGet<ProgramApplicationDto[]>("/programs/applications/me");
}

export function programApplicationsAll(params?: {
  page?: number;
  size?: number;
  universityId?: number;
  status?: string;
}): Promise<PageResponse<ProgramApplicationDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.universityId != null) sp.set("universityId", String(params.universityId));
  if (params?.status && params.status !== "ALL") sp.set("status", params.status);
  const qs = sp.toString();
  return apiGet<PageResponse<ProgramApplicationDto>>(`/programs/applications${qs ? `?${qs}` : ""}`);
}

export function programApplicationUpdate(
  id: number,
  payload: {
    educationSummary: string;
    statementOfPurpose: string;
    supportingDocumentPath?: string;
  }
): Promise<ProgramApplicationDto> {
  return apiPut<ProgramApplicationDto>(`/programs/applications/${id}`, payload);
}

export function programApplicationReview(
  id: number,
  payload: { status: "APPROVED" | "REJECTED" | "NEEDS_INFO"; notes?: string }
): Promise<ProgramApplicationDto> {
  return apiPatch<ProgramApplicationDto>(`/programs/applications/${id}`, payload);
}

export function programApplicationWithdraw(id: number): Promise<ProgramApplicationDto> {
  return apiPost<ProgramApplicationDto>(`/programs/applications/${id}/withdraw`);
}

// ─── Scholarships ─────────────────────────────────────────────────────────────

export interface ScholarshipDto {
  imageUrl?: string | null;
  id: number;
  title: string;
  description?: string;
  eligibility?: string;
  applicationProcedure?: string | null;
  officialUrl?: string | null;
  deadline?: string | null;
  archived?: boolean;
  createdAt?: string;
  funder?: string | null;
  amount?: number | null;
  currency?: string | null;
  region?: string | null;
  level?: string | null;
}

export interface ScholarshipFacetsDto {
  regions: string[];
  levels: string[];
  currencies: string[];
}

export function scholarshipsList(params?: {
  page?: number;
  size?: number;
  q?: string;
  region?: string;
  level?: string;
  openOnly?: boolean;
  includeArchived?: boolean;
  sort?: string;
}): Promise<PageResponse<ScholarshipDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.region) sp.set("region", params.region);
  if (params?.level) sp.set("level", params.level);
  if (params?.openOnly) sp.set("openOnly", "true");
  if (params?.includeArchived) sp.set("includeArchived", "true");
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  return apiGet<PageResponse<ScholarshipDto>>(`/scholarships${qs ? `?${qs}` : ""}`);
}

export function scholarshipsFacets(): Promise<ScholarshipFacetsDto> {
  return apiGet<ScholarshipFacetsDto>("/scholarships/facets");
}

export function scholarshipsGet(id: number): Promise<ScholarshipDto> {
  return apiGet<ScholarshipDto>(`/scholarships/${id}`);
}

export function scholarshipsCreate(data: Partial<ScholarshipDto>): Promise<ScholarshipDto> {
  return apiPost<ScholarshipDto>("/scholarships", data);
}

export function scholarshipsUpdate(
  id: number,
  data: Partial<ScholarshipDto>
): Promise<ScholarshipDto> {
  return apiPut<ScholarshipDto>(`/scholarships/${id}`, data);
}

export function scholarshipsArchive(id: number, archived: boolean): Promise<ScholarshipDto> {
  return apiPatch<ScholarshipDto>(`/scholarships/${id}/archive`, { archived });
}

// ─── Scholarship Applications ─────────────────────────────────────────────────

export interface ScholarshipApplicationDto {
  id: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_INFO" | "WITHDRAWN" | string;
  educationSummary?: string;
  personalStatement?: string;
  supportingDocumentPath?: string;
  notes?: string;
  scholarship: ScholarshipDto;
  learner?: { id: number; fullName: string; email?: string; roles?: string[] };
  createdAt: string;
  updatedAt?: string;
}

export function scholarshipApply(
  id: number,
  payload: {
    statement: string;
    educationSummary?: string;
    supportingDocumentPath?: string;
  }
): Promise<ScholarshipApplicationDto> {
  return apiPost<ScholarshipApplicationDto>(`/scholarships/${id}/apply`, {
    personalStatement: payload.statement,
    ...(payload.educationSummary ? { educationSummary: payload.educationSummary } : {}),
    ...(payload.supportingDocumentPath
      ? { supportingDocumentPath: payload.supportingDocumentPath }
      : {}),
  });
}

export function scholarshipApplicationsMe(): Promise<ScholarshipApplicationDto[]> {
  return apiGet<ScholarshipApplicationDto[]>("/scholarships/applications/me");
}

export function scholarshipApplicationsAll(params?: {
  page?: number;
  size?: number;
  status?: string;
}): Promise<PageResponse<ScholarshipApplicationDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.status && params.status !== "ALL") sp.set("status", params.status);
  const qs = sp.toString();
  return apiGet<PageResponse<ScholarshipApplicationDto>>(
    `/scholarships/applications${qs ? `?${qs}` : ""}`
  );
}

export function scholarshipApplicationUpdate(
  id: number,
  payload: {
    educationSummary?: string;
    personalStatement: string;
    supportingDocumentPath?: string;
  }
): Promise<ScholarshipApplicationDto> {
  return apiPut<ScholarshipApplicationDto>(`/scholarships/applications/${id}`, payload);
}

export function scholarshipApplicationReview(
  id: number,
  payload: { status: "APPROVED" | "REJECTED" | "NEEDS_INFO"; notes?: string }
): Promise<ScholarshipApplicationDto> {
  return apiPatch<ScholarshipApplicationDto>(`/scholarships/applications/${id}`, payload);
}

export function scholarshipApplicationWithdraw(id: number): Promise<ScholarshipApplicationDto> {
  return apiPost<ScholarshipApplicationDto>(`/scholarships/applications/${id}/withdraw`);
}

// ─── Research Projects ────────────────────────────────────────────────────────

export interface ResearchProjectDto {
  imageUrl?: string | null;
  id: number;
  title: string;
  description?: string;
  requiredSkills?: string;
  tags?: string;
  status?: "OPEN" | "CLOSED" | "ARCHIVED" | string;
  createdBy?: { id: number; fullName: string; roles?: string[] } | null;
  createdAt?: string;
  lab?: string | null;
  institution?: string | null;
  openings?: number | null;
  field?: string | null;
  deadline?: string | null;
  pi?: string | null;
}

export function researchList(params?: {
  page?: number;
  size?: number;
  q?: string;
  status?: string;
  field?: string;
}): Promise<PageResponse<ResearchProjectDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.status) sp.set("status", params.status);
  if (params?.field) sp.set("field", params.field);
  const qs = sp.toString();
  return apiGet<PageResponse<ResearchProjectDto>>(`/research/projects${qs ? `?${qs}` : ""}`);
}

export function researchGet(id: number): Promise<ResearchProjectDto> {
  return apiGet<ResearchProjectDto>(`/research/projects/${id}`);
}

export function researchCreate(data: Partial<ResearchProjectDto>): Promise<ResearchProjectDto> {
  return apiPost<ResearchProjectDto>("/research/projects", data);
}

export function researchUpdate(
  id: number,
  data: Partial<ResearchProjectDto>
): Promise<ResearchProjectDto> {
  return apiPut<ResearchProjectDto>(`/research/projects/${id}`, data);
}

export function researchPatchStatus(
  id: number,
  status: "OPEN" | "CLOSED" | "ARCHIVED"
): Promise<ResearchProjectDto> {
  return apiPatch<ResearchProjectDto>(`/research/projects/${id}/status`, { status });
}

// ─── Research Join Requests ───────────────────────────────────────────────────

export interface FacultyInboxPriorityDto {
  priorityQualified: boolean;
  priorityScore: number;
  badgeLabel?: string | null;
  gateReadCount: number;
  gateRequiredCount: number;
  reflectionCount: number;
  vivaScore?: number | null;
  literatureScore?: number | null;
  technicalScore?: number | null;
  alignmentScore?: number | null;
  interviewSessionId?: number | null;
  vivaCompletedAt?: string | null;
  matchedFacultyNeeds?: string[];
  taskCompletionSummary?: string | null;
}

export interface ResearchRequestDto {
  id: number;
  status?: "PENDING" | "APPROVED" | "REJECTED" | string;
  message?: string;
  skills?: string;
  interviewSessionId?: number | null;
  candidateReadiness?: CandidateReadinessDto | null;
  facultyPriority?: FacultyInboxPriorityDto | null;
  project: { id: number; title: string };
  requester?: { id: number; fullName: string; email?: string };
  createdAt?: string;
}

export function researchJoin(
  projectId: number,
  payload: { message: string; skills?: string; interviewSessionId?: number }
): Promise<ResearchRequestDto> {
  return apiPost<ResearchRequestDto>(`/research/projects/${projectId}/join`, payload);
}

export function researchRequestsOwned(): Promise<ResearchRequestDto[]> {
  return apiGet<ResearchRequestDto[]>("/research/requests/owned");
}

export function researchRequestReview(
  id: number,
  payload: { status: "APPROVED" | "REJECTED" }
): Promise<ResearchRequestDto> {
  return apiPatch<ResearchRequestDto>(`/research/requests/${id}`, payload);
}

// ─── Resources ────────────────────────────────────────────────────────────────

export interface ResourceDto {
  id: number;
  title: string;
  description?: string;
  fileName?: string;
  fileSize?: number;
  publicAccess?: boolean;
  uploader?: { id: number; fullName: string } | null;
  createdAt?: string;
  author?: string | null;
  year?: number | null;
  pages?: number | null;
  field?: string | null;
  resourceType?: "PDF" | "DATASET" | "VIDEO" | "PAPER" | "BOOK" | "SLIDES" | string | null;
}

export function resourcesList(params?: {
  page?: number;
  size?: number;
  q?: string;
  field?: string;
  resourceType?: string;
}): Promise<PageResponse<ResourceDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.field) sp.set("field", params.field);
  if (params?.resourceType && params.resourceType !== "ALL") {
    sp.set("resourceType", params.resourceType);
  }
  const qs = sp.toString();
  return apiGet<PageResponse<ResourceDto>>(`/resources${qs ? `?${qs}` : ""}`);
}

export function resourcesGet(id: number): Promise<ResourceDto> {
  return apiGet<ResourceDto>(`/resources/${id}`);
}

export function resourcesUpload(formData: FormData): Promise<ResourceDto> {
  return apiUpload<ResourceDto>("/resources/upload", formData);
}

export function resourcesDelete(id: number): Promise<void> {
  return apiDelete<void>(`/resources/${id}`);
}

export function resourceDownloadUrl(id: number, _inline = false): string {
  return generateStaticPdfBlobUrl(`InsightNest Archive Resource #${id}`, [
    "Open scholarly archive document generated locally in static showcase mode.",
    "Use the inline reader or download button on the Resource Detail page for full notes.",
  ]);
}

export function resourceDownload(id: number, inline = false): Promise<string> {
  return apiDownloadUrl(`/resources/${id}/download${inline ? "?inline=true" : ""}`);
}

// ─── Forums ───────────────────────────────────────────────────────────────────

export interface ForumThreadDto {
  id: number;
  title: string;
  body?: string;
  author?: { id: number; fullName: string; roles?: string[] } | null;
  createdAt?: string;
  category?: string | null;
  tags?: string | null;
  replyCount?: number;
  upvoteCount?: number;
  acceptedCommentId?: number | null;
  lastReplyAt?: string | null;
}

export interface ForumCommentDto {
  id: number;
  body?: string;
  author?: { id: number; fullName: string; roles?: string[] } | null;
  createdAt?: string;
}

export function forumThreadsList(params?: {
  page?: number;
  size?: number;
  q?: string;
  category?: string;
  tag?: string;
  status?: string;
  sort?: string;
}): Promise<PageResponse<ForumThreadDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.category) sp.set("category", params.category);
  if (params?.tag) sp.set("tag", params.tag);
  if (params?.status) sp.set("status", params.status);
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  return apiGet<PageResponse<ForumThreadDto>>(`/forums/threads${qs ? `?${qs}` : ""}`);
}

export function forumThreadsGet(id: number): Promise<ForumThreadDto> {
  return apiGet<ForumThreadDto>(`/forums/threads/${id}`);
}

export function forumThreadsCreate(payload: {
  title: string;
  body: string;
  category?: string;
  tags?: string;
}): Promise<ForumThreadDto> {
  return apiPost<ForumThreadDto>("/forums/threads", payload);
}

export function forumThreadsUpdate(
  id: number,
  payload: { title: string; body: string; category?: string; tags?: string }
): Promise<ForumThreadDto> {
  return apiPut<ForumThreadDto>(`/forums/threads/${id}`, payload);
}

export function forumThreadsDelete(id: number): Promise<void> {
  return apiDelete<void>(`/forums/threads/${id}`);
}

export function forumCommentsList(
  threadId: number,
  params?: {
    page?: number;
    size?: number;
  }
): Promise<PageResponse<ForumCommentDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  const qs = sp.toString();
  return apiGet<PageResponse<ForumCommentDto>>(
    `/forums/threads/${threadId}/comments${qs ? `?${qs}` : ""}`
  );
}

export function forumCommentsCreate(
  threadId: number,
  payload: { body: string }
): Promise<ForumCommentDto> {
  return apiPost<ForumCommentDto>(`/forums/threads/${threadId}/comments`, payload);
}

export function forumCommentsDelete(threadId: number, commentId: number): Promise<void> {
  return apiDelete<void>(`/forums/threads/${threadId}/comments/${commentId}`);
}

// ─── Webinars ─────────────────────────────────────────────────────────────────

export interface WebinarDto {
  imageUrl?: string | null;
  id: number;
  title: string;
  description?: string;
  scheduledAt?: string | null;
  meetingLink?: string;
  status?: "SCHEDULED" | "COMPLETED" | "CANCELED" | "UPCOMING" | "PAST" | string;
  host?: { id: number; fullName: string } | null;
  createdAt?: string;
  durationMinutes?: number | null;
  speakerAffiliation?: string | null;
}

export interface WebinarRegistrationDto {
  id: number;
  status?: "REGISTERED" | "CANCELED" | string;
  webinar: { id: number; title: string; scheduledAt?: string | null };
  createdAt?: string;
}

export function webinarsList(params?: {
  page?: number;
  size?: number;
  q?: string;
}): Promise<PageResponse<WebinarDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  const qs = sp.toString();
  return apiGet<PageResponse<WebinarDto>>(`/webinars${qs ? `?${qs}` : ""}`);
}

export function webinarsGet(id: number): Promise<WebinarDto> {
  return apiGet<WebinarDto>(`/webinars/${id}`);
}

export function webinarsCreate(data: Partial<WebinarDto>): Promise<WebinarDto> {
  return apiPost<WebinarDto>("/webinars", data);
}

export function webinarsUpdate(id: number, data: Partial<WebinarDto>): Promise<WebinarDto> {
  return apiPut<WebinarDto>(`/webinars/${id}`, data);
}

export function webinarsRegister(id: number): Promise<WebinarRegistrationDto> {
  return apiPost<WebinarRegistrationDto>(`/webinars/${id}/register`);
}

export function webinarsCancel(id: number): Promise<WebinarRegistrationDto> {
  return apiPost<WebinarRegistrationDto>(`/webinars/${id}/cancel`);
}

export function webinarRegistrationsMe(): Promise<WebinarRegistrationDto[]> {
  return apiGet<WebinarRegistrationDto[]>("/webinars/registrations/me");
}

// ─── Contact ──────────────────────────────────────────────────────────────────

export interface ContactMessageDto {
  id?: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  status?: "NEW" | "IN_PROGRESS" | "RESOLVED" | string;
  createdAt?: string;
}

export function contactSubmit(payload: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  return apiPost<void>("/contact", payload);
}

export function contactList(params?: {
  page?: number;
  size?: number;
}): Promise<PageResponse<ContactMessageDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  const qs = sp.toString();
  return apiGet<PageResponse<ContactMessageDto>>(`/contact${qs ? `?${qs}` : ""}`);
}

export function contactPatchStatus(
  id: number,
  status: "NEW" | "IN_PROGRESS" | "RESOLVED"
): Promise<ContactMessageDto> {
  return apiPatch<ContactMessageDto>(`/contact/${id}/status`, { status });
}

// ─── FAQs ─────────────────────────────────────────────────────────────────────

export interface FaqDto {
  id: number;
  question: string;
  answer: string;
  active?: boolean;
}

export function faqsList(): Promise<FaqDto[]> {
  return apiGet<FaqDto[]>("/faqs");
}

export function faqsCreate(payload: { question: string; answer: string }): Promise<FaqDto> {
  return apiPost<FaqDto>("/faqs", payload);
}

export function faqsUpdate(id: number, payload: Partial<FaqDto>): Promise<FaqDto> {
  return apiPut<FaqDto>(`/faqs/${id}`, payload);
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface NotificationDto {
  id: number;
  title?: string;
  message: string;
  readAt?: string | null;
  createdAt?: string;
}

export function notificationsList(params?: {
  page?: number;
  size?: number;
}): Promise<PageResponse<NotificationDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  const qs = sp.toString();
  return apiGet<PageResponse<NotificationDto>>(`/notifications${qs ? `?${qs}` : ""}`);
}

export function notificationsMarkRead(id: number): Promise<NotificationDto> {
  return apiPatch<NotificationDto>(`/notifications/${id}/read`);
}

export function notificationsReadAll(): Promise<void> {
  return apiPost<void>("/notifications/read-all");
}

// ─── Saved Items ──────────────────────────────────────────────────────────────

export type SavedItemType =
  | "UNIVERSITY"
  | "PROGRAM"
  | "SCHOLARSHIP"
  | "RESEARCH_PROJECT"
  | "WEBINAR"
  | "RESOURCE"
  | "BLOG_POST"
  | "FUNDING_CAMPAIGN"
  | "VENUE";

export interface SavedItemDto {
  id: number;
  itemType: SavedItemType;
  itemId: number;
  createdAt?: string;
  title?: string | null;
  subtitle?: string | null;
  deadline?: string | null;
  route?: string | null;
}

export function savedItemsList(): Promise<SavedItemDto[]> {
  return apiGet<SavedItemDto[]>("/saved-items");
}

export function savedItemsCreate(payload: {
  itemType: SavedItemType;
  itemId: number;
}): Promise<SavedItemDto> {
  return apiPost<SavedItemDto>("/saved-items", payload);
}

export function savedItemsDelete(id: number): Promise<void> {
  return apiDelete(`/saved-items/${id}`);
}

// ─── Messages ─────────────────────────────────────────────────────────────────

export interface ConversationPartyDto {
  id: number;
  fullName: string;
  roles?: string[];
}

export interface ConversationDto {
  id: number;
  subject?: string;
  initiator?: ConversationPartyDto | null;
  recipient?: ConversationPartyDto | null;
  otherParty?: ConversationPartyDto | null;
  candidateReadiness?: CandidateReadinessDto | null;
  facultyPriority?: FacultyInboxPriorityDto | null;
  unreadCount?: number;
  createdAt?: string;
  lastMessageAt?: string;
  lastPreview?: string;
}

export interface ConversationMessageDto {
  id: number;
  body?: string;
  sender?: { id: number; fullName: string; roles?: string[] };
  sentAt?: string;
  readByRecipient?: boolean;
}

export interface ConversationDetailDto extends ConversationDto {
  messages?: ConversationMessageDto[];
}

export function messagesList(params?: {
  page?: number;
  size?: number;
  filter?: "ALL" | "PRIORITY" | "UNREAD";
}): Promise<PageResponse<ConversationDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.filter && params.filter !== "ALL") sp.set("filter", params.filter);
  const qs = sp.toString();
  return apiGet<PageResponse<ConversationDto>>(`/messages${qs ? `?${qs}` : ""}`);
}

export function messagesCreate(payload: {
  recipientId?: number;
  recipientEmail?: string;
  subject: string;
  body: string;
  interviewSessionId?: number;
}): Promise<ConversationDto> {
  return apiPost<ConversationDto>("/messages", payload);
}

export function messagesGet(id: number): Promise<ConversationDetailDto> {
  return apiGet<ConversationDetailDto>(`/messages/${id}`);
}

export function messagesReply(
  id: number,
  payload: { body: string }
): Promise<ConversationMessageDto> {
  return apiPost<ConversationMessageDto>(`/messages/${id}/reply`, payload);
}

/** Fast unread DM count via GET /messages/unread-count with fallback */
export async function messagesUnreadCount(): Promise<number> {
  try {
    const res = await apiGet<number | { unreadCount?: number }>("/messages/unread-count");
    if (typeof res === "number") return res;
    if (res && typeof res.unreadCount === "number") return res.unreadCount;
    return 0;
  } catch {
    try {
      const data = await messagesList({ page: 0, size: 50 });
      return data.content.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0);
    } catch {
      return 0;
    }
  }
}

// ─── Admin ────────────────────────────────────────────────────────────────────

export interface AdminStatsDto {
  users?: number;
  universities?: number;
  programs?: number;
  scholarships?: number;
  researchProjects?: number;
  resources?: number;
  webinars?: number;
  threads?: number;
  fundingCampaigns?: number;
  academicVenues?: number;
  blogPosts?: number;
  facultyProfiles?: number;
  pendingProgramApplications?: number;
  pendingScholarshipApplications?: number;
  pendingJoinRequests?: number;
  newContactMessages?: number;
}

export interface AuditLogDto {
  id?: number;
  actorName?: string;
  action?: string;
  entityType?: string;
  entityId?: number;
  details?: string;
  createdAt?: string;
}

export function adminGetStats(): Promise<AdminStatsDto> {
  return apiGet<AdminStatsDto>("/admin/stats");
}

export function adminGetAuditLogs(params?: {
  page?: number;
  size?: number;
}): Promise<PageResponse<AuditLogDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  const qs = sp.toString();
  return apiGet<PageResponse<AuditLogDto>>(`/admin/audit-logs${qs ? `?${qs}` : ""}`);
}

export function adminPurgeTestUsers(): Promise<{ deletedUsers: number }> {
  return apiDelete<{ deletedUsers: number }>("/admin/test-users");
}

// ─── Agent ────────────────────────────────────────────────────────────────────

export interface AgentCitation {
  type: "PROGRAM" | "SCHOLARSHIP" | string;
  id: number;
  title: string;
  subtitle?: string;
  deadline?: string;
}

export interface CounsellorResponse {
  reply: string;
  citations: AgentCitation[];
}

export interface MatchmakerEntry {
  project: ResearchProjectDto;
  score: number;
  rationale: string;
}

export interface LibrarianSource {
  resourceId: number;
  title: string;
  author?: string;
  year?: number;
  relevance?: string;
}

export interface LibrarianResponse {
  answer: string;
  sources: LibrarianSource[];
}

export interface DigestItem {
  type: string;
  id: number;
  title: string;
  subtitle?: string;
  deadline?: string;
  tracked?: boolean;
}

export interface DigestResponse {
  generatedAt?: string;
  urgent: DigestItem[];
  approaching: DigestItem[];
  webinars: DigestItem[];
}

export interface ConversationHistoryItem {
  role: "user" | "assistant";
  text: string;
}

export function agentCounsellor(payload: {
  message: string;
  history?: ConversationHistoryItem[];
}): Promise<CounsellorResponse> {
  return apiPost<CounsellorResponse>("/agent/counsellor", payload);
}

export function agentMatchmaker(): Promise<MatchmakerEntry[]> {
  return apiGet<MatchmakerEntry[]>("/agent/matchmaker");
}

export function agentLibrarian(payload: { question: string }): Promise<LibrarianResponse> {
  return apiPost<LibrarianResponse>("/agent/librarian", payload);
}

export function agentDigest(): Promise<DigestResponse> {
  return apiGet<DigestResponse>("/agent/digest");
}

/** Deadline Sentinel: generate the digest and deliver it as an in-app notification. */
export function agentSentinelRun(): Promise<DigestResponse> {
  return apiPost<DigestResponse>("/agent/sentinel/run");
}
