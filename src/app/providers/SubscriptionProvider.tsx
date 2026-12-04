import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  subscriptionActivate,
  subscriptionCancel,
  subscriptionGetMe,
  type SubscriptionBillingCycle,
  type SubscriptionPerksDto,
} from "../api/subscriptionApi";
import { useSession } from "./SessionProvider";

const DEFAULT_FREE_SUBSCRIPTION: SubscriptionPerksDto = {
  plan: "FREE_SCHOLAR",
  billingCycle: "MONTHLY",
  active: true,
  isPro: false,
  pppEligible: false,
  pppReason: null,
  monthlyPriceUsd: 0,
  aiCreditsUsed: 0,
  aiCreditsLimit: 5,
  aiCreditsRemaining: 5,
  unlimitedAi: false,
  whatIfSimulatorUnlocked: false,
  fullExportBundleUnlocked: false,
  earlyAlertsUnlocked: false,
  rebuttalMatrixUnlocked: false,
  activatedAt: null,
  renewsAt: null,
  perks: [
    "Unlimited university, lab & faculty discovery",
    "Faculty reading gate & direct messages",
    "5 monthly embedded AI workflow credits",
  ],
};

interface SubscriptionContextValue {
  subscription: SubscriptionPerksDto;
  loading: boolean;
  isPro: boolean;
  refreshSubscription: () => Promise<void>;
  activatePro: (billingCycle: SubscriptionBillingCycle) => Promise<SubscriptionPerksDto>;
  cancelPro: () => Promise<SubscriptionPerksDto>;
}

const SubscriptionContext = createContext<SubscriptionContextValue>({
  subscription: DEFAULT_FREE_SUBSCRIPTION,
  loading: false,
  isPro: false,
  refreshSubscription: async () => {},
  activatePro: async () => DEFAULT_FREE_SUBSCRIPTION,
  cancelPro: async () => DEFAULT_FREE_SUBSCRIPTION,
});

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [subscription, setSubscription] = useState<SubscriptionPerksDto>(DEFAULT_FREE_SUBSCRIPTION);
  const [loading, setLoading] = useState(false);

  const refreshSubscription = useCallback(async () => {
    if (!session.signedIn) {
      setSubscription(DEFAULT_FREE_SUBSCRIPTION);
      return;
    }
    setLoading(true);
    try {
      const data = await subscriptionGetMe();
      setSubscription(data);
    } catch {
      setSubscription(DEFAULT_FREE_SUBSCRIPTION);
    } finally {
      setLoading(false);
    }
  }, [session.signedIn]);

  useEffect(() => {
    void refreshSubscription();
  }, [refreshSubscription, session.user?.id, session.role]);

  const activatePro = useCallback(async (billingCycle: SubscriptionBillingCycle) => {
    const updated = await subscriptionActivate({ billingCycle });
    setSubscription(updated);
    return updated;
  }, []);

  const cancelPro = useCallback(async () => {
    const updated = await subscriptionCancel();
    setSubscription(updated);
    return updated;
  }, []);

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      subscription,
      loading,
      isPro: Boolean(subscription.isPro && subscription.active),
      refreshSubscription,
      activatePro,
      cancelPro,
    }),
    [subscription, loading, refreshSubscription, activatePro, cancelPro]
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription() {
  return useContext(SubscriptionContext);
}
