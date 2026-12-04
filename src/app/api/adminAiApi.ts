import { apiGet, apiPost, apiPut } from "./client";

export interface ModelHealthEntryDto {
  provider: string;
  model: string;
  keySlot: string;
  coolingDown: boolean;
  cooldownRemainingSeconds: number;
  lastError?: string | null;
}

export interface AdminAiConfigDto {
  enabled: boolean;
  providerOrder: string[];
  geminiPrimaryKeyMasked?: string | null;
  geminiPrimaryConfigured: boolean;
  geminiFallbackKeyMasked?: string | null;
  geminiFallbackConfigured: boolean;
  groqPrimaryKeyMasked?: string | null;
  groqPrimaryConfigured: boolean;
  groqFallbackKeyMasked?: string | null;
  groqFallbackConfigured: boolean;
  geminiModels: string[];
  availableGeminiCatalog: string[];
  groqModels: string[];
  availableGroqCatalog: string[];
  temperature: number;
  timeoutSeconds: number;
  totalCallsSucceeded: number;
  totalFallbacksTriggered: number;
  lastActiveProvider?: string | null;
  lastActiveModel?: string | null;
  modelHealth: ModelHealthEntryDto[];
  updatedAt?: string | null;
}

export interface UpdateAdminAiConfigRequest {
  enabled?: boolean;
  providerOrder?: string[];
  geminiPrimaryKey?: string;
  clearGeminiPrimaryKey?: boolean;
  geminiFallbackKey?: string;
  clearGeminiFallbackKey?: boolean;
  groqPrimaryKey?: string;
  clearGroqPrimaryKey?: boolean;
  groqFallbackKey?: string;
  clearGroqFallbackKey?: boolean;
  geminiModels?: string[];
  groqModels?: string[];
  temperature?: number;
  timeoutSeconds?: number;
}

export interface ProbeAttemptDto {
  provider: string;
  keySlot: string;
  model: string;
  endpointMode?: string | null;
  success: boolean;
  latencyMs: number;
  detail: string;
}

export interface AdminAiProbeResponse {
  anyLiveProviderSucceeded: boolean;
  resolvedProvider: string;
  resolvedModel: string;
  latencyMs: number;
  sampleReply: string;
  attempts: ProbeAttemptDto[];
}

export function adminGetAiConfig(): Promise<AdminAiConfigDto> {
  return apiGet<AdminAiConfigDto>("/admin/ai-config");
}

export function adminUpdateAiConfig(
  payload: UpdateAdminAiConfigRequest
): Promise<AdminAiConfigDto> {
  return apiPut<AdminAiConfigDto>("/admin/ai-config", payload);
}

export function adminTestAiConfig(): Promise<AdminAiProbeResponse> {
  return apiPost<AdminAiProbeResponse>("/admin/ai-config/test", {});
}
