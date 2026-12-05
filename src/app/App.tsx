import { useEffect, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { ThemeProvider } from "./providers/ThemeProvider";
import { SessionProvider, useSession, roleHome } from "./providers/SessionProvider";
import { SubscriptionProvider } from "./providers/SubscriptionProvider";
import { SavedItemsProvider } from "./hooks/useSavedItems";
import { ToastProvider } from "./components/Toast";
import { Router, useHashRoute, matchRoute } from "./router";
import { NavBar } from "./components/NavBar";
import { Footer } from "./components/Footer";
import { BezelCard, PillLink } from "./components/DesignPrimitives";
import { PROTOTYPE_MODE } from "./api/prototype";

import Home from "./pages/Home";
import PrototypeHome from "./pages/PrototypeHome";
import Explore from "./pages/Explore";
import FacultyDirectory from "./pages/FacultyDirectory";
import FacultyHub from "./pages/FacultyHub";
import Funding from "./pages/Funding";
import FundingDetail from "./pages/FundingDetail";
import FunderPortal from "./pages/FunderPortal";
import Blogs from "./pages/Blogs";
import BlogDetail from "./pages/BlogDetail";
import PublishingHub from "./pages/PublishingHub";
import Pricing from "./pages/Pricing";
import AIWorkspace from "./pages/AIWorkspace";
import Universities from "./pages/Universities";
import UniversityDetail from "./pages/UniversityDetail";
import Programs from "./pages/Programs";
import ProgramDetail from "./pages/ProgramDetail";
import Scholarships from "./pages/Scholarships";
import ScholarshipDetail from "./pages/ScholarshipDetail";
import Research from "./pages/Research";
import ResearchDetail from "./pages/ResearchDetail";
import Resources from "./pages/Resources";
import ResourceDetail from "./pages/ResourceDetail";
import Forums from "./pages/Forums";
import ThreadDetail from "./pages/ThreadDetail";
import Webinars from "./pages/Webinars";
import WebinarDetail from "./pages/WebinarDetail";
import Contact from "./pages/Contact";
import FAQ from "./pages/FAQ";
import { Login, Register } from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Counsellor from "./pages/Counsellor";
import Matchmaker from "./pages/Matchmaker";
import Librarian from "./pages/Librarian";
import Digest from "./pages/Digest";
import Messages from "./pages/Messages";
import Researcher from "./pages/Researcher";
import UniversityRep from "./pages/UniversityRep";
import Admin from "./pages/Admin";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";

const ROUTES = [
  { pattern: "/", Component: Home },
  { pattern: "/workspace", Component: PrototypeHome },
  { pattern: "/explore", Component: Explore },
  { pattern: "/faculty", Component: FacultyDirectory },
  { pattern: "/faculty/:id", Component: FacultyHub },
  { pattern: "/funding", Component: Funding },
  { pattern: "/funding/:id", Component: FundingDetail },
  { pattern: "/funder", Component: FunderPortal },
  { pattern: "/blogs", Component: Blogs },
  { pattern: "/blogs/:id", Component: BlogDetail },
  { pattern: "/publishing", Component: PublishingHub },
  { pattern: "/pricing", Component: Pricing },
  { pattern: "/ai", Component: AIWorkspace },
  { pattern: "/universities", Component: Universities },
  { pattern: "/universities/:id", Component: UniversityDetail },
  { pattern: "/programs", Component: Programs },
  { pattern: "/programs/:id", Component: ProgramDetail },
  { pattern: "/scholarships", Component: Scholarships },
  { pattern: "/scholarships/:id", Component: ScholarshipDetail },
  { pattern: "/research", Component: Research },
  { pattern: "/research/matchmaker", Component: Matchmaker },
  { pattern: "/research/:id", Component: ResearchDetail },
  { pattern: "/resources", Component: Resources },
  { pattern: "/resources/librarian", Component: Librarian },
  { pattern: "/resources/:id", Component: ResourceDetail },
  { pattern: "/forums", Component: Forums },
  { pattern: "/forums/:id", Component: ThreadDetail },
  { pattern: "/webinars", Component: Webinars },
  { pattern: "/webinars/:id", Component: WebinarDetail },
  { pattern: "/contact", Component: Contact },
  { pattern: "/faq", Component: FAQ },
  { pattern: "/login", Component: Login },
  { pattern: "/register", Component: Register },
  { pattern: "/dashboard", Component: Dashboard },
  { pattern: "/counsellor", Component: Counsellor },
  { pattern: "/digest", Component: Digest },
  { pattern: "/messages", Component: Messages },
  { pattern: "/messages/:id", Component: Messages },
  { pattern: "/researcher", Component: Researcher },
  { pattern: "/rep", Component: UniversityRep },
  { pattern: "/admin", Component: Admin },
  { pattern: "/admin/:section", Component: Admin },
  { pattern: "/profile", Component: Profile },
  { pattern: "/profile/:id", Component: Profile },
  { pattern: "/settings", Component: Settings },
];

const FULL_BLEED = new Set(["/login", "/register"]);

export default function App() {
  const { path, query } = useHashRoute();
  const match = matchRoute(path, ROUTES) ?? { Component: NotFound, params: {} };
  const Page = match.Component;
  const fullBleed = FULL_BLEED.has(path);
  const hideProgress = fullBleed || path === "/messages" || path.startsWith("/messages/");

  return (
    <ThemeProvider>
      <SessionProvider>
        <SubscriptionProvider>
          <ToastProvider>
            <SavedItemsProvider>
              <Router value={{ path, params: match.params, query }}>
                {!hideProgress && <ReadingProgress />}
                {!fullBleed && <NavBar />}
                <RouteGuard path={path}>
                  <div key={path} className="page-fade min-w-0 overflow-x-clip">
                    <Page />
                  </div>
                </RouteGuard>
                {!fullBleed && !PROTOTYPE_MODE && <Footer />}
                <style>{`
                  .page-fade { animation: pageFadeIn 0.5s cubic-bezier(0.22,1,0.36,1); }
                  @keyframes pageFadeIn { from { transform: translateY(5px); } to { transform: translateY(0); } }
                  @media (prefers-reduced-motion: reduce) { .page-fade { animation: none; } }
                `}</style>
              </Router>
            </SavedItemsProvider>
          </ToastProvider>
        </SubscriptionProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}

/** Routes that require sign-in */
const PROTECTED = [
  "/workspace",
  "/dashboard",
  "/messages",
  "/researcher",
  "/rep",
  "/funder",
  "/admin",
  "/digest",
  "/settings",
  "/profile/me",
];

/** Role-restricted routes:
 * /researcher -> Faculty (and Admin)
 * /rep        -> Rep (and Admin)
 * /funder     -> Funder (and Admin)
 * /admin      -> Admin only
 */
const ROLE_REQUIRED: { prefix: string; roles: string[] }[] = [
  { prefix: "/researcher", roles: ["Faculty", "Admin"] },
  { prefix: "/rep", roles: ["Rep", "Admin"] },
  { prefix: "/funder", roles: ["Funder", "Admin"] },
  { prefix: "/admin", roles: ["Admin"] },
];

function RouteGuard({ path, children }: { path: string; children: React.ReactNode }) {
  const { session, authPending } = useSession();

  const isWorkspace = path === "/workspace" || path.startsWith("/workspace/");
  const workspaceRedirect =
    !PROTOTYPE_MODE && isWorkspace
      ? session.signedIn
        ? roleHome(session.role)
        : "#/explore"
      : null;

  let roleMismatchRedirect: string | null = null;
  if (!workspaceRedirect && session.signedIn) {
    for (const { prefix, roles } of ROLE_REQUIRED) {
      if (path === prefix || path.startsWith(prefix + "/")) {
        if (!roles.includes(session.role)) {
          roleMismatchRedirect = roleHome(session.role);
          break;
        }
      }
    }
  }

  const redirectTarget = workspaceRedirect ?? roleMismatchRedirect;

  useEffect(() => {
    if (redirectTarget && window.location.hash !== redirectTarget) {
      window.location.hash = redirectTarget;
    }
  }, [redirectTarget]);

  if (redirectTarget) {
    return null;
  }

  const needsAuth = PROTECTED.some((p) => path === p || path.startsWith(p + "/"));

  if (needsAuth && !session.signedIn) {
    return authPending ? <DemoSignInPending /> : <SignInWall path={path} />;
  }

  return <>{children}</>;
}

function destinationTitle(path: string): string {
  if (path === "/dashboard" || path.startsWith("/dashboard")) return "Applicant & Scholar Dashboard";
  if (path === "/messages" || path.startsWith("/messages")) return "Direct Academic Correspondence";
  if (path === "/researcher" || path.startsWith("/researcher")) return "Principal Investigator Portal";
  if (path === "/funder" || path.startsWith("/funder")) return "Grantmaker & Funder Portal";
  if (path === "/rep" || path.startsWith("/rep")) return "University Representative Desk";
  if (path === "/admin" || path.startsWith("/admin")) return "Platform Governance & Administration";
  if (path === "/digest" || path.startsWith("/digest")) return "Deadline Sentinel Digest";
  if (path === "/settings" || path.startsWith("/settings")) return "Account & Scholarly Dossier Settings";
  if (path === "/profile/me" || path.startsWith("/profile")) return "Scholarly Dossier & CV";
  if (path === "/workspace" || path.startsWith("/workspace")) return "Shared Research Workspace";
  return "Academic Workspace";
}

function DemoSignInPending() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8" aria-busy="true">
      <BezelCard innerClassName="p-8 sm:p-10">
        <div className="inline-flex items-center gap-2.5 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3.5 py-1.5 font-mono text-xs font-medium text-[var(--oxford)]">
          <span className="h-2 w-2 rounded-full bg-[var(--oxford)] motion-safe:animate-pulse" />
          <span>Demo workspace · Signing in...</span>
        </div>
        <h1 className="editorial-display mt-5 text-2xl text-[var(--ink)] sm:text-4xl">
          Preparing your academic workspace
        </h1>
        <p className="mt-2 max-w-[52ch] text-sm text-[var(--ink-soft)]">
          Connecting to your seeded scholar session so you can inspect portals, applications, and research tools immediately.
        </p>
      </BezelCard>
    </main>
  );
}

