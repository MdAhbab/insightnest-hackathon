import { apiGet } from "./client";

export type DiscoveryEntityType =
  | "UNIVERSITY"
  | "PROGRAM"
  | "LAB"
  | "PERSON"
  | "RESEARCH"
  | "SCHOLARSHIP"
  | "FUNDING";

export interface DiscoverySearchResultDto {
  entityType: DiscoveryEntityType;
  id: number;
  title: string;
  subtitle: string;
  summary: string;
  institution?: string | null;
  location?: string | null;
  tags: string[];
  score: number;
  exactKeywordMatch: boolean;
  matchedKeywords: string[];
  matchReason: string;
  route: string;
}

export interface DiscoverySearchResponseDto {
  query: string;
  normalizedTokens: string[];
  engine: string;
  totalResults: number;
  countsByType: Record<string, number>;
  results: DiscoverySearchResultDto[];
}

export interface RecommendedSubjectDto {
  programId: number;
  name: string;
  department: string;
  type: string;
  duration?: string | null;
  tuition?: string | null;
  deadline?: string | null;
  matchScore: number;
  matchedKeywords: string[];
  reason: string;
}

export interface RecommendedResearchDto {
  projectId: number;
  title: string;
  lab?: string | null;
  field?: string | null;
  piName?: string | null;
  piUserId?: number | null;
  openings?: number | null;
  deadline?: string | null;
  matchScore: number;
  matchedKeywords: string[];
  reason: string;
}

export interface RecommendedProfessorDto {
  userId: number;
  fullName: string;
  department?: string | null;
  expertise?: string | null;
  researchInterests?: string | null;
  labName?: string | null;
  activeProjectCount: number;
  matchScore: number;
  matchedKeywords: string[];
  reason: string;
}

export interface UniversityRecommendationsDto {
  universityId: number;
  universityName: string;
  personalized: boolean;
  engine: string;
  profileSummary: string;
  subjects: RecommendedSubjectDto[];
  research: RecommendedResearchDto[];
  professors: RecommendedProfessorDto[];
}

export function discoverySearch(params: {
  q: string;
  type?: "ALL" | DiscoveryEntityType;
  limit?: number;
  offset?: number;
}): Promise<DiscoverySearchResponseDto> {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.type && params.type !== "ALL") sp.set("type", params.type);
  if (params.limit != null) sp.set("limit", String(params.limit));
  if (params.offset != null && params.offset > 0) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  return apiGet<DiscoverySearchResponseDto>(`/discovery/search${qs ? `?${qs}` : ""}`);
}

export function universityRecommendations(universityId: number): Promise<UniversityRecommendationsDto> {
  return apiGet<UniversityRecommendationsDto>(`/discovery/universities/${universityId}/recommendations`);
}
