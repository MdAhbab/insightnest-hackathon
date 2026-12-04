import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  authLogin,
  authLogout,
  authPersonaLogin,
  authRegister,
  usersMe,
  type AuthResponse,
} from "../api/endpoints";
import {
  clearAuth,
  getStoredAuth,
  SESSION_EXPIRED_EVENT,
  type StoredAuth,
  AUTH_KEY,
} from "../api/client";
import {
  clearDemoSignedOut,
  DEMO_MODE,
  demoCredentials,
  isDemoSignedOut,
  markDemoSignedOut,
} from "./demoMode";
import { PROTOTYPE_MODE, prototypeAuth } from "../api/prototype";
import { getAcademicInitials } from "../components/AcademicPrimitives";

function persistAuth(data: AuthResponse) {
  const stored: StoredAuth = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    user: {
      id: data.user.id,
      fullName: data.user.fullName,
      email: data.user.email,
      roles: data.user.roles,
      representedUniversityId: data.user.representedUniversityId ?? null,
      representedUniversityName: data.user.representedUniversityName ?? null,
    },
  };
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(stored));
  } catch {}
}

// FE display role
export type Role = "Learner" | "Faculty" | "Rep" | "Funder" | "Admin";

/**
 * Map backend role strings to FE Role label.
 * Picks highest-privilege if multiple: Admin > Rep > Faculty > Funder > Learner
 */
export function mapRoles(roles: string[]): Role {
  if (roles.includes("ADMIN")) return "Admin";
  if (roles.includes("UNIVERSITY_REP")) return "Rep";
  if (roles.includes("FACULTY")) return "Faculty";
  if (roles.includes("FUNDER")) return "Funder";
  return "Learner";
}

export function roleHome(role: Role): string {
  switch (role) {
    case "Admin":
      return "#/admin";
    case "Rep":
      return "#/rep";
    case "Faculty":
      return "#/researcher";
    case "Funder":
      return "#/funder";
    default:
      return "#/dashboard";
  }
}

