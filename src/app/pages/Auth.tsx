import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LogOut,
  Microscope,
  ShieldCheck,
} from "lucide-react";
import { useSession, roleHome, mapRoles, type Role } from "../providers/SessionProvider";
import { useRouter } from "../router";
import { ApiError, AUTH_KEY } from "../api/client";
import { authListPersonas, type ShowcasePersonaDto } from "../api/endpoints";
import { PROTOTYPE_MODE } from "../api/prototype";
import { getAcademicInitials } from "../components/AcademicPrimitives";
import { BezelCard, PillButton, PillLink } from "../components/DesignPrimitives";
import { ThemeToggle } from "../components/ThemeToggle";
import researchCollabImg from "../../assets/research-collaboration.png";

export function Login() {
  return PROTOTYPE_MODE ? <PrototypeAuth /> : <AuthPanel mode="login" />;
}

export function Register() {
  return PROTOTYPE_MODE ? <PrototypeAuth /> : <AuthPanel mode="register" />;
}

const FALLBACK_SHOWCASE_PERSONAS: ShowcasePersonaDto[] = [
  {
    email: "nusrat.jahan@insightnest.com",
    fullName: "Nusrat Jahan",
    role: "LEARNER",
    roleLabel: "Learner",
    title: "MSc Computer Science Candidate",
    affiliation: "BUET, Dhaka",
    highlight: "Completed DOI paper reviews + AI Viva (89/100) for Prof. Farhan Rahman",
  },
  {
    email: "arif.hossain@du.ac.bd",
    fullName: "Arif Hossain",
    role: "LEARNER",
    roleLabel: "Learner",
    title: "Doctoral Researcher in Climate & Biomedical Data",
    affiliation: "University of Dhaka",
    highlight: "Researcher Pro Subscriber (Regional PPP Active)",
  },
  {
    email: "farhan.rahman@insightnest.com",
    fullName: "Prof. Dr. Farhan Rahman",
    role: "FACULTY",
    roleLabel: "Faculty",
    title: "Professor of Climate ML & Hydrological Systems",
    affiliation: "University of Oxford / BUET Visiting Chair",
    highlight: "Has Priority-Verified Candidate #1 in Inbox",
  },
  {
    email: "lukas.meier@ethz.ch",
    fullName: "Prof. Dr. Lukas Meier",
    role: "FACULTY",
    roleLabel: "Faculty",
    title: "Professor of Autonomous Robotics & Embedded AI",
    affiliation: "ETH Zürich",
    highlight: "Independent Lab Inbox (Cross-Faculty Privacy Check)",
  },
  {
    email: "rep.demo@insightnest.com",
    fullName: "Tanvir Ahmed",
    role: "UNIVERSITY_REP",
    roleLabel: "University Rep",
    title: "Graduate Admissions Coordinator",
    affiliation: "BUET Admissions Desk",
    highlight: "Manages BUET programmes, fellowships & applicants",
  },
  {
    email: "claire.moreau@tum.de",
    fullName: "Dr. Claire Moreau",
    role: "UNIVERSITY_REP",
    roleLabel: "University Rep",
    title: "International Graduate Admissions Director",
    affiliation: "Technical University of Munich (TUM)",
    highlight: "Manages European MSc/PhD admissions desk",
  },
  {
    email: "funder.demo@insightnest.com",
    fullName: "Dr. Tariq Mahmud",
    role: "FUNDER",
    roleLabel: "Research Funder",
    title: "Program Director, Science Grants",
    affiliation: "Frontier Science Catalyst Foundation",
    highlight: "Active milestone pledges & unlocked NDA dossiers",
  },
  {
    email: "elena.rostova@helvetia-science.ch",
    fullName: "Elena Rostova",
    role: "FUNDER",
    roleLabel: "Research Funder",
    title: "Principal Grant Officer",
    affiliation: "Helvetia Research Trust, Zürich",
    highlight: "European & Global R&D micro-grant portfolio",
  },
  {
    email: "admin@insightnest.com",
    fullName: "Dr. Kamal Uddin",
    role: "ADMIN",
    roleLabel: "Administrator",
    title: "Chief Academic Governance Officer",
    affiliation: "InsightNest Platform Governance",
    highlight: "Full catalogue, audit & user oversight",
  },
  {
    email: "sarah.jenkins@insightnest.org",
    fullName: "Sarah Jenkins",
    role: "ADMIN",
    roleLabel: "Administrator",
    title: "Head of Institutional & Open-Science Compliance",
    affiliation: "InsightNest Verification Desk",
    highlight: "Venue indexing, disclosure & compliance audit",
  },
];

