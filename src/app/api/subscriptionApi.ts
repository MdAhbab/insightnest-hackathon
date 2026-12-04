import { apiGet, apiPost } from "./client";

export type SubscriptionPlanType = "FREE_SCHOLAR" | "RESEARCHER_PRO";
export type SubscriptionBillingCycle = "MONTHLY" | "ANNUAL" | "PPP_SCHOLAR";

export interface SubscriptionPerksDto {
  plan: SubscriptionPlanType;
  billingCycle: SubscriptionBillingCycle;
  active: boolean;
  isPro: boolean;
  pppEligible: boolean;
  pppReason?: string | null;
  monthlyPriceUsd: number;
  aiCreditsUsed: number;
  aiCreditsLimit: number | null;
  aiCreditsRemaining: number | null;
  unlimitedAi: boolean;
  whatIfSimulatorUnlocked: boolean;
  fullExportBundleUnlocked: boolean;
  earlyAlertsUnlocked: boolean;
  rebuttalMatrixUnlocked: boolean;
  activatedAt?: string | null;
  renewsAt?: string | null;
  perks: string[];
}

export function subscriptionGetMe(): Promise<SubscriptionPerksDto> {
  return apiGet<SubscriptionPerksDto>("/subscriptions/me");
}

export function subscriptionActivate(payload: {
  billingCycle: SubscriptionBillingCycle;
}): Promise<SubscriptionPerksDto> {
  return apiPost<SubscriptionPerksDto>("/subscriptions/activate", payload);
}

export function subscriptionCancel(): Promise<SubscriptionPerksDto> {
  return apiPost<SubscriptionPerksDto>("/subscriptions/cancel");
}