function isAuthScreenHash(): boolean {
  if (typeof window === "undefined") return false;
  const raw = window.location.hash.replace(/^#/, "").split("?")[0];
  return raw === "/login" || raw === "/register";
}

// ─── Session shape ────────────────────────────────────────────────────────────

export type Session = {
  signedIn: boolean;
  role: Role;
  name: string;
  email: string;
  initial: string;
  /** @deprecated kept for compatibility; affiliation always empty in live mode */
  affiliation?: string;
  /** Internal: full user data */
  user?: {
    id: number;
    fullName: string;
    email: string;
    roles: string[];
    representedUniversityId?: number | null;
    representedUniversityName?: string | null;
  };
};

const DEFAULT_SESSION: Session = {
  signedIn: false,
  role: "Learner",
  name: "",
  email: "",
  initial: "IN",
};

function sessionFromAuth(stored: StoredAuth): Session {
  const role = mapRoles(stored.user.roles);
  const initial = getAcademicInitials(stored.user.fullName);
  return {
    signedIn: true,
    role,
    name: stored.user.fullName,
    email: stored.user.email,
    initial,
    affiliation: stored.user.representedUniversityName ?? "",
    user: stored.user,
  };
}

// ─── Context ──────────────────────────────────────────────────────────────────

export type SessionCtx = {
  session: Session;
  /** True while demo mode is signing in automatically; guards show a placeholder meanwhile. */
  authPending: boolean;
  /** True when the local demo mode (no sign-in screen) is active. */
  demoMode: boolean;
  /** Sign in with email + password. Throws ApiError on failure. */
  login: (email: string, password: string) => Promise<void>;
  /** Passwordless sign-in as one of the 10 named showcase stakeholder personas. */
  loginAsPersona: (email: string) => Promise<Role>;
  /** Register + auto sign in. Throws ApiError on failure. */
  register: (
    fullName: string,
    email: string,
    password: string,
    role: "LEARNER" | "FACULTY" | "UNIVERSITY_REP" | "FUNDER"
  ) => Promise<void>;
  /** Sign out — calls POST /auth/logout, clears storage, and prevents demo auto-relogin */
  logout: () => Promise<void>;
  /** Re-fetches /users/me and updates session.name / initial / roles / institution live */
  refreshSession: () => Promise<void>;
  /** Demo mode only: sign in as the seeded account for `role` and open its portal. No-op otherwise. */
  setRole: (role: Role) => void;
  /** Legacy alias kept for pages that call signIn(role). @deprecated */
  signIn: (role: Role) => void;
  /** Legacy alias kept for pages that call signOut(). @deprecated */
  signOut: () => void;
};

const Ctx = createContext<SessionCtx>({
  session: DEFAULT_SESSION,
  authPending: false,
  demoMode: false,
  login: async () => {},
  loginAsPersona: async () => "Learner",
  register: async () => {},
  logout: async () => {},
  refreshSession: async () => {},
  setRole: () => {},
  signIn: () => {},
  signOut: () => {},
});

// ─── Provider ─────────────────────────────────────────────────────────────────

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>(() => {
    if (!PROTOTYPE_MODE) {
      try {
        localStorage.removeItem("insightnest.session");
      } catch {}
    }
    const stored = getStoredAuth();
    if (stored) return sessionFromAuth(stored);
    return DEFAULT_SESSION;
  });

  // Reset to signed-out when API client reports an unrecoverable 401
  useEffect(() => {
    const onExpired = () => setSession(DEFAULT_SESSION);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // Keep localStorage in sync when session changes
  useEffect(() => {
    if (!session.signedIn) {
      clearAuth();
    }
  }, [session.signedIn]);

  const login = useCallback(async (email: string, password: string) => {
    clearDemoSignedOut();
    const data = await authLogin({ email, password });
    persistAuth(data);
    setSession(
      sessionFromAuth({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      })
    );
  }, []);

  const loginAsPersona = useCallback(async (email: string): Promise<Role> => {
    clearDemoSignedOut();
    const data = await authPersonaLogin({ email });
    persistAuth(data);
    const nextSession = sessionFromAuth({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
    });
    setSession(nextSession);
    return nextSession.role;
  }, []);

  const register = useCallback(
    async (
      fullName: string,
      email: string,
      password: string,
      role: "LEARNER" | "FACULTY" | "UNIVERSITY_REP" | "FUNDER"
    ) => {
      clearDemoSignedOut();
      const data = await authRegister({ fullName, email, password, role });
      persistAuth(data);
      setSession(
        sessionFromAuth({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
        })
      );
    },
    []
  );

  const logout = useCallback(async () => {
    markDemoSignedOut();
    try {
      const stored = getStoredAuth();
      if (stored?.refreshToken) {
        await authLogout({ refreshToken: stored.refreshToken });
      }
    } catch {
      // Best-effort; always clear locally
    } finally {
      clearAuth();
      setSession(DEFAULT_SESSION);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const stored = getStoredAuth();
    if (!stored) return;
    try {
      const freshUser = await usersMe();
      const updatedStored: StoredAuth = {
        ...stored,
        user: {
          id: freshUser.id,
          fullName: freshUser.fullName,
          email: freshUser.email,
          roles: freshUser.roles,
          representedUniversityId: freshUser.representedUniversityId ?? null,
          representedUniversityName: freshUser.representedUniversityName ?? null,
        },
      };
      try {
        localStorage.setItem(AUTH_KEY, JSON.stringify(updatedStored));
      } catch {}
      setSession(sessionFromAuth(updatedStored));
    } catch {
      // Keep existing session if transient network failure occurs
    }
  }, []);

  // Sign-out-first persona model: never auto-sign-in silently on refresh; users choose one of
  // the 10 named stakeholder personas (no password needed) or email/password on #/login.
  const [authPending] = useState(false);
  const demoAttempted = useRef(false);

  const setRole = useCallback(
    async (role: Role) => {
      clearDemoSignedOut();
      if (PROTOTYPE_MODE) {
        const backendRole = {
          Learner: "LEARNER",
          Faculty: "FACULTY",
          Rep: "UNIVERSITY_REP",
          Funder: "FUNDER",
          Admin: "ADMIN",
        }[role];
        const data = prototypeAuth(backendRole) as AuthResponse;
        persistAuth(data);
        setSession(sessionFromAuth(data));
        window.location.hash = roleHome(role);
        return;
      }
      if (!DEMO_MODE) return;
      const { email, password } = demoCredentials(role);
      demoAttempted.current = true;
      try {
        await login(email, password);
        window.location.hash = roleHome(role);
      } finally {
        demoAttempted.current = false;
      }
    },
    [login]
  );

  const signIn = useCallback((_role: Role) => {}, []);

  const signOut = useCallback(async () => {
    await logout();
  }, [logout]);

  return (
    <Ctx.Provider
      value={{
        session,
        authPending,
        demoMode: PROTOTYPE_MODE || DEMO_MODE,
        login,
        loginAsPersona,
        register,
        logout,
        refreshSession,
        setRole,
        signIn,
        signOut,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  return useContext(Ctx);
}