function SignInWall({ path }: { path: string }) {
  const destLabel = destinationTitle(path);
  const nextEncoded = encodeURIComponent(path);

  if (PROTOTYPE_MODE) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
        <BezelCard innerClassName="p-7 sm:p-10 surface-academic-aura">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-mono text-xs font-medium text-[var(--oxford)]">
            <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Authenticated workspace</span>
          </div>
          <h1 className="editorial-display mt-4 max-w-[20ch] text-3xl text-[var(--ink)] sm:text-5xl">
            Sign in to open {destLabel}
          </h1>
          <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-[var(--ink-soft)]">
            Choose a demo persona to enter the portal tailored to your academic role. Your requested destination will open automatically.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <PillLink href={`#/login?next=${nextEncoded}`} variant="accent">
              Choose a role
            </PillLink>
            <PillLink href="#/" variant="ghost">
              Back to home
            </PillLink>
          </div>
        </BezelCard>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1280px] px-5 pt-28 pb-24 sm:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-7">
          <BezelCard className="h-full" innerClassName="flex h-full flex-col justify-between p-7 sm:p-10 surface-academic-aura">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-mono text-xs font-medium text-[var(--oxford)]">
                <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Sign-in required</span>
              </div>
              <h1 className="editorial-display mt-5 max-w-[20ch] text-3xl text-[var(--ink)] sm:text-5xl">
                Sign in to access {destLabel}
              </h1>
              <p className="mt-4 max-w-[56ch] text-base leading-relaxed text-[var(--ink-soft)]">
                Your destination (<span className="font-mono text-xs font-medium text-[var(--ink)]">{destLabel}</span>) belongs to your personal scholarly workspace. Sign in or create a free account to continue directly where you left off.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-3 pt-2">
              <PillLink href={`#/login?next=${nextEncoded}`} variant="accent">
                Sign in to continue
              </PillLink>
              <PillLink href={`#/register?next=${nextEncoded}`} variant="ghost">
                Create free account
              </PillLink>
            </div>
          </BezelCard>
        </div>

        <aside className="lg:col-span-5">
          <BezelCard className="h-full" innerClassName="p-7 sm:p-9">
            <div className="flex items-center gap-2 border-b border-[var(--rule)] pb-3.5 text-xs font-semibold text-[var(--oxford)]">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Included with your scholar account</span>
            </div>
            <ul className="mt-5 space-y-3.5 text-sm leading-relaxed text-[var(--ink-soft)]">
              <li className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                <span>Bookmark universities, degree programmes, fellowships, and grant campaigns in one shortlist.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                <span>Complete faculty prerequisite readings, rehearse mock interviews, and message supervisors directly.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                <span>Submit and revise programme and scholarship applications with real-time status tracking.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                <span>Track closing deadlines in Sentinel and export `.ics` schedules to your calendar.</span>
              </li>
            </ul>
          </BezelCard>
        </aside>
      </div>
    </main>
  );
}

function ReadingProgress() {
  const [p, setP] = useState(0);

  useEffect(() => {
    const on = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setP(max <= 0 ? 0 : Math.min(1, window.scrollY / max));
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed top-0 right-0 left-0 z-[70] h-[2px]">
      <div
        className="h-full origin-left"
        style={{
          background: "linear-gradient(90deg, var(--oxford) 0%, #4F46E5 55%, #0D9488 100%)",
          transform: `scaleX(${p})`,
          transition: "transform 0.1s linear",
        }}
      />
    </div>
  );
}
