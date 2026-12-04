import { apiGet, apiPost } from "./client";

export interface VectorStatusDto {
  totalVectors: number;
  dimension: number;
  provider: string;
  hybridEngine: string;
  countsByEntity: Record<string, number>;
  lastIndexedAt?: string | null;
}

export interface SimilarEntityItemDto {
  entityType: string;
  entityId: number;
  title: string;
  subtitle: string;
  cosineSimilarity: number;
  matchPercent: number;
  sharedConcepts: string[];
  route: string;
}

export interface ClusterExemplarDto {
  entityType: string;
  entityId: number;
  title: string;
  subtitle: string;
  route: string;
}

export interface ResearchClusterDto {
  clusterId: number;
  label: string;
  topKeywords: string[];
  memberCount: number;
  sampleQuery: string;
  exemplars: ClusterExemplarDto[];
}

export interface FeatureAttributionDto {
  feature: string;
  valueSummary: string;
  contributionPoints: number;
  positive: boolean;
}

export interface AdmissionReadinessDto {
  targetType: "PROGRAM" | "SCHOLARSHIP" | string;
  targetId: number;
  targetTitle: string;
  probabilityPercent: number;
  baselinePercent: number;
  deltaPercent: number;
  readinessBand: string;
  modelLabel: string;
  vectorCosine: number;
  whatIfApplied: boolean;
  whatIfLockedForFree: boolean;
  featureAttributions: FeatureAttributionDto[];
  actionableGaps: string[];
}

export interface AdmissionReadinessRequest {
  targetType: "PROGRAM" | "SCHOLARSHIP";
  targetId: number;
  hypotheticalCgpa?: number | null;
  hypotheticalIelts?: number | null;
  extraPublications?: number | null;
  extraProjects?: number | null;
}

export interface DisciplineProbabilityDto {
  discipline: string;
  probabilityPercent: number;
}

export interface TextClassificationDto {
  primaryDiscipline: string;
  confidencePercent: number;
  suggestedCategory: string;
  suggestedTags: string[];
  modelLabel: string;
  distribution: DisciplineProbabilityDto[];
}

export function mlGetVectorStatus(): Promise<VectorStatusDto> {
  return apiGet<VectorStatusDto>("/ml/vector-status");
}

export function mlGetSimilarEntities(
  entityType: "UNIVERSITY" | "PROGRAM" | "FACULTY" | "RESEARCH" | "SCHOLARSHIP" | "FUNDING" | "RESOURCE" | string,
  entityId: number,
  limit = 4
): Promise<SimilarEntityItemDto[]> {
  return apiGet<SimilarEntityItemDto[]>(
    `/ml/similar/${encodeURIComponent(entityType)}/${entityId}?limit=${limit}`
  );
}

export function mlGetResearchClusters(k = 4): Promise<ResearchClusterDto[]> {
  return apiGet<ResearchClusterDto[]>(`/ml/clusters?k=${k}`);
}

export function mlEvaluateAdmissionReadiness(
  payload: AdmissionReadinessRequest
): Promise<AdmissionReadinessDto> {
  return apiPost<AdmissionReadinessDto>("/ml/admission-readiness", payload);
}

export function mlClassifyAcademicText(payload: {
  title?: string;
  text: string;
}): Promise<TextClassificationDto> {
  return apiPost<TextClassificationDto>("/ml/classify-text", payload);
}
