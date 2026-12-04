import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Award,
  Bell,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Shield,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { useSession, type Role } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useTheme, type ThemeMode } from "../providers/ThemeProvider";
import { useToast } from "../components/Toast";
import { useRouter } from "../router";
import { Confirm, DField, DGrid } from "../components/ActionDrawer";
import { ApiError } from "../api/client";
import {
  DEFAULT_USER_PREFERENCES,
  universitiesList,
  usersChangePassword,
  usersDeactivate,
  usersExportDossier,
  usersPatchMyInstitution,
  usersRevokeAllSessions,
  usersSettingsGet,
  usersSettingsUpdate,
  type AccountSettingsDto,
  type UniversityDto,
  type UserPreferencesDto,
} from "../api/endpoints";
import {
  getAcademicInitials,
  OrcidBadge,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import { PageIntro } from "../components/PageIntro";

type SectionKey = "profile" | "identifiers" | "preferences" | "privacy" | "security";

interface SectionDef {
  id: SectionKey;
  label: string;
  shortLabel: string;
  icon: typeof UserCheck;
}

const SECTIONS: SectionDef[] = [
  { id: "profile", label: "Profile & Dossier", shortLabel: "Profile", icon: UserCheck },
  { id: "identifiers", label: "Scholarly IDs & Links", shortLabel: "Scholarly IDs", icon: Link2 },
  { id: "preferences", label: "Notifications & Workspace", shortLabel: "Workspace", icon: Bell },
  { id: "privacy", label: "Privacy & Outreach", shortLabel: "Privacy", icon: Lock },
  { id: "security", label: "Security, Data & Account", shortLabel: "Security & Data", icon: Shield },
];

function resolveSectionParam(raw: string | null): SectionKey {
  if (!raw) return "profile";
  switch (raw.trim().toLowerCase()) {
    case "profile":
    case "account":
    case "lab":
    case "institution":
    case "editor":
    case "hours":
      return "profile";
    case "identifiers":
    case "connections":
      return "identifiers";
    case "preferences":
    case "notifications":
    case "appearance":
    case "sentinel":
    case "applications":
    case "counsellor":
      return "preferences";
    case "privacy":
      return "privacy";
    case "security":
    case "data":
    case "danger":
      return "security";
    default:
      return "profile";
  }
}

interface SettingsDraft {
  fullName: string;
  academicTitle: string;
  institution: string;
  department: string;
  bio: string;
  // Scholarly identifiers
  orcidId: string;
  googleScholarUrl: string;
  githubUrl: string;
  websiteUrl: string;
  linkedInUrl: string;
  // Learner fields
  nationality: string;
  cgpa: string;
  ieltsScore: string;
  educationHistory: string;
  projects: string;
  learnerPublications: string;
  hobbies: string;
  // Faculty fields
  expertise: string;
  acceptingStudents: boolean;
  intakeNote: string;
  officeHours: string;
  researchInterests: string;
  taughtCourses: string;
  facultyPublications: string;
  // Funder fields
  funderOrganization: string;
  funderTicketRange: string;
  funderFocusAreas: string;
  // Rep / Admin
  representedUniversityId: number | null;
  // Preferences
  preferences: UserPreferencesDto;
}

const ORCID_RE = /^\d{4}-\d{4}-\d{4}-\d{3}[\dXx]$/;

function cleanOrcidInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed.replace(/^https?:\/\/orcid\.org\//i, "").trim().toUpperCase();
}

function isValidOptionalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function buildDraftFromSettings(data: AccountSettingsDto): SettingsDraft {
  const sp = data.scholarlyProfile ?? { acceptingStudents: false };
  const lp = data.learnerProfile ?? {};
  const fp = data.facultyProfile ?? {};
  const prefs = { ...DEFAULT_USER_PREFERENCES, ...(data.preferences ?? {}) };

  return {
    fullName: data.user.fullName ?? "",
    academicTitle: sp.academicTitle ?? "",
    institution: sp.institution ?? data.user.representedUniversityName ?? "",
    department: sp.department ?? fp.department ?? "",
    bio: sp.bio ?? fp.bio ?? lp.bio ?? "",
    orcidId: sp.orcidId ?? "",
    googleScholarUrl: sp.googleScholarUrl ?? "",
    githubUrl: sp.githubUrl ?? "",
    websiteUrl: sp.websiteUrl ?? fp.website ?? "",
    linkedInUrl: sp.linkedInUrl ?? fp.linkedIn ?? "",
    nationality: lp.nationality ?? "",
    cgpa: lp.cgpa ?? "",
    ieltsScore: lp.ieltsScore ?? "",
    educationHistory: lp.educationHistory ?? "",
    projects: lp.projects ?? "",
    learnerPublications: lp.publications ?? "",
    hobbies: lp.hobbies ?? "",
    expertise: fp.expertise ?? "",
    acceptingStudents: Boolean(sp.acceptingStudents),
    intakeNote: sp.intakeNote ?? "",
    officeHours: sp.officeHours ?? "",
    researchInterests: fp.researchInterests ?? "",
    taughtCourses: fp.taughtCourses ?? "",
    facultyPublications: fp.publications ?? "",
    funderOrganization: sp.funderOrganization ?? "",
    funderTicketRange: sp.funderTicketRange ?? "",
    funderFocusAreas: sp.funderFocusAreas ?? "",
    representedUniversityId: data.user.representedUniversityId ?? null,
    preferences: {
      ...prefs,
      sentinelHorizonDays: [7, 14, 30].includes(Number(prefs.sentinelHorizonDays))
        ? Number(prefs.sentinelHorizonDays)
        : 14,
      digestCadence: prefs.digestCadence === "OFF" ? "OFF" : "WEEKLY",
      profileVisibility: prefs.profileVisibility === "MEMBERS_ONLY" ? "MEMBERS_ONLY" : "PUBLIC",
      allowDirectMessages:
        prefs.allowDirectMessages === "FOLLOWING_ONLY" ? "FOLLOWING_ONLY" : "ANYONE",
      counsellorStyle:
        prefs.counsellorStyle === "CONCISE" || prefs.counsellorStyle === "DETAILED"
          ? prefs.counsellorStyle
          : "ACADEMIC",
      defaultStatementTemplate: prefs.defaultStatementTemplate ?? "",
    },
  };
}

function computeCompleteness(draft: SettingsDraft, role: Role): { pct: number; hint: string } {
  const checks: { ok: boolean; label: string }[] = [
    { ok: Boolean(draft.fullName.trim()), label: "Add your full name" },
    { ok: Boolean(draft.academicTitle.trim()), label: "Add an academic title" },
    {
      ok: Boolean(draft.institution.trim() || draft.representedUniversityId != null),
      label: "Specify your institution",
    },
    { ok: Boolean(draft.bio.trim()), label: "Write a short scholarly biography" },
    {
      ok: Boolean(
        draft.orcidId.trim() ||
          draft.googleScholarUrl.trim() ||
          draft.githubUrl.trim() ||
          draft.websiteUrl.trim() ||
          draft.linkedInUrl.trim()
      ),
      label: "Link ORCID, Google Scholar, or website",
    },
  ];

  if (role === "Learner") {
    checks.push(
      { ok: Boolean(draft.educationHistory.trim()), label: "Add your education history" },
      { ok: Boolean(draft.projects.trim() || draft.hobbies.trim()), label: "List research projects or interests" }
    );
  } else if (role === "Faculty") {
    checks.push(
      { ok: Boolean(draft.researchInterests.trim() || draft.expertise.trim()), label: "Add research interests" },
      { ok: Boolean(draft.facultyPublications.trim()), label: "Add selected publications" }
    );
  } else if (role === "Funder") {
    checks.push(
      { ok: Boolean(draft.funderOrganization.trim()), label: "Add your grantmaking organization" },
      { ok: Boolean(draft.funderFocusAreas.trim()), label: "Specify priority funding areas" }
    );
  } else if (role === "Rep") {
    checks.push({
      ok: draft.representedUniversityId != null,
      label: "Bind your represented university",
    });
  }

  const completed = checks.filter((c) => c.ok).length;
  const pct = Math.round((completed / checks.length) * 100);
  const nextMissing = checks.find((c) => !c.ok)?.label ?? "Your scholarly dossier is complete";
  return { pct, hint: nextMissing };
}

function escapeCsvCell(val: unknown): string {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerBlobDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Settings() {
  const { session, refreshSession, logout } = useSession();
  const { subscription, isPro, activatePro, cancelPro } = useSubscription();
  const { theme, themeMode, setThemeMode } = useTheme();
  const { query } = useRouter();
  const toast = useToast();

  const [subBusy, setSubBusy] = useState(false);

  const [active, setActive] = useState<SectionKey>(() => resolveSectionParam(query.get("s")));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [email, setEmail] = useState(session.email);
  const [userId, setUserId] = useState<number>(session.user?.id ?? 0);
  const [activeSessionCount, setActiveSessionCount] = useState(1);

  const [baseline, setBaseline] = useState<SettingsDraft | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState("");

  const [universities, setUniversities] = useState<UniversityDto[]>([]);

  // Security & Account actions state
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState("");

  const [revokeConfirmOpen, setRevokeConfirmOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivatePw, setDeactivatePw] = useState("");
  const [deactivateBusy, setDeactivateBusy] = useState(false);
  const [deactivateErr, setDeactivateErr] = useState("");

  useEffect(() => {
    const param = query.get("s");
    if (param) {
      setActive(resolveSectionParam(param));
    }
  }, [query]);

  const selectSection = (sec: SectionKey) => {
    setActive(sec);
    setValidationError("");
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#/settings?s=${sec}`);
    }
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await usersSettingsGet();
      const built = buildDraftFromSettings(data);
      setEmail(data.user.email);
      setUserId(data.user.id);
      setActiveSessionCount(Math.max(1, data.activeSessionCount || 1));
      setBaseline(built);
      setDraft(structuredClone(built));

      if (data.user.roles.includes("UNIVERSITY_REP") || session.role === "Rep") {
        try {
          const uniPage = await universitiesList({ page: 0, size: 100 });
          setUniversities(uniPage.content);
        } catch {
          // Non-fatal if university list is temporarily unreachable
        }
      }
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : "Could not load account settings.");
    } finally {
      setLoading(false);
    }
  }, [session.role]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const isDirty = useMemo(() => {
    if (!draft || !baseline) return false;
    return JSON.stringify(draft) !== JSON.stringify(baseline);
  }, [draft, baseline]);

  const updatePref = <K extends keyof UserPreferencesDto>(key: K, val: UserPreferencesDto[K]) => {
    setDraft((prev) =>
      prev ? { ...prev, preferences: { ...prev.preferences, [key]: val } } : prev
    );
  };

  const handleRevert = () => {
    if (!baseline) return;
    setDraft(structuredClone(baseline));
    setValidationError("");
    toast("Restored saved settings baseline", "info");
  };

  const handleSave = async () => {
    if (!draft || !baseline) return;
    setValidationError("");

    if (!draft.fullName.trim()) {
      setValidationError("Full name cannot be blank.");
      return;
    }

    const normalizedOrcid = cleanOrcidInput(draft.orcidId);
    if (normalizedOrcid && !ORCID_RE.test(normalizedOrcid)) {
      setValidationError("ORCID iD must match 0000-0000-0000-0000 (16 digits, optional X check character).");
      if (active !== "identifiers") selectSection("identifiers");
      return;
    }

    const urlChecks: [string, string][] = [
      ["Google Scholar URL", draft.googleScholarUrl],
      ["GitHub / Repository URL", draft.githubUrl],
      ["Website URL", draft.websiteUrl],
      ["LinkedIn URL", draft.linkedInUrl],
    ];
    for (const [label, value] of urlChecks) {
      if (!isValidOptionalUrl(value)) {
        setValidationError(`${label} must begin with https:// or http://.`);
        if (active !== "identifiers") selectSection("identifiers");
        return;
      }
    }

    setSaving(true);
    try {
      if (
        session.role === "Rep" &&
        draft.representedUniversityId !== baseline.representedUniversityId
      ) {
        await usersPatchMyInstitution({ universityId: draft.representedUniversityId });
      }

      const selectedUniName =
        session.role === "Rep" && draft.representedUniversityId != null
          ? universities.find((u) => u.id === draft.representedUniversityId)?.name ??
            draft.institution.trim()
          : draft.institution.trim();

      const updated = await usersSettingsUpdate({
        fullName: draft.fullName.trim(),
        scholarlyProfile: {
          academicTitle: draft.academicTitle.trim(),
          institution: selectedUniName,
          department: draft.department.trim(),
          bio: draft.bio.trim(),
          orcidId: normalizedOrcid,
          googleScholarUrl: draft.googleScholarUrl.trim(),
          githubUrl: draft.githubUrl.trim(),
          websiteUrl: draft.websiteUrl.trim(),
          linkedInUrl: draft.linkedInUrl.trim(),
          acceptingStudents: draft.acceptingStudents,
          intakeNote: draft.intakeNote.trim(),
          officeHours: draft.officeHours.trim(),
          funderOrganization: draft.funderOrganization.trim(),
          funderTicketRange: draft.funderTicketRange.trim(),
          funderFocusAreas: draft.funderFocusAreas.trim(),
        },
        ...(session.role === "Learner"
          ? {
              learnerProfile: {
                nationality: draft.nationality.trim(),
                cgpa: draft.cgpa.trim(),
                ieltsScore: draft.ieltsScore.trim(),
                educationHistory: draft.educationHistory.trim(),
                projects: draft.projects.trim(),
                publications: draft.learnerPublications.trim(),
                hobbies: draft.hobbies.trim(),
                bio: draft.bio.trim(),
              },
            }
          : {}),
        ...(session.role === "Faculty"
          ? {
              facultyProfile: {
                expertise: draft.expertise.trim(),
                researchInterests: draft.researchInterests.trim(),
                department: draft.department.trim(),
                website: draft.websiteUrl.trim(),
                linkedIn: draft.linkedInUrl.trim(),
                taughtCourses: draft.taughtCourses.trim(),
                publications: draft.facultyPublications.trim(),
                bio: draft.bio.trim(),
              },
            }
          : {}),
        preferences: draft.preferences,
      });

      const nextBaseline = buildDraftFromSettings({
        ...updated,
        user: {
          ...updated.user,
          representedUniversityId:
            session.role === "Rep"
              ? draft.representedUniversityId
              : updated.user.representedUniversityId,
        },
      });
      setBaseline(nextBaseline);
      setDraft(structuredClone(nextBaseline));
      setActiveSessionCount(Math.max(1, updated.activeSessionCount || activeSessionCount));
      await refreshSession();
      toast("Settings saved to your account", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not save settings.", "err");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr("");
    if (!curPw) {
      setPwErr("Enter your current password.");
      return;
    }
    if (newPw.length < 8) {
      setPwErr("New password must be at least 8 characters.");
      return;
    }
    if (newPw !== confirmPw) {
      setPwErr("New password confirmation does not match.");
      return;
    }
    setPwBusy(true);
    try {
      await usersChangePassword({ currentPassword: curPw, newPassword: newPw });
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      toast("Password updated", "ok");
    } catch (err) {
      setPwErr(err instanceof ApiError ? err.message : "Could not update password.");
    } finally {
      setPwBusy(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setRevoking(true);
    try {
      const res = await usersRevokeAllSessions();
      setActiveSessionCount(1);
      toast(
        res.revokedCount > 0
          ? `Signed out ${res.revokedCount} other active session${res.revokedCount === 1 ? "" : "s"}`
          : "All other sessions are already signed out",
        "ok"
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not revoke sessions.", "err");
    } finally {
      setRevoking(false);
    }
  };

  const handleExportJson = async () => {
    setExportingJson(true);
    try {
      const dossier = await usersExportDossier();
      const json = JSON.stringify(dossier, null, 2);
      triggerBlobDownload(
        `insightnest-dossier-${userId || "me"}.json`,
        json,
        "application/json;charset=utf-8"
      );
      toast("Downloaded JSON academic dossier", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not export JSON dossier.", "err");
    } finally {
      setExportingJson(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const dossier = await usersExportDossier();
      const rows: string[][] = [
        ["Category", "Title", "Institution or Funder", "Status", "Deadline", "Recorded Date", "Route"],
      ];

      for (const s of dossier.savedItems ?? []) {
        rows.push([
          `Saved (${s.itemType})`,
          s.title ?? `${s.itemType} #${s.itemId}`,
          s.subtitle ?? "",
          "Saved",
          s.deadline ?? "",
          s.createdAt ?? "",
          s.route ?? "",
        ]);
      }

      for (const pa of dossier.programApplications ?? []) {
        rows.push([
          "Program Application",
          pa.program?.name ?? "Degree Programme",
          pa.program?.university?.name ?? "",
          pa.status ?? "",
          pa.program?.applicationDeadline ?? "",
          pa.createdAt ?? "",
          pa.program?.id ? `#/programs/${pa.program.id}` : "",
        ]);
      }

      for (const sa of dossier.scholarshipApplications ?? []) {
        rows.push([
          "Scholarship Application",
          sa.scholarship?.title ?? "Scholarship",
          sa.scholarship?.funder ?? "",
          sa.status ?? "",
          sa.scholarship?.deadline ?? "",
          sa.createdAt ?? "",
          sa.scholarship?.id ? `#/scholarships/${sa.scholarship.id}` : "",
        ]);
      }

      const csvBody = rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
      triggerBlobDownload(
        `insightnest-deadlines-applications-${userId || "me"}.csv`,
        csvBody,
        "text/csv;charset=utf-8"
      );
      toast("Exported saved deadlines & applications CSV", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not export CSV.", "err");
    } finally {
      setExportingCsv(false);
    }
  };

  const handleDeactivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeactivateErr("");
    if (!deactivatePw) {
      setDeactivateErr("Confirm your current password to deactivate this account.");
      return;
    }
    setDeactivateBusy(true);
    try {
      await usersDeactivate({ currentPassword: deactivatePw });
      await logout();
      toast("Your account has been deactivated", "info");
      window.location.hash = "#/";
    } catch (err) {
      setDeactivateErr(err instanceof ApiError ? err.message : "Could not deactivate account.");
    } finally {
      setDeactivateBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <BezelCard innerClassName="p-8">
          <div className="space-y-4 motion-safe:animate-pulse" aria-busy="true">
            <div className="h-4 w-36 rounded-full bg-[var(--paper-deep)]" />
            <div className="h-8 w-72 rounded-xl bg-[var(--paper-deep)]" />
            <div className="h-4 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
          </div>
        </BezelCard>
      </main>
    );
  }

  if (loadError || !draft) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <CleanEmptyState
          title="Could not load account settings"
          description={loadError || "Please check your connection and try again."}
          action={
            <PillButton variant="primary" withIcon={false} onClick={loadSettings}>
              Retry
            </PillButton>
          }
        />
      </main>
    );
  }

  const displayName = draft.fullName.trim() || session.name || "Scholar";
  const initials = getAcademicInitials(displayName);
  const completeness = computeCompleteness(draft, session.role);
  const normalizedOrcid = cleanOrcidInput(draft.orcidId);
  const orcidValid = Boolean(normalizedOrcid && ORCID_RE.test(normalizedOrcid));

  return (
    <main className="pb-24">
      <PageIntro
        kicker={`${session.role} Workspace`}
        title="Account & workspace settings"
        lede="Manage your scholarly dossier, verified research identifiers, notification cadence, privacy rules, and portable account data."
        meta={isDirty ? "Unsaved changes" : "Synced with server"}
      />

      <section className="mx-auto grid max-w-[1280px] grid-cols-12 gap-6 px-5 sm:px-8 lg:gap-8">
        {/* Left Navigation & Completeness Sidebar */}
        <aside className="sticky-rail col-span-12 space-y-4 lg:col-span-3">
          <BezelCard innerClassName="p-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_26%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-deep))] font-mono text-base font-semibold tracking-tight text-[var(--oxford)]">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-[var(--ink)]">
                  {displayName}
                </div>
                <div className="mt-0.5 break-all font-mono text-[11.5px] leading-snug text-[var(--ink-faint)]">
                  {email}
                </div>
              </div>
            </div>

            {/* Scholarly Profile Completeness Meter */}
            <div className="mt-4 border-t border-[var(--rule)] pt-4">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--ink-soft)]">Dossier completeness</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--oxford)]">
                  {completeness.pct}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--paper-deep)]">
                <div
                  className="h-full rounded-full bg-[var(--oxford)] transition-all duration-300"
                  style={{ width: `${completeness.pct}%` }}
                />
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--ink-faint)]">
                {completeness.hint}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[var(--rule)] pt-3.5">
              <a
                href="#/profile/me"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
              >
                <span>View public dossier</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </a>
              {isDirty && (
                <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-deep))] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--oxford)]">
                  Edited
                </span>
              )}
            </div>
          </BezelCard>

          {/* Mobile horizontal section tabs */}
          <div className="lg:hidden">
            <ScrollableTabRow ariaLabel="Settings sections">
              {SECTIONS.map((sec) => {
                const isAct = active === sec.id;
                const Icon = sec.icon;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    role="tab"
                    aria-selected={isAct}
                    onClick={() => selectSection(sec.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                      isAct
                        ? "bg-[var(--paper-elevated)] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_40%,var(--rule-strong))]"
                        : "bg-[var(--paper-raised)] text-[var(--ink-soft)] ring-1 ring-[var(--rule)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{sec.shortLabel}</span>
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>

          {/* Desktop vertical navigation */}
          <BezelCard className="hidden lg:block" innerClassName="p-2.5">
            <nav aria-label="Settings sections">
              <ul className="space-y-1">
                {SECTIONS.map((sec) => {
                  const isAct = active === sec.id;
                  const Icon = sec.icon;
                  return (
                    <li key={sec.id}>
                      <button
                        type="button"
                        aria-current={isAct ? "page" : undefined}
                        onClick={() => selectSection(sec.id)}
                        className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                          isAct
                            ? "bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-elevated))] text-[var(--oxford)]"
                            : "text-[var(--ink-soft)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>{sec.label}</span>
                        </span>
                        {isAct && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </BezelCard>
        </aside>

        {/* Right Active Section Panel */}
        <div className="col-span-12 space-y-6 lg:col-span-9">
          {validationError && (
            <div
              role="alert"
              className="rounded-2xl border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_9%,var(--paper-raised))] px-4 py-3 text-sm font-medium text-[var(--oxblood)]"
            >
              {validationError}
            </div>
          )}

          {active === "profile" && (
            <>
              <BezelCard innerClassName="p-5 sm:p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
                        <Award className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.8} aria-hidden="true" />
                        <span>Subscription &amp; Scholarly Perks</span>
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold ${
                          isPro
                            ? "bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                            : "bg-[var(--paper-deep)] text-[var(--oxford)]"
                        }`}
                      >
                        {isPro ? "Researcher Pro" : "Free Scholar"}
                      </span>
                      {subscription.pppEligible && (
                        <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)]">
                          {isPro && subscription.billingCycle === "PPP_SCHOLAR"
                            ? "Regional PPP · $3.50/mo"
                            : "Regional PPP ($3.50/mo) eligible"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                      AI workflow credits:{" "}
                      <strong className="font-mono text-[var(--ink)] tabular-nums">
                        {isPro || subscription.unlimitedAi
                          ? "Unlimited"
                          : `${subscription.aiCreditsRemaining ?? 5} / ${
                              subscription.aiCreditsLimit ?? 5
                            } remaining`}
                      </strong>{" "}
                      · {isPro
                        ? "Unlimited Viva rehearsals, ML What-If Simulator, and Reviewer Rebuttal Matrix active."
                        : "Upgrade to unlock unlimited Viva rehearsals, ML What-If Readiness simulation, and Rebuttal Matrices."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <PillLink href="#/pricing" variant="ghost" className="!px-3.5 !py-1.5 !text-xs">
                      Compare plans
                    </PillLink>
                    {isPro ? (
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        disabled={subBusy}
                        onClick={async () => {
                          setSubBusy(true);
                          try {
                            await cancelPro();
                            toast("Switched back to Free Scholar.", "info");
                          } catch (err) {
                            toast(
                              err instanceof ApiError
                                ? err.message
                                : "Could not cancel Researcher Pro.",
                              "err"
                            );
                          } finally {
                            setSubBusy(false);
                          }
                        }}
                        className="!px-3.5 !py-1.5 !text-xs"
                      >
                        {subBusy ? "Switching..." : "Switch to Free Scholar"}
                      </PillButton>
                    ) : (
                      <PillButton
                        variant="accent"
                        withIcon={false}
                        disabled={subBusy}
                        onClick={async () => {
                          setSubBusy(true);
                          try {
                            const cycle = subscription.pppEligible ? "PPP_SCHOLAR" : "MONTHLY";
                            await activatePro(cycle);
                            toast(
                              cycle === "PPP_SCHOLAR"
                                ? "Researcher Pro activated at $3.50/mo Regional PPP."
                                : "Researcher Pro activated.",
                              "ok"
                            );
                          } catch (err) {
                            toast(
                              err instanceof ApiError
                                ? err.message
                                : "Could not activate Researcher Pro.",
                              "err"
                            );
                          } finally {
                            setSubBusy(false);
                          }
                        }}
                        className="!px-3.5 !py-1.5 !text-xs"
                      >
                        {subBusy
                          ? "Activating..."
                          : subscription.pppEligible
                          ? "Activate Pro ($3.50/mo PPP)"
                          : "Activate Researcher Pro"}
                      </PillButton>
                    )}
                  </div>
                </div>
              </BezelCard>

            <SettingsPanel
              title="Profile & Dossier"
              subtitle="Academic identity, institutional affiliation, and role-specific CV records displayed on your dossier."
              isDirty={isDirty}
              saving={saving}
              onRevert={handleRevert}
              onSave={handleSave}
            >
              <DGrid>
                <DField
                  label="Full name"
                  required
                  value={draft.fullName}
                  onChange={(v) => setDraft({ ...draft, fullName: v })}
                  placeholder="Dr. Farhan Rahman"
                  hint="Updates your navigation header and authored publications immediately on save."
                />
                <div className="space-y-1.5">
                  <span className="block text-[13px] font-medium text-[var(--ink-soft)]">
                    Verified email address
                  </span>
                  <div className="flex min-h-[42px] items-center justify-between gap-2 rounded-xl bg-[var(--paper-deep)] px-3.5 py-2 ring-1 ring-[var(--rule)]">
                    <span className="break-all font-mono text-xs text-[var(--ink)]">{email}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-2 py-0.5 text-[11px] font-semibold text-[var(--moss)]">
                      <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                      Verified
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-faint)]">
                    Primary login and institutional verification address.
                  </p>
                </div>
              </DGrid>

              <DGrid>
                <DField
                  label="Academic title or standing"
                  value={draft.academicTitle}
                  onChange={(v) => setDraft({ ...draft, academicTitle: v })}
                  placeholder={
                    session.role === "Faculty"
                      ? "Associate Professor of Computer Science"
                      : session.role === "Funder"
                      ? "Senior Program Officer"
                      : session.role === "Rep"
                      ? "Director of Graduate Admissions"
                      : "MSc Applicant / Final-Year BSc Scholar"
                  }
                />
                <DField
                  label="Primary institution"
                  value={draft.institution}
                  onChange={(v) => setDraft({ ...draft, institution: v })}
                  placeholder="Bangladesh University of Engineering and Technology (BUET)"
                />
              </DGrid>

              <DField
                label="Department, lab, or division"
                value={draft.department}
                onChange={(v) => setDraft({ ...draft, department: v })}
                placeholder="Department of Computer Science & Engineering"
              />

              <DField
                label={
                  session.role === "Admin"
                    ? "Editorial governance & stewardship biography"
                    : "Scholarly biography & statement"
                }
                textarea
                value={draft.bio}
                onChange={(v) => setDraft({ ...draft, bio: v })}
                placeholder="Summarize your research agenda, methodological focus, or institutional mandate..."
              />

              {/* Role-Specific Persisted Fields */}
              {session.role === "Learner" && (
                <div className="space-y-5 border-t border-[var(--rule)] pt-6">
                  <div>
                    <h3 className="serif text-lg font-medium text-[var(--ink)]">
                      Applicant academic record
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      Used across your public CV, AI Counsellor context, and one-click programme applications.
                    </p>
                  </div>
                  <DGrid>
                    <DField
                      label="Nationality"
                      value={draft.nationality}
                      onChange={(v) => setDraft({ ...draft, nationality: v })}
                      placeholder="Bangladeshi"
                    />
                    <DField
                      label="CGPA / Academic standing"
                      value={draft.cgpa}
                      onChange={(v) => setDraft({ ...draft, cgpa: v })}
                      placeholder="3.88 / 4.00"
                    />
                  </DGrid>
                  <DGrid>
                    <DField
                      label="English proficiency (IELTS / TOEFL)"
                      value={draft.ieltsScore}
                      onChange={(v) => setDraft({ ...draft, ieltsScore: v })}
                      placeholder="IELTS 8.0 (L 8.5, R 8.5, W 7.5, S 7.5)"
                    />
                    <DField
                      label="Research interests & co-curriculars"
                      value={draft.hobbies}
                      onChange={(v) => setDraft({ ...draft, hobbies: v })}
                      placeholder="Comma-separated, e.g. Hydrological ML, Open Datasets, Scientific Computing"
                    />
                  </DGrid>
                  <DField
                    label="Education history"
                    textarea
                    value={draft.educationHistory}
                    onChange={(v) => setDraft({ ...draft, educationHistory: v })}
                    placeholder="B.Sc. in Computer Science & Engineering, BUET (2022 - 2026)"
                  />
                  <DField
                    label="Research projects & thesis work"
                    textarea
                    value={draft.projects}
                    onChange={(v) => setDraft({ ...draft, projects: v })}
                    placeholder="Undergraduate thesis or open-source research contributions..."
                  />
                  <DField
                    label="Publications & preprints (one citation per line)"
                    textarea
                    value={draft.learnerPublications}
                    onChange={(v) => setDraft({ ...draft, learnerPublications: v })}
                    placeholder="Jahan, N. et al. (2026). Sensor calibration for urban flood forecasting. arXiv preprint."
                  />
                </div>
              )}

              {session.role === "Faculty" && (
                <div className="space-y-5 border-t border-[var(--rule)] pt-6">
                  <div>
                    <h3 className="serif text-lg font-medium text-[var(--ink)]">
                      Supervision, lab & bibliography
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      Displayed on your Faculty Hub and public academic CV. Existing publications are preserved on every save.
                    </p>
                  </div>
                  <SettingRow
                    label="Accepting graduate students"
                    hint="Show an emerald intake badge on the Faculty Directory and your dossier."
                    right={
                      <SwitchToggle
                        checked={draft.acceptingStudents}
                        onChange={(b) => setDraft({ ...draft, acceptingStudents: b })}
                        label="Accepting graduate students"
                      />
                    }
                  />
                  <DGrid>
                    <DField
                      label="Supervision intake note"
                      value={draft.intakeNote}
                      onChange={(v) => setDraft({ ...draft, intakeNote: v })}
                      placeholder="Recruiting 2 MSc/PhD students for Autumn 2027"
                    />
                    <DField
                      label="Office hours (include timezone)"
                      value={draft.officeHours}
                      onChange={(v) => setDraft({ ...draft, officeHours: v })}
                      placeholder="Tuesdays 15:00-17:00 UTC+6"
                    />
                  </DGrid>
                  <DGrid>
                    <DField
                      label="Primary expertise"
                      value={draft.expertise}
                      onChange={(v) => setDraft({ ...draft, expertise: v })}
                      placeholder="Statistical Machine Learning & Climate Informatics"
                    />
                    <DField
                      label="Research keywords"
                      value={draft.researchInterests}
                      onChange={(v) => setDraft({ ...draft, researchInterests: v })}
                      placeholder="Comma-separated, e.g. Causal Inference, Spatio-Temporal Modelling"
                    />
                  </DGrid>
                  <DField
                    label="Taught courses"
                    textarea
                    value={draft.taughtCourses}
                    onChange={(v) => setDraft({ ...draft, taughtCourses: v })}
                    placeholder="CSE 471: Statistical Learning; CSE 604: Probabilistic Graphical Models"
                  />
                  <DField
                    label="Selected publications (one reference per line)"
                    textarea
                    value={draft.facultyPublications}
                    onChange={(v) => setDraft({ ...draft, facultyPublications: v })}
                    placeholder="Rahman, F. & Akter, S. (2025). Calibrated ensemble flood forecasting. Water Resources Research."
                  />
                </div>
              )}

              {session.role === "Funder" && (
                <div className="space-y-5 border-t border-[var(--rule)] pt-6">
                  <div>
                    <h3 className="serif text-lg font-medium text-[var(--ink)]">
                      Philanthropy & grantmaking mandate
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      Shared with principal investigators when you unlock NDA dossiers or award milestone tranches.
                    </p>
                  </div>
                  <DGrid>
                    <DField
                      label="Foundation or grantmaking organization"
                      value={draft.funderOrganization}
                      onChange={(v) => setDraft({ ...draft, funderOrganization: v })}
                      placeholder="Bengal Climate & Science Initiative"
                    />
                    <DField
                      label="Typical grant ticket range"
                      value={draft.funderTicketRange}
                      onChange={(v) => setDraft({ ...draft, funderTicketRange: v })}
                      placeholder="$5,000 - $50,000 USD"
                    />
                  </DGrid>
                  <DField
                    label="Priority funding focus areas"
                    textarea
                    value={draft.funderFocusAreas}
                    onChange={(v) => setDraft({ ...draft, funderFocusAreas: v })}
                    placeholder="Climate adaptation, open-hardware diagnostics, public health, reproducible AI"
                  />
                </div>
              )}

              {session.role === "Rep" && (
                <div className="space-y-5 border-t border-[var(--rule)] pt-6">
                  <div>
                    <h3 className="serif text-lg font-medium text-[var(--ink)]">
                      Represented university & admissions desk
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      Scopes your Representative Portal programmes and applicant review queue.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rep-uni-select"
                      className="block text-[13px] font-medium text-[var(--ink-soft)]"
                    >
                      Represented university
                    </label>
                    <select
                      id="rep-uni-select"
                      value={draft.representedUniversityId ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          representedUniversityId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                    >
                      <option value="">Unassigned (select university)</option>
                      {universities.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.country})
                        </option>
                      ))}
                    </select>
                  </div>
                  <DGrid>
                    <DField
                      label="Admissions office hours"
                      value={draft.officeHours}
                      onChange={(v) => setDraft({ ...draft, officeHours: v })}
                      placeholder="Mon-Thu 10:00-16:00 UTC+6"
                    />
                    <DField
                      label="Current admissions cycle note"
                      value={draft.intakeNote}
                      onChange={(v) => setDraft({ ...draft, intakeNote: v })}
                      placeholder="Autumn 2027 international scholarship applications open"
                    />
                  </DGrid>
                </div>
              )}

              {session.role === "Admin" && (
                <div className="space-y-4 border-t border-[var(--rule)] pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="serif text-lg font-medium text-[var(--ink)]">
                        Editorial & governance desk
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                        Configure administrative desk hours and jump to catalogue governance.
                      </p>
                    </div>
                    <PillLink href="#/admin" variant="ghost">
                      Open Admin Portal
                    </PillLink>
                  </div>
                  <DField
                    label="Governance desk hours"
                    value={draft.officeHours}
                    onChange={(v) => setDraft({ ...draft, officeHours: v })}
                    placeholder="Daily 09:00-18:00 UTC"
                  />
                </div>
              )}
            </SettingsPanel>
            </>
          )}

          {active === "identifiers" && (
            <SettingsPanel
              title="Scholarly IDs & Links"
              subtitle="Attach persistent researcher identifiers and verified external repositories to your public dossier."
              isDirty={isDirty}
              saving={saving}
              onRevert={handleRevert}
              onSave={handleSave}
            >
              <div className="space-y-2">
                <label
                  htmlFor="settings-orcid"
                  className="block text-[13px] font-medium text-[var(--ink-soft)]"
                >
                  ORCID iD
                </label>
                <input
                  id="settings-orcid"
                  type="text"
                  value={draft.orcidId}
                  onChange={(e) => setDraft({ ...draft, orcidId: e.target.value })}
                  placeholder="0000-0002-1825-0097"
                  className="w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 font-mono text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] sm:text-sm"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-xs text-[var(--ink-faint)]">
                    16-digit ISO identifier (`0000-0000-0000-0000`) or full `https://orcid.org/...` URL.
                  </p>
                  {orcidValid && <OrcidBadge orcid={normalizedOrcid} />}
                  {normalizedOrcid && !orcidValid && (
                    <span className="font-mono text-xs text-[var(--oxblood)]">
                      Expected format: 0000-0002-1825-0097
                    </span>
                  )}
                </div>
              </div>

              <DGrid>
                <DField
                  label="Google Scholar profile URL"
                  type="url"
                  value={draft.googleScholarUrl}
                  onChange={(v) => setDraft({ ...draft, googleScholarUrl: v })}
                  placeholder="https://scholar.google.com/citations?user=..."
                />
                <DField
                  label="GitHub, Zenodo, or OSF URL"
                  type="url"
                  value={draft.githubUrl}
                  onChange={(v) => setDraft({ ...draft, githubUrl: v })}
                  placeholder="https://github.com/username"
                />
              </DGrid>

              <DGrid>
                <DField
                  label="Personal or lab website"
                  type="url"
                  value={draft.websiteUrl}
                  onChange={(v) => setDraft({ ...draft, websiteUrl: v })}
                  placeholder="https://lab.example.edu"
                />
                <DField
                  label="LinkedIn URL"
                  type="url"
                  value={draft.linkedInUrl}
                  onChange={(v) => setDraft({ ...draft, linkedInUrl: v })}
                  placeholder="https://www.linkedin.com/in/username"
                />
              </DGrid>
            </SettingsPanel>
          )}

          {active === "preferences" && (
            <SettingsPanel
              title="Notifications & Workspace"
              subtitle="Configure reading theme, Deadline Sentinel horizon, digest cadence, and role workflow defaults."
              isDirty={isDirty}
              saving={saving}
              onRevert={handleRevert}
              onSave={handleSave}
            >
              <SettingRow
                label="Interface appearance"
                hint={`Active canvas: ${theme === "dark" ? "Obsidian Athenaeum (Dark)" : "Porcelain Studio (Light)"}. Applied immediately on this device.`}
                right={
                  <SegmentedControl<ThemeMode>
                    value={themeMode}
                    options={[
                      { value: "light", label: "Light" },
                      { value: "dark", label: "Dark" },
                      { value: "system", label: "System" },
                    ]}
                    onChange={setThemeMode}
                  />
                }
              />

              <SettingRow
                label="In-app notifications"
                hint="Display unread badges and deliver activity alerts in the header notification feed."
                right={
                  <SwitchToggle
                    checked={draft.preferences.inAppNotifications}
                    onChange={(b) => updatePref("inAppNotifications", b)}
                    label="In-app notifications"
                  />
                }
              />

              <SettingRow
                label="Deadline Sentinel monitoring"
                hint="Track approaching programme, scholarship, webinar, and grant deadlines from your saved items."
                right={
                  <SwitchToggle
                    checked={draft.preferences.sentinelEnabled}
                    onChange={(b) => updatePref("sentinelEnabled", b)}
                    label="Deadline Sentinel monitoring"
                  />
                }
              />

              <SettingRow
                label="Sentinel look-ahead window"
                hint="How many days ahead Sentinel flags approaching deadlines as urgent."
                right={
                  <SegmentedControl<"7" | "14" | "30">
                    value={String(draft.preferences.sentinelHorizonDays) as "7" | "14" | "30"}
                    options={[
                      { value: "7", label: "7 days" },
                      { value: "14", label: "14 days" },
                      { value: "30", label: "30 days" },
                    ]}
                    onChange={(v) => updatePref("sentinelHorizonDays", Number(v))}
                  />
                }
              />

              <SettingRow
                label="Scheduled deadline digest"
                hint="Single cadence control for automated Sentinel digest delivery."
                right={
                  <SegmentedControl<"WEEKLY" | "OFF">
                    value={draft.preferences.digestCadence}
                    options={[
                      { value: "WEEKLY", label: "Weekly" },
                      { value: "OFF", label: "Off" },
                    ]}
                    onChange={(v) => updatePref("digestCadence", v)}
                  />
                }
              />

              <div className="space-y-1 border-t border-[var(--rule)] pt-5">
                <div className="pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                  Notification topics
                </div>
                <SettingRow
                  label="Direct messages & supervisor enquiries"
                  hint="Notify when a scholar, PI, funder, or admissions officer replies."
                  right={
                    <SwitchToggle
                      checked={draft.preferences.notifyDirectMessages}
                      onChange={(b) => updatePref("notifyDirectMessages", b)}
                      label="Direct messages notifications"
                    />
                  }
                />
                <SettingRow
                  label="Application & review status changes"
                  hint="Notify when an application or lab join request changes status or requests info."
                  right={
                    <SwitchToggle
                      checked={draft.preferences.notifyApplicationUpdates}
                      onChange={(b) => updatePref("notifyApplicationUpdates", b)}
                      label="Application updates notifications"
                    />
                  }
                />
                <SettingRow
                  label="Community discussions & followers"
                  hint="Notify on forum answers, accepted solutions, blog comments, and new followers."
                  right={
                    <SwitchToggle
                      checked={draft.preferences.notifyCommunityActivity}
                      onChange={(b) => updatePref("notifyCommunityActivity", b)}
                      label="Community activity notifications"
                    />
                  }
                />
              </div>

              {session.role === "Learner" && (
                <div className="space-y-5 border-t border-[var(--rule)] pt-6">
                  <div>
                    <h3 className="serif text-lg font-medium text-[var(--ink)]">
                      Applicant & AI Counsellor defaults
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      Streamline programme applications and tailor AI advisor responses.
                    </p>
                  </div>
                  <SettingRow
                    label="Auto-fill applications from dossier"
                    hint="Pre-populate education summary and statement starter in programme and scholarship drawers."
                    right={
                      <SwitchToggle
                        checked={draft.preferences.autoFillApplications}
                        onChange={(b) => updatePref("autoFillApplications", b)}
                        label="Auto-fill applications"
                      />
                    }
                  />
                  <SettingRow
                    label="AI Counsellor guidance style"
                    hint="Preferred depth and tone when evaluating programmes and scholarships."
                    right={
                      <SegmentedControl<"ACADEMIC" | "CONCISE" | "DETAILED">
                        value={draft.preferences.counsellorStyle}
                        options={[
                          { value: "ACADEMIC", label: "Academic" },
                          { value: "CONCISE", label: "Concise" },
                          { value: "DETAILED", label: "Detailed" },
                        ]}
                        onChange={(v) => updatePref("counsellorStyle", v)}
                      />
                    }
                  />
                  <DField
                    label="Default statement of purpose starter template"
                    textarea
                    value={draft.preferences.defaultStatementTemplate}
                    onChange={(v) => updatePref("defaultStatementTemplate", v)}
                    placeholder="Outline your core research motivation, methodological preparation, and career objective..."
                  />
                </div>
              )}

              {session.role === "Funder" && (
                <div className="space-y-4 border-t border-[var(--rule)] pt-6">
                  <h3 className="serif text-lg font-medium text-[var(--ink)]">
                    Grantmaking defaults
                  </h3>
                  <SettingRow
                    label="Back research anonymously by default"
                    hint="Pre-check anonymous public attribution when pledging micro-grants or milestone tranches."
                    right={
                      <SwitchToggle
                        checked={draft.preferences.defaultAnonymousPledge}
                        onChange={(b) => updatePref("defaultAnonymousPledge", b)}
                        label="Default anonymous pledge"
                      />
                    }
                  />
                </div>
              )}
            </SettingsPanel>
          )}

          {active === "privacy" && (
            <SettingsPanel
              title="Privacy & Outreach"
              subtitle="Server-enforced visibility and direct-messaging rules across public profiles and community directories."
              isDirty={isDirty}
              saving={saving}
              onRevert={handleRevert}
              onSave={handleSave}
            >
              <SettingRow
                label="Scholarly dossier visibility"
                hint="Choose whether guests can view your profile or restrict access to signed-in InsightNest scholars."
                right={
                  <SegmentedControl<"PUBLIC" | "MEMBERS_ONLY">
                    value={draft.preferences.profileVisibility}
                    options={[
                      { value: "PUBLIC", label: "Public" },
                      { value: "MEMBERS_ONLY", label: "Signed-in scholars" },
                    ]}
                    onChange={(v) => updatePref("profileVisibility", v)}
                  />
                }
              />

              <SettingRow
                label="Show in community scholar directory"
                hint="Include your profile in 'People to follow' and collaborator discovery panels."
                right={
                  <SwitchToggle
                    checked={draft.preferences.showInCommunityDirectory}
                    onChange={(b) => updatePref("showInCommunityDirectory", b)}
                    label="Show in community directory"
                  />
                }
              />

              <SettingRow
                label="Direct message permissions"
                hint="Control who can initiate a new direct message conversation with you."
                right={
                  <SegmentedControl<"ANYONE" | "FOLLOWING_ONLY">
                    value={draft.preferences.allowDirectMessages}
                    options={[
                      { value: "ANYONE", label: "Anyone signed in" },
                      { value: "FOLLOWING_ONLY", label: "People I follow" },
                    ]}
                    onChange={(v) => updatePref("allowDirectMessages", v)}
                  />
                }
              />
            </SettingsPanel>
          )}

          {active === "security" && (
            <div className="space-y-6">
              {/* Authentication & Sessions */}
              <BezelCard innerClassName="p-6 sm:p-8 space-y-6">
                <header className="border-b border-[var(--rule)] pb-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
                    <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Authentication & active sessions
                  </div>
                  <h2 className="serif mt-1.5 text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Password & device sessions
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">
                    Update your sign-in password or revoke refresh tokens on other browsers.
                  </p>
                </header>

                <form onSubmit={handlePasswordChange} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <DField
                      label="Current password"
                      type="password"
                      value={curPw}
                      onChange={setCurPw}
                      placeholder="Current password"
                    />
                    <DField
                      label="New password"
                      type="password"
                      value={newPw}
                      onChange={setNewPw}
                      placeholder="Minimum 8 characters"
                    />
                    <DField
                      label="Confirm new password"
                      type="password"
                      value={confirmPw}
                      onChange={setConfirmPw}
                      placeholder="Repeat new password"
                    />
                  </div>
                  {pwErr && (
                    <p role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                      {pwErr}
                    </p>
                  )}
                  <div className="flex justify-end">
                    <PillButton
                      type="submit"
                      variant="primary"
                      withIcon={false}
                      disabled={pwBusy}
                    >
                      {pwBusy ? "Updating..." : "Update password"}
                    </PillButton>
                  </div>
                </form>

                <div className="border-t border-[var(--rule)] pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-4 sm:p-5">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                        <span>Active refresh sessions</span>
                        <span className="rounded-full bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--oxford)] ring-1 ring-[var(--rule)]">
                          {activeSessionCount}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ink-soft)]">
                        Revoking sessions invalidates stored refresh tokens across other signed-in browsers.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        disabled={revoking}
                        onClick={() => setRevokeConfirmOpen(true)}
                      >
                        {revoking ? "Revoking..." : "Sign out all other sessions"}
                      </PillButton>
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        onClick={async () => {
                          await logout();
                          window.location.hash = "#/";
                        }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Sign out of this browser
                        </span>
                      </PillButton>
                    </div>
                  </div>
                </div>
              </BezelCard>

              {/* Portable Academic Data Exports */}
              <BezelCard innerClassName="p-6 sm:p-8 space-y-5">
                <header className="border-b border-[var(--rule)] pb-4">
                  <h2 className="serif text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Academic data portability
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">
                    Download your complete scholarly record, applications, saved items, and authored posts in open formats.
                  </p>
                </header>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-5">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--ink)]">
                        Complete JSON Dossier
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                        Machine-readable archive containing your user record, scholarly profile, preferences, saved items, applications, blog posts, and Q&amp;A threads.
                      </p>
                    </div>
                    <div>
                      <PillButton
                        variant="primary"
                        withIcon={false}
                        disabled={exportingJson}
                        onClick={handleExportJson}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {exportingJson ? "Preparing JSON..." : "Download JSON Dossier"}
                        </span>
                      </PillButton>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-5">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--ink)]">
                        Saved Deadlines &amp; Applications CSV
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                        Spreadsheet-ready ledger of your bookmarked opportunities, deadlines, and submitted programme or scholarship applications.
                      </p>
                    </div>
                    <div>
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        disabled={exportingCsv}
                        onClick={handleExportCsv}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                          {exportingCsv ? "Exporting CSV..." : "Export Deadlines & Applications CSV"}
                        </span>
                      </PillButton>
                    </div>
                  </div>
                </div>
              </BezelCard>

              {/* Honest Account Deactivation */}
              <BezelCard innerClassName="p-6 sm:p-8 space-y-4">
                <header className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-[58ch]">
                    <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxblood)]">
                      <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Account deactivation
                    </div>
                    <h2 className="serif mt-1.5 text-xl font-medium text-[var(--ink)]">
                      Deactivate your InsightNest account
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--ink-soft)]">
                      Deactivating disables sign-in, revokes all active tokens, and hides your public dossier immediately. Download your JSON dossier first if you want a local copy of your records.
                    </p>
                  </div>
                  {!deactivateOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeactivateOpen(true);
                        setDeactivateErr("");
                        setDeactivatePw("");
                      }}
                      className="rounded-full border border-[color-mix(in_srgb,var(--oxblood)_40%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_8%,var(--paper-raised))] px-4 py-2 text-xs font-semibold text-[var(--oxblood)] transition-colors hover:bg-[var(--oxblood)] hover:text-white"
                    >
                      Deactivate account
                    </button>
                  )}
                </header>

                {deactivateOpen && (
                  <form
                    onSubmit={handleDeactivate}
                    className="mt-4 space-y-4 rounded-2xl border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[var(--paper-deep)] p-5"
                  >
                    <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                      Enter your current password to confirm account deactivation. You will be signed out immediately.
                    </p>
                    <DField
                      label="Confirm current password"
                      type="password"
                      required
                      value={deactivatePw}
                      onChange={setDeactivatePw}
                      placeholder="Current password"
                    />
                    {deactivateErr && (
                      <p role="alert" className="text-xs font-medium text-[var(--oxblood)]">
                        {deactivateErr}
                      </p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2.5">
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        onClick={() => setDeactivateOpen(false)}
                      >
                        Cancel
                      </PillButton>
                      <button
                        type="submit"
                        disabled={deactivateBusy}
                        className="inline-flex items-center justify-center rounded-full bg-[var(--oxblood)] px-5 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-92 disabled:opacity-50"
                      >
                        {deactivateBusy ? "Deactivating..." : "Confirm deactivation"}
                      </button>
                    </div>
                  </form>
                )}
              </BezelCard>
            </div>
          )}
        </div>
      </section>

      <Confirm
        open={revokeConfirmOpen}
        onClose={() => setRevokeConfirmOpen(false)}
        onConfirm={handleRevokeAllSessions}
        title="Sign out all other sessions?"
        body="All refresh tokens for other browsers and devices will be revoked immediately."
        confirmLabel="Revoke sessions"
        danger
      />
    </main>
  );
}

function SettingsPanel({
  title,
  subtitle,
  isDirty,
  saving,
  onRevert,
  onSave,
  children,
}: {
  title: string;
  subtitle: string;
  isDirty: boolean;
  saving: boolean;
  onRevert: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <BezelCard innerClassName="p-0 overflow-hidden">
      <header className="border-b border-[var(--rule)] px-6 py-6 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="serif text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl">
            {title}
          </h2>
          <span
            className={`rounded-full px-3 py-1 font-mono text-[11px] font-medium ${
              isDirty
                ? "bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-deep))] text-[var(--oxford)]"
                : "bg-[var(--paper-deep)] text-[var(--ink-faint)]"
            }`}
          >
            {isDirty ? "Unsaved edits" : "Saved"}
          </span>
        </div>
        <p className="mt-1.5 max-w-[64ch] text-sm text-[var(--ink-soft)]">{subtitle}</p>
      </header>

      <div className="space-y-5 px-6 py-6 sm:px-8">{children}</div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] bg-[var(--paper-deep)]/55 px-6 py-4 sm:px-8">
        <span className="text-xs text-[var(--ink-faint)]">
          {isDirty ? "You have unsaved changes in your settings draft." : "All changes persisted to your account."}
        </span>
        <div className="flex flex-wrap items-center gap-2.5">
          <PillButton
            variant="ghost"
            withIcon={false}
            disabled={!isDirty || saving}
            onClick={onRevert}
          >
            Revert
          </PillButton>
          <PillButton
            variant="accent"
            withIcon={false}
            disabled={saving || !isDirty}
            onClick={onSave}
          >
            {saving ? "Saving..." : "Save changes"}
          </PillButton>
        </div>
      </footer>
    </BezelCard>
  );
}

function SettingRow({
  label,
  hint,
  right,
}: {
  label: string;
  hint?: string;
  right: ReactNode;
}) {
  return (
    <div className="grid grid-cols-12 items-center gap-4 border-b border-[var(--rule)] py-4 last:border-b-0">
      <div className="col-span-12 min-w-0 md:col-span-7">
        <div className="text-sm font-semibold text-[var(--ink)]">{label}</div>
        {hint && <div className="mt-0.5 text-xs leading-relaxed text-[var(--ink-soft)]">{hint}</div>}
      </div>
      <div className="col-span-12 flex flex-wrap items-center justify-start gap-3 md:col-span-5 md:justify-end">
        {right}
      </div>
    </div>
  );
}

function SwitchToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors"
      style={{
        background: checked ? "var(--oxford)" : "var(--rule-strong)",
      }}
    >
      <span
        className="inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform"
        style={{
          transform: checked ? "translateX(22px)" : "translateX(4px)",
        }}
      />
    </button>
  );
}

function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
              active
                ? "bg-[var(--paper-elevated)] text-[var(--ink)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
