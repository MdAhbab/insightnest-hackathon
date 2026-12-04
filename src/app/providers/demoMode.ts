import type { Role } from "./SessionProvider";

/**
 * Local demo mode: skips the sign-in screen by signing in with a seeded account.
 *
 * Enabled only when `VITE_DEMO_MODE=true` and `VITE_DEMO_PASSWORD` are set (in the
 * gitignored `frontend/.env`). Explicit Sign Out sets `insightnest.demo.signedOut` in
 * `sessionStorage` so clicking Sign out never immediately auto-relogins on the next render.
 */
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD ?? "";

export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true" && DEMO_PASSWORD !== "";

export const DEMO_SIGNED_OUT_KEY = "insightnest.demo.signedOut";

export function isDemoSignedOut(): boolean {
  try {
    return sessionStorage.getItem(DEMO_SIGNED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

export function markDemoSignedOut(): void {
  try {
    sessionStorage.setItem(DEMO_SIGNED_OUT_KEY, "1");
  } catch {}
}

export function clearDemoSignedOut(): void {
  try {
    sessionStorage.removeItem(DEMO_SIGNED_OUT_KEY);
  } catch {}
}

/** Seeded account used for each role (see extras/seed/insightnest_seed.sql). */
const DEMO_ACCOUNTS: Record<Role, string> = {
  Learner: "nusrat.jahan@insightnest.com",
  Faculty: "farhan.rahman@insightnest.com",
  Rep: "rep.demo@insightnest.com",
  Funder: "funder.demo@insightnest.com",
  Admin: "admin@insightnest.com",
};

export const DEMO_ROLES = Object.keys(DEMO_ACCOUNTS) as Role[];

export function demoCredentials(role: Role): { email: string; password: string } {
  return { email: DEMO_ACCOUNTS[role], password: DEMO_PASSWORD };
}