const STAKEHOLDER_GROUPS: {
  roleKey: string;
  groupLabel: string;
  Icon: typeof GraduationCap;
}[] = [
  { roleKey: "LEARNER", groupLabel: "Learners", Icon: GraduationCap },
  { roleKey: "FACULTY", groupLabel: "Faculty", Icon: Microscope },
  { roleKey: "UNIVERSITY_REP", groupLabel: "University Reps", Icon: Building2 },
  { roleKey: "FUNDER", groupLabel: "Research Funders", Icon: Coins },
  { roleKey: "ADMIN", groupLabel: "Administrators", Icon: ShieldCheck },
];

function cleanCopy(text?: string | null): string {
  return (text ?? "").replace(/[\u2013\u2014]/g, "·").trim();
}

const PROTOTYPE_ROLES = [
  {
    role: "Learner" as Role,
    title: "Learner",
    detail: "Discover universities, save research opportunities, and track applications.",
    Icon: GraduationCap,
  },
  {
    role: "Faculty" as Role,
    title: "Faculty & Researcher",
    detail: "Lead projects, share required readings, and manage research teams.",
    Icon: Microscope,
  },
  {
    role: "Funder" as Role,
    title: "Research Funder",
    detail: "Review disclosure-scored campaigns, unlock dossiers, and back milestones.",
    Icon: Coins,
  },
  {
    role: "Rep" as Role,
    title: "University Representative",
    detail: "Manage institutional programmes, scholarships, webinars, and applications.",
    Icon: Building2,
  },
  {
    role: "Admin" as Role,
    title: "Administrator",
    detail: "Oversee platform catalogue, user accounts, applications, and FAQs.",
    Icon: ShieldCheck,
  },
] as const;

function AuthTopBar() {
  return (
    <header className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-5 pt-5 pb-3 sm:px-8">
      <a
        href="#/"
        className="group inline-flex items-center gap-2.5 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-2xs transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
      >
        <ArrowLeft
          className="h-3.5 w-3.5 text-[var(--oxford)] transition-transform duration-300 group-hover:-translate-x-0.5"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>Back to InsightNest</span>
      </a>
      <ThemeToggle />
    </header>
  );
}

function PrototypeAuth() {
  const { session, setRole } = useSession();
  const { query } = useRouter();
  const nextRaw = query.get("next") ?? "";
  const next = /^\/[A-Za-z0-9]/.test(nextRaw) ? nextRaw : "";
  const [selected, setSelected] = useState<Role>("Learner");

  useEffect(() => {
    if (session.signedIn) {
      window.location.hash = next ? `#${next}` : roleHome(session.role);
    }
  }, [session.signedIn, session.role, next]);

  if (session.signedIn) return null;

  const active = PROTOTYPE_ROLES.find((item) => item.role === selected)!;

  return (
    <main className="relative z-[1] min-h-[100dvh] pb-16 text-[var(--ink)]">
      <AuthTopBar />
      <div className="mx-auto mt-3 max-w-[1280px] px-5 sm:px-8">
        <BezelCard innerClassName="overflow-hidden p-0">
          <div className="grid lg:grid-cols-12">
            <section className="order-1 p-6 sm:p-9 lg:order-2 lg:col-span-7 lg:p-10">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="editorial-display text-2xl text-[var(--ink)] sm:text-3xl">
                    Select your academic workspace
                  </h1>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">
                    Pick a persona to explore InsightNest immediately.
                  </p>
                </div>
                <span className="rounded-full bg-[var(--paper-deep)] px-3 py-1 font-mono text-xs font-medium text-[var(--ink-soft)]">
                  Prototype access
                </span>
              </div>

              <div
                className="mt-6 grid gap-3 sm:grid-cols-2"
                role="radiogroup"
                aria-label="Choose a workspace role"
              >
                {PROTOTYPE_ROLES.map(({ role, title, detail, Icon }) => {
                  const checked = selected === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => setSelected(role)}
                      className="rounded-2xl border p-4 text-left transition-all"
                      style={{
                        borderColor: checked ? "var(--oxford)" : "var(--rule-strong)",
                        background: checked
                          ? "color-mix(in srgb, var(--oxford) 8%, var(--paper-raised))"
                          : "var(--paper)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--paper-deep)]">
                          <Icon className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                        </span>
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full border"
                          style={{ borderColor: checked ? "var(--oxford)" : "var(--rule-strong)" }}
                        >
                          {checked && <span className="h-2.5 w-2.5 rounded-full bg-[var(--oxford)]" />}
                        </span>
                      </div>
                      <div className="mt-3 text-sm font-semibold text-[var(--ink)]">{title}</div>
                      <p className="mt-1 text-xs leading-5 text-[var(--ink-soft)]">{detail}</p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6">
                <PillButton
                  type="button"
                  variant="accent"
                  onClick={() => setRole(selected)}
                  className="w-full justify-between"
                >
                  Continue to {active.title} portal
                </PillButton>
              </div>
            </section>

            <aside className="surface-academic-aura order-2 flex flex-col justify-between border-t border-[var(--rule)] p-7 sm:p-10 lg:order-1 lg:col-span-5 lg:border-t-0 lg:border-r">
              <div>
                <span className="inline-flex items-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-mono text-xs font-medium text-[var(--oxford)]">
                  Interactive Workspace
                </span>
                <h2 className="editorial-display mt-5 text-2xl text-[var(--ink)] sm:text-3xl">
                  Tailored portals for every stakeholder
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
                  Each role opens dedicated workflows for admissions, laboratory supervision, milestone grantmaking, or institutional governance.
                </p>
              </div>
              <div className="mt-8 border-t border-[var(--rule)] pt-4 text-xs text-[var(--ink-faint)]">
                Sign out anytime from your account menu to switch personas.
              </div>
            </aside>
          </div>
        </BezelCard>
      </div>
    </main>
  );
}

type RegRole = "Learner" | "Faculty" | "Funder" | "Rep";

const ROLE_OPTIONS: {
  id: RegRole;
  apiRole: "LEARNER" | "FACULTY" | "FUNDER" | "UNIVERSITY_REP";
  label: string;
  hint: string;
  Icon: typeof GraduationCap;
}[] = [
  {
    id: "Learner",
    apiRole: "LEARNER",
    label: "Learner",
    hint: "Discover universities, complete faculty readings, apply to programmes, and prepare for interviews.",
    Icon: GraduationCap,
  },
  {
    id: "Faculty",
    apiRole: "FACULTY",
    label: "Faculty",
    hint: "Publish open research, upload prerequisite readings, and plan journal submissions.",
    Icon: Microscope,
  },
  {
    id: "Funder",
    apiRole: "FUNDER",
    label: "Funder",
    hint: "Browse disclosure-scored research campaigns, unlock NDA dossiers, and fund milestones.",
    Icon: Coins,
  },
  {
    id: "Rep",
    apiRole: "UNIVERSITY_REP",
    label: "Rep",
    hint: "Manage your institution's programmes, scholarships, webinars, and admissions applications.",
    Icon: Building2,
  },
];

const ROLE_MAP: Record<RegRole, "LEARNER" | "FACULTY" | "FUNDER" | "UNIVERSITY_REP"> = {
  Learner: "LEARNER",
  Faculty: "FACULTY",
  Funder: "FUNDER",
  Rep: "UNIVERSITY_REP",
};

function validate(
  isReg: boolean,
  values: { name: string; email: string; pw: string }
): Record<string, string> {
  const errs: Record<string, string> = {};
  if (isReg && !values.name.trim()) {
    errs.fullName = "Full name is required.";
  }
  if (!values.email.trim()) {
    errs.email = "Email address is required.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errs.email = "Enter a valid email address.";
  }
  if (!values.pw) {
    errs.password = "Password is required.";
  } else if (values.pw.length < 8) {
    errs.password = "Password must be at least 8 characters.";
  }
  return errs;
}

function AuthPanel({ mode }: { mode: "login" | "register" }) {
  const isReg = mode === "register";
  const { login, loginAsPersona, register, logout, session } = useSession();
  const { query } = useRouter();
  const nextRaw = query.get("next") ?? "";
  const next = /^\/[A-Za-z0-9]/.test(nextRaw) ? nextRaw : "";
  const nextSuffix = next ? `?next=${encodeURIComponent(next)}` : "";

  const [personas, setPersonas] = useState<ShowcasePersonaDto[]>(FALLBACK_SHOWCASE_PERSONAS);
  const [personaLoadingEmail, setPersonaLoadingEmail] = useState<string | null>(null);

  const [v, setV] = useState<{ name: string; email: string; pw: string; regRole: RegRole }>({
    name: "",
    email: "",
    pw: "",
    regRole: "Learner",
  });
  const [showPw, setShowPw] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authListPersonas()
      .then((list) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          setPersonas(
            list.map((p) => ({
              ...p,
              fullName: cleanCopy(p.fullName),
              title: cleanCopy(p.title),
              affiliation: cleanCopy(p.affiliation),
              highlight: cleanCopy(p.highlight),
            }))
          );
        }
      })
      .catch(() => {
        // Static fallback list remains active with zero layout shift
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const groupedPersonas = useMemo(() => {
    return STAKEHOLDER_GROUPS.map((group) => ({
      ...group,
      items: personas.filter((p) => p.role === group.roleKey).slice(0, 2),
    }));
  }, [personas]);

  const navigateAfterAuth = () => {
    try {
      const stored = localStorage.getItem(AUTH_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { user?: { roles?: string[] } };
        const role = mapRoles(parsed.user?.roles ?? []);
        window.location.hash = next ? `#${next}` : roleHome(role);
        return;
      }
    } catch {}
    window.location.hash = next ? `#${next}` : "#/dashboard";
  };

  const handlePersonaSignIn = async (persona: ShowcasePersonaDto) => {
    if (pending || personaLoadingEmail !== null) return;
    setGeneralError("");
    setFieldErrors({});
    setPersonaLoadingEmail(persona.email);
    try {
      if (session.signedIn) {
        await logout();
      }
      const role = await loginAsPersona(persona.email);
      window.location.hash = next ? `#${next}` : roleHome(role);
    } catch (err) {
      setGeneralError(
        err instanceof ApiError
          ? cleanCopy(err.message) || `Could not sign in as ${persona.fullName}.`
          : "Network error while signing in to stakeholder persona."
      );
    } finally {
      setPersonaLoadingEmail(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError("");

    const clientErrs = validate(isReg, v);
    if (Object.keys(clientErrs).length > 0) {
      setFieldErrors(clientErrs);
      return;
    }
    setFieldErrors({});
    setPending(true);

    try {
      if (isReg) {
        await register(v.name.trim(), v.email.trim(), v.pw, ROLE_MAP[v.regRole]);
      } else {
        await login(v.email.trim(), v.pw);
      }
      navigateAfterAuth();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
        } else {
          setGeneralError(
            cleanCopy(err.message) || "Authentication failed. Please check your credentials."
          );
        }
      } else {
        setGeneralError("Network error. Please check your connection and try again.");
      }
    } finally {
      setPending(false);
    }
  };

  const fieldErr = (key: string) => fieldErrors[key] || fieldErrors[key.toLowerCase()];
  const activeRoleOption = ROLE_OPTIONS.find((r) => r.id === v.regRole) ?? ROLE_OPTIONS[0];

  const inputClasses =
    "mt-1.5 w-full rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] transition-colors focus:border-[var(--oxford)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--oxford)_22%,transparent)]";

  return (
    <main className="relative z-[1] min-h-[100dvh] pb-16 text-[var(--ink)]">
      <AuthTopBar />

      <div className="mx-auto mt-2 max-w-[1280px] px-5 sm:px-8 lg:mt-4">
        {session.signedIn && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-4 py-3 text-xs sm:px-5">
            <span className="text-[var(--ink-soft)]">
              Currently signed in as <strong className="text-[var(--ink)]">{session.name}</strong> (
              {session.role} · <span className="font-mono">{session.email}</span>)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={next ? `#${next}` : roleHome(session.role)}
                className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
              >
                <span>Open portal</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1 font-semibold text-[var(--ink)] hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Sign out first</span>
              </button>
            </div>
          </div>
        )}

        {generalError && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-[color-mix(in_srgb,var(--oxblood)_38%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_9%,var(--paper-raised))] px-4 py-3 text-xs font-medium text-[var(--oxblood)]"
          >
            {generalError}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-9">
          {/* Left / Primary Showcase on #/login: 10 Named Stakeholder Personas (2 per Role, Passwordless) */}
          {!isReg ? (
            <section
              aria-label="Instant Stakeholder Sign-In"
              className="order-1 lg:col-span-7"
            >
              <BezelCard innerClassName="surface-academic-aura p-5 sm:p-7 lg:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rule)] pb-5">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--oxford)]">
                      <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>10 Curated Accounts · Real JWT Session</span>
                    </div>
                    <h1 className="editorial-display text-2xl text-[var(--ink)] sm:text-3xl">
                      Instant Stakeholder Sign-In (No Password Required)
                    </h1>
                    <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                      Choose any of the 10 named stakeholder accounts across all 5 roles below to inspect live portals, faculty-private priority inboxes, and Regional PPP perks immediately.
                    </p>
                  </div>
                </div>

                <div className="space-y-5">
                  {groupedPersonas.map(({ roleKey, groupLabel, Icon, items }) => (
                    <div key={roleKey} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{groupLabel}</span>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                          {items.length} accounts
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {items.map((persona) => {
                          const isBusy = personaLoadingEmail === persona.email;
                          const isCurrent =
                            session.signedIn &&
                            session.email.toLowerCase() === persona.email.toLowerCase();

                          return (
                            <button
                              key={persona.email}
                              type="button"
                              disabled={pending || personaLoadingEmail !== null}
                              onClick={() => void handlePersonaSignIn(persona)}
                              className="group flex min-w-0 flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 hover:border-[var(--oxford)] active:scale-[0.99] disabled:opacity-60"
                              style={{
                                borderColor: isCurrent
                                  ? "var(--oxford)"
                                  : isBusy
                                  ? "var(--oxford)"
                                  : "var(--rule-strong)",
                                background: isCurrent
                                  ? "color-mix(in srgb, var(--oxford) 8%, var(--paper-elevated))"
                                  : "var(--paper-raised)",
                              }}
                            >
                              <div className="min-w-0 space-y-2">
                                <div className="flex items-start justify-between gap-2.5">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-deep))] font-mono text-xs font-bold tracking-tight text-[var(--oxford)]">
                                      {getAcademicInitials(persona.fullName)}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="truncate text-sm font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)]">
                                        {persona.fullName}
                                      </div>
                                      <div className="truncate font-mono text-[11px] text-[var(--ink-faint)]">
                                        {persona.affiliation}
                                      </div>
                                    </div>
                                  </div>

                                  <span className="shrink-0 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--oxford)] group-hover:border-[var(--oxford)]">
                                    {isBusy
                                      ? "Signing in..."
                                      : isCurrent
                                      ? "Active"
                                      : "Enter"}
                                  </span>
                                </div>

                                <div className="text-xs font-medium text-[var(--ink-soft)]">
                                  {persona.title}
                                </div>
                              </div>

                              <div className="mt-3 border-t border-[var(--rule)] pt-2.5 text-[11.5px] leading-snug text-[var(--oxford)]">
                                {persona.highlight}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4 text-xs text-[var(--ink-faint)]">
                  <span>To switch personas later, sign out from the top-right account menu first.</span>
                  <PillLink href="#/explore" variant="ghost" className="!px-3.5 !py-1.5 !text-xs">
                    Browse catalogue as guest
                  </PillLink>
                </div>
              </BezelCard>
            </section>
          ) : (
            /* Institutional Showcase Panel when on #/register */
            <aside className="order-2 lg:order-1 lg:col-span-6">
              <BezelCard
                className="h-full"
                innerClassName="surface-academic-aura flex h-full flex-col justify-between p-6 sm:p-9 lg:p-10"
              >
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 py-1 font-mono text-xs font-medium text-[var(--oxford)]">
                    <span>InsightNest Academic Network</span>
                  </div>

                  <h2 className="editorial-display mt-5 max-w-[16ch] text-3xl text-[var(--ink)] sm:text-4xl">
                    Where rigorous research meets its next collaborator
                  </h2>

                  <p className="mt-3.5 max-w-[46ch] text-sm leading-relaxed text-[var(--ink-soft)] sm:text-base">
                    Connect with faculty supervisors, apply to global degree programmes, and back disclosure-verified research grants from one calm scholarly platform.
                  </p>

                  <div className="mt-6 overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]">
                    <img
                      src={researchCollabImg}
                      alt="Academic researchers collaborating over experimental notes"
                      className="aspect-[16/9] w-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>

                  <ul className="mt-6 space-y-3 text-sm text-[var(--ink-soft)]">
                    {[
                      "Search universities, laboratories, and principal investigators across 16 global regions",
                      "Verify DOI paper reviews and rehearse structured viva interviews before outreach",
                      "Track applications, scholarships, and 0% F&A research grant milestones",
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxford)]"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-5 text-xs text-[var(--ink-faint)]">
                  <span>Want to test a seeded persona with zero setup?</span>
                  <PillLink
                    href={`#/login${nextSuffix}`}
                    variant="ghost"
                    className="!px-3.5 !py-1.5 !text-xs"
                  >
                    10-Persona Instant Sign-In
                  </PillLink>
                </div>
              </BezelCard>
            </aside>
          )}

          {/* Standard Email + Password Sign-In / Register Column */}
          <section
            className={
              isReg
                ? "order-1 flex items-center justify-center lg:order-2 lg:col-span-6"
                : "order-2 lg:col-span-5 lg:sticky lg:top-6"
            }
          >
            <div className="w-full">
              <BezelCard innerClassName="p-5 sm:p-7">
                {/* Segmented Sign in / Create account toggle preserving ?next= */}
                <div className="grid grid-cols-2 gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
                  <a
                    href={`#/login${nextSuffix}`}
                    className={`rounded-full px-4 py-2 text-center text-xs font-semibold transition-all ${
                      !isReg
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    Sign in
                  </a>
                  <a
                    href={`#/register${nextSuffix}`}
                    className={`rounded-full px-4 py-2 text-center text-xs font-semibold transition-all ${
                      isReg
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    Create account
                  </a>
                </div>

                <div className="mt-5">
                  <h2 className="editorial-display text-2xl text-[var(--ink)] sm:text-3xl">
                    {isReg ? "Create your scholar account" : "Email & password sign-in"}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">
                    {isReg
                      ? "Select your academic role and enter your credentials."
                      : "Sign in with your personal or institutional email address."}
                  </p>
                </div>

                <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
                  {isReg && (
                    <>
                      <div>
                        <label
                          htmlFor="auth-fullname"
                          className="block text-xs font-semibold text-[var(--ink)]"
                        >
                          Full name
                        </label>
                        <input
                          id="auth-fullname"
                          type="text"
                          value={v.name}
                          onChange={(e) => {
                            setV({ ...v, name: e.target.value });
                            setFieldErrors((prev) => {
                              const nextErrs = { ...prev };
                              delete nextErrs.fullName;
                              return nextErrs;
                            });
                          }}
                          autoComplete="name"
                          placeholder="Dr. Nusrat Jahan"
                          className={inputClasses}
                        />
                        {fieldErr("fullName") && (
                          <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                            {fieldErr("fullName")}
                          </p>
                        )}
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-[var(--ink)]">
                          Academic role
                        </span>
                        <div
                          className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"
                          role="radiogroup"
                          aria-label="Account role"
                        >
                          {ROLE_OPTIONS.map((opt) => {
                            const selected = v.regRole === opt.id;
                            const Icon = opt.Icon;
                            return (
                              <button
                                type="button"
                                key={opt.id}
                                role="radio"
                                aria-checked={selected}
                                onClick={() => setV({ ...v, regRole: opt.id })}
                                className="flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-semibold transition-all"
                                style={{
                                  borderColor: selected ? "var(--oxford)" : "var(--rule-strong)",
                                  background: selected
                                    ? "color-mix(in srgb, var(--oxford) 10%, var(--paper-raised))"
                                    : "var(--paper)",
                                  color: selected ? "var(--oxford)" : "var(--ink-soft)",
                                }}
                              >
                                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[var(--ink-soft)]">
                          {activeRoleOption.hint}
                        </p>
                      </div>
                    </>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      Email address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      value={v.email}
                      onChange={(e) => {
                        setV({ ...v, email: e.target.value });
                        setFieldErrors((prev) => {
                          const nextErrs = { ...prev };
                          delete nextErrs.email;
                          return nextErrs;
                        });
                      }}
                      autoComplete="email"
                      placeholder="you@university.edu"
                      className={inputClasses}
                    />
                    {fieldErr("email") && (
                      <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                        {fieldErr("email")}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="auth-password"
                        type={showPw ? "text" : "password"}
                        value={v.pw}
                        onChange={(e) => {
                          setV({ ...v, pw: e.target.value });
                          setFieldErrors((prev) => {
                            const nextErrs = { ...prev };
                            delete nextErrs.password;
                            return nextErrs;
                          });
                        }}
                        autoComplete={isReg ? "new-password" : "current-password"}
                        placeholder={isReg ? "At least 8 characters" : "Enter your password"}
                        className="w-full rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] py-2.5 pr-11 pl-4 text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] transition-colors focus:border-[var(--oxford)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--oxford)_22%,transparent)] focus:outline-none sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((prev) => !prev)}
                        aria-label={showPw ? "Hide password" : "Show password"}
                        aria-pressed={showPw}
                        className="absolute top-1/2 right-2.5 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-faint)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                      >
                        {showPw ? (
                          <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {fieldErr("password") && (
                      <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                        {fieldErr("password")}
                      </p>
                    )}
                  </div>

                  <div className="pt-1">
                    <PillButton
                      type="submit"
                      variant="accent"
                      disabled={pending || personaLoadingEmail !== null}
                      className="w-full justify-between"
                    >
                      {pending
                        ? isReg
                          ? "Creating account..."
                          : "Signing in..."
                        : isReg
                        ? "Create scholar account"
                        : "Sign in with password"}
                    </PillButton>
                  </div>
                </form>

                <div className="mt-6 flex items-center justify-between border-t border-[var(--rule)] pt-5 text-xs">
                  <span className="text-[var(--ink-soft)]">
                    {isReg ? "Already have an account?" : "New to InsightNest?"}
                  </span>
                  <a
                    href={isReg ? `#/login${nextSuffix}` : `#/register${nextSuffix}`}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <span>{isReg ? "Sign in" : "Create account"}</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                </div>
              </BezelCard>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
