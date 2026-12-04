import type { AdminAiConfigDto } from "../api/adminAiApi";
import type {
  BlogCommentDto,
  CommunityUserSummaryDto,
  ResearchCircleDto,
} from "../api/communityApi";
import {
  DEFAULT_USER_PREFERENCES,
  type AuditLogDto,
  type ContactMessageDto,
  type FacultyProfileDto,
  type FaqDto,
  type LearnerProfileDto,
  type ProgramApplicationDto,
  type ProgramDto,
  type ResearchProjectDto,
  type ResearchRequestDto,
  type ScholarlyProfileDto,
  type ScholarshipApplicationDto,
  type ScholarshipDto,
  type ShowcasePersonaDto,
  type UniversityDto,
  type UserPreferencesDto,
  type WebinarDto,
} from "../api/endpoints";
import type { InterviewSessionDto } from "../api/facultyApi";
import type {
  FundingLabUpdateDto,
  FundingUserSummaryDto,
} from "../api/fundingApi";
import type { AcademicVenueDto } from "../api/publishingApi";
import type { SubscriptionPerksDto } from "../api/subscriptionApi";
import {
  dateOffsetDays,
  isoOffsetDays,
  nextId,
  readKey,
  type AtlasSeedBundle,
  type FundingNdaUnlock,
  type MaterialReadRecord,
  type StaticDatabase,
  type StoredBlogPost,
  type StoredConversation,
  type StoredFacultyMaterial,
  type StoredForumComment,
  type StoredForumThread,
  type StoredFundingCampaign,
  type StoredFundingPledge,
  type StoredNotification,
  type StoredResource,
  type StoredSavedItem,
  type StoredSubmissionPlan,
  type StoredUser,
  type StoredWebinarRegistration,
} from "./types";

// ─── Showcase Personas (Fixed User IDs 1..10) ─────────────────────────────────

export const SHOWCASE_PERSONAS: ShowcasePersonaDto[] = [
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

// ─── Subscription Helpers ─────────────────────────────────────────────────────

const FREE_SCHOLAR_PERKS: string[] = [
  "5 monthly AI Viva & Embedded Agent runs",
  "Global Academic Atlas & DOI Literature Discovery",
  "Baseline Calibrated Logistic Regression Readiness",
  "Prerequisite Paper Review Verification & Faculty Messaging",
];

const RESEARCHER_PRO_PERKS: string[] = [
  "Unlimited AI Viva & Embedded Research Agents",
  "Interactive ML What-If Admission Readiness Simulator",
  "Reviewer Point-by-Point Rebuttal Matrix",
  "Full LaTeX, BibTeX & .ics Dossier Export Bundle",
  "Early Scholarship & Grant Deadline Alerts",
];

export function createDefaultSubscription(
  userId: number,
  isProPpp = false
): SubscriptionPerksDto {
  if (isProPpp) {
    const isArif = userId === 2;
    return {
      plan: "RESEARCHER_PRO",
      billingCycle: "PPP_SCHOLAR",
      active: true,
      isPro: true,
      pppEligible: true,
      pppReason: isArif
        ? "Bangladesh academic institution (University of Dhaka) qualifies for 60% Regional PPP pricing"
        : "Emerging-region academic affiliation qualifies for 60% Regional PPP pricing",
      monthlyPriceUsd: 5,
      aiCreditsUsed: isArif ? 4 : 0,
      aiCreditsLimit: null,
      aiCreditsRemaining: null,
      unlimitedAi: true,
      whatIfSimulatorUnlocked: true,
      fullExportBundleUnlocked: true,
      earlyAlertsUnlocked: true,
      rebuttalMatrixUnlocked: true,
      activatedAt: isoOffsetDays(-6),
      renewsAt: isoOffsetDays(24),
      perks: [...RESEARCHER_PRO_PERKS],
    };
  }

  return {
    plan: "FREE_SCHOLAR",
    billingCycle: "MONTHLY",
    active: true,
    isPro: false,
    pppEligible: userId === 1,
    pppReason:
      userId === 1
        ? "Bangladesh academic institution (BUET) qualifies for Regional PPP Scholar discount"
        : null,
    monthlyPriceUsd: 0,
    aiCreditsUsed: userId === 1 ? 1 : 0,
    aiCreditsLimit: 5,
    aiCreditsRemaining: userId === 1 ? 4 : 5,
    unlimitedAi: false,
    whatIfSimulatorUnlocked: false,
    fullExportBundleUnlocked: false,
    earlyAlertsUnlocked: false,
    rebuttalMatrixUnlocked: false,
    activatedAt: null,
    renewsAt: null,
    perks: [...FREE_SCHOLAR_PERKS],
  };
}

function createInstitutionalProSubscription(
  billingCycle: "ANNUAL" | "PPP_SCHOLAR",
  pppEligible: boolean,
  pppReason: string | null,
  monthlyPriceUsd: number,
  aiCreditsUsed: number
): SubscriptionPerksDto {
  return {
    plan: "RESEARCHER_PRO",
    billingCycle,
    active: true,
    isPro: true,
    pppEligible,
    pppReason,
    monthlyPriceUsd,
    aiCreditsUsed,
    aiCreditsLimit: null,
    aiCreditsRemaining: null,
    unlimitedAi: true,
    whatIfSimulatorUnlocked: true,
    fullExportBundleUnlocked: true,
    earlyAlertsUnlocked: true,
    rebuttalMatrixUnlocked: true,
    activatedAt: isoOffsetDays(-30),
    renewsAt: isoOffsetDays(335),
    perks: [...RESEARCHER_PRO_PERKS],
  };
}

// ─── Internal Utility Helpers ─────────────────────────────────────────────────

const MIN_MS = 60_000;

function isoOffsetMinutes(minutes: number): string {
  return new Date(Date.now() + minutes * MIN_MS).toISOString();
}

function normalizeEmail(email?: string | null): string {
  return (email ?? "").trim().toLowerCase();
}

function findUniversity(
  universities: UniversityDto[],
  candidates: string[]
): UniversityDto | undefined {
  for (const needle of candidates) {
    const lower = needle.toLowerCase();
    const match = universities.find(
      (u) => u.name && u.name.toLowerCase().includes(lower)
    );
    if (match) return match;
  }
  return undefined;
}

function findCampaignByKeyword(
  campaigns: StoredFundingCampaign[],
  keywords: string[],
  usedIds: Set<number>,
  fallbackIndex = 0
): StoredFundingCampaign | undefined {
  for (const kw of keywords) {
    const lower = kw.toLowerCase();
    const match = campaigns.find(
      (c) =>
        !usedIds.has(c.id) &&
        `${c.title} ${c.field ?? ""} ${c.institution ?? ""}`
          .toLowerCase()
          .includes(lower)
    );
    if (match) return match;
  }
  const unused = campaigns.find((c) => !usedIds.has(c.id));
  return unused ?? campaigns[fallbackIndex];
}

function findVenueByKeyword(
  venues: AcademicVenueDto[],
  keywords: string[],
  fallbackIndex = 0
): AcademicVenueDto | undefined {
  for (const kw of keywords) {
    const lower = kw.toLowerCase();
    const match = venues.find((v) =>
      `${v.name} ${v.shortName} ${v.field ?? ""}`.toLowerCase().includes(lower)
    );
    if (match) return match;
  }
  return venues[fallbackIndex] ?? venues[0];
}

function findProgramByUniversity(
  programs: ProgramDto[],
  uniId: number | undefined,
  keyword?: string
): ProgramDto[] {
  if (uniId != null) {
    const matched = programs.filter((p) => p.university?.id === uniId);
    if (matched.length > 0) return matched;
  }
  if (keyword) {
    const lower = keyword.toLowerCase();
    const byKw = programs.filter((p) =>
      `${p.name} ${p.university?.name ?? ""}`.toLowerCase().includes(lower)
    );
    if (byKw.length > 0) return byKw;
  }
  return programs.slice(0, 3);
}

function findScholarshipByKeywords(
  scholarships: ScholarshipDto[],
  keywords: string[],
  usedIds: Set<number>,
  fallbackIndex = 0
): ScholarshipDto | undefined {
  for (const kw of keywords) {
    const lower = kw.toLowerCase();
    const match = scholarships.find(
      (s) =>
        !usedIds.has(s.id) &&
        `${s.title} ${s.funder ?? ""} ${s.region ?? ""}`
          .toLowerCase()
          .includes(lower)
    );
    if (match) return match;
  }
  return scholarships.find((s) => !usedIds.has(s.id)) ?? scholarships[fallbackIndex];
}

function toCommunitySummary(u: StoredUser): CommunityUserSummaryDto {
  return {
    id: u.id,
    fullName: u.fullName,
    roles: [...u.roles],
  };
}

function toFundingSummary(u: StoredUser): FundingUserSummaryDto {
  return {
    id: u.id,
    fullName: u.fullName,
    roles: [...u.roles],
  };
}

function sanitizeNoEmDash(text: string): string {
  return text.replace(/[\u2014]/g, " - ");
}

function computeReadMinutes(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.ceil(words / 200));
}

// ─── Main Static Database Builder ─────────────────────────────────────────────

export function buildInitialStaticDatabase(atlas: AtlasSeedBundle): StaticDatabase {
  const universities: UniversityDto[] = atlas.universities.map((u) => ({ ...u }));
  const programs: ProgramDto[] = atlas.programs.map((p) => ({ ...p }));
  const scholarships: ScholarshipDto[] = atlas.scholarships.map((s) => ({ ...s }));
  const academicVenues: AcademicVenueDto[] = atlas.academicVenues.map((v) => ({ ...v }));

  // 1. Resolve BUET and TUM for University Representatives (IDs 5 and 6)
  const buetUni = findUniversity(universities, [
    "Bangladesh University of Engineering and Technology",
    "BUET",
  ]);
  const tumUni = findUniversity(universities, [
    "Technical University of Munich",
    "Technische Universität München",
    "TUM",
  ]);
  const ethUni = findUniversity(universities, ["ETH Zürich", "ETH Zurich"]);
  const oxfordUni = findUniversity(universities, ["University of Oxford", "Oxford"]);

  // 2. Provision Fixed Showcase Persona Users (IDs 1..10)
  const showcaseUsers: StoredUser[] = SHOWCASE_PERSONAS.map((persona, index) => {
    const id = index + 1;
    let representedUniversityId: number | null = null;
    let representedUniversityName: string | null = null;
    if (id === 5 && buetUni) {
      representedUniversityId = buetUni.id;
      representedUniversityName = buetUni.name;
    } else if (id === 6 && tumUni) {
      representedUniversityId = tumUni.id;
      representedUniversityName = tumUni.name;
    }
    return {
      id,
      fullName: persona.fullName,
      email: normalizeEmail(persona.email),
      password: "Admin@123",
      roles: [persona.role],
      enabled: true,
      suspended: false,
      status: "ACTIVE",
      createdAt: isoOffsetDays(-135 + id * 6),
      representedUniversityId,
      representedUniversityName,
    };
  });

  const showcaseByEmail = new Map<string, StoredUser>();
  for (const u of showcaseUsers) {
    showcaseByEmail.set(normalizeEmail(u.email), u);
  }

  // 3. Merge Atlas Faculty Users safely (skip showcase emails & remap any colliding IDs)
  const userIdRemap = new Map<number, number>();
  let maxAtlasUserId = 10;
  for (const au of atlas.atlasFacultyUsers) {
    if (typeof au.id === "number" && au.id > maxAtlasUserId) {
      maxAtlasUserId = au.id;
    }
  }
  let nextFreshUserId = maxAtlasUserId + 1;

  const mergedAtlasUsers: StoredUser[] = [];
  for (const au of atlas.atlasFacultyUsers) {
    const emailKey = normalizeEmail(au.email);
    const existingShowcase = showcaseByEmail.get(emailKey);
    if (existingShowcase) {
      if (au.id !== existingShowcase.id) {
        userIdRemap.set(au.id, existingShowcase.id);
      }
      continue;
    }
    let assignedId = au.id;
    if (assignedId <= 10) {
      assignedId = nextFreshUserId++;
      userIdRemap.set(au.id, assignedId);
    }
    mergedAtlasUsers.push({
      ...au,
      id: assignedId,
      email: emailKey,
      password: au.password ?? "Admin@123",
      enabled: au.enabled ?? true,
      suspended: au.suspended ?? false,
      status: au.status ?? "ACTIVE",
      createdAt: au.createdAt ?? isoOffsetDays(-90),
    });
  }

  const users: StoredUser[] = [...showcaseUsers, ...mergedAtlasUsers];
  const userById = new Map<number, StoredUser>();
  for (const u of users) {
    userById.set(u.id, u);
  }

  const remapUserId = (id: number): number => userIdRemap.get(id) ?? id;

  const nusrat = userById.get(1)!;
  const arif = userById.get(2)!;
  const farhan = userById.get(3)!;
  const lukas = userById.get(4)!;
  const tanvir = userById.get(5)!;
  const claire = userById.get(6)!;
  const tariq = userById.get(7)!;
  const elena = userById.get(8)!;
  const kamal = userById.get(9)!;
  const sarah = userById.get(10)!;

  // 4. Learner, Faculty, Scholarly Profiles & User Preferences
  const learnerProfiles: Record<number, LearnerProfileDto> = {
    1: {
      id: 1,
      educationHistory:
        "BSc in Computer Science & Engineering, BUET (First Class Honours); MSc CSE Candidate, BUET",
      cgpa: "3.91",
      ieltsScore: "8.0",
      projects:
        "Quantile Gradient-Boosted Flood Stage Forecaster in Python & PyTorch; LoRaWAN River Telemetry Anomaly Filter; Spatiotemporal Calibration Benchmark; Sentinel-1 SAR Inundation Masking Prototype",
      publications:
        "Jahan, N. et al. (2025). Calibrated Hydrological Residuals for Monsoon Basin Telemetry. Water Resources Research Workshop Proceedings.",
      hobbies: "Open-source geospatial tooling, chess, mountain hiking",
      nationality: "Bangladesh",
      socialLinks: "https://github.com/nusrat-jahan-ml",
      bio: "Prospective PhD scholar working at the intersection of hydrological forecasting, sensor calibration, and reproducible ML.",
    },
    2: {
      id: 2,
      educationHistory:
        "MSc in Applied Statistics & Data Science, University of Dhaka; Doctoral Researcher, University of Dhaka",
      cgpa: "3.84",
      ieltsScore: "7.5",
      projects:
        "Bayesian Sensor Drift Transfer in Python & R; Satellite Urban Heat Downscaling Pipeline; Multi-Site Clinical Risk Calibration Harness",
      publications:
        "Hossain, A. et al. (2025). Spatiotemporal Exposure Mapping in Deltaic Cities. Environmental Research Letters.",
      hobbies: "Statistical computing, photography, open-data civic mapping",
      nationality: "Bangladesh",
      socialLinks: "https://github.com/arif-hossain-stats",
      bio: "Doctoral researcher utilizing InsightNest Researcher Pro (Regional PPP) for international fellowship and lab collaborations.",
    },
  };

  const facultyProfiles: Record<number, FacultyProfileDto> = {};
  for (const [rawIdStr, profile] of Object.entries(atlas.atlasFacultyProfiles)) {
    const mappedId = remapUserId(Number(rawIdStr));
    facultyProfiles[mappedId] = { ...profile, id: mappedId };
  }

  facultyProfiles[3] = {
    id: 3,
    expertise:
      "Hydrological ML, Physics-Guided Flood Forecasting, LoRaWAN Telemetry, Calibration",
    researchInterests:
      "Muskingum-Cunge hydrodynamic routing, quantile gradient boosting, forward-chaining monsoon splits, sensor drift calibration, SAR flood assimilation",
    department: "Department of Civil, Environmental & Hydrological Systems",
    website: "https://climate-lab.buet.ac.bd",
    linkedIn: "https://linkedin.com/in/farhan-rahman-hydrology",
    taughtCourses:
      "CE-6401 Physics-Guided Environmental Machine Learning; WR-6204 Basin Telemetry & Uncertainty",
    publications:
      "Rahman, F. (2025). Physics-Guided Ensemble River-Stage Forecasting with Low-Cost Ultrasonic Telemetry. Water Resources Research, doi:10.1029/2025WR038412.",
    bio: "Leading cross-continental research between Oxford and BUET on flood early-warning systems and open environmental sensing.",
  };

  const existingLukasFaculty = facultyProfiles[4];
  facultyProfiles[4] = {
    id: 4,
    expertise:
      existingLukasFaculty?.expertise ??
      "Autonomous Field Robotics, Visual-Inertial Navigation, Embedded TinyML, Safe Control",
    researchInterests:
      existingLukasFaculty?.researchInterests ??
      "LiDAR-visual-inertial odometry, event-camera SLAM, quantized onboard neural policies, formal control barrier certificates, ROS2 hardware-in-the-loop verification",
    department:
      existingLukasFaculty?.department ??
      "Autonomous Systems Lab (ASL), Department of Mechanical and Process Engineering (D-MAVT), ETH Zürich",
    website: existingLukasFaculty?.website ?? "https://asl.ethz.ch",
    linkedIn:
      existingLukasFaculty?.linkedIn ?? "https://linkedin.com/in/lukas-meier-ethz",
    taughtCourses:
      existingLukasFaculty?.taughtCourses ??
      "151-0854 Autonomous Mobile Robots; 227-0491 Embedded AI for Cyber-Physical Systems",
    publications:
      existingLukasFaculty?.publications ??
      "Meier, L. (2025). Certifiably Safe Visual-Inertial Navigation Under Severe Illumination Shift. IEEE Transactions on Robotics, doi:10.1109/TRO.2025.3418920.",
    bio:
      existingLukasFaculty?.bio ??
      "Director of the Autonomous Systems & Embedded Perception Lab at ETH Zürich developing resilient perception and onboard TinyML control for alpine and subterranean robots.",
  };

  const scholarlyProfiles: Record<number, ScholarlyProfileDto> = {};
  for (const [rawIdStr, profile] of Object.entries(atlas.atlasScholarlyProfiles)) {
    const mappedId = remapUserId(Number(rawIdStr));
    scholarlyProfiles[mappedId] = { ...profile };
  }

  scholarlyProfiles[1] = {
    academicTitle: "MSc Computer Science Candidate",
    institution: "Bangladesh University of Engineering and Technology (BUET)",
    department: "Department of Computer Science and Engineering",
    orcidId: "0000-0002-4189-3201",
    googleScholarUrl: "https://scholar.google.com/citations?user=nusrat_jahan_cse",
    githubUrl: "https://github.com/nusrat-jahan-ml",
    websiteUrl: "https://nusrat-jahan.research.dev",
    linkedInUrl: "https://linkedin.com/in/nusrat-jahan-research",
    acceptingStudents: false,
    intakeNote: null,
    officeHours: null,
    hIndex: 3,
    citationsCount: 48,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "MSc researcher specializing in physics-guided hydrological ML, calibrated uncertainty estimation, and LoRaWAN sensor pipelines.",
  };

  scholarlyProfiles[2] = {
    academicTitle: "Doctoral Researcher in Climate & Biomedical Data",
    institution: "University of Dhaka",
    department: "Department of Data Science & Environmental Informatics",
    orcidId: "0000-0003-6104-9821",
    googleScholarUrl: "https://scholar.google.com/citations?user=arif_hossain_du",
    githubUrl: "https://github.com/arif-hossain-stats",
    websiteUrl: null,
    linkedInUrl: "https://linkedin.com/in/arif-hossain-du",
    acceptingStudents: false,
    intakeNote: null,
    officeHours: null,
    hIndex: 5,
    citationsCount: 86,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "Doctoral candidate researching multi-site environmental telemetry, satellite heat exposure mapping, and clinical risk calibration.",
  };

  scholarlyProfiles[3] = {
    academicTitle: "Professor of Climate ML & Hydrological Systems",
    institution: "University of Oxford / BUET Visiting Chair",
    department: "Department of Civil, Environmental & Hydrological Systems",
    orcidId: "0000-0001-8422-6159",
    googleScholarUrl: "https://scholar.google.com/citations?user=farhan_rahman_buet",
    githubUrl: "https://github.com/buet-climate-intelligence",
    websiteUrl: "https://climate-lab.buet.ac.bd",
    linkedInUrl: "https://linkedin.com/in/farhan-rahman-hydrology",
    acceptingStudents: true,
    intakeNote:
      "Accepting 2 PhD / MSc scholars for Fall 2027 in hydrological ML, Muskingum-Cunge flood routing, Python/PyTorch, and IoT river telemetry.",
    officeHours: "Tue & Thu 14:00-15:30 BST / 08:00-09:30 UTC (Zoom & Civil Bldg 412)",
    hIndex: 34,
    citationsCount: 4120,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "Principal Investigator of the Climate & Hydrological Intelligence Lab focusing on physics-guided flood forecasting, LoRaWAN ultrasonic sensing, and calibrated uncertainty.",
  };

  const existingLukasScholarly = scholarlyProfiles[4];
  scholarlyProfiles[4] = {
    academicTitle: "Professor of Autonomous Robotics & Embedded AI",
    institution: "ETH Zürich",
    department:
      existingLukasScholarly?.department ??
      "Autonomous Systems Lab (ASL), ETH Zürich",
    orcidId: existingLukasScholarly?.orcidId ?? "0000-0002-7310-4498",
    googleScholarUrl:
      existingLukasScholarly?.googleScholarUrl ??
      "https://scholar.google.com/citations?user=lukas_meier_ethz",
    githubUrl: existingLukasScholarly?.githubUrl ?? "https://github.com/ethz-asl-perception",
    websiteUrl: existingLukasScholarly?.websiteUrl ?? "https://asl.ethz.ch",
    linkedInUrl:
      existingLukasScholarly?.linkedInUrl ?? "https://linkedin.com/in/lukas-meier-ethz",
    acceptingStudents: true,
    intakeNote:
      existingLukasScholarly?.intakeNote ??
      "Accepting 2 doctoral fellows in visual-inertial SLAM, C++/ROS2 field robotics, and safety-certified TinyML control.",
    officeHours:
      existingLukasScholarly?.officeHours ??
      "Thursdays 14:00-16:00 CET (LEE Building J205, Zürich)",
    hIndex: existingLukasScholarly?.hIndex ?? 41,
    citationsCount: existingLukasScholarly?.citationsCount ?? 5890,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio:
      existingLukasScholarly?.bio ??
      "Director of the Autonomous Field Robotics Group at ETH Zürich developing resilient perception and onboard TinyML control for alpine and subterranean robots.",
  };

  scholarlyProfiles[5] = {
    academicTitle: "Graduate Admissions Coordinator",
    institution: "Bangladesh University of Engineering and Technology (BUET)",
    department: "BUET Admissions Desk",
    orcidId: null,
    googleScholarUrl: null,
    githubUrl: null,
    websiteUrl: "https://www.buet.ac.bd",
    linkedInUrl: "https://linkedin.com/in/tanvir-ahmed-buet",
    acceptingStudents: false,
    intakeNote: null,
    officeHours: "Sun-Thu 10:00-16:00 BST (BUET Graduate Admissions Office)",
    hIndex: null,
    citationsCount: null,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "Coordinating graduate engineering programme listings, fellowship nominations, and international applicant dossiers at BUET.",
  };

  scholarlyProfiles[6] = {
    academicTitle: "International Graduate Admissions Director",
    institution: "Technical University of Munich (TUM)",
    department: "TUM Center for Study and Teaching - International Admissions",
    orcidId: "0000-0002-1940-8812",
    googleScholarUrl: null,
    githubUrl: null,
    websiteUrl: "https://www.tum.de",
    linkedInUrl: "https://linkedin.com/in/claire-moreau-tum",
    acceptingStudents: false,
    intakeNote: null,
    officeHours: "Mon-Thu 13:00-16:00 CET (Arcisstraße 21, Munich)",
    hIndex: null,
    citationsCount: null,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "Directing English-taught MSc and doctoral admissions tracks, aptitude assessments, and DAAD scholarship nominations at TUM.",
  };

  scholarlyProfiles[7] = {
    academicTitle: "Program Director, Science Grants",
    institution: "Frontier Science Catalyst Foundation",
    department: "Climate, AI & Translational Science Grants",
    orcidId: "0000-0003-2714-889X",
    googleScholarUrl: null,
    githubUrl: null,
    websiteUrl: "https://frontiersciencecatalyst.org",
    linkedInUrl: "https://linkedin.com/in/tariq-mahmud-grants",
    acceptingStudents: false,
    intakeNote: null,
    officeHours: "Wed 10:00-12:00 UTC (Grantmaker Diligence Hours)",
    hIndex: null,
    citationsCount: null,
    funderOrganization: "Frontier Science Catalyst Foundation",
    funderFocusAreas:
      "Hydrological telemetry, climate ML, clean water engineering, open hardware, reproducible benchmarks",
    funderTicketRange: "$2,500 - $35,000",
    bio: "Directing milestone-based open-science micro-grants and verified NDA technical due diligence.",
  };

  scholarlyProfiles[8] = {
    academicTitle: "Principal Grant Officer",
    institution: "Helvetia Research Trust, Zürich",
    department: "European & Global Frontier R&D Portfolio",
    orcidId: "0000-0001-9920-5534",
    googleScholarUrl: null,
    githubUrl: null,
    websiteUrl: "https://helvetia-science.ch",
    linkedInUrl: "https://linkedin.com/in/elena-rostova-helvetia",
    acceptingStudents: false,
    intakeNote: null,
    officeHours: "Tue & Thu 14:00-16:00 CET (Zürich)",
    hIndex: null,
    citationsCount: null,
    funderOrganization: "Helvetia Research Trust, Zürich",
    funderFocusAreas:
      "Autonomous robotics, embedded AI, alpine & deltaic climate sensing, biomedical instrumentation",
    funderTicketRange: "$5,000 - $50,000",
    bio: "Leading European and global scientific instrumentation micro-grants, robotics testbeds, and cross-border doctoral mobility awards.",
  };

  scholarlyProfiles[9] = {
    academicTitle: "Chief Academic Governance Officer",
    institution: "InsightNest Platform Governance",
    department: "Academic Catalogue & Institutional Oversight",
    orcidId: "0000-0002-1825-0097",
    googleScholarUrl: null,
    githubUrl: null,
    websiteUrl: "https://insightnest.org",
    linkedInUrl: null,
    acceptingStudents: false,
    intakeNote: null,
    officeHours: "Mon-Fri 09:00-17:00 UTC",
    hIndex: 18,
    citationsCount: 1240,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "Overseeing global university verification, governance policies, audit trails, and stakeholder operations.",
  };

  scholarlyProfiles[10] = {
    academicTitle: "Head of Institutional & Open-Science Compliance",
    institution: "InsightNest Verification Desk",
    department: "Open-Science Indexing, DOI Copyright & Grant Disclosure Audit",
    orcidId: "0000-0003-4410-7729",
    googleScholarUrl: null,
    githubUrl: null,
    websiteUrl: "https://insightnest.org/compliance",
    linkedInUrl: null,
    acceptingStudents: false,
    intakeNote: null,
    officeHours: "Mon-Fri 10:00-17:00 UTC",
    hIndex: 12,
    citationsCount: 740,
    funderOrganization: null,
    funderFocusAreas: null,
    funderTicketRange: null,
    bio: "Auditing DOI-only copyright compliance, academic venue indexing metadata, and grant milestone disclosure standards.",
  };

  const preferences: Record<number, UserPreferencesDto> = {};
  for (const u of showcaseUsers) {
    preferences[u.id] = {
      ...DEFAULT_USER_PREFERENCES,
      counsellorStyle: u.id === 2 ? "DETAILED" : "ACADEMIC",
      sentinelHorizonDays: u.id === 7 || u.id === 8 ? 21 : 14,
    };
  }

  // 5. Subscriptions (Nusrat Free -> Pro showcase, Arif PPP Pro, generous plans for Faculty/Reps/Funders/Admins)
  const subscriptions: Record<number, SubscriptionPerksDto> = {
    1: createDefaultSubscription(1, false),
    2: createDefaultSubscription(2, true),
    3: createInstitutionalProSubscription(
      "PPP_SCHOLAR",
      true,
      "Oxford / BUET Visiting Chair faculty license active",
      5,
      11
    ),
    4: createInstitutionalProSubscription(
      "ANNUAL",
      false,
      null,
      7,
      8
    ),
    5: createInstitutionalProSubscription(
      "PPP_SCHOLAR",
      true,
      "BUET Institutional Admissions Desk license",
      5,
      6
    ),
    6: createInstitutionalProSubscription(
      "ANNUAL",
      false,
      null,
      7,
      9
    ),
    7: createInstitutionalProSubscription(
      "ANNUAL",
      true,
      "Frontier Science Catalyst Foundation grantmaker seat",
      7,
      14
    ),
    8: createInstitutionalProSubscription(
      "ANNUAL",
      false,
      null,
      7,
      12
    ),
    9: createInstitutionalProSubscription(
      "ANNUAL",
      true,
      "InsightNest Platform Governance staff seat",
      0,
      22
    ),
    10: createInstitutionalProSubscription(
      "ANNUAL",
      false,
      null,
      0,
      16
    ),
  };

  for (const au of mergedAtlasUsers) {
    subscriptions[au.id] = createDefaultSubscription(au.id, false);
  }

  // 6. Research Projects (Remap atlas IDs + ensure Prof. Farhan ID 3 & Prof. Lukas ID 4 each have >= 2 OPEN projects)
  const researchProjects: ResearchProjectDto[] = atlas.researchProjects.map((p) => {
    if (!p.createdBy) return { ...p };
    const mappedId = remapUserId(p.createdBy.id);
    const owner = userById.get(mappedId);
    return {
      ...p,
      createdBy: owner
        ? { id: owner.id, fullName: owner.fullName, roles: [...owner.roles] }
        : { ...p.createdBy, id: mappedId },
      pi: owner?.fullName ?? p.pi,
    };
  });

  let nextProjectId = nextId(researchProjects);

  const farhanOpenProjects = () =>
    researchProjects.filter((p) => p.createdBy?.id === 3 && p.status === "OPEN");

  const farhanSeedProjects: Omit<ResearchProjectDto, "id">[] = [
    {
      title: "Physics-Guided Monsoon Flood Forecasting & LoRaWAN River Telemetry",
      lab: "Climate & Hydrological Intelligence Lab",
      institution: "University of Oxford / BUET",
      field: "Climate ML & Hydrology",
      openings: 2,
      deadline: dateOffsetDays(118),
      requiredSkills:
        "Python, PyTorch, Hydrological ML, LoRaWAN Telemetry, Calibration, xarray",
      tags: "Hydrology, Flood Forecasting, Quantile Boosting, Sensor Calibration",
      status: "OPEN",
      imageUrl:
        "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=1200&q=80",
      description:
        "Coupling differentiable Muskingum-Cunge channel routing with quantile gradient boosting and solar LoRaWAN ultrasonic gauges for 72-hour deltaic flood warnings.",
      createdBy: toCommunitySummary(farhan),
      pi: farhan.fullName,
      createdAt: isoOffsetDays(-28),
    },
    {
      title:
        "Sentinel-1 SAR Inundation Assimilation & Alluvial Bank-Scour Offset Correction",
      lab: "Climate & Hydrological Intelligence Lab",
      institution: "University of Oxford / BUET",
      field: "Remote Sensing & Hydrology",
      openings: 2,
      deadline: dateOffsetDays(142),
      requiredSkills:
        "Python, PyTorch, Sentinel-1 SAR, xarray, Uncertainty Quantification, Geospatial ML",
      tags: "SAR, Remote Sensing, Flood Assimilation, Bengal Delta, Calibration",
      status: "OPEN",
      imageUrl:
        "https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80",
      description:
        "Assimilating cloud-penetrating Sentinel-1 SAR flood masks into ensemble river-stage forecasts whenever upstream bridge-pier ultrasonic sensors suffer sediment scour or packet dropout.",
      createdBy: toCommunitySummary(farhan),
      pi: farhan.fullName,
      createdAt: isoOffsetDays(-19),
    },
  ];

  for (const candidate of farhanSeedProjects) {
    if (farhanOpenProjects().length >= 2) break;
    const exists = researchProjects.some(
      (p) =>
        p.createdBy?.id === 3 &&
        p.title.toLowerCase() === candidate.title.toLowerCase()
    );
    if (!exists) {
      researchProjects.push({ id: nextProjectId++, ...candidate });
    }
  }

  const lukasOpenProjects = () =>
    researchProjects.filter((p) => p.createdBy?.id === 4 && p.status === "OPEN");

  const lukasSeedProjects: Omit<ResearchProjectDto, "id">[] = [
    {
      title:
        "Certifiably Safe Visual-Inertial Navigation for Subterranean & Alpine Field Robots",
      lab: "Autonomous Systems Lab (ASL)",
      institution: "ETH Zürich",
      field: "Robotics & Embedded AI",
      openings: 2,
      deadline: dateOffsetDays(135),
      requiredSkills:
        "C++, ROS2, Visual-Inertial SLAM, Control Barrier Functions, TinyML",
      tags: "Robotics, Visual-Inertial Navigation, Embedded AI, ETH Zürich",
      status: "OPEN",
      imageUrl:
        "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1200&q=80",
      description:
        "Developing quantized onboard perception and control-barrier-certified trajectory planners for legged and aerial robots operating in GPS-denied alpine tunnels.",
      createdBy: toCommunitySummary(lukas),
      pi: lukas.fullName,
      createdAt: isoOffsetDays(-25),
    },
    {
      title:
        "Sub-10W Neuromorphic Visual-Inertial Odometry for High-Speed Alpine Rescue Drones",
      lab: "Autonomous Systems Lab (ASL)",
      institution: "ETH Zürich",
      field: "Autonomous Robotics & Embedded AI",
      openings: 2,
      deadline: dateOffsetDays(155),
      requiredSkills:
        "C++, ROS 2, Event Cameras, Visual-Inertial SLAM, Embedded Jetson/FPGA",
      tags: "Event Cameras, SLAM, Drones, Embedded AI, ETH Zürich",
      status: "OPEN",
      imageUrl:
        "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80",
      description:
        "Combining asynchronous event cameras with IMU pre-integration on sub-10-watt embedded accelerators for agile autonomous flight under snow glare and twilight.",
      createdBy: toCommunitySummary(lukas),
      pi: lukas.fullName,
      createdAt: isoOffsetDays(-16),
    },
  ];

  for (const candidate of lukasSeedProjects) {
    if (lukasOpenProjects().length >= 2) break;
    const exists = researchProjects.some(
      (p) =>
        p.createdBy?.id === 4 &&
        p.title.toLowerCase() === candidate.title.toLowerCase()
    );
    if (!exists) {
      researchProjects.push({ id: nextProjectId++, ...candidate });
    }
  }

  const farhanPrimaryProject =
    researchProjects.find((p) => p.createdBy?.id === 3) ?? researchProjects[0];
  const lukasPrimaryProject =
    researchProjects.find((p) => p.createdBy?.id === 4) ?? researchProjects[1];

  // 7. Faculty Materials (Remap atlas IDs + ensure Farhan ID 3 & Lukas ID 4 each have >= 2 required DOI works)
  const facultyMaterials: StoredFacultyMaterial[] = atlas.facultyMaterials.map((m) => {
    const mappedFacultyId = remapUserId(m.facultyId);
    const owner = userById.get(mappedFacultyId);
    const cleanDoi =
      m.doi && m.doi.trim().length > 0
        ? m.doi.trim()
        : `10.5281/zenodo.${1400000 + m.id}`;
    return {
      ...m,
      facultyId: mappedFacultyId,
      facultyName: owner?.fullName ?? m.facultyName,
      doi: cleanDoi,
      externalUrl: m.externalUrl ?? `https://doi.org/${cleanDoi}`,
      summary: sanitizeNoEmDash(m.summary),
      keyTakeaways: m.keyTakeaways ? sanitizeNoEmDash(m.keyTakeaways) : null,
      contentText: sanitizeNoEmDash(m.contentText),
      sectionOutline:
        m.sectionOutline && m.sectionOutline.length > 0
          ? m.sectionOutline
          : [
              "1. Introduction",
              "2. Methodology",
              "3. Experimental Evaluation",
              "4. Limitations",
            ],
    };
  });

  let nextMaterialId = nextId(facultyMaterials);

  const farhanReqMaterials = () =>
    facultyMaterials.filter((m) => m.facultyId === 3 && m.requiredForContact);

  const farhanSeedMaterials: Omit<StoredFacultyMaterial, "id">[] = [
    {
      facultyId: 3,
      facultyName: farhan.fullName,
      title:
        "Physics-Guided Ensemble River-Stage Forecasting with Low-Cost Ultrasonic Telemetry",
      materialType: "PAPER",
      publicationYear: 2025,
      venue: "Water Resources Research",
      doi: "10.1029/2025WR038412",
      externalUrl: "https://doi.org/10.1029/2025WR038412",
      summary:
        "Combines solar-powered LoRaWAN ultrasonic river gauges with Muskingum-Cunge routing and quantile gradient boosting to extend 72-hour monsoon flood warning lead times across data-sparse delta basins.",
      keyTakeaways:
        "- Coupling physical channel routing with quantile trees cuts 48-hour river-stage MAE from 29.0 cm to 13.4 cm.\n- Burst-median filtering rejects floating-debris spikes without inflating microcontroller power draw.\n- Rolling monsoon-year forward splits prevent seasonal leakage across upstream-downstream gauges.",
      contentText:
        "1. Introduction\nRiverine floods along dynamic alluvial corridors frequently outpace manual staff-gauge reporting. We deploy solar-powered LoRaWAN ultrasonic stage nodes across tributary junctions paired with ERA5 and GPM IMERG precipitation priors.\n\n2. Methodology\nPurely empirical sequence models extrapolate poorly when rating curves shift due to sediment scouring. Our hybrid pipeline embeds a differentiable Muskingum-Cunge hydrodynamic routing backbone whose residuals are modeled by quantile gradient-boosted trees calibrated via Continuous Ranked Probability Score (CRPS).\n\n3.1 Experimental Validation Splits\nAll evaluations strictly enforce rolling flood-year forward-chaining holdouts rather than random timestamps so future storm trajectories never leak into training folds.\n\n4. Results\nAcross a 90-day monsoon field deployment, the sensor fleet sustained 98.4% telemetry uptime while cutting 48-hour MAE by 53% relative to persistence baselines and extending danger-level lead times by 14 hours.\n\n5. Limitations\nOpen challenges include compensating for bank erosion around bridge-pier mounts, assimilating synthetic aperture radar (SAR) inundation extents under thick monsoon cloud cover, and handling simultaneous upstream gauge dropout.",
      sectionOutline: [
        "1. Introduction",
        "2. Methodology",
        "3.1 Experimental Validation Splits",
        "4. Results",
        "5. Limitations",
      ],
      fileName: null,
      hasUploadedFile: false,
      requiredForContact: true,
      estimatedReadMinutes: 9,
      displayOrder: 0,
      createdAt: isoOffsetDays(-45),
      updatedAt: isoOffsetDays(-12),
    },
    {
      facultyId: 3,
      facultyName: farhan.fullName,
      title:
        "Climate & Hydrological Intelligence Lab Sensor Calibration & Reproducibility Protocol",
      materialType: "LAB_GUIDE",
      publicationYear: 2025,
      venue: "Oxford-BUET Hydrological Systems Protocol",
      doi: "10.5281/zenodo.14892031",
      externalUrl: "https://doi.org/10.5281/zenodo.14892031",
      summary:
        "Core lab standards covering forward-chaining hydrological splits, ultrasonic and water-quality probe tank calibration, QA/QC biofouling anomaly flagging, and reproducible xarray workflows.",
      keyTakeaways:
        "- Always evaluate hydrological models with forward-chaining flood-year splits rather than random timestamps.\n- Every field sensor requires a 72-hour laboratory tank calibration and post-season drift verification.\n- Archive raw voltage, temperature, and biofouling QA/QC flags alongside calibrated stage series.",
      contentText:
        "1. Research Design & Baseline Standards\nEvery predictive hydrological model must establish mass-balance plausibility against physical routing baselines before introducing deep or ensemble learners.\n\n2. Sensor Calibration & QA/QC\nHardware-in-the-loop river gauges undergo a 72-hour laboratory tank stress test and co-location benchmark against reference pressure transducers prior to installation.\n\n3. Forward-Chaining Validation Splits\nRandom timestamp splits leak storm autocorrelation; all benchmarks enforce held-out monsoon years and report subgroup error during peak surge quartiles.\n\n4. Limitations & Supervision Expectations\nProspective collaborators should diagnose concrete failure modes such as rating-curve shift, debris outliers, or biofouling drift and propose a testable 4-week replication experiment.",
      sectionOutline: [
        "1. Research Design & Baseline Standards",
        "2. Sensor Calibration & QA/QC",
        "3. Forward-Chaining Validation Splits",
        "4. Limitations & Supervision Expectations",
      ],
      fileName: null,
      hasUploadedFile: false,
      requiredForContact: true,
      estimatedReadMinutes: 6,
      displayOrder: 1,
      createdAt: isoOffsetDays(-40),
      updatedAt: isoOffsetDays(-10),
    },
    {
      facultyId: 3,
      facultyName: farhan.fullName,
      title:
        "Drift-Resilient Community Water Quality Sensing with Bayesian Calibration Transfer",
      materialType: "PREPRINT",
      publicationYear: 2026,
      venue: "Environmental Science & Technology (Preprint)",
      doi: "10.1021/acs.est.26c48120",
      externalUrl: "https://doi.org/10.1021/acs.est.26c48120",
      summary:
        "Evaluates hierarchical Bayesian calibration transfer for low-cost turbidity and dissolved-oxygen sensors deployed across community-managed watersheds.",
      keyTakeaways:
        "- Biofouling introduces nonlinear baseline drift within 14 to 21 days in warm surface waters.\n- Sparse reference grab samples combined with hierarchical calibration keep error below 9% over 90-day deployments.\n- Open-source firmware enables anomaly alerts directly on solar microcontrollers.",
      contentText:
        "1. Motivation\nCommunity-led environmental monitoring closes freshwater quality data gaps, yet low-cost optical turbidity and dissolved-oxygen probes suffer severe calibration drift in warm rivers.\n\n2. Hierarchical Bayesian Transfer\nWe couple fleet-wide drift priors with bi-weekly low-cost reference grab samples to recalibrate distributed stations online.\n\n3. Field Validation\nDeployed across 28 community river stations over two hydrological seasons, the approach reduces post-deployment drift error by 62% compared to static factory calibration.\n\n4. Open Challenges\nFuture work integrates automated sensor wiper triggers and cross-basin transfer priors for sediment-heavy monsoon tributaries.",
      sectionOutline: [
        "1. Motivation",
        "2. Hierarchical Bayesian Transfer",
        "3. Field Validation",
        "4. Open Challenges",
      ],
      fileName: null,
      hasUploadedFile: false,
      requiredForContact: false,
      estimatedReadMinutes: 6,
      displayOrder: 2,
      createdAt: isoOffsetDays(-18),
      updatedAt: isoOffsetDays(-7),
    },
  ];

  for (const mat of farhanSeedMaterials) {
    if (mat.requiredForContact && farhanReqMaterials().length >= 2) continue;
    const exists = facultyMaterials.some(
      (m) => m.facultyId === 3 && m.title.toLowerCase() === mat.title.toLowerCase()
    );
    if (!exists) {
      facultyMaterials.push({ id: nextMaterialId++, ...mat });
    }
  }

  const lukasReqMaterials = () =>
    facultyMaterials.filter((m) => m.facultyId === 4 && m.requiredForContact);

  const lukasFallbackMaterials: Omit<StoredFacultyMaterial, "id">[] = [
    {
      facultyId: 4,
      facultyName: lukas.fullName,
      title:
        "Certifiably Safe Visual-Inertial Navigation Under Severe Illumination Shift",
      materialType: "PAPER",
      publicationYear: 2025,
      venue: "IEEE Transactions on Robotics",
      doi: "10.1109/TRO.2025.3418920",
      externalUrl: "https://doi.org/10.1109/TRO.2025.3418920",
      summary:
        "Couples event-camera visual-inertial odometry with control barrier functions to bound localization drift and guarantee collision-free trajectories across dark subterranean and snow-glare alpine environments.",
      keyTakeaways:
        "- Event-frame fusion cuts trajectory RMSE by 46% during sudden tunnel-exit glare transitions.\n- Control barrier certificates enforce real-time safety margins at 200 Hz on embedded ARM Cortex/Jetson compute.\n- Closed-loop hardware-in-the-loop benchmarks expose failure modes missed by static dataset replay.",
      contentText:
        "1. Introduction\nField robots operating in alpine tunnels and subterranean caverns face simultaneous GPS denial, specular snow glare, and airborne dust that degrade conventional visual-inertial odometry (VIO).\n\n2. Methodology\nWe fuse asynchronous event streams with IMU preintegration inside a factor-graph estimator and project covariance bounds directly into a quadratic-program Control Barrier Function (CBF) safety filter.\n\n3. Hardware-in-the-Loop Evaluation\nEvaluated across 18 km of ETH alpine tunnel and quarry traverses, the pipeline maintains sub-decimeter drift and zero barrier violations under 8-millisecond onboard latency budgets.\n\n4. Limitations\nRemaining challenges include event-rate saturation under flickering LED strobes, wheel-leg slip covariance misestimation on wet scree, and thermal throttling on sub-10W micro-aerial payloads.",
      sectionOutline: [
        "1. Introduction",
        "2. Methodology",
        "3. Hardware-in-the-Loop Evaluation",
        "4. Limitations",
      ],
      fileName: null,
      hasUploadedFile: false,
      requiredForContact: true,
      estimatedReadMinutes: 8,
      displayOrder: 0,
      createdAt: isoOffsetDays(-42),
      updatedAt: isoOffsetDays(-14),
    },
    {
      facultyId: 4,
      facultyName: lukas.fullName,
      title:
        "ETH Autonomous Systems Lab Hardware-in-the-Loop & Field Safety Protocol",
      materialType: "LAB_GUIDE",
      publicationYear: 2025,
      venue: "ETH Zürich ASL Onboarding Protocol",
      doi: "10.5281/zenodo.14908412",
      externalUrl: "https://doi.org/10.5281/zenodo.14908412",
      summary:
        "Onboarding protocol detailing ROS 2 real-time latency budgets, hardware-in-the-loop safety envelopes, covariance calibration benchmarks, and alpine field flight readiness.",
      keyTakeaways:
        "- Every onboard neural perception module must pass worst-case latency profiling under 8 ms on Jetson Orin Nano.\n- Control Barrier Function safety filters require calibrated state-estimation covariance bounds.\n- Prospective doctoral applicants should diagnose one real perception failure mode before requesting supervision.",
      contentText:
        "1. Onboard Compute & Latency Envelopes\nAll embedded perception pipelines deployed on ETH ASL aerial and legged platforms must operate within strict thermal and latency budgets verified in ROS 2 hardware-in-the-loop benches.\n\n2. Covariance Calibration & Safety Filters\nUncalibrated pose uncertainty causes Control Barrier Function filters to either become overly conservative or violate obstacle margins during sudden illumination shifts.\n\n3. Alpine Field Validation Protocol\nBefore mountain deployment, every candidate stack passes tunnel-exit glare transitions, dust clutter injection, and zero-velocity hover starvation stress tests.\n\n4. Supervision & Outreach Standards\nProspective scholars should identify a specific assumption in our event-VIO or 3D scene-graph papers and outline a reproducible C++/ROS 2 ablation.",
      sectionOutline: [
        "1. Onboard Compute & Latency Envelopes",
        "2. Covariance Calibration & Safety Filters",
        "3. Alpine Field Validation Protocol",
        "4. Supervision & Outreach Standards",
      ],
      fileName: null,
      hasUploadedFile: false,
      requiredForContact: true,
      estimatedReadMinutes: 6,
      displayOrder: 1,
      createdAt: isoOffsetDays(-38),
      updatedAt: isoOffsetDays(-11),
    },
  ];

  for (const mat of lukasFallbackMaterials) {
    if (lukasReqMaterials().length >= 2) break;
    const exists = facultyMaterials.some(
      (m) => m.facultyId === 4 && m.title.toLowerCase() === mat.title.toLowerCase()
    );
    if (!exists) {
      facultyMaterials.push({
        id: nextMaterialId++,
        ...mat,
        displayOrder: lukasReqMaterials().length,
      });
    }
  }

  // 8. Verified Material Reads (Showcase Priority Inbox + Cross-Faculty Privacy)
  const materialReads: Record<string, MaterialReadRecord> = {};

  for (const mat of farhanReqMaterials()) {
    materialReads[readKey(1, mat.id)] = {
      userId: 1,
      materialId: mat.id,
      readAt: isoOffsetMinutes(-95),
      reflectionNote: `In reviewing ${mat.title}, the hybrid Muskingum-Cunge physical routing backbone paired with CRPS-calibrated quantile gradient boosting directly addresses rating-curve extrapolation failure under extreme monsoon surges. Rolling flood-year forward splits prevent temporal leakage, and I would love to investigate bank-erosion offset correction and SAR inundation assimilation during gauge dropout.`,
      comprehensionScore: 91,
      reviewVerified: true,
      matchedSections: [...mat.sectionOutline],
      judgeFeedback:
        "Verified review (91/100): thorough engagement with physical routing, rolling flood-year validation splits, CRPS calibration, and field sensor limitations.",
    };

    materialReads[readKey(2, mat.id)] = {
      userId: 2,
      materialId: mat.id,
      readAt: isoOffsetMinutes(-75),
      reflectionNote: `Reviewed ${mat.title} focusing on solar LoRaWAN stage telemetry, 72-hour tank calibration against reference transducers, and forward-chaining seasonal holdout evaluation to bound biofouling and debris drift.`,
      comprehensionScore: 82,
      reviewVerified: true,
      matchedSections: [...mat.sectionOutline],
      judgeFeedback:
        "Verified review (82/100): solid coverage of telemetry calibration and forward-chaining validation splits.",
    };
  }

  for (const mat of lukasReqMaterials()) {
    materialReads[readKey(1, mat.id)] = {
      userId: 1,
      materialId: mat.id,
      readAt: isoOffsetMinutes(-60),
      reflectionNote: `Reviewed ${mat.title} examining asynchronous event-camera visual-inertial odometry, embedded sub-10W latency constraints, and cross-viewpoint uncertainty calibration during severe Alpine illumination shifts and hover starvation regimes.`,
      comprehensionScore: 84,
      reviewVerified: true,
      matchedSections: [...mat.sectionOutline],
      judgeFeedback:
        "Verified review (84/100): clear understanding of event-VIO fusion, bandwidth/latency constraints, and failure modes.",
    };
  }

  // 9. Completed AI Viva Interview Session (Nusrat -> Prof. Farhan ONLY, never Lukas!)
  const interviews: InterviewSessionDto[] = [
    {
      id: 1,
      candidateId: 1,
      candidateName: nusrat.fullName,
      facultyId: 3,
      facultyName: farhan.fullName,
      facultyDepartment: facultyProfiles[3].department ?? null,
      status: "COMPLETED",
      provider: "gemini-2.5-flash",
      topicFocus:
        "Physics-Guided River-Stage Forecasting & Gauge Dropout Resilience",
      overallScore: 89,
      literatureScore: 91,
      technicalScore: 88,
      alignmentScore: 88,
      feedbackSummary:
        "Excellent 3-turn technical viva (89/100): Nusrat accurately diagnosed Muskingum-Cunge rating-curve shift under monsoon scour, proposed a rolling flood-year CRPS ablation with PyTorch/xarray, and connected Sentinel-1 SAR inundation priors directly to LoRaWAN gauge dropout.",
      readinessBrief:
        "Dear Prof. Dr. Farhan Rahman, having completed verified reviews of your river-stage forecasting paper and calibration protocol alongside your AI Viva (89/100), I would welcome discussing a 4-week replication and SAR gauge-dropout ablation for your Fall 2027 intake.",
      createdAt: isoOffsetMinutes(-48),
      completedAt: isoOffsetMinutes(-35),
      turns: [
        {
          id: 1,
          turnIndex: 0,
          speaker: "FACULTY_AI",
          message:
            "Welcome, Nusrat. Looking at our Water Resources Research paper on physics-guided river-stage forecasting, which physical assumption in Muskingum-Cunge routing breaks down first during extreme monsoon scour, and how would you test it?",
          createdAt: isoOffsetMinutes(-47),
        },
        {
          id: 2,
          turnIndex: 1,
          speaker: "CANDIDATE",
          message:
            "During peak monsoon inflow, alluvial bed scouring shifts the stage-discharge rating curve non-stationarily, biasing fixed celerity parameters. I would test this using rolling flood-year forward splits, comparing standalone Muskingum-Cunge against CRPS-calibrated quantile gradient boosting residuals during top-decile discharge surges.",
          createdAt: isoOffsetMinutes(-45),
        },
        {
          id: 3,
          turnIndex: 2,
          speaker: "FACULTY_AI",
          message:
            "Strong point on non-stationary rating curves and rolling flood-year splits. If two upstream LoRaWAN ultrasonic gauges suffer simultaneous packet dropout or debris spikes, what ablation and failure metric would you report?",
          createdAt: isoOffsetMinutes(-43),
        },
        {
          id: 4,
          turnIndex: 3,
          speaker: "CANDIDATE",
          message:
            "Beyond burst-median filtering on the node, I would run a structured sensor-dropout ablation masking 1 to 3 upstream gauges and measure 48-hour MAE, 90th-percentile peak-stage error, and danger-level lead-time degradation while assimilating Sentinel-1 SAR water-mask priors.",
          createdAt: isoOffsetMinutes(-40),
        },
        {
          id: 5,
          turnIndex: 4,
          speaker: "FACULTY_AI",
          message:
            "Bringing that into our Oxford-BUET Climate Intelligence Lab workflow: what concrete 4-week milestone in Python, PyTorch, and xarray would you execute first?",
          createdAt: isoOffsetMinutes(-38),
        },
        {
          id: 6,
          turnIndex: 5,
          speaker: "CANDIDATE",
          message:
            "In weeks 1 to 2 I would reproduce your 13.4 cm 48-hour MAE benchmark in an immutable xarray/PyTorch pipeline with tank-calibration QA/QC flags; in weeks 3 to 4 I would evaluate the upstream gauge-dropout + SAR prior ablation and document false-alarm trade-offs.",
          createdAt: isoOffsetMinutes(-35),
        },
      ],
    },
  ];

  // 10. Conversations (Priority #1 Nusrat->Farhan, Regular #2 Arif->Farhan, Regular Nusrat->Lukas, plus cross-role threads)
  const conversations: StoredConversation[] = [
    {
      id: 1,
      subject:
        "MSc/PhD Inquiry: Quantile Flood Routing & SAR Assimilation under Gauge Dropout",
      initiatorId: 1,
      recipientId: 3,
      interviewSessionId: 1,
      unreadByUser: { 1: 0, 3: 1 },
      createdAt: isoOffsetMinutes(-25),
      lastMessageAt: isoOffsetMinutes(-25),
      lastPreview:
        "Dear Prof. Dr. Farhan Rahman, after completing verified reviews of your Water Resources Research paper (doi:10.1029/2025WR038412) and calibration protocol plus the AI Viva screening (89/100)...",
      messages: [
        {
          id: 101,
          sender: toCommunitySummary(nusrat),
          body: "Dear Prof. Dr. Farhan Rahman, after completing verified reviews of your Water Resources Research paper (doi:10.1029/2025WR038412) and calibration protocol plus the AI Viva screening (89/100), I would like to propose a 4-week ablation testing Sentinel-1 SAR inundation priors when upstream LoRaWAN ultrasonic nodes experience bridge-pier scour or packet dropout in PyTorch/xarray.",
          sentAt: isoOffsetMinutes(-25),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 2,
      subject:
        "Prospective Doctoral Collaboration on Deltaic Sensor Calibration",
      initiatorId: 2,
      recipientId: 3,
      interviewSessionId: null,
      unreadByUser: { 2: 0, 3: 1 },
      createdAt: isoOffsetMinutes(-5),
      lastMessageAt: isoOffsetMinutes(-5),
      lastPreview:
        "Dear Prof. Rahman, I completed the prerequisite DOI paper reviews on your Faculty Hub and am interested in discussing Bayesian sensor drift transfer...",
      messages: [
        {
          id: 102,
          sender: toCommunitySummary(arif),
          body: "Dear Prof. Rahman, I completed the prerequisite DOI paper reviews on your Faculty Hub and am interested in discussing Bayesian sensor drift transfer across river-quality stations during the upcoming intake.",
          sentAt: isoOffsetMinutes(-5),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 3,
      subject: "Question on Uncertainty Calibration in Event-Camera VIO",
      initiatorId: 1,
      recipientId: 4,
      interviewSessionId: null,
      unreadByUser: { 1: 0, 4: 1 },
      createdAt: isoOffsetMinutes(-12),
      lastMessageAt: isoOffsetMinutes(-12),
      lastPreview:
        "Dear Prof. Meier, I read your required event-camera VIO works and wanted to ask whether your group explores conformal covariance calibration...",
      messages: [
        {
          id: 103,
          sender: toCommunitySummary(nusrat),
          body: "Dear Prof. Meier, I read your required event-camera visual-inertial navigation works on your Faculty Hub and wanted to ask whether your group explores conformal covariance calibration for alpine illumination transitions before I attempt your lab's AI Viva screening.",
          sentAt: isoOffsetMinutes(-12),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 4,
      subject:
        "Milestone Tranche 2 Review: Jamuna Basin Flood Telemetry Field Deployment",
      initiatorId: 7,
      recipientId: 3,
      interviewSessionId: null,
      unreadByUser: { 7: 1, 3: 0 },
      createdAt: isoOffsetDays(-3),
      lastMessageAt: isoOffsetDays(-1),
      lastPreview:
        "Thank you Dr. Mahmud! All 18 IP67 ultrasonic housings passed the 72-hour submersion check and our Zenodo station metadata draft is ready for Tranche 2 verification.",
      messages: [
        {
          id: 104,
          sender: toCommunitySummary(tariq),
          body: "Prof. Rahman, our Frontier Science Catalyst Foundation review panel appreciated the 0.84 cm tank RMSE benchmark in your Phase 1 lab update. Once you confirm the Sirajganj bridge-pier mounting schedule, we are ready to release Tranche 2.",
          sentAt: isoOffsetDays(-3),
          readByRecipient: true,
        },
        {
          id: 105,
          sender: toCommunitySummary(farhan),
          body: "Thank you Dr. Mahmud! All 18 IP67 ultrasonic housings passed the 72-hour submersion check and our Zenodo station metadata draft is ready for Tranche 2 verification. We begin Sirajganj pier mounting on the 14th.",
          sentAt: isoOffsetDays(-1),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 5,
      subject:
        "BUET MSc CSE Fellowship Nomination & Thesis Proposal Timeline",
      initiatorId: 1,
      recipientId: 5,
      interviewSessionId: null,
      unreadByUser: { 1: 0, 5: 1 },
      createdAt: isoOffsetDays(-4),
      lastMessageAt: isoOffsetMinutes(-110),
      lastPreview:
        "Hello Tanvir, I uploaded my updated MSc transcript and BUET Merit Fellowship statement. Could you confirm whether faculty co-supervision letters are due before the 20th?",
      messages: [
        {
          id: 106,
          sender: toCommunitySummary(nusrat),
          body: "Hello Tanvir, I uploaded my updated MSc transcript and BUET Merit Fellowship statement. Could you confirm whether faculty co-supervision letters for joint Oxford-BUET projects are due before the 20th?",
          sentAt: isoOffsetMinutes(-110),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 6,
      subject:
        "TUM MSc/PhD Environmental Informatics Aptitude Track & DAAD Nomination",
      initiatorId: 2,
      recipientId: 6,
      interviewSessionId: null,
      unreadByUser: { 2: 0, 6: 1 },
      createdAt: isoOffsetDays(-2),
      lastMessageAt: isoOffsetMinutes(-85),
      lastPreview:
        "Dear Dr. Moreau, thank you for reviewing my University of Dhaka module descriptions. I attached the certified ECTS equivalency sheet for our Bayesian Statistics sequence.",
      messages: [
        {
          id: 107,
          sender: toCommunitySummary(claire),
          body: "Dear Arif, thank you for applying to TUM. To complete your aptitude assessment, please confirm the syllabus hours for your graduate statistical inference and spatial modeling modules.",
          sentAt: isoOffsetDays(-2),
          readByRecipient: true,
        },
        {
          id: 108,
          sender: toCommunitySummary(arif),
          body: "Dear Dr. Moreau, thank you for reviewing my University of Dhaka module descriptions. I attached the certified ECTS equivalency sheet for our Bayesian Statistics and Environmental Informatics sequence.",
          sentAt: isoOffsetMinutes(-85),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 7,
      subject:
        "Helvetia Research Trust Tranche 2: Alpine Event-Camera Flight Dataset",
      initiatorId: 8,
      recipientId: 4,
      interviewSessionId: null,
      unreadByUser: { 8: 0, 4: 1 },
      createdAt: isoOffsetDays(-5),
      lastMessageAt: isoOffsetDays(-1),
      lastPreview:
        "Prof. Meier, Helvetia Research Trust approved your M1 hardware calibration report. Could you share the planned Flüela Pass winter flight window for our quarterly board brief?",
      messages: [
        {
          id: 109,
          sender: toCommunitySummary(elena),
          body: "Prof. Meier, Helvetia Research Trust approved your M1 hardware calibration report. Could you share the planned Flüela Pass winter flight window for our quarterly board brief?",
          sentAt: isoOffsetDays(-1),
          readByRecipient: false,
        },
      ],
    },
    {
      id: 8,
      subject:
        "Open-Science Disclosure Calibration for NDA-Protected Biomedical Grants",
      initiatorId: 7,
      recipientId: 9,
      interviewSessionId: null,
      unreadByUser: { 7: 0, 9: 1 },
      createdAt: isoOffsetDays(-2),
      lastMessageAt: isoOffsetDays(-2),
      lastPreview:
        "Dr. Uddin, our foundation loves the 1-click NDA Technical Dossier workflow. Can we co-author a short transparency note for grantmakers comparing Verified vs Open Science tiers?",
      messages: [
        {
          id: 110,
          sender: toCommunitySummary(tariq),
          body: "Dr. Uddin, our foundation loves the 1-click NDA Technical Dossier workflow. Can we co-author a short transparency note for grantmakers comparing Verified vs Open Science disclosure tiers?",
          sentAt: isoOffsetDays(-2),
          readByRecipient: false,
        },
      ],
    },
  ];

  // 11. Research Join Requests
  const otherAtlasProject =
    researchProjects.find(
      (p) => p.createdBy?.id !== 3 && p.createdBy?.id !== 4 && p.status === "OPEN"
    ) ?? farhanPrimaryProject;

  const researchRequests: ResearchRequestDto[] = [
    {
      id: 1,
      status: "PENDING",
      skills:
        "Python, PyTorch, Hydrological ML, LoRaWAN Telemetry, Calibration, xarray",
      message:
        "Completed verified DOI reviews (91/100) and AI Viva (89/100); proposing a 4-week replication and Sentinel-1 SAR gauge-dropout ablation.",
      interviewSessionId: 1,
      project: {
        id: farhanPrimaryProject.id,
        title: farhanPrimaryProject.title,
      },
      requester: {
        id: nusrat.id,
        fullName: nusrat.fullName,
        email: nusrat.email,
      },
      createdAt: isoOffsetMinutes(-30),
    },
    {
      id: 2,
      status: "PENDING",
      skills: "Python, R, Bayesian Calibration, Spatiotemporal Statistics",
      message:
        "Completed required paper reviews (82/100); interested in contributing Bayesian drift calibration notebooks for multi-site telemetry.",
      interviewSessionId: null,
      project: {
        id: farhanPrimaryProject.id,
        title: farhanPrimaryProject.title,
      },
      requester: {
        id: arif.id,
        fullName: arif.fullName,
        email: arif.email,
      },
      createdAt: isoOffsetMinutes(-10),
    },
    {
      id: 3,
      status: "PENDING",
      skills: "Python, PyTorch, Conformal Calibration, C++ Basics, Sensor Fusion",
      message:
        "Completed verified DOI reviews (84/100) on event-camera visual-inertial navigation; eager to explore conformal uncertainty bounds for illumination shift before scheduling the AI Viva.",
      interviewSessionId: null,
      project: {
        id: lukasPrimaryProject.id,
        title: lukasPrimaryProject.title,
      },
      requester: {
        id: nusrat.id,
        fullName: nusrat.fullName,
        email: nusrat.email,
      },
      createdAt: isoOffsetMinutes(-15),
    },
    {
      id: 4,
      status: "APPROVED",
      skills: "R, Python, Spatial Downscaling, Clinical Calibration, Biostatistics",
      message:
        "Sharing our University of Dhaka environmental exposure calibration pipelines for collaborative validation across partner sites.",
      interviewSessionId: null,
      project: {
        id: otherAtlasProject.id,
        title: otherAtlasProject.title,
      },
      requester: {
        id: arif.id,
        fullName: arif.fullName,
        email: arif.email,
      },
      createdAt: isoOffsetDays(-9),
    },
  ];

  // 12. Funding Campaigns, Pledges, NDA Unlocks, and Lab Updates
  const fundingCampaigns: StoredFundingCampaign[] = atlas.fundingCampaigns.map((c) => {
    if (!c.researcher) return { ...c };
    const mappedId = remapUserId(c.researcher.id);
    const owner = userById.get(mappedId);
    return {
      ...c,
      researcher: owner
        ? toFundingSummary(owner)
        : { ...c.researcher, id: mappedId },
    };
  });

  // Ensure Prof. Farhan Rahman (ID 3) owns his flagship Jamuna campaign
  const hasFarhanCampaign = fundingCampaigns.some((c) => c.researcher?.id === 3);
  if (!hasFarhanCampaign) {
    fundingCampaigns.unshift({
      id: nextId(fundingCampaigns),
      title: "Jamuna Basin Open Flood-Warning Sensor Array",
      tagline:
        "Solar-powered ultrasonic river-level nodes streaming open 72-hour ensemble flood forecasts to Sirajganj and Kurigram.",
      field: "Earth Sciences",
      institution: "University of Oxford / BUET",
      lab: "Climate & Hydrological Intelligence Lab",
      researcher: toFundingSummary(farhan),
      linkedProjectId: farhanPrimaryProject.id,
      linkedProjectTitle: farhanPrimaryProject.title,
      goalAmountUsd: 18000,
      raisedAmountUsd: 12850,
      backersCount: 4,
      status: "ACTIVE",
      deadline: dateOffsetDays(42),
      imageUrl:
        "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=1200&q=80",
      publicSummary:
        "Riverine floods displace over 1.2 million residents in northern Bangladesh every monsoon. We are deploying 18 low-cost LoRaWAN ultrasonic stage gauges along the Jamuna tributaries and pairing them with an open probabilistic hydrological model calibrated on 12 years of rainfall and satellite discharge records. Every reading, model checkpoint, and verification score publishes in real time under CC-BY-4.0.",
      budgetItems: [
        {
          category: "Field Hardware & Enclosures",
          amountUsd: 7200,
          rationale:
            "18 solar LoRaWAN ultrasonic river-level gauges, IP67 housings, and mounting poles at $400/node.",
        },
        {
          category: "Telemetry & Cloud Storage",
          amountUsd: 2400,
          rationale:
            "24-month cellular backhaul gateways and archival object storage for raw 5-minute time series.",
        },
        {
          category: "Field Calibration & Travel",
          amountUsd: 4600,
          rationale:
            "Boat survey calibration trips across Sirajganj, Kurigram, and Sylhet plus local technician stipends.",
        },
        {
          category: "Student Research Fellowships",
          amountUsd: 3800,
          rationale:
            "Two graduate research assistants maintaining the validation pipeline and open forecast API.",
        },
      ],
      milestones: [
        {
          phase: "Phase 1",
          title: "Bench Calibration & Waterproofing",
          targetAmountUsd: 5000,
          deliverable:
            "Calibrated sensor firmware + lab accuracy report within +/- 1.2 cm.",
          completed: true,
        },
        {
          phase: "Phase 2",
          title: "Monsoon Corridor Deployment (18 Nodes)",
          targetAmountUsd: 12000,
          deliverable:
            "Live telemetry feed + station metadata published on Zenodo.",
          completed: false,
        },
        {
          phase: "Phase 3",
          title: "72-Hour Ensemble Forecast Verification",
          targetAmountUsd: 18000,
          deliverable:
            "Peer-reviewed benchmark + SMS alert integration with district agencies.",
          completed: false,
        },
      ],
      methodologyDisclosure:
        "Each gauge samples water surface distance at 1 Hz over a 30-second burst every 10 minutes, applying median outlier rejection against floating debris. Forecasts combine a physics-guided Muskingum-Cunge routing backbone with quantile gradient-boosted trees trained on ERA5 precipitation, GPM IMERG rainfall, and upstream station lags using rolling monsoon-year cross-validation.",
      ethicsAndRisksDisclosure:
        "No human-subjects personal data is collected. Primary operational risks include riverbank erosion washing out mounts and false-alarm fatigue. All stations mount on concrete bridge piers with local Union Parishad authorization and co-validation against national flood thresholds.",
      preliminaryFindings:
        "A 4-node pilot in Sirajganj during the pre-monsoon achieved 98.4% uptime over 90 days and reduced 48-hour water-level MAE from 29 cm to 13.4 cm compared with gauge-only persistence baselines, adding 14 hours of warning lead time.",
      dataRepoUrl: "https://github.com/insightnest-labs/jamuna-open-flood-ml",
      ndaRequiredForDeepDetails: false,
      createdAt: isoOffsetDays(-35),
      updatedAt: isoOffsetDays(-2),
    });
  }

  const usedTariqCampaigns = new Set<number>();
  const cJamuna = findCampaignByKeyword(
    fundingCampaigns,
    ["jamuna", "khulna", "salinity"],
    usedTariqCampaigns,
    0
  );
  if (cJamuna) usedTariqCampaigns.add(cJamuna.id);

  const cDengue = findCampaignByKeyword(
    fundingCampaigns,
    ["crispr", "dengue", "ceramic", "nanofiltration"],
    usedTariqCampaigns,
    1
  );
  if (cDengue) usedTariqCampaigns.add(cDengue.id);

  const cBangla = findCampaignByKeyword(
    fundingCampaigns,
    ["bangla", "speech", "citation", "parity"],
    usedTariqCampaigns,
    2
  );
  if (cBangla) usedTariqCampaigns.add(cBangla.id);

  const cOxfordFlood = findCampaignByKeyword(
    fundingCampaigns,
    ["compound flood", "monsoon", "oxford"],
    usedTariqCampaigns,
    3
  );
  if (cOxfordFlood) usedTariqCampaigns.add(cOxfordFlood.id);

  const cTbTriage = findCampaignByKeyword(
    fundingCampaigns,
    ["chest x-ray", "conformal", "maternal", "cardiac"],
    usedTariqCampaigns,
    4
  );
  if (cTbTriage) usedTariqCampaigns.add(cTbTriage.id);

  const usedElenaCampaigns = new Set<number>();
  const cEthAlpine = findCampaignByKeyword(
    fundingCampaigns,
    ["alpine", "neuromorphic", "event-camera"],
    usedElenaCampaigns,
    0
  );
  if (cEthAlpine) usedElenaCampaigns.add(cEthAlpine.id);

  const cImperialMri = findCampaignByKeyword(
    fundingCampaigns,
    ["cardiac mri", "federated", "imperial"],
    usedElenaCampaigns,
    1
  );
  if (cImperialMri) usedElenaCampaigns.add(cImperialMri.id);

  const cDelftQuantum = findCampaignByKeyword(
    fundingCampaigns,
    ["quantum", "cryogenic", "delft"],
    usedElenaCampaigns,
    2
  );
  if (cDelftQuantum) usedElenaCampaigns.add(cDelftQuantum.id);

  const cKarolinska = findCampaignByKeyword(
    fundingCampaigns,
    ["immunohistochemistry", "karolinska", "oncology", "mrna"],
    usedElenaCampaigns,
    3
  );
  if (cKarolinska) usedElenaCampaigns.add(cKarolinska.id);

  const cKuLeuven = findCampaignByKeyword(
    fundingCampaigns,
    ["post-quantum", "side-channel", "kuleuven", "risc-v"],
    usedElenaCampaigns,
    4
  );
  if (cKuLeuven) usedElenaCampaigns.add(cKuLeuven.id);

  const fundingPledges: StoredFundingPledge[] = [];
  let nextPledgeId = 1;
  const pushPledge = (
    campaign: StoredFundingCampaign | undefined,
    funder: StoredUser,
    grantRef: string,
    amountUsd: number,
    fundingType: StoredFundingPledge["fundingType"],
    milestoneLabel: string,
    note: string,
    daysAgo: number
  ) => {
    if (!campaign) return;
    fundingPledges.push({
      id: nextPledgeId++,
      grantRef,
      campaignId: campaign.id,
      funderId: funder.id,
      funderName: funder.fullName,
      anonymous: false,
      amountUsd,
      fundingType,
      milestoneLabel,
      note,
      createdAt: isoOffsetDays(-daysAgo),
    });
    campaign.raisedAmountUsd = Math.max(campaign.raisedAmountUsd, amountUsd);
    campaign.backersCount = Math.max(campaign.backersCount, 3);
  };

  pushPledge(
    cJamuna,
    tariq,
    "IN-GR-2026-0101",
    6500,
    "MILESTONE_TRANCHE",
    "Phase 1: Bench Calibration & Waterproofing",
    "Backing open LoRaWAN ultrasonic river telemetry and CC-BY-4.0 ensemble flood forecasting.",
    19
  );
  pushPledge(
    cDengue,
    tariq,
    "IN-GR-2026-0102",
    8500,
    "MILESTONE_TRANCHE",
    "Phase 1: Lyophilized Assay Bench Verification",
    "Reviewed the 1-click NDA Technical Dossier; lyophilization stability curves and ethics clearance are thorough.",
    15
  );
  pushPledge(
    cBangla,
    tariq,
    "IN-GR-2026-0103",
    4200,
    "LAB_SPONSORSHIP",
    "Phase 1: Consented Dialect Recording & Fair Stipends",
    "Supporting fair-wage transcription and open benchmark governance for South Asian speech AI.",
    12
  );
  pushPledge(
    cOxfordFlood,
    tariq,
    "IN-GR-2026-0104",
    7500,
    "MILESTONE_TRANCHE",
    "M1: Sub-Basin Sentinel-1 InSAR Harmonization",
    "Co-funding cross-delta hydrological validation spanning the Ganges-Brahmaputra and Mekong corridors.",
    8
  );
  pushPledge(
    cTbTriage,
    tariq,
    "IN-GR-2026-0105",
    3800,
    "MICRO_GRANT",
    "Phase 1: Multi-Site Conformal Calibration",
    "Encouraged by the provable abstention guarantees on offline district clinic tablets.",
    5
  );

  pushPledge(
    cEthAlpine,
    elena,
    "IN-GR-2026-0201",
    12000,
    "MILESTONE_TRANCHE",
    "M1: Hardware Calibration Rig & RTK Ground Truth",
    "Helvetia Research Trust supports open-source Alpine rescue perception benchmarks under CC-BY-4.0.",
    22
  );
  pushPledge(
    cImperialMri,
    elena,
    "IN-GR-2026-0202",
    15000,
    "LAB_SPONSORSHIP",
    "M1: Hospital Edge-Node Deployment & DPIA Clearance",
    "Unlocked the GDPR DPIA compliance dossier; strong multi-scanner cardiovascular equity audit methodology.",
    16
  );
  pushPledge(
    cDelftQuantum,
    elena,
    "IN-GR-2026-0203",
    18500,
    "MILESTONE_TRANCHE",
    "M1: Cryogenic FPGA Carrier & Multiplex Assembly",
    "Reviewed pre-silicon timing reports under NDA; excited to see open RTL surface-code decoding at <400 ns.",
    11
  );
  pushPledge(
    cKarolinska,
    elena,
    "IN-GR-2026-0204",
    14000,
    "MILESTONE_TRANCHE",
    "M1: 6-Marker Antibody Multiplex Titration",
    "Translating $3,500 spatial assays into a sub-$180 public-hospital pathology test aligns with our European clinical mandate.",
    7
  );
  pushPledge(
    cKuLeuven,
    elena,
    "IN-GR-2026-0205",
    9500,
    "MICRO_GRANT",
    "M1: Formal Glitch-Probing Verification",
    "Backing open post-quantum side-channel evaluation corpora for implantable medical silicon.",
    4
  );

  // NDA Unlocks (5 total across genuine NDA-required campaigns)
  const ndaCampaigns = fundingCampaigns.filter((c) => c.ndaRequiredForDeepDetails);
  const fundingNdaUnlocks: FundingNdaUnlock[] = [];
  const addNdaUnlock = (
    userId: number,
    campaign: StoredFundingCampaign | undefined,
    daysAgo: number
  ) => {
    if (!campaign || !campaign.ndaRequiredForDeepDetails) return;
    const dup = fundingNdaUnlocks.some(
      (u) => u.userId === userId && u.campaignId === campaign.id
    );
    if (!dup) {
      fundingNdaUnlocks.push({
        userId,
        campaignId: campaign.id,
        acceptedAt: isoOffsetDays(-daysAgo),
      });
    }
  };

  addNdaUnlock(7, cDengue?.ndaRequiredForDeepDetails ? cDengue : ndaCampaigns[0], 16);
  addNdaUnlock(
    7,
    ndaCampaigns.find((c) => c.id !== fundingNdaUnlocks[0]?.campaignId) ?? ndaCampaigns[1],
    9
  );
  addNdaUnlock(8, cImperialMri?.ndaRequiredForDeepDetails ? cImperialMri : ndaCampaigns[0], 17);
  addNdaUnlock(8, cDelftQuantum?.ndaRequiredForDeepDetails ? cDelftQuantum : ndaCampaigns[1], 12);
  addNdaUnlock(8, cKarolinska?.ndaRequiredForDeepDetails ? cKarolinska : ndaCampaigns[2], 8);

  // Lab Progress Updates (11 detailed reports across backed & shortlisted campaigns)
  const fundingLabUpdates: FundingLabUpdateDto[] = [];
  let nextUpdateId = 1;
  const pushLabUpdate = (
    campaign: StoredFundingCampaign | undefined,
    title: string,
    whatWeDid: string,
    findings: string,
    spendSummary: string,
    nextMilestone: string,
    daysAgo: number
  ) => {
    if (!campaign) return;
    fundingLabUpdates.push({
      id: nextUpdateId++,
      campaignId: campaign.id,
      author: campaign.researcher ?? toFundingSummary(farhan),
      title,
      whatWeDid,
      findings,
      spendSummary,
      nextMilestone,
      createdAt: isoOffsetDays(-daysAgo),
    });
  };

  pushLabUpdate(
    cJamuna,
    "Bench waterproofing & 72-hour tank stress test passed",
    "Completed thermal cycling and 72-hour submersion testing on all 18 LoRaWAN ultrasonic enclosures. Tuned deep-sleep draw to 18 microamps, extending battery autonomy to 11 overcast monsoon days.",
    "Sensor RMSE against laser reference measured 0.84 cm across a 6-meter dynamic range, beating our 1.2 cm target.",
    "$4,820 spent of $5,000 Phase 1 allocation (IP67 enclosures $3,640, ultrasonic transducers $1,180).",
    "Phase 2 field installation along 6 Sirajganj bridge piers starting next month.",
    3
  );
  pushLabUpdate(
    cJamuna,
    "Burst-median debris rejection firmware v1.4 released",
    "Published open-source C++ node firmware implementing 30-second 1 Hz burst sampling with interquartile variance flagging for floating water hyacinth.",
    "Reduced debris-induced false stage spikes by 94.2% on historical Sirajganj monsoon traces.",
    "$1,140 spent on gateway SIM provisioning and solar charge controller bench spares.",
    "Publishing station coordinate metadata and rating-curve bounds to Zenodo.",
    10
  );
  pushLabUpdate(
    cEthAlpine,
    "M1 RTK-GNSS & Prophesee Gen4 synchronization rig calibrated",
    "Bench-verified hardware trigger synchronization between the 640x480 event camera, 1 kHz MEMS IMU, and RTK-GNSS ground-truth beacon on both 920 g rescue quadrotors.",
    "Cross-sensor timestamp jitter held below 42 microseconds with 7.6 W steady-state avionics draw.",
    "$14,900 spent of $16,000 M1 budget (optical rigs, RTK antennas, Lattice FPGA carrier integration).",
    "M2 40-flight Flüela Pass winter and twilight autonomous benchmark campaign.",
    2
  );
  pushLabUpdate(
    cDengue,
    "90-day tropical shelf-stability assay completed at 30 C",
    "Tested lyophilized RPA + Cas13a lateral-flow strips stored in foil desiccant pouches at 30 C and 75% RH across all four dengue serotypes.",
    "Retained 95.8% analytical sensitivity at 50 copies/uL with zero cross-reactivity across DENV-1 through DENV-4.",
    "$7,850 disbursed for RT-PCR reference controls and clinical batch lyophilization.",
    "Initiating 240-patient prospective upazila clinic validation study under IRB #DU-FBS-2026-44.",
    4
  );
  pushLabUpdate(
    cBangla,
    "First 180 hours of Sylheti & Chittagonian audio double-transcribed",
    "Completed two-pass orthographic and phonetic transcription across 240 rural speakers with speaker-disjoint dev/test splits and automated PII scrubbing.",
    "LoRA-adapted Whisper-medium cut unseen agricultural helpline WER from 58.4% to 21.7%.",
    "$4,120 disbursed directly in transparent per-batch stipends to 14 student linguists.",
    "Scaling recording drives to Noakhali and Rangpuri telehealth prompt scripts.",
    6
  );
  pushLabUpdate(
    cOxfordFlood,
    "480 ungauged delta sub-basins harmonized with Sentinel-1 InSAR",
    "Aligned FABDEM elevation tiles with 2020-2026 Sentinel-1 subsidence rasters across the Bengal, Mekong, and Niger delta corridors.",
    "Sub-basin inundation skill improved by 0.19 Brier Skill Score on 2024 extreme monsoon hindcasts.",
    "$18,600 spent on cloud GPU ensemble training and partner hydrologist validation workshops.",
    "Deploying low-bandwidth REST and Bangla/Vietnamese SMS forecast pilot endpoints.",
    5
  );
  pushLabUpdate(
    cImperialMri,
    "Four new public hospitals cleared GDPR DPIA & edge container audit",
    "Completed cryptographic secure-aggregation penetration audit and deployed containerized FedCardia nodes at four 1.5T hospital imaging centers.",
    "Zero raw DICOM pixels exited hospital firewalls; subgroup ejection-fraction MAE gap narrowed from 4.8% to 1.9%.",
    "$31,400 allocated across hospital edge GPUs and external cryptographic audit signoff.",
    "Starting 12-week multi-center federated training with PrivAudit calibration monitoring.",
    4
  );
  pushLabUpdate(
    cDelftQuantum,
    "Cryogenic FPGA carrier passed 4K thermal cycling & 380 ns decode test",
    "Validated INT4 quantized neural surface-code decoder on distance-7 rotated surface-code syndrome streams interfaced to the Si-28 readout chain.",
    "Measured 380 ns end-to-end decoding latency with 18% lower logical error rate than minimum-weight perfect matching.",
    "$42,100 spent on cryogenic coaxial harnesses and FPGA mezzanine fabrication.",
    "Preparing Apache-2.0 QDecode-HLS RTL release and correlated ZZ noise dataset.",
    7
  );
  pushLabUpdate(
    cKarolinska,
    "6-marker IHC antibody panel finalized on 120 archival biopsies",
    "Completed multiplex staining titration reproducing the spatial transcriptomic FAP-SPP1 immune-exclusion signature at $165 reagent cost per slide.",
    "Blinded two-pathologist concordance reached 0.91 Cohen kappa against spatial RNA ground truth.",
    "$39,800 spent on antibody panels and automated slide scanner validation.",
    "Launching blinded multi-hospital Nordic cohort validation and QuPath plugin release.",
    6
  );
  pushLabUpdate(
    cTbTriage,
    "Offline ARM tablet inference benchmarked at 94 ms per radiograph",
    "Packaged INT8 quantized ConvNeXt-Tiny with Mondrian conformal prediction onto $95 Android clinic tablets with offline DICOM header stripping.",
    "Sustained 94.8% TB sensitivity at 12% selective abstention across 4,200 external hospital X-rays.",
    "$6,900 spent on clinic validation tablets and radiologist adjudication stipends.",
    "Publishing open model weights and clinic triage SOP with IRB compliance appendix.",
    8
  );
  pushLabUpdate(
    cKuLeuven,
    "10M electromagnetic side-channel traces captured for ML-KEM gadgets",
    "Automated near-field EM cartography bench completed first half of the 20M-trace public corpus on masked RISC-V post-quantum firmware.",
    "Formal glitch-probing audit eliminated two second-order leakage hotspots prior to silicon freeze.",
    "$16,500 spent on near-field probes, FPGA target boards, and trace storage servers.",
    "Uploading reproducible TVLA Jupyter notebooks and full 20M-trace CC-BY-4.0 archive.",
    9
  );

  // 13. Community Blogs (8 rich Markdown posts), Comments (14), Likes, Follows, Research Circles (5)
  const blogBodies = {
    b1: `## Why bench accuracy fails on a monsoon river

In a clean calibration tank, a $35 ultrasonic transducer easily reads within +/- 0.8 cm. On the Jamuna floodplain at 38 degrees Celsius and 94% relative humidity, speed-of-sound variation and floating water hyacinth quickly introduce 15 cm spikes unless your firmware handles both.

### Three field practices that saved our dataset
1. **Burst median sampling:** Instead of taking one ping every ten minutes, each node bursts at 1 Hz for 30 seconds and transmits the interquartile median alongside raw variance. High variance flags debris automatically.
2. **On-board temperature compensation:** Every enclosure carries a shielded thermistor mounted outside the solar-heated lid so acoustic velocity is corrected before distance conversion.
3. **Rolling monsoon-year validation:** Never split river time series randomly. We evaluate every forecasting model strictly on held-out monsoon seasons using Continuous Ranked Probability Score (CRPS) so alert thresholds reflect real lead time.

### Open artifacts
Every calibration script, enclosure CAD file, and station metadata table is linked to our active funding campaign so other South Asian hydrology teams can replicate the node for under $400.`,
    b2: `## When frame-based cameras go blind at 100,000 lux

Alpine search-and-rescue quadrotors routinely transition from sunlit snowfields into dark rock overhangs in less than two seconds. Conventional global-shutter cameras with 60 dB dynamic range blow out highlights or drop keypoint tracks exactly when obstacle clearance is tightest.

### Coupling neuromorphic perception with formal safety filters
- **120 dB asynchronous events:** Prophesee event streams register per-pixel brightness changes in microseconds, keeping edges crisp at 16 m/s without motion blur.
- **Covariance-aware Control Barrier Functions:** Estimating pose is only half the problem. Projecting calibrated pose uncertainty directly into a 200 Hz quadratic-program CBF prevents aggressive trajectories whenever hover starvation or heavy snowfall degrades visual excitation.
- **Sub-10W compute discipline:** Running the FPGA time-surface denoiser ahead of Jetson factor-graph optimization keeps total avionics draw under 8 W.

Prospective doctoral candidates reviewing our ETH ASL papers should pay close attention to Section 5: hover starvation and dense blizzard clutter remain wide-open research fronts.`,
    b3: `## Stop tuning hyperparameters on the test set

After auditing twelve undergraduate and MSc thesis repositories in our BUET reading circle, we found the same three reproducibility bugs showing up again and again: untracked preprocessing scalers fit on the full dataset, single random seeds reported as breakthroughs, and missing compute budgets.

### Our 6-check pre-submission list
1. Lock train/val/test splits with deterministic SHA-256 hashes and enforce temporal or group holdouts.
2. Report mean and standard deviation across at least 3 to 5 seeds alongside a simple deterministic baseline (logistic regression, Muskingum-Cunge, or GBDT).
3. Fit scalers, imputers, and feature selectors strictly inside each training fold.
4. Log wall-clock runtime, GPU memory peak, and parameter count for honest efficiency comparisons.
5. Publish subgroup calibration curves (ECE or CRPS) alongside aggregate accuracy.
6. Archive a single \`reproduce.sh\` script regenerating Table 1 from cached predictions.

Classical baselines often surprise you: knowing where a fast physical or linear model already gets 90% of the signal tells you exactly where deep complexity is justified.`,
    b4: `## Field sensors drift faster than papers admit

When moving environmental models from a single well-maintained urban reference station to twenty low-cost community gauges across Dhaka and coastal districts, static factory calibration curves collapse within three weeks due to biofouling, humidity condensation, and solar heating.

### Hierarchical Bayesian transfer in practice
- **Fleet-level priors:** Instead of calibrating each node in isolation, we model shared seasonal drift components across all stations deployed in the same watershed.
- **Sparse reference grab samples:** Bi-weekly co-location checks with one portable reference probe anchor the fleet posterior and flag individual sensor faults automatically.
- **Uncertainty-aware downstream triage:** Propagating calibration variance into heat-exposure or flood-risk alerts prevents overconfident warnings in underserved wards.

Using InsightNest Researcher Pro's venue matcher and rebuttal workspace helped our group turn these negative drift diagnostics into a publishable methodological contribution.`,
    b5: `## The valley of death for $10k to $35k pilot studies

Traditional national and international grant cycles take nine to fourteen months from letter of intent to disbursement. That cadence works for multi-year consortia, but it stalls agile pilot fieldwork, rapid diagnostic strip assays, and student-led dataset sprints.

### Transparency replaces 40-page bureaucracy
When researchers publish a structured 4-level disclosure card upfront - plain-language scientific abstract, itemized budget with line rationale, auditable tranche milestones, ethics/IRB clearance, and baseline pilot measurements - grant officers can complete substantive technical diligence in hours rather than quarters.

### Balancing openness with responsible transfer
Not every lyophilization excipient ratio or ceramic sintering profile belongs on public GitHub before humanitarian licensing clears. A **1-Click Non-Commercial NDA Technical Dossier** lets verified funders audit third-party assays immediately while safeguarding university IP transfer terms.`,
    b6: `## How European graduate committees read an aptitude dossier

Across thousands of international MSc and doctoral dossiers at TUM, strong applicants rarely lose points on raw GPA alone. The decisive filter is almost always **curricular alignment and research specificity**.

### Four concrete habits that elevate your application
- **Map your credits transparently:** Provide concise module descriptions showing mathematical foundations (linear algebra, probability, algorithms, or lab instrumentation) rather than bare course codes.
- **Anchor your SOP in real literature:** Cite one concrete open problem from a faculty group's recent DOI paper and explain what dataset or method you have already tested.
- **Show independent execution:** A documented open-source repository, replication notebook, or undergraduate thesis abstract carries far more weight than generic extracurricular lists.
- **Plan fellowship timelines early:** DAAD, Erasmus Mundus, and institutional merit scholarships frequently close 4 to 6 months ahead of semester enrollment.`,
    b7: `## Protecting translational R&D without hiding the science

At Helvetia Research Trust, half of our robotics, quantum hardware, and clinical oncology grants involve pre-publication foundry curves, hospital DPIA matrices, or antibody titration tables that cannot be posted publicly on day one.

### What makes an NDA Technical Dossier funder-ready
1. **Publicly auditable core:** Keep the scientific problem, itemized budget, milestone deliverables, and IRB/ethics approval number 100% public so community scrutiny remains intact.
2. **Clear scope of gated evidence:** State explicitly what sits behind the non-commercial research NDA (e.g., 300mm wafer yield curves or clinical biobank titration sheets) and why.
3. **Time-bound open release commitment:** Commit to publishing open RTL, datasets, or QuPath scoring plugins upon milestone completion or patent filing.

This hybrid model preserves scientific speed, protects patient and IP governance, and gives philanthropic boards crisp audit trails.`,
    b8: `## Building a standout research portfolio before applying abroad

Every admissions cycle at BUET, we advise final-year undergraduates and MSc candidates aiming for competitive global PhD fellowships in Europe, North America, and Asia. The most successful scholars treat preparation as a 12-month research craft rather than a 2-week form marathon.

### A practical semester-by-semester roadmap
- **Read deeply before emailing:** Complete a target professor's required prerequisite readings on their Faculty Hub and take structured section notes before sending a single cold message.
- **Practice defending your ideas:** Run a technical AI Viva simulation on a lab's actual papers so you can discuss limitations, baselines, and failure modes calmly.
- **Document one reproducible artifact:** Even a clean 4-week ablation study reproducing a published figure demonstrates stronger research maturity than five unverified side projects.
- **Track deadlines holistically:** Pair programme applications with matching external fellowships (Commonwealth, DAAD, MEXT, Swiss Excellence) at least 90 days ahead.`,
  };

  const blogs: StoredBlogPost[] = [
    {
      id: 1,
      title:
        "How We Calibrate Low-Cost Ultrasonic River Gauges Against Monsoon Drift",
      summary:
        "Field notes from deploying LoRaWAN flood sensors across Sirajganj including thermal drift curves, debris outlier filtering, and open CRPS verification.",
      bodyMarkdown: blogBodies.b1,
      category: "METHODOLOGY",
      tags: ["climate", "hydrology", "sensors", "open-science"],
      readMinutes: computeReadMinutes(blogBodies.b1),
      author: toCommunitySummary(farhan),
      institution: "Oxford / BUET · Climate & Hydrological Intelligence Lab",
      linkedProjectId: farhanPrimaryProject.id,
      linkedProjectTitle: farhanPrimaryProject.title,
      linkedCampaignId: cJamuna?.id ?? null,
      linkedCampaignTitle: cJamuna?.title ?? null,
      createdAt: isoOffsetDays(-14),
      updatedAt: isoOffsetDays(-12),
    },
    {
      id: 2,
      title:
        "Why Event Cameras + Control Barrier Functions Beat Frame-Based VIO in Alpine Snow Glare",
      summary:
        "Lessons from 34 high-speed Swiss Alpine autonomous drone flights combining 120 dB neuromorphic streams with 200 Hz onboard safety filters.",
      bodyMarkdown: blogBodies.b2,
      category: "RESEARCH_NOTE",
      tags: ["robotics", "slam", "embedded-ai", "eth-zurich"],
      readMinutes: computeReadMinutes(blogBodies.b2),
      author: toCommunitySummary(lukas),
      institution: "ETH Zürich · Autonomous Systems Lab (ASL)",
      linkedProjectId: lukasPrimaryProject.id,
      linkedProjectTitle: lukasPrimaryProject.title,
      linkedCampaignId: cEthAlpine?.id ?? null,
      linkedCampaignTitle: cEthAlpine?.title ?? null,
      createdAt: isoOffsetDays(-11),
      updatedAt: isoOffsetDays(-10),
    },
    {
      id: 3,
      title:
        "Reproducible ML Ablations on a Student Budget: Our 6-Check Pre-Submission List",
      summary:
        "How our BUET graduate reading circle eliminated seed-luck variance and slashed compute spend by 60% before submitting to top venues.",
      bodyMarkdown: blogBodies.b3,
      category: "METHODOLOGY",
      tags: ["ml", "reproducibility", "grad-school", "open-science"],
      readMinutes: computeReadMinutes(blogBodies.b3),
      author: toCommunitySummary(nusrat),
      institution: "BUET · Department of CSE",
      linkedProjectId: farhanPrimaryProject.id,
      linkedProjectTitle: farhanPrimaryProject.title,
      linkedCampaignId: null,
      linkedCampaignTitle: null,
      createdAt: isoOffsetDays(-9),
      updatedAt: isoOffsetDays(-9),
    },
    {
      id: 4,
      title:
        "From Raw Field Sensors to Calibrated Uncertainty: Lessons from Multi-Site Transfer",
      summary:
        "Why factory calibration fails after 21 days in deltaic rivers and urban heat corridors, and how hierarchical Bayesian priors restore trust.",
      bodyMarkdown: blogBodies.b4,
      category: "LAB_STORY",
      tags: ["climate", "statistics", "calibration", "bayesian"],
      readMinutes: computeReadMinutes(blogBodies.b4),
      author: toCommunitySummary(arif),
      institution: "University of Dhaka · Environmental Informatics",
      linkedProjectId: otherAtlasProject.id,
      linkedProjectTitle: otherAtlasProject.title,
      linkedCampaignId: cOxfordFlood?.id ?? null,
      linkedCampaignTitle: cOxfordFlood?.title ?? null,
      createdAt: isoOffsetDays(-7),
      updatedAt: isoOffsetDays(-7),
    },
    {
      id: 5,
      title:
        "Why Disclosure-First Micro-Grants Outperform 40-Page Grant PDFs",
      summary:
        "How itemized budgets, verifiable milestones, and 1-click NDA technical dossiers cut seed-funding friction without sacrificing scientific rigor.",
      bodyMarkdown: blogBodies.b5,
      category: "OPEN_SCIENCE",
      tags: ["open-science", "funding", "grant-transparency"],
      readMinutes: computeReadMinutes(blogBodies.b5),
      author: toCommunitySummary(tariq),
      institution: "Frontier Science Catalyst Foundation",
      linkedProjectId: null,
      linkedProjectTitle: null,
      linkedCampaignId: cDengue?.id ?? null,
      linkedCampaignTitle: cDengue?.title ?? null,
      createdAt: isoOffsetDays(-6),
      updatedAt: isoOffsetDays(-6),
    },
    {
      id: 6,
      title:
        "What European Graduate Admissions Committees Actually Look For in an Aptitude Dossier",
      summary:
        "An admissions director's transparent guide to ECTS module mapping, research-anchored statements, and DAAD scholarship timing at TUM.",
      bodyMarkdown: blogBodies.b6,
      category: "CAREER_GUIDE",
      tags: ["grad-school", "admissions", "europe", "scholarships"],
      readMinutes: computeReadMinutes(blogBodies.b6),
      author: toCommunitySummary(claire),
      institution: "Technical University of Munich (TUM)",
      linkedProjectId: null,
      linkedProjectTitle: null,
      linkedCampaignId: null,
      linkedCampaignTitle: null,
      createdAt: isoOffsetDays(-4),
      updatedAt: isoOffsetDays(-4),
    },
    {
      id: 7,
      title:
        "Structuring 1-Click NDA Technical Dossiers Without Blocking Open Science",
      summary:
        "How translational robotics, quantum, and oncology labs share verifiable diligence curves with grantmakers while keeping public budgets open.",
      bodyMarkdown: blogBodies.b7,
      category: "OPEN_SCIENCE",
      tags: ["open-science", "funding", "nda", "biomedicine"],
      readMinutes: computeReadMinutes(blogBodies.b7),
      author: toCommunitySummary(elena),
      institution: "Helvetia Research Trust, Zürich",
      linkedProjectId: null,
      linkedProjectTitle: null,
      linkedCampaignId: cImperialMri?.id ?? null,
      linkedCampaignTitle: cImperialMri?.title ?? null,
      createdAt: isoOffsetDays(-3),
      updatedAt: isoOffsetDays(-3),
    },
    {
      id: 8,
      title:
        "Preparing a Competitive Research Statement and Faculty Outreach Plan from South Asia",
      summary:
        "Concrete semester milestones for prospective MSc and PhD applicants navigating reading gates, AI Viva prep, and global fellowships.",
      bodyMarkdown: blogBodies.b8,
      category: "CAREER_GUIDE",
      tags: ["grad-school", "faculty-outreach", "mentorship"],
      readMinutes: computeReadMinutes(blogBodies.b8),
      author: toCommunitySummary(tanvir),
      institution: "BUET · Graduate Admissions Desk",
      linkedProjectId: null,
      linkedProjectTitle: null,
      linkedCampaignId: null,
      linkedCampaignTitle: null,
      createdAt: isoOffsetDays(-2),
      updatedAt: isoOffsetDays(-2),
    },
  ];

  const blogComments: BlogCommentDto[] = [
    {
      id: 1,
      postId: 1,
      author: toCommunitySummary(nusrat),
      body: "The burst-median debris filter solved the exact noise spikes we saw on our Brahmaputra gauge benchmark. Will the STEP CAD files for the thermistor shield be included in the Zenodo package?",
      createdAt: isoOffsetDays(-13),
    },
    {
      id: 2,
      postId: 1,
      author: toCommunitySummary(farhan),
      body: "Yes, both the STEP CAD files and the 3D-print tolerance notes will go into the GitHub and Zenodo archive right after Phase 2 pier mounts finish.",
      createdAt: isoOffsetDays(-12),
    },
    {
      id: 3,
      postId: 1,
      author: toCommunitySummary(tariq),
      body: "Field transparency like this is exactly what helped our grant committee approve Tranche 1 in under a week.",
      createdAt: isoOffsetDays(-11),
    },
    {
      id: 4,
      postId: 2,
      author: toCommunitySummary(nusrat),
      body: "Fascinating note on hover starvation. Have you evaluated conformal prediction intervals to modulate the grayscale fallback trigger dynamically?",
      createdAt: isoOffsetDays(-10),
    },
    {
      id: 5,
      postId: 2,
      author: toCommunitySummary(elena),
      body: "Sharing this field summary with our Swiss mountain-rescue advisory board ahead of the winter flight campaign.",
      createdAt: isoOffsetDays(-9),
    },
    {
      id: 6,
      postId: 3,
      author: toCommunitySummary(farhan),
      body: "Adding this 6-check ablation list to our Oxford-BUET lab onboarding seminar this term. Check #3 catches 80% of accidental leakage.",
      createdAt: isoOffsetDays(-8),
    },
    {
      id: 7,
      postId: 3,
      author: toCommunitySummary(arif),
      body: "Reporting peak memory alongside wall-clock time made our reviewer rebuttal dramatically cleaner last cycle.",
      createdAt: isoOffsetDays(-8),
    },
    {
      id: 8,
      postId: 4,
      author: toCommunitySummary(farhan),
      body: "Fleet-level Bayesian priors align closely with our community water-quality preprint. Let us compare drift curves across warm monsoon waters.",
      createdAt: isoOffsetDays(-6),
    },
    {
      id: 9,
      postId: 5,
      author: toCommunitySummary(elena),
      body: "Completely agree. Standardized 7-pillar disclosure cards let Helvetia Research Trust compare proposals across disciplines fairly.",
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 10,
      postId: 5,
      author: toCommunitySummary(sarah),
      body: "From our compliance desk perspective, separating public milestone budgets from NDA-protected synthesis curves gives funders auditability without risking transfer terms.",
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 11,
      postId: 6,
      author: toCommunitySummary(arif),
      body: "Mapping University of Dhaka statistics courses to TUM ECTS descriptors using this rubric saved two weeks of back-and-forth.",
      createdAt: isoOffsetDays(-3),
    },
    {
      id: 12,
      postId: 6,
      author: toCommunitySummary(tanvir),
      body: "Recommending this post to all our graduating BUET engineering seniors targeting German and Swiss MSc programmes.",
      createdAt: isoOffsetDays(-3),
    },
    {
      id: 13,
      postId: 7,
      author: toCommunitySummary(tariq),
      body: "Time-bound open release clauses after patent filing or milestone sign-off are the gold standard for translational science.",
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 14,
      postId: 8,
      author: toCommunitySummary(nusrat),
      body: "Completing a professor's required DOI papers and practicing the AI Viva completely changed the quality of my research outreach.",
      createdAt: isoOffsetDays(-1),
    },
  ];

  const blogLikes: Record<number, number[]> = {
    1: [1, 2, 4, 5, 7, 8, 9],
    2: [1, 3, 6, 8, 10],
    3: [2, 3, 5, 6, 7, 10],
    4: [1, 3, 7, 8],
    5: [1, 3, 4, 8, 9, 10],
    6: [1, 2, 5, 9],
    7: [3, 4, 7, 9, 10],
    8: [1, 2, 3, 6, 7],
  };

  const follows: Array<{ followerId: number; followeeId: number }> = [
    { followerId: 1, followeeId: 3 },
    { followerId: 1, followeeId: 4 },
    { followerId: 1, followeeId: 6 },
    { followerId: 1, followeeId: 7 },
    { followerId: 2, followeeId: 3 },
    { followerId: 2, followeeId: 6 },
    { followerId: 2, followeeId: 7 },
    { followerId: 2, followeeId: 1 },
    { followerId: 3, followeeId: 4 },
    { followerId: 3, followeeId: 7 },
    { followerId: 3, followeeId: 1 },
    { followerId: 4, followeeId: 3 },
    { followerId: 4, followeeId: 8 },
    { followerId: 5, followeeId: 3 },
    { followerId: 5, followeeId: 6 },
    { followerId: 6, followeeId: 4 },
    { followerId: 6, followeeId: 5 },
    { followerId: 7, followeeId: 3 },
    { followerId: 7, followeeId: 8 },
    { followerId: 8, followeeId: 4 },
    { followerId: 8, followeeId: 7 },
    { followerId: 10, followeeId: 3 },
  ];

  const researchCircles: ResearchCircleDto[] = [
    {
      name: "Climate & Delta Resilience",
      topic: "climate",
      membersCount: 64,
      description:
        "Hydrology, early-warning LoRaWAN sensors, urban heat islands, and open environmental telemetry.",
    },
    {
      name: "Reproducible ML & Low-Resource NLP",
      topic: "nlp",
      membersCount: 78,
      description:
        "Bangla and multilingual datasets, privacy-preserving edge ML, ablation checklists, and open benchmarks.",
    },
    {
      name: "Open Science & Grant Transparency",
      topic: "open-science",
      membersCount: 52,
      description:
        "Itemized budgets, pre-registered lab reports, NDA diligence ethics, and verifiable milestone funding.",
    },
    {
      name: "Graduate Admissions & Faculty Outreach",
      topic: "grad-school",
      membersCount: 91,
      description:
        "DOI reading-gate preparation, AI Viva practice, ECTS mapping, SOP critiques, and fellowship prep.",
    },
    {
      name: "Autonomous Field Robotics & Embedded AI",
      topic: "robotics",
      membersCount: 47,
      description:
        "Event-camera VIO, ROS 2 hardware-in-the-loop safety filters, TinyML quantization, and alpine robotics.",
    },
  ];

  // 14. Forums Q&A (12 threads + 24 comments spanning all 5 core categories, upvotes & accepted answers)
  const forumComments: StoredForumComment[] = [
    {
      id: 1,
      threadId: 1,
      author: toCommunitySummary(farhan),
      body: "Always use rolling forward-chaining flood-year splits (e.g., train 2015-2021, val 2022, test 2023-2025). Random timestamp splits leak storm hydrograph autocorrelation and inflate 48-hour MAE by 35 to 50%.",
      createdAt: isoOffsetDays(-11),
    },
    {
      id: 2,
      threadId: 1,
      author: toCommunitySummary(arif),
      body: "Seconding Prof. Rahman. Also check that your normalization scalers and lag-imputation medians are fit strictly on the training flood years, never across the full series.",
      createdAt: isoOffsetDays(-10),
    },
    {
      id: 3,
      threadId: 2,
      author: toCommunitySummary(claire),
      body: "For TUM MSc Informatics and Environmental tracks, map each undergraduate course to syllabus topics and contact hours. Clearly show linear algebra, probability, and algorithmic complexity equivalencies so the aptitude board can score it without requesting revisions.",
      createdAt: isoOffsetDays(-9),
    },
    {
      id: 4,
      threadId: 2,
      author: toCommunitySummary(tanvir),
      body: "BUET's Registrar office now issues credit-hour syllabus extracts in English within 5 working days. Attaching those alongside your official transcript avoids common European ECTS conversion queries.",
      createdAt: isoOffsetDays(-8),
    },
    {
      id: 5,
      threadId: 3,
      author: toCommunitySummary(tariq),
      body: "Reviewers weigh three things in DAAD and Commonwealth STEM statements: (1) a falsifiable research gap anchored in recent literature, (2) proof you can execute the methodology (code, pilot data, or thesis), and (3) a clear host-lab fit.",
      createdAt: isoOffsetDays(-8),
    },
    {
      id: 6,
      threadId: 3,
      author: toCommunitySummary(nusrat),
      body: "Adding a compact 3-phase timeline table for year 1, year 2, and thesis dissemination also made my fellowship interviews much more structured.",
      createdAt: isoOffsetDays(-7),
    },
    {
      id: 7,
      threadId: 4,
      author: toCommunitySummary(lukas),
      body: "Start with a deterministic baseline (e.g., VINS-Mono or ORB-SLAM3) on a public ROS 2 bag, profile end-to-end latency on target ARM hardware, and only add neural components where the classical front-end provably fails (like 100k lux snow glare).",
      createdAt: isoOffsetDays(-7),
    },
    {
      id: 8,
      threadId: 4,
      author: toCommunitySummary(nusrat),
      body: "We also pin container digests and seed PyTorch/NumPy/CUDA deterministically inside a Makefile so reviewers can reproduce Table 1 in one command.",
      createdAt: isoOffsetDays(-6),
    },
    {
      id: 9,
      threadId: 5,
      author: toCommunitySummary(elena),
      body: "Yes. Keep your public summary, itemized budget, milestone gates, and IRB/ethics protocol number completely open, then gate only the proprietary synthesis recipe or pre-publication clinical curves behind InsightNest's 1-click Non-Commercial NDA Dossier.",
      createdAt: isoOffsetDays(-6),
    },
    {
      id: 10,
      threadId: 5,
      author: toCommunitySummary(sarah),
      body: "From our disclosure rubric, NDA-protected campaigns with all 7 pillars populated earn the Verified tier with full technical transparency to cleared funders.",
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 11,
      threadId: 6,
      author: toCommunitySummary(farhan),
      body: "Group reviewer critiques into 3 thematic themes first (Methodology, Baselines/Ablations, Clarity), acknowledge every valid limitation directly, and quote the exact line numbers and new ablation table added to the revised manuscript.",
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 12,
      threadId: 6,
      author: toCommunitySummary(arif),
      body: "InsightNest's Publishing Hub Rebuttal Matrix exported a clean Markdown table mapping every Reviewer 2 comment to our added CRPS confidence intervals.",
      createdAt: isoOffsetDays(-4),
    },
    {
      id: 13,
      threadId: 7,
      author: toCommunitySummary(lukas),
      body: "One concise email of 180 words referencing a specific limitation from our required DOI paper plus a 4-week replication idea beats a 6-page generic CV every single time.",
      createdAt: isoOffsetDays(-4),
    },
    {
      id: 14,
      threadId: 7,
      author: toCommunitySummary(claire),
      body: "Also verify whether the university routes PhD admission through a central doctoral school (like TUM Graduate School or ETH) versus direct chair hiring before requesting an interview.",
      createdAt: isoOffsetDays(-3),
    },
    {
      id: 15,
      threadId: 8,
      author: toCommunitySummary(tariq),
      body: "Itemize hardware unit costs, assay lab quotes, and student stipends separately with concrete rationale. Avoid vague 'miscellaneous 20%' buckets; transparent micro-budgets close funding twice as fast.",
      createdAt: isoOffsetDays(-3),
    },
    {
      id: 16,
      threadId: 8,
      author: toCommunitySummary(elena),
      body: "Tying each budget tranche to a falsifiable deliverable (such as an ICP-MS breakthrough curve or Zenodo DOI release) gives grant boards confidence to release funds quickly.",
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 17,
      threadId: 9,
      author: toCommunitySummary(sarah),
      body: "For gold open-access journals like PLOS Digital Health, Environmental Research Letters, and Nature Portfolio, check Research4Life / Hinari Group A & B institutional waiver lists early and request the waiver at initial submission, not after acceptance.",
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 18,
      threadId: 9,
      author: toCommunitySummary(farhan),
      body: "Diamond open-access venues like JMLR ($0 APC) and top CS conferences (NeurIPS, ICML, ACL) are also great zero-fee archival targets.",
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 19,
      threadId: 10,
      author: toCommunitySummary(arif),
      body: "We combine ERA5-Land hourly reanalysis, Sentinel-1 GRD SAR backscatter via Planetary Computer STAC API, and open river discharge records in xarray/Zarr format.",
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 20,
      threadId: 10,
      author: toCommunitySummary(nusrat),
      body: "For low-bandwidth student machines, streaming cloud-optimized GeoTIFFs and Zarr chunks by bounding box avoids downloading multi-terabyte archives.",
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 21,
      threadId: 11,
      author: toCommunitySummary(tanvir),
      body: "Yes, verified .ac.bd, .edu.bd, and emerging-region university affiliations automatically qualify for InsightNest Regional Scholar PPP pricing on Researcher Pro, while Faculty Inbox Priority always remains 100% merit-earned.",
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 22,
      threadId: 11,
      author: toCommunitySummary(arif),
      body: "Confirmed! My @du.ac.bd account qualified immediately and unlocked unlimited AI Viva rehearsals, What-If admission simulation, and the Rebuttal Matrix.",
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 23,
      threadId: 12,
      author: toCommunitySummary(kamal),
      body: "Never upload paywalled publisher PDFs. Link the canonical DOI (https://doi.org/...), include a concise original abstract and section outline, and host your own open-license preprints or lab guides on Zenodo/arXiv.",
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 24,
      threadId: 12,
      author: toCommunitySummary(sarah),
      body: "Our automated verification check validates DOI syntax and section outlines so learners still get rigorous comprehension feedback without violating publisher copyright.",
      createdAt: isoOffsetMinutes(-180),
    },
  ];

  const forumThreads: StoredForumThread[] = [
    {
      id: 1,
      title:
        "How should we structure train/test splits for monsoon river-stage forecasting?",
      body: "I am benchmarking quantile gradient boosting against LSTM baselines on 10 years of daily river gauge telemetry. Random 80/20 splits give suspiciously low MAE (4 cm). What validation protocol do Water Resources Research reviewers expect?",
      author: toCommunitySummary(nusrat),
      category: "Methodology & Code",
      tags: "hydrology, validation, time-series, crps",
      replyCount: 2,
      upvoteCount: 6,
      upvoterIds: [1, 2, 3, 4, 7, 10],
      acceptedCommentId: 1,
      createdAt: isoOffsetDays(-12),
      lastReplyAt: isoOffsetDays(-10),
    },
    {
      id: 2,
      title:
        "Converting South Asian BSc Engineering credits for TUM & ETH MSc aptitude review",
      body: "Applying to English-taught MSc Informatics and Environmental Engineering programmes in Germany and Switzerland. How detailed should my module catalog and ECTS conversion sheet be?",
      author: toCommunitySummary(arif),
      category: "Admissions & Statements",
      tags: "tum, eth-zurich, ects, admissions",
      replyCount: 2,
      upvoteCount: 5,
      upvoterIds: [1, 2, 5, 6, 9],
      acceptedCommentId: 3,
      createdAt: isoOffsetDays(-10),
      lastReplyAt: isoOffsetDays(-8),
    },
    {
      id: 3,
      title:
        "What distinguishes winning DAAD & Commonwealth STEM fellowship proposals?",
      body: "I have a 3.9 CGPA and one workshop paper, and I am drafting my research proposal for Fall 2027 fellowships. Which parts of the statement carry the most weight with selection committees?",
      author: toCommunitySummary(nusrat),
      category: "Scholarships and Funding",
      tags: "daad, commonwealth, fellowships, sop",
      replyCount: 2,
      upvoteCount: 7,
      upvoterIds: [1, 2, 3, 5, 6, 7, 8],
      acceptedCommentId: 5,
      createdAt: isoOffsetDays(-9),
      lastReplyAt: isoOffsetDays(-7),
    },
    {
      id: 4,
      title:
        "Best practices for reproducible ROS 2 & PyTorch robotics benchmarks on limited compute",
      body: "Our student lab has a single Jetson Orin Nano and one workstation GPU. How do top IEEE T-RO and ICRA papers structure reproducible latency and accuracy ablations without huge compute clusters?",
      author: toCommunitySummary(arif),
      category: "Methodology & Code",
      tags: "robotics, ros2, reproducibility, embedded-ai",
      replyCount: 2,
      upvoteCount: 4,
      upvoterIds: [1, 2, 4, 8],
      acceptedCommentId: 7,
      createdAt: isoOffsetDays(-8),
      lastReplyAt: isoOffsetDays(-6),
    },
    {
      id: 5,
      title:
        "Can we use a 1-Click NDA Dossier for pre-patent biomedical assays on InsightNest?",
      body: "Our university tech-transfer office requires us to keep lyophilization excipient ratios confidential until humanitarian licensing clears, yet funders want proof of our bench assays. How do other PIs handle this?",
      author: toCommunitySummary(farhan),
      category: "Open Science & Grants",
      tags: "nda, funding, open-science, bioassays",
      replyCount: 2,
      upvoteCount: 5,
      upvoterIds: [3, 4, 7, 8, 10],
      acceptedCommentId: 9,
      createdAt: isoOffsetDays(-7),
      lastReplyAt: isoOffsetDays(-5),
    },
    {
      id: 6,
      title:
        "Structuring a calm, persuasive point-by-point rebuttal after Major Revision",
      body: "We received a Major Revision with 14 detailed reviewer questions on calibration metrics and baseline fairness. Any proven structure for organizing the response letter so the Action Editor can verify changes quickly?",
      author: toCommunitySummary(arif),
      category: "Research and Publications",
      tags: "peer-review, rebuttal, publishing, journals",
      replyCount: 2,
      upvoteCount: 6,
      upvoterIds: [1, 2, 3, 4, 9, 10],
      acceptedCommentId: 11,
      createdAt: isoOffsetDays(-6),
      lastReplyAt: isoOffsetDays(-4),
    },
    {
      id: 7,
      title:
        "How long should a cold outreach message to a prospective PhD supervisor be?",
      body: "After completing a professor's required prerequisite readings, should I write a comprehensive two-page proposal or keep the opening message concise with a targeted 4-week replication idea?",
      author: toCommunitySummary(nusrat),
      category: "Admissions & Statements",
      tags: "faculty-outreach, phd, mentorship, cold-email",
      replyCount: 2,
      upvoteCount: 8,
      upvoterIds: [1, 2, 3, 4, 5, 6, 7, 9],
      acceptedCommentId: 13,
      createdAt: isoOffsetDays(-5),
      lastReplyAt: isoOffsetDays(-3),
    },
    {
      id: 8,
      title:
        "What makes an itemized micro-grant budget pass funder due diligence quickly?",
      body: "We are drafting a $15,000 pilot campaign for field water-quality telemetry. What level of line-item budget detail and milestone gating do philanthropic grant officers expect?",
      author: toCommunitySummary(farhan),
      category: "Scholarships and Funding",
      tags: "micro-grants, budget, milestones, due-diligence",
      replyCount: 2,
      upvoteCount: 4,
      upvoterIds: [3, 7, 8, 10],
      acceptedCommentId: 15,
      createdAt: isoOffsetDays(-4),
      lastReplyAt: isoOffsetDays(-2),
    },
    {
      id: 9,
      title:
        "Navigating Q1 Open-Access APC Waivers for LMIC & South Asian First Authors",
      body: "Which Q1 journals in Climate Science, Digital Health, and Machine Learning offer full 100% APC waivers or $0 diamond open access for university researchers from Bangladesh?",
      author: toCommunitySummary(arif),
      category: "Research and Publications",
      tags: "open-access, apc-waivers, journals, publishing",
      replyCount: 2,
      upvoteCount: 5,
      upvoterIds: [1, 2, 3, 5, 10],
      acceptedCommentId: 17,
      createdAt: isoOffsetDays(-3),
      lastReplyAt: isoOffsetDays(-2),
    },
    {
      id: 10,
      title:
        "Curated open climate & Sentinel-1 SAR datasets that stream cleanly in xarray",
      body: "Compiling a reading-circle list of open satellite hydrology and urban heat datasets that students can query via STAC/Zarr without downloading multi-terabyte tarballs.",
      author: toCommunitySummary(nusrat),
      category: "Methodology & Code",
      tags: "datasets, sentinel-1, xarray, climate",
      replyCount: 2,
      upvoteCount: 4,
      upvoterIds: [1, 2, 3, 7],
      acceptedCommentId: null,
      createdAt: isoOffsetDays(-3),
      lastReplyAt: isoOffsetDays(-1),
    },
    {
      id: 11,
      title:
        "Regional Scholar PPP eligibility and how it interacts with Faculty Inbox Priority",
      body: "Does activating Researcher Pro via Regional PPP give automatic priority in professor inboxes, or is inbox priority strictly tied to reading verification and AI Viva scores?",
      author: toCommunitySummary(nusrat),
      category: "Scholarships and Funding",
      tags: "ppp, researcher-pro, priority-inbox, faq",
      replyCount: 2,
      upvoteCount: 5,
      upvoterIds: [1, 2, 5, 9, 10],
      acceptedCommentId: 21,
      createdAt: isoOffsetDays(-2),
      lastReplyAt: isoOffsetDays(-1),
    },
    {
      id: 12,
      title:
        "Checklist for copyright-compliant DOI paper sharing on Faculty Hubs",
      body: "As faculty adding prerequisite works for incoming graduate applicants, what is the cleanest way to share papers from IEEE, Elsevier, and Nature Portfolio while respecting publisher copyright?",
      author: toCommunitySummary(lukas),
      category: "Open Science & Grants",
      tags: "doi, copyright, open-science, faculty-hub",
      replyCount: 2,
      upvoteCount: 4,
      upvoterIds: [3, 4, 9, 10],
      acceptedCommentId: 23,
      createdAt: isoOffsetDays(-1),
      lastReplyAt: isoOffsetMinutes(-180),
    },
  ];

  // 15. Resources (12 diverse scholarly artifacts with rich previewText)
  const resources: StoredResource[] = [
    {
      id: 1,
      title:
        "Physics-Guided Hydrological ML: Forward-Chaining Validation & CRPS Playbook",
      description:
        "Practical methodological guide covering Muskingum-Cunge physical baselines, rolling flood-year cross-validation, and quantile calibration diagnostics in Python/xarray.",
      fileName: "hydrological-ml-validation-playbook-2026.pdf",
      fileSize: 2_450_000,
      publicAccess: true,
      uploader: { id: farhan.id, fullName: farhan.fullName },
      createdAt: isoOffsetDays(-26),
      author: "Prof. Dr. Farhan Rahman",
      year: 2026,
      pages: 34,
      field: "Climate ML & Hydrology",
      resourceType: "PDF",
      previewText:
        "Section 1: Why Random Splits Fail in River Hydrology\nDaily river stage exhibits 5-to-14-day autocorrelation. Splitting timestamps randomly leaks peak hydrograph limbs into training folds.\n\nSection 2: Rolling Monsoon-Year Holdouts\nHold out complete water years (June-October) and compute Continuous Ranked Probability Score (CRPS) alongside 90th-percentile peak stage MAE.\n\nSection 3: Sensor QA/QC Flags\nArchive raw ultrasonic distance, enclosure thermistor readings, and 30-second burst interquartile spread prior to rating-curve conversion.",
    },
    {
      id: 2,
      title:
        "Jamuna & Sirajganj 90-Day Ultrasonic River-Stage Calibration Dataset (CSV/Zarr Schema)",
      description:
        "Open CC-BY-4.0 benchmark schema and 10-minute sample telemetry table pairing solar LoRaWAN ultrasonic stage nodes with ERA5 rainfall and debris QA/QC flags.",
      fileName: "jamuna-ultrasonic-stage-sample-v2.csv",
      fileSize: 4_820_000,
      publicAccess: true,
      uploader: { id: farhan.id, fullName: farhan.fullName },
      createdAt: isoOffsetDays(-22),
      author: "Climate & Hydrological Intelligence Lab",
      year: 2026,
      pages: 12,
      field: "Climate ML & Hydrology",
      resourceType: "DATASET",
      previewText:
        "station_id,timestamp_utc,stage_m,burst_iqr_cm,temp_c,era5_precip_mm,qa_flag\nSRJ-01,2026-07-14T06:00:00Z,12.84,0.42,31.4,8.6,OK\nSRJ-01,2026-07-14T06:10:00Z,12.86,0.39,31.5,9.1,OK\nSRJ-02,2026-07-14T06:10:00Z,12.91,6.85,31.2,9.1,DEBRIS_REJECTED\nKGR-04,2026-07-14T06:10:00Z,14.12,0.51,30.8,14.2,OK\n\nLicense: CC-BY-4.0 · Coordinate System: EPSG:4326 · Vertical Datum: PWD.",
    },
    {
      id: 3,
      title:
        "Event-Camera Visual-Inertial Odometry & Control Barrier Safety Lecture Slides",
      description:
        "Graduate seminar slide deck from ETH Zürich 151-0854 covering neuromorphic event streams, IMU pre-integration factor graphs, and 200 Hz quadratic-program CBF filters.",
      fileName: "ethz-asl-event-vio-cbf-slides-2026.pptx",
      fileSize: 6_140_000,
      publicAccess: true,
      uploader: { id: lukas.id, fullName: lukas.fullName },
      createdAt: isoOffsetDays(-20),
      author: "Prof. Dr. Lukas Meier",
      year: 2026,
      pages: 48,
      field: "Robotics & Embedded AI",
      resourceType: "SLIDES",
      previewText:
        "Slide 1: Perception Failure Modes in High-Speed Alpine Flight (100,000 lux snow glare -> 40 lux cave transitions)\nSlide 12: Exponentially Decaying Time-Surfaces on Lattice FPGA (0.4 ms latency)\nSlide 24: Factor-Graph IMU Preintegration with Adaptive Huber Event-Rate Covariance\nSlide 36: Projecting Localization Covariance into Quadratic-Program Control Barrier Functions (200 Hz)\nSlide 44: Handling Hover Starvation via Dynamic 10 Hz Grayscale Fallback.",
    },
    {
      id: 4,
      title:
        "Calibrated Hydrological Residuals for Monsoon Basin Telemetry (Workshop Paper)",
      description:
        "Preprint examining conformal and quantile residual calibration on top of Muskingum-Cunge channel routing under intermittent gauge dropout.",
      fileName: "jahan-2025-calibrated-hydrological-residuals.pdf",
      fileSize: 1_890_000,
      publicAccess: true,
      uploader: { id: nusrat.id, fullName: nusrat.fullName },
      createdAt: isoOffsetDays(-18),
      author: "Nusrat Jahan et al.",
      year: 2025,
      pages: 11,
      field: "Machine Learning",
      resourceType: "PAPER",
      previewText:
        "Abstract: Purely data-driven sequence models degrade rapidly when monsoon peak flows exceed historical training quantiles. We evaluate quantile gradient-boosted residual estimators atop differentiable Muskingum-Cunge channel routing across 6 deltaic gauge pairs, reducing 90th-percentile peak stage error by 38% while maintaining nominal 90% prediction interval coverage.",
    },
    {
      id: 5,
      title:
        "European MSc & Doctoral Aptitude Dossier Handbook (TUM / ETH / DAAD)",
      description:
        "Comprehensive admissions guide detailing ECTS credit equivalency tables, research-anchored statements of purpose, referee briefs, and German/Swiss fellowship deadlines.",
      fileName: "european-grad-aptitude-dossier-handbook.pdf",
      fileSize: 1_620_000,
      publicAccess: true,
      uploader: { id: claire.id, fullName: claire.fullName },
      createdAt: isoOffsetDays(-16),
      author: "Dr. Claire Moreau",
      year: 2026,
      pages: 26,
      field: "Graduate Admissions",
      resourceType: "PDF",
      previewText:
        "Chapter 1: Understanding Curricular Aptitude Scoring at Technical Universities\nChapter 2: Mapping Non-EU Semester Credits to ECTS Descriptors\nChapter 3: Writing a Literature-Anchored Research Statement (2-Page Rubric)\nChapter 4: Aligning DAAD, Swiss Excellence, and Erasmus Mundus Deadlines.",
    },
    {
      id: 6,
      title:
        "Foundations of Reproducible Scientific Computing & Open Experimentation (Open Monograph)",
      description:
        "Full open-access monograph covering immutable dataset versioning, deterministic seed auditing, ablation tables, and FAIR repository archival standards.",
      fileName: "reproducible-scientific-computing-monograph.pdf",
      fileSize: 8_420_000,
      publicAccess: true,
      uploader: { id: kamal.id, fullName: kamal.fullName },
      createdAt: isoOffsetDays(-15),
      author: "InsightNest Academic Council",
      year: 2026,
      pages: 164,
      field: "Open Science",
      resourceType: "BOOK",
      previewText:
        "Table of Contents:\n1. Epistemic Rigor & Pre-Registered Baselines\n2. Data Provenance, Hashing & Leakage Prevention\n3. Calibration, Uncertainty & Subgroup Error Reporting\n4. Packaging Reproducible Artifacts on Zenodo, OSF & GitHub\n5. Ethical Peer Review & Point-by-Point Rebuttal Craft.",
    },
    {
      id: 7,
      title:
        "Disclosure-First Research Grant Budget & Milestone Tranche Template",
      description:
        "Structured spreadsheet and narrative guide used by Frontier Science Catalyst Foundation and Helvetia Research Trust to evaluate $2.5k to $50k pilot grants.",
      fileName: "disclosure-first-grant-budget-template.csv",
      fileSize: 420_000,
      publicAccess: true,
      uploader: { id: tariq.id, fullName: tariq.fullName },
      createdAt: isoOffsetDays(-13),
      author: "Dr. Tariq Mahmud & Elena Rostova",
      year: 2026,
      pages: 8,
      field: "Science Funding",
      resourceType: "DATASET",
      previewText:
        "phase,category,unit_cost_usd,qty,subtotal_usd,verification_deliverable\nPhase 1,Bench Calibration Hardware,400,12,4800,Lab accuracy report <= 1.2 cm RMSE\nPhase 2,Accredited ICP-MS Lab Assays,65,80,5200,Signed third-party assay certificate\nPhase 3,Graduate Research Fellowship,950,4,3800,Open Zenodo DOI dataset + manuscript preprint",
    },
    {
      id: 8,
      title:
        "Hierarchical Bayesian Drift Calibration for Environmental & Clinical Sensors",
      description:
        "Working paper and R/PyMC diagnostic notes demonstrating fleet-level drift priors for warm-water turbidity probes and indoor heat-stress loggers.",
      fileName: "hossain-2026-bayesian-sensor-drift.pdf",
      fileSize: 1_540_000,
      publicAccess: true,
      uploader: { id: arif.id, fullName: arif.fullName },
      createdAt: isoOffsetDays(-11),
      author: "Arif Hossain",
      year: 2026,
      pages: 15,
      field: "Statistics & Environmental Informatics",
      resourceType: "PAPER",
      previewText:
        "Abstract: Unattended low-cost environmental probes exhibit nonlinear biofouling and thermal drift within 21 days of deployment. We formulate a hierarchical Gaussian-process drift model pooling degradation trajectories across co-deployed nodes, cutting 90-day post-deployment error by 61% with bi-weekly grab-sample anchors.",
    },
    {
      id: 9,
      title:
        "Non-Commercial Research NDA Dossier Governance & IP Transfer Primer",
      description:
        "Briefing slides explaining how university tech-transfer offices and philanthropic grantmakers balance confidential assay inspection with open-science commitments.",
      fileName: "nda-research-dossier-governance-slides.pptx",
      fileSize: 3_180_000,
      publicAccess: true,
      uploader: { id: elena.id, fullName: elena.fullName },
      createdAt: isoOffsetDays(-9),
      author: "Elena Rostova",
      year: 2026,
      pages: 22,
      field: "Open Science",
      resourceType: "SLIDES",
      previewText:
        "Slide 1: Why Binary Open-vs-Closed Funding Fails Translational Labs\nSlide 6: Public Layer (Budget, Milestones, IRB) vs Gated Technical Layer (Wafer Curves, Synthesis Ratios)\nSlide 14: Standard Non-Commercial Research NDA Clauses & 1-Click Audit Logging\nSlide 19: Time-Bound Open Release Covenants Upon Milestone Sign-Off.",
    },
    {
      id: 10,
      title:
        "South Asia to Global PhD: Research Outreach, IELTS & Fellowship Timeline",
      description:
        "BUET Admissions Desk handbook featuring annotated cold-email templates, reading-gate reflection examples, and month-by-month Fall 2027 checklists.",
      fileName: "buet-global-phd-outreach-guide-2026.pdf",
      fileSize: 1_310_000,
      publicAccess: true,
      uploader: { id: tanvir.id, fullName: tanvir.fullName },
      createdAt: isoOffsetDays(-7),
      author: "Tanvir Ahmed",
      year: 2026,
      pages: 20,
      field: "Graduate Admissions",
      resourceType: "PDF",
      previewText:
        "1. Month-by-Month Calendar (May to December)\n2. Turning a Faculty Hub Paper Review into a 180-Word Outreach Note\n3. Preparing for Technical Viva Interviews\n4. Coordinating Reference Letters & Certified Transcripts at BUET.",
    },
    {
      id: 11,
      title:
        "Q1 Academic Venue APC Waiver & Diamond Open-Access Directory (2026-2027)",
      description:
        "Curated CSV dataset indexing 40+ top CS, Earth Science, Robotics, and Public Health journals with APC fees, Research4Life waiver tiers, and review turnarounds.",
      fileName: "q1-apc-waiver-directory-2026.csv",
      fileSize: 640_000,
      publicAccess: true,
      uploader: { id: sarah.id, fullName: sarah.fullName },
      createdAt: isoOffsetDays(-5),
      author: "Sarah Jenkins",
      year: 2026,
      pages: 10,
      field: "Scholarly Publishing",
      resourceType: "DATASET",
      previewText:
        "venue,quartile_or_tier,open_access,apc_usd,lmic_waiver,avg_review_weeks\nJMLR,Q1,true,0,Diamond OA ($0),24\nNeurIPS,A*,true,0,Conference OA ($0),16\nPLOS Digital Health,Q1,true,2550,100% Group A/B Waiver,10\nEnvironmental Research Letters,Q1,true,3525,Full Research4Life Waiver,9",
    },
    {
      id: 12,
      title:
        "LaTeX & BibTeX Scholarly Dossier Starter Kit for IEEE, Nature & NeurIPS",
      description:
        "Clean template reference manual covering double-blind anonymization checklists, CONSORT-AI / NeurIPS paper checklists, and BibTeX DOI hygiene.",
      fileName: "latex-bibtex-scholarly-starter-book.pdf",
      fileSize: 3_950_000,
      publicAccess: true,
      uploader: { id: sarah.id, fullName: sarah.fullName },
      createdAt: isoOffsetDays(-3),
      author: "Sarah Jenkins & Dr. Kamal Uddin",
      year: 2026,
      pages: 52,
      field: "Scholarly Publishing",
      resourceType: "BOOK",
      previewText:
        "Part I: Double-Blind Anonymization Audit (GitHub links, PDF metadata, self-citations)\nPart II: Formatting Templates (IEEEtran, NeurIPS 2027, ACM acmsmall, Nature Portfolio)\nPart III: Automated DOI Verification & Reproducibility Statements.",
    },
  ];

  // 16. Webinars (5 upcoming SCHEDULED + 3 past COMPLETED) & Registrations
  const webinars: WebinarDto[] = [
    {
      id: 1,
      title:
        "Physics-Guided Climate ML: Passing the Faculty Reading Gate & AI Viva",
      description:
        "Live technical colloquium walking through Muskingum-Cunge flood routing, forward-chaining hydrological splits, and how to turn verified DOI reviews into a standout PhD outreach brief.",
      scheduledAt: isoOffsetDays(5),
      meetingLink: "https://meet.insightnest.org/climate-ml-viva-2026",
      status: "SCHEDULED",
      host: { id: farhan.id, fullName: farhan.fullName },
      createdAt: isoOffsetDays(-14),
      durationMinutes: 60,
      speakerAffiliation: "University of Oxford / BUET Visiting Chair",
      imageUrl:
        "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 2,
      title:
        "Inside TUM & European STEM Admissions: ECTS Mapping, Aptitude & DAAD",
      description:
        "Interactive admissions office hour with TUM's International Graduate Admissions Director covering curricular scoring, statement specificity, and funded doctoral pathways in Germany.",
      scheduledAt: isoOffsetDays(9),
      meetingLink: "https://meet.insightnest.org/tum-europe-admissions-2026",
      status: "SCHEDULED",
      host: { id: claire.id, fullName: claire.fullName },
      createdAt: isoOffsetDays(-12),
      durationMinutes: 75,
      speakerAffiliation: "Technical University of Munich (TUM)",
      imageUrl:
        "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 3,
      title:
        "Certifiably Safe Field Robotics & Neuromorphic VIO at ETH Zürich ASL",
      description:
        "Research talk and doctoral Q&A on sub-10W event-camera odometry, Control Barrier Functions, and ROS 2 hardware-in-the-loop verification for alpine rescue drones.",
      scheduledAt: isoOffsetDays(14),
      meetingLink: "https://meet.insightnest.org/eth-asl-robotics-2026",
      status: "SCHEDULED",
      host: { id: lukas.id, fullName: lukas.fullName },
      createdAt: isoOffsetDays(-10),
      durationMinutes: 60,
      speakerAffiliation: "ETH Zürich · Autonomous Systems Lab",
      imageUrl:
        "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 4,
      title:
        "How Philanthropic Science Funders Audit 4-Level Disclosures & NDA Dossiers",
      description:
        "Joint grantmaker panel with Frontier Science Catalyst Foundation and Helvetia Research Trust dissecting live milestone budgets, ethics disclosures, and rapid micro-grant approvals.",
      scheduledAt: isoOffsetDays(19),
      meetingLink: "https://meet.insightnest.org/grant-diligence-panel-2026",
      status: "SCHEDULED",
      host: { id: tariq.id, fullName: tariq.fullName },
      createdAt: isoOffsetDays(-8),
      durationMinutes: 60,
      speakerAffiliation:
        "Frontier Science Catalyst Foundation & Helvetia Research Trust",
      imageUrl:
        "https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 5,
      title:
        "BUET Postgraduate Fellowships & Joint International Co-Supervision Desk",
      description:
        "Live info session for BSc and MSc engineering scholars exploring BUET graduate programmes, merit assistantships, and cross-border thesis collaborations.",
      scheduledAt: isoOffsetDays(26),
      meetingLink: "https://meet.insightnest.org/buet-pg-fellowships-2026",
      status: "SCHEDULED",
      host: { id: tanvir.id, fullName: tanvir.fullName },
      createdAt: isoOffsetDays(-6),
      durationMinutes: 50,
      speakerAffiliation:
        "Bangladesh University of Engineering and Technology (BUET)",
      imageUrl:
        "https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 6,
      title:
        "Translational R&D Micro-Grants: Protecting IP While Publishing Open Benchmarks",
      description:
        "Recorded briefing on structuring non-commercial research NDAs for European quantum, biomedical, and robotics testbeds.",
      scheduledAt: isoOffsetDays(-12),
      meetingLink: "https://meet.insightnest.org/archive/helvetia-nda-2026",
      status: "COMPLETED",
      host: { id: elena.id, fullName: elena.fullName },
      createdAt: isoOffsetDays(-35),
      durationMinutes: 60,
      speakerAffiliation: "Helvetia Research Trust, Zürich",
      imageUrl:
        "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 7,
      title:
        "DOI Copyright Hygiene & Reviewer Rebuttal Craft for Q1 Journal Submissions",
      description:
        "Recorded workshop by the InsightNest Verification Desk covering Research4Life APC waivers, double-blind checklists, and structured rebuttal matrices.",
      scheduledAt: isoOffsetDays(-22),
      meetingLink: "https://meet.insightnest.org/archive/publishing-craft-2026",
      status: "COMPLETED",
      host: { id: sarah.id, fullName: sarah.fullName },
      createdAt: isoOffsetDays(-44),
      durationMinutes: 60,
      speakerAffiliation: "InsightNest Verification Desk",
      imageUrl:
        "https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=1200&q=80",
    },
    {
      id: 8,
      title:
        "Open-Science Governance & Transparent Academic Atlas Verification",
      description:
        "Recorded town hall reviewing institutional verification standards, Regional Scholar PPP access, and community Q&A moderation.",
      scheduledAt: isoOffsetDays(-34),
      meetingLink: "https://meet.insightnest.org/archive/governance-townhall-2026",
      status: "COMPLETED",
      host: { id: kamal.id, fullName: kamal.fullName },
      createdAt: isoOffsetDays(-55),
      durationMinutes: 45,
      speakerAffiliation: "InsightNest Platform Governance",
      imageUrl:
        "https://images.unsplash.com/photo-1607237138185-eedd9c632b0b?auto=format&fit=crop&w=1200&q=80",
    },
  ];

  const webinarRegistrations: StoredWebinarRegistration[] = [
    {
      id: 1,
      userId: 1,
      status: "REGISTERED",
      webinar: {
        id: webinars[0].id,
        title: webinars[0].title,
        scheduledAt: webinars[0].scheduledAt,
      },
      createdAt: isoOffsetDays(-3),
    },
    {
      id: 2,
      userId: 1,
      status: "REGISTERED",
      webinar: {
        id: webinars[2].id,
        title: webinars[2].title,
        scheduledAt: webinars[2].scheduledAt,
      },
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 3,
      userId: 1,
      status: "REGISTERED",
      webinar: {
        id: webinars[4].id,
        title: webinars[4].title,
        scheduledAt: webinars[4].scheduledAt,
      },
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 4,
      userId: 2,
      status: "REGISTERED",
      webinar: {
        id: webinars[1].id,
        title: webinars[1].title,
        scheduledAt: webinars[1].scheduledAt,
      },
      createdAt: isoOffsetDays(-4),
    },
    {
      id: 5,
      userId: 2,
      status: "REGISTERED",
      webinar: {
        id: webinars[3].id,
        title: webinars[3].title,
        scheduledAt: webinars[3].scheduledAt,
      },
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 6,
      userId: 2,
      status: "REGISTERED",
      webinar: {
        id: webinars[6].id,
        title: webinars[6].title,
        scheduledAt: webinars[6].scheduledAt,
      },
      createdAt: isoOffsetDays(-25),
    },
  ];

  // 17. Program Applications (8 applications covering BUET for Tanvir, TUM for Claire, plus ETH/Oxford)
  const buetPrograms = findProgramByUniversity(programs, buetUni?.id, "buet");
  const tumPrograms = findProgramByUniversity(programs, tumUni?.id, "munich");
  const ethPrograms = findProgramByUniversity(programs, ethUni?.id, "eth");
  const oxfordPrograms = findProgramByUniversity(programs, oxfordUni?.id, "oxford");

  const programApplications: ProgramApplicationDto[] = [];
  let nextProgAppId = 1;
  const pushProgramApp = (
    program: ProgramDto | undefined,
    learner: StoredUser,
    status: ProgramApplicationDto["status"],
    educationSummary: string,
    statementOfPurpose: string,
    notes: string | undefined,
    daysAgo: number
  ) => {
    if (!program) return;
    programApplications.push({
      id: nextProgAppId++,
      status,
      educationSummary,
      statementOfPurpose,
      supportingDocumentPath: `dossiers/${learner.email.split("@")[0]}-prog-${program.id}.pdf`,
      notes,
      program,
      learner: {
        id: learner.id,
        fullName: learner.fullName,
        email: learner.email,
        roles: [...learner.roles],
      },
      createdAt: isoOffsetDays(-daysAgo),
      updatedAt: isoOffsetDays(-Math.max(1, daysAgo - 2)),
    });
  };

  // BUET Applicant Pipeline (for Tanvir Ahmed ID 5 in #/rep)
  pushProgramApp(
    buetPrograms[0],
    nusrat,
    "APPROVED",
    "BSc in Computer Science & Engineering, BUET (CGPA 3.91/4.00, First Class Honours); IELTS 8.0",
    "Continuing thesis research at BUET CSE on physics-guided monsoon flood forecasting and calibrated LoRaWAN river telemetry in collaboration with Prof. Dr. Farhan Rahman.",
    "Strong honours transcript and verified faculty co-supervision alignment; recommended for BUET Graduate Merit Assistantship.",
    24
  );
  pushProgramApp(
    buetPrograms[1] ?? buetPrograms[0],
    arif,
    "PENDING",
    "MSc in Applied Statistics & Data Science, University of Dhaka (CGPA 3.84/4.00); IELTS 7.5",
    "Proposing cross-institutional doctoral coursework and joint hydrology calibration fieldwork bridging University of Dhaka and BUET Water Resources Engineering.",
    undefined,
    6
  );
  pushProgramApp(
    buetPrograms[2] ?? buetPrograms[0],
    nusrat,
    "NEEDS_INFO",
    "BSc CSE, BUET (CGPA 3.91); MSc research track candidate",
    "Applying for the interdisciplinary Water & Flood Systems Graduate Certificate alongside my CSE thesis.",
    "Please attach your department chair endorsement form prior to committee sign-off.",
    11
  );

  // TUM Applicant Pipeline (for Dr. Claire Moreau ID 6 in #/rep)
  pushProgramApp(
    tumPrograms[0],
    nusrat,
    "PENDING",
    "BSc CSE, BUET (CGPA 3.91/4.00); MSc CSE Candidate; IELTS 8.0; 1 workshop publication",
    "Applying to TUM's English-taught MSc Informatics to deepen my work on probabilistic geospatial ML, edge telemetry, and trustworthy environmental AI systems.",
    undefined,
    5
  );
  pushProgramApp(
    tumPrograms[1] ?? tumPrograms[0],
    arif,
    "NEEDS_INFO",
    "MSc Applied Statistics & Data Science, University of Dhaka (CGPA 3.84); IELTS 7.5; ERL publication",
    "Seeking a structured doctoral research track at TUM integrating spatiotemporal Bayesian sensor calibration with European climate-health informatics.",
    "Aptitude committee requested certified ECTS module syllabus hours for your graduate statistical inference sequence.",
    9
  );
  pushProgramApp(
    tumPrograms[0],
    arif,
    "APPROVED",
    "MSc Applied Statistics & Data Science, University of Dhaka (CGPA 3.84); Research Visiting Track",
    "Visiting doctoral exchange dossier for collaborative seminar work in statistical learning and earth-observation downscaling.",
    "Visiting research eligibility verified; formal invitation letter queued via TUM International Center.",
    18
  );

  // ETH Zürich & Oxford applications for rich Learner Dashboard tracking
  pushProgramApp(
    ethPrograms[0] ?? programs[0],
    nusrat,
    "PENDING",
    "BSc CSE, BUET (CGPA 3.91); MSc CSE Candidate; IELTS 8.0",
    "Exploring doctoral admission in Autonomous Systems and uncertainty-calibrated field sensing after completing prerequisite literature reviews at ETH ASL.",
    undefined,
    4
  );
  pushProgramApp(
    oxfordPrograms[0] ?? programs[1],
    arif,
    "APPROVED",
    "MSc Applied Statistics & Data Science, University of Dhaka (CGPA 3.84); Doctoral Researcher",
    "Applying for the visiting hydrological data science fellowship advancing multi-site calibration across deltaic climate basins.",
    "Shortlisted and approved by the departmental visiting scholar committee.",
    14
  );

  // 18. Scholarship Applications (5 applications for Nusrat & Arif)
  const usedScholIds = new Set<number>();
  const sBuet = findScholarshipByKeywords(scholarships, ["buet", "bangladesh", "merit"], usedScholIds, 0);
  if (sBuet) usedScholIds.add(sBuet.id);
  const sDaad = findScholarshipByKeywords(scholarships, ["daad", "tum", "germany"], usedScholIds, 1);
  if (sDaad) usedScholIds.add(sDaad.id);
  const sEth = findScholarshipByKeywords(scholarships, ["eth", "swiss", "excellence"], usedScholIds, 2);
  if (sEth) usedScholIds.add(sEth.id);
  const sCommonwealth = findScholarshipByKeywords(
    scholarships,
    ["commonwealth", "oxford", "clarendon", "chevening"],
    usedScholIds,
    3
  );
  if (sCommonwealth) usedScholIds.add(sCommonwealth.id);
  const sGlobal = findScholarshipByKeywords(
    scholarships,
    ["erasmus", "fulbright", "mext", "gates"],
    usedScholIds,
    4
  );
  if (sGlobal) usedScholIds.add(sGlobal.id);

  const scholarshipApplications: ScholarshipApplicationDto[] = [];
  let nextScholAppId = 1;
  const pushScholApp = (
    scholarship: ScholarshipDto | undefined,
    learner: StoredUser,
    status: ScholarshipApplicationDto["status"],
    educationSummary: string,
    personalStatement: string,
    notes: string | undefined,
    daysAgo: number
  ) => {
    if (!scholarship) return;
    scholarshipApplications.push({
      id: nextScholAppId++,
      status,
      educationSummary,
      personalStatement,
      supportingDocumentPath: `dossiers/${learner.email.split("@")[0]}-schol-${scholarship.id}.pdf`,
      notes,
      scholarship,
      learner: {
        id: learner.id,
        fullName: learner.fullName,
        email: learner.email,
        roles: [...learner.roles],
      },
      createdAt: isoOffsetDays(-daysAgo),
      updatedAt: isoOffsetDays(-Math.max(1, daysAgo - 2)),
    });
  };

  pushScholApp(
    sBuet,
    nusrat,
    "APPROVED",
    "BSc CSE, BUET (CGPA 3.91, First Class Honours)",
    "My MSc thesis develops open-source LoRaWAN flood forecasting models calibrated for the Jamuna floodplain, directly advancing disaster resilience across northern Bangladesh.",
    "Merit assistantship awarded for Fall/Spring academic year.",
    20
  );
  pushScholApp(
    sDaad,
    nusrat,
    "PENDING",
    "BSc CSE, BUET (CGPA 3.91); IELTS 8.0",
    "Seeking DAAD fellowship support to pursue graduate research in trustworthy environmental AI and geospatial uncertainty quantification in Germany.",
    undefined,
    7
  );
  pushScholApp(
    sEth,
    nusrat,
    "PENDING",
    "BSc CSE, BUET (CGPA 3.91); MSc CSE Candidate",
    "Proposing doctoral research uniting calibrated uncertainty estimation with resilient field sensing systems at ETH Zürich.",
    undefined,
    4
  );
  pushScholApp(
    sCommonwealth,
    arif,
    "NEEDS_INFO",
    "MSc Applied Statistics, University of Dhaka (CGPA 3.84); Doctoral Researcher",
    "Advancing Bayesian calibration transfer for low-cost urban heat and freshwater telemetry across climate-vulnerable South Asian municipalities.",
    "Please upload your second academic referee's signed institutional letterhead PDF.",
    10
  );
  pushScholApp(
    sGlobal,
    arif,
    "APPROVED",
    "MSc Applied Statistics, University of Dhaka (CGPA 3.84); ERL Author",
    "Fellowship proposal funding a 6-month cross-continental mobility sprint on multi-site clinical and environmental risk calibration.",
    "Mobility stipend approved; grant agreement issued.",
    16
  );

  // 19. Saved Items (Nusrat, Arif, Dr. Tariq Mahmud shortlist, Elena Rostova shortlist)
  const savedItems: StoredSavedItem[] = [];
  let nextSavedId = 1;
  const pushSaved = (
    userId: number,
    itemType: StoredSavedItem["itemType"],
    itemId: number | undefined,
    title: string | undefined,
    subtitle: string | null | undefined,
    deadline: string | null | undefined,
    route: string,
    daysAgo: number
  ) => {
    if (itemId == null || !title) return;
    savedItems.push({
      id: nextSavedId++,
      userId,
      itemType,
      itemId,
      title,
      subtitle: subtitle ?? null,
      deadline: deadline ?? null,
      route,
      createdAt: isoOffsetDays(-daysAgo),
    });
  };

  // Nusrat (ID 1)
  pushSaved(
    1,
    "RESEARCH_PROJECT",
    farhanPrimaryProject.id,
    farhanPrimaryProject.title,
    farhanPrimaryProject.institution,
    farhanPrimaryProject.deadline,
    `#/research/${farhanPrimaryProject.id}`,
    12
  );
  pushSaved(
    1,
    "PROGRAM",
    tumPrograms[0]?.id,
    tumPrograms[0]?.name,
    tumPrograms[0]?.university?.name,
    tumPrograms[0]?.applicationDeadline,
    `#/programs/${tumPrograms[0]?.id}`,
    9
  );
  pushSaved(
    1,
    "SCHOLARSHIP",
    sDaad?.id,
    sDaad?.title,
    sDaad?.funder,
    sDaad?.deadline,
    `#/scholarships/${sDaad?.id}`,
    7
  );
  pushSaved(
    1,
    "UNIVERSITY",
    ethUni?.id ?? universities[0]?.id,
    (ethUni ?? universities[0])?.name,
    `${(ethUni ?? universities[0])?.city ?? ""}, ${(ethUni ?? universities[0])?.country ?? ""}`,
    null,
    `#/universities/${(ethUni ?? universities[0])?.id}`,
    6
  );
  pushSaved(
    1,
    "BLOG_POST",
    blogs[0].id,
    blogs[0].title,
    blogs[0].institution,
    null,
    `#/blogs/${blogs[0].id}`,
    3
  );

  // Arif (ID 2)
  pushSaved(
    2,
    "RESEARCH_PROJECT",
    farhanPrimaryProject.id,
    farhanPrimaryProject.title,
    farhanPrimaryProject.institution,
    farhanPrimaryProject.deadline,
    `#/research/${farhanPrimaryProject.id}`,
    10
  );
  pushSaved(
    2,
    "SCHOLARSHIP",
    sCommonwealth?.id,
    sCommonwealth?.title,
    sCommonwealth?.funder,
    sCommonwealth?.deadline,
    `#/scholarships/${sCommonwealth?.id}`,
    8
  );
  const erlVenue = findVenueByKeyword(academicVenues, ["Environmental Research Letters", "ERL", "Remote Sensing"], 0);
  pushSaved(
    2,
    "VENUE",
    erlVenue?.id,
    erlVenue?.name,
    erlVenue?.publisher,
    erlVenue?.nextDeadline,
    "#/publishing",
    5
  );
  pushSaved(
    2,
    "RESOURCE",
    resources[0].id,
    resources[0].title,
    resources[0].author,
    null,
    `#/resources/${resources[0].id}`,
    4
  );

  // Dr. Tariq Mahmud (ID 7) Shortlisted Funding Campaigns (distinct from backed campaigns where possible)
  const tariqShortlistCandidates = fundingCampaigns
    .filter((c) => !usedTariqCampaigns.has(c.id))
    .slice(0, 3);
  tariqShortlistCandidates.forEach((c, idx) => {
    pushSaved(
      7,
      "FUNDING_CAMPAIGN",
      c.id,
      c.title,
      c.institution,
      c.deadline,
      `#/funding/${c.id}`,
      6 - idx
    );
  });

  // Elena Rostova (ID 8) Shortlisted Funding Campaigns
  const elenaShortlistCandidates = fundingCampaigns
    .filter((c) => !usedElenaCampaigns.has(c.id))
    .slice(0, 3);
  elenaShortlistCandidates.forEach((c, idx) => {
    pushSaved(
      8,
      "FUNDING_CAMPAIGN",
      c.id,
      c.title,
      c.institution,
      c.deadline,
      `#/funding/${c.id}`,
      5 - idx
    );
  });

  // 20. Submission Plans (3 realistic plans for Nusrat, Arif, and Prof. Farhan linked to atlas venues)
  const venueNusrat = findVenueByKeyword(
    academicVenues,
    ["Remote Sensing of Environment", "Environmental Research Letters", "NeurIPS"],
    0
  );
  const venueArif = findVenueByKeyword(
    academicVenues,
    ["Environmental Research Letters", "PLOS Digital Health", "The Lancet Digital Health"],
    1
  );
  const venueFarhan = findVenueByKeyword(
    academicVenues,
    ["Nature Climate Change", "Journal of Machine Learning Research", "Nature Machine Intelligence"],
    2
  );

  const submissionPlans: StoredSubmissionPlan[] = [
    {
      id: 1,
      userId: 1,
      venueId: venueNusrat?.id ?? null,
      venueName: venueNusrat?.name ?? "Remote Sensing of Environment",
      venueType: venueNusrat?.venueType ?? "JOURNAL",
      manuscriptTitle:
        "Sentinel-1 SAR Priors for Upstream LoRaWAN Gauge Dropout in Monsoon Flood Forecasting",
      abstractText:
        "Upstream telemetry dropouts during severe monsoon storms degrade river-stage forecasts precisely when warning lead time is most critical. We assimilate cloud-penetrating Sentinel-1 SAR inundation masks into a physics-guided Muskingum-Cunge and quantile gradient-boosted residual framework across 6 Jamuna basin gauge pairs, cutting 48-hour MAE by 41% under simulated multi-sensor outage.",
      targetDeadline: dateOffsetDays(48),
      daysRemaining: 48,
      status: "DRAFTING",
      completedMilestones: 2,
      totalMilestones: 5,
      progressPct: 40,
      milestones: [
        {
          id: "m1",
          phase: "Phase 1",
          title: "Lock Rolling Monsoon-Year Splits & Baseline Table",
          dueDate: dateOffsetDays(-10),
          completed: true,
          tips: "Verify zero seasonal leakage and log SHA-256 dataset hashes.",
        },
        {
          id: "m2",
          phase: "Phase 2",
          title: "Run 1-to-3 Gauge Dropout + Sentinel-1 SAR Ablation",
          dueDate: dateOffsetDays(-2),
          completed: true,
          tips: "Report CRPS, 48h MAE, and 90th-percentile peak error across 5 seeds.",
        },
        {
          id: "m3",
          phase: "Phase 3",
          title: "Complete Methods & Limitations Draft in LaTeX",
          dueDate: dateOffsetDays(16),
          completed: false,
          tips: "Document bridge-pier scour assumptions and SAR revisit lag.",
        },
        {
          id: "m4",
          phase: "Phase 4",
          title: "Co-Author Internal Review with Prof. Farhan Rahman",
          dueDate: dateOffsetDays(32),
          completed: false,
          tips: "Run abstract audit and verify BibTeX DOIs.",
        },
        {
          id: "m5",
          phase: "Phase 5",
          title: "Final Formatting, Zenodo Archive & Portal Submission",
          dueDate: dateOffsetDays(48),
          completed: false,
          tips: "Attach reproducibility script and request LMIC open-access waiver if applicable.",
        },
      ],
      checklist: [
        { id: "c1", label: "Deterministic forward-chaining splits locked", checked: true },
        { id: "c2", label: "Classical Muskingum-Cunge baseline benchmarked", checked: true },
        { id: "c3", label: "CRPS calibration plots generated at 300 DPI", checked: true },
        { id: "c4", label: "Data & Code Availability statement drafted", checked: false },
        { id: "c5", label: "Cover letter & suggested reviewers prepared", checked: false },
        { id: "c6", label: "Double-blind anonymization audit passed", checked: false },
      ],
      fallbackVenueName: "Environmental Research Letters",
      coAuthors: "Nusrat Jahan, Prof. Dr. Farhan Rahman",
      manuscriptUrl: "https://overleaf.com/project/jamuna-sar-dropout-2026",
      repositoryUrl: "https://github.com/nusrat-jahan-ml/sar-flood-dropout",
      notes: "Need 2 more Sentinel-1 ascending passes from August 2025 monsoon surge.",
      createdAt: isoOffsetDays(-18),
      updatedAt: isoOffsetDays(-2),
    },
    {
      id: 2,
      userId: 2,
      venueId: venueArif?.id ?? null,
      venueName: venueArif?.name ?? "Environmental Research Letters",
      venueType: venueArif?.venueType ?? "JOURNAL",
      manuscriptTitle:
        "Hierarchical Bayesian Drift Calibration for Multi-Site Urban Heat and River Telemetry Networks",
      abstractText:
        "Low-cost urban heat and river-quality sensor fleets suffer nonlinear drift within 21 days of tropical deployment. We propose a hierarchical Bayesian transfer model pooling fleet degradation trajectories with sparse bi-weekly reference checks, reducing 90-day error by 61% across 42 stations in Dhaka and Rajshahi.",
      targetDeadline: dateOffsetDays(32),
      daysRemaining: 32,
      status: "INTERNAL_REVIEW",
      completedMilestones: 3,
      totalMilestones: 5,
      progressPct: 60,
      milestones: [
        {
          id: "m1",
          phase: "Phase 1",
          title: "Harmonize 42-Station Sensor & Reference Grab Dataset",
          dueDate: dateOffsetDays(-20),
          completed: true,
          tips: "Verify timestamp alignment and sensor batch IDs.",
        },
        {
          id: "m2",
          phase: "Phase 2",
          title: "Posterior Predictive Checks & Spatial Holdout Evaluation",
          dueDate: dateOffsetDays(-9),
          completed: true,
          tips: "Compare leave-one-ward-out against random sensor holdouts.",
        },
        {
          id: "m3",
          phase: "Phase 3",
          title: "Draft Full 5,000-Word Letter Manuscript",
          dueDate: dateOffsetDays(-1),
          completed: true,
          tips: "Keep concise ERL letter structure with 4 main figures.",
        },
        {
          id: "m4",
          phase: "Phase 4",
          title: "Simulated Reviewer Critique & Rebuttal Pre-Check",
          dueDate: dateOffsetDays(14),
          completed: false,
          tips: "Run InsightNest Rebuttal Matrix against Reviewer 2 robustness objections.",
        },
        {
          id: "m5",
          phase: "Phase 5",
          title: "IOP Publishing Portal Submission + Research4Life Waiver",
          dueDate: dateOffsetDays(32),
          completed: false,
          tips: "Confirm University of Dhaka waiver eligibility during submission.",
        },
      ],
      checklist: [
        { id: "c1", label: "Spatial cross-validation verified", checked: true },
        { id: "c2", label: "PyMC / R Stan notebooks archived", checked: true },
        { id: "c3", label: "Ethics & IRB exemption number cited", checked: true },
        { id: "c4", label: "Word count verified under 6,000-word Letter cap", checked: true },
        { id: "c5", label: "Research4Life waiver request letter attached", checked: false },
        { id: "c6", label: "All co-author ORCID IDs validated", checked: false },
      ],
      fallbackVenueName: "PLOS Digital Health",
      coAuthors: "Arif Hossain, Dr. Tanveer Ahmed",
      manuscriptUrl: "https://overleaf.com/project/bayesian-drift-transfer-2026",
      repositoryUrl: "https://github.com/arif-hossain-stats/bayesian-drift-transfer",
      notes: "Researcher Pro Rebuttal Matrix ready for pre-submission stress test.",
      createdAt: isoOffsetDays(-25),
      updatedAt: isoOffsetDays(-1),
    },
    {
      id: 3,
      userId: 3,
      venueId: venueFarhan?.id ?? null,
      venueName: venueFarhan?.name ?? "Nature Climate Change",
      venueType: venueFarhan?.venueType ?? "JOURNAL",
      manuscriptTitle:
        "Differentiable Muskingum-Cunge Routing with Conformal Quantile Residuals Across the Bengal Delta",
      abstractText:
        "Combining low-cost solar LoRaWAN ultrasonic telemetry with differentiable hydrodynamic channel routing and conformal quantile calibration extends actionable 72-hour flood warnings by 14 hours across data-sparse alluvial corridors while cutting hardware cost by 15x.",
      targetDeadline: dateOffsetDays(21),
      daysRemaining: 21,
      status: "UNDER_REVIEW",
      completedMilestones: 4,
      totalMilestones: 5,
      progressPct: 80,
      milestones: [
        {
          id: "m1",
          phase: "Phase 1",
          title: "90-Day Monsoon Field Deployment & Tank QA/QC",
          dueDate: dateOffsetDays(-60),
          completed: true,
          tips: "Archive raw voltage and thermistor streams alongside calibrated stage.",
        },
        {
          id: "m2",
          phase: "Phase 2",
          title: "Multi-Basin Hindcast & Conformal Coverage Verification",
          dueDate: dateOffsetDays(-35),
          completed: true,
          tips: "Confirm 90% coverage across peak surge quartiles.",
        },
        {
          id: "m3",
          phase: "Phase 3",
          title: "Initial Submission & Policy Impact Summary",
          dueDate: dateOffsetDays(-14),
          completed: true,
          tips: "Include clear community alert dissemination metrics.",
        },
        {
          id: "m4",
          phase: "Phase 4",
          title: "Zenodo DOI Archive & Open Firmware Tag v1.4",
          dueDate: dateOffsetDays(-5),
          completed: true,
          tips: "Link CC-BY-4.0 repository in Code Availability section.",
        },
        {
          id: "m5",
          phase: "Phase 5",
          title: "Peer-Review Revision & Point-by-Point Rebuttal",
          dueDate: dateOffsetDays(21),
          completed: false,
          tips: "Prepare bank-scour sensitivity table for anticipated reviewer queries.",
        },
      ],
      checklist: [
        { id: "c1", label: "Code Availability statement with Zenodo DOI", checked: true },
        { id: "c2", label: "Data Availability CC-BY-4.0 archive live", checked: true },
        { id: "c3", label: "Reporting Summary checklist signed", checked: true },
        { id: "c4", label: "Main article within 3,500-word limit", checked: true },
        { id: "c5", label: "Extended Data figures formatted", checked: true },
        { id: "c6", label: "Reviewer rebuttal response finalized", checked: false },
      ],
      fallbackVenueName: "Water Resources Research",
      coAuthors: "Prof. Dr. Farhan Rahman, Nusrat Jahan, Dr. Amara Osei",
      manuscriptUrl: "https://overleaf.com/project/bengal-delta-flood-ncc",
      repositoryUrl: "https://github.com/insightnest-labs/jamuna-open-flood-ml",
      notes: "Sent out to 3 external reviewers; expecting decision letter within 3 weeks.",
      createdAt: isoOffsetDays(-65),
      updatedAt: isoOffsetDays(-3),
    },
  ];

  // 21. Tailored Notifications for Every Showcase Persona (IDs 1..10)
  const notifications: StoredNotification[] = [
    // Nusrat (1)
    {
      id: 1,
      userId: 1,
      title: "Priority Prep Verified for Prof. Dr. Farhan Rahman",
      message:
        "Your verified DOI reviews (91/100) and AI Viva score (89/100) placed your inquiry at Priority #1 in Prof. Rahman's inbox.",
      readAt: null,
      createdAt: isoOffsetMinutes(-24),
    },
    {
      id: 2,
      userId: 1,
      title: "BUET MSc CSE Application Approved",
      message:
        "Tanvir Ahmed approved your BUET MSc CSE dossier and recommended you for the Graduate Merit Assistantship.",
      readAt: isoOffsetDays(-3),
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 3,
      userId: 1,
      title: "Upcoming Colloquium in 5 Days",
      message:
        "Reminder: You are registered for 'Physics-Guided Climate ML: Passing the Faculty Reading Gate & AI Viva'.",
      readAt: null,
      createdAt: isoOffsetDays(-1),
    },
    // Arif (2)
    {
      id: 4,
      userId: 2,
      title: "Researcher Pro Regional PPP Active",
      message:
        "Your University of Dhaka (@du.ac.bd) affiliation unlocked unlimited AI agents, the What-If Simulator, and the Rebuttal Matrix.",
      readAt: isoOffsetDays(-5),
      createdAt: isoOffsetDays(-6),
    },
    {
      id: 5,
      userId: 2,
      title: "TUM Admissions Requested Additional Syllabus Details",
      message:
        "Dr. Claire Moreau marked your TUM doctoral dossier as Needs Info: attach certified ECTS hours for Bayesian Statistics.",
      readAt: null,
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 6,
      userId: 2,
      title: "Faculty Reading Gate Unlocked",
      message:
        "All prerequisite DOI reviews verified (82/100) for Prof. Dr. Farhan Rahman. Complete an AI Viva to earn Priority Inbox placement.",
      readAt: null,
      createdAt: isoOffsetMinutes(-70),
    },
    // Prof. Farhan (3)
    {
      id: 7,
      userId: 3,
      title: "Priority #1 Candidate Inquiry: Nusrat Jahan",
      message:
        "Nusrat Jahan completed 2/2 verified DOI reviews (91/100) and scored 89/100 on your AI Viva screening.",
      readAt: null,
      createdAt: isoOffsetMinutes(-25),
    },
    {
      id: 8,
      userId: 3,
      title: "Regular Candidate Message: Arif Hossain",
      message:
        "Arif Hossain unlocked your reading gate (82/100) and sent a doctoral collaboration inquiry (no AI Viva completed yet).",
      readAt: null,
      createdAt: isoOffsetMinutes(-5),
    },
    {
      id: 9,
      userId: 3,
      title: "Milestone Tranche Backed ($6,500)",
      message:
        "Dr. Tariq Mahmud (Frontier Science Catalyst Foundation) backed Phase 1 of Jamuna Basin Open Flood-Warning Sensor Array.",
      readAt: isoOffsetDays(-10),
      createdAt: isoOffsetDays(-19),
    },
    // Prof. Lukas (4)
    {
      id: 10,
      userId: 4,
      title: "New Regular Inquiry: Nusrat Jahan",
      message:
        "Nusrat Jahan verified your required ETH ASL papers (84/100) and asked about conformal covariance calibration (no ETH ASL Viva yet).",
      readAt: null,
      createdAt: isoOffsetMinutes(-12),
    },
    {
      id: 11,
      userId: 4,
      title: "Helvetia Research Trust Tranche 2 Follow-Up",
      message:
        "Elena Rostova approved your M1 calibration report and requested your Flüela Pass winter flight schedule.",
      readAt: null,
      createdAt: isoOffsetDays(-1),
    },
    // Tanvir (5)
    {
      id: 12,
      userId: 5,
      title: "New Applicant Dossier for BUET Postgraduate Track",
      message:
        "Arif Hossain (University of Dhaka) submitted an application awaiting BUET Admissions Desk review.",
      readAt: null,
      createdAt: isoOffsetDays(-6),
    },
    {
      id: 13,
      userId: 5,
      title: "Prospective Scholar Enquiry from Nusrat Jahan",
      message:
        "Nusrat Jahan asked about co-supervision letter deadlines for the BUET Graduate Merit Fellowship.",
      readAt: null,
      createdAt: isoOffsetMinutes(-110),
    },
    // Dr. Claire Moreau (6)
    {
      id: 14,
      userId: 6,
      title: "New International Application: TUM MSc Informatics",
      message:
        "Nusrat Jahan (BUET, CGPA 3.91, IELTS 8.0) submitted a complete aptitude dossier for Fall 2027.",
      readAt: null,
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 15,
      userId: 6,
      title: "Applicant Reply Received: Arif Hossain",
      message:
        "Arif Hossain uploaded his certified ECTS module equivalency sheet in response to your aptitude query.",
      readAt: null,
      createdAt: isoOffsetMinutes(-85),
    },
    // Dr. Tariq Mahmud (7)
    {
      id: 16,
      userId: 7,
      title: "Lab Report Posted on Backed Campaign",
      message:
        "Prof. Dr. Farhan Rahman published 'Bench waterproofing & 72-hour tank stress test passed' (0.84 cm RMSE).",
      readAt: null,
      createdAt: isoOffsetDays(-3),
    },
    {
      id: 17,
      userId: 7,
      title: "NDA Technical Dossier Unlocked",
      message:
        "Your non-commercial research NDA access is active for 2 biomedical & water engineering campaigns in your Funder Vault.",
      readAt: isoOffsetDays(-8),
      createdAt: isoOffsetDays(-9),
    },
    // Elena Rostova (8)
    {
      id: 18,
      userId: 8,
      title: "ETH Zürich ASL Published M1 Calibration Report",
      message:
        "Prof. Dr. Lukas Meier posted RTK-GNSS & Prophesee Gen4 synchronization results (<42 us jitter at 7.6 W).",
      readAt: null,
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 19,
      userId: 8,
      title: "3 NDA Technical Dossiers Active in Vault",
      message:
        "Your Helvetia Research Trust NDA clearances are active across Imperial College, TU Delft QuTech, and Karolinska Institutet.",
      readAt: isoOffsetDays(-6),
      createdAt: isoOffsetDays(-8),
    },
    // Dr. Kamal Uddin (9)
    {
      id: 20,
      userId: 9,
      title: "2 New Institutional Contact Messages",
      message:
        "New partnership and PPP verification messages from ETH Zürich Doctoral School and University of Rajshahi await admin triage.",
      readAt: null,
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 21,
      userId: 9,
      title: "AI Provider Cascade Telemetry Healthy",
      message:
        "1,482 calls succeeded across Gemini 2.5 Flash and Groq Llama 3.3 70B with 0 active provider cooldowns.",
      readAt: isoOffsetDays(-1),
      createdAt: isoOffsetDays(-2),
    },
    // Sarah Jenkins (10)
    {
      id: 22,
      userId: 10,
      title: "DOI Copyright Compliance Audit Passed",
      message:
        "100% of active Faculty Hub prerequisite readings carry verified canonical DOIs and structured section outlines.",
      readAt: null,
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 23,
      userId: 10,
      title: "New Venue Metadata Review Queued",
      message:
        "Water Resources Research editorial office submitted updated 2027 Research4Life waiver metadata.",
      readAt: null,
      createdAt: isoOffsetDays(-2),
    },
  ];

  // 22. FAQs (10 thorough InsightNest FAQs)
  const faqs: FaqDto[] = [
    {
      id: 1,
      question: "What is InsightNest and who is it built for?",
      answer:
        "InsightNest is an integrated global research, admissions, scholarly publishing, and open-science funding platform connecting five academic stakeholder roles: prospective Learners, Principal Investigator Faculty, University Admissions Representatives, Research Funders, and Platform Governance Administrators.",
      active: true,
    },
    {
      id: 2,
      question: "How does the Prerequisite Reading Gate work before messaging a professor?",
      answer:
        "Faculty members designate 1 to 3 prerequisite works (canonical DOI papers or lab guides) on their Faculty Hub. Before direct messaging unlocks, prospective students read each work and submit a structured comprehension review verified against the paper's section outline, eliminating generic copy-paste cold emails.",
      active: true,
    },
    {
      id: 3,
      question: "Can Researcher Pro buy priority placement in a faculty member's inbox?",
      answer:
        "Never. Faculty Inbox Priority is 100% merit-earned by completing verified prerequisite DOI reviews and passing a scored technical AI Viva tailored to that specific professor's papers. Researcher Pro unlocks unlimited rehearsals, ML What-If readiness simulation, and the Rebuttal Matrix, never inbox rank.",
      active: true,
    },
    {
      id: 4,
      question: "How does cross-faculty privacy work for AI Viva scores and reviews?",
      answer:
        "Every reading review and AI Viva screening is strictly scoped to the specific faculty member whose papers were evaluated. For example, a student who earns Priority #1 with Prof. Farhan Rahman still appears as a standard Regular candidate in Prof. Lukas Meier's inbox until they complete Prof. Meier's own lab viva.",
      active: true,
    },
    {
      id: 5,
      question: "What is Regional Scholar PPP pricing and who qualifies?",
      answer:
        "Scholars affiliated with emerging-region universities (including .ac.bd, .edu.bd, South Asia, Southeast Asia, Africa, and Latin America) automatically qualify for deeply discounted Regional Scholar PPP pricing on Researcher Pro so global fellowship prep and publishing tools remain equitable.",
      active: true,
    },
    {
      id: 6,
      question: "How does the 4-Level Research Funding Disclosure Score work?",
      answer:
        "Every research funding campaign is scored out of 100 across 7 auditable pillars: Public Scientific Abstract (15), Itemized Line-Item Budget (20), Tranche Milestone Deliverables (20), Experimental Methodology (15), Ethics & Risk Mitigation (10), Preliminary Pilot Findings (10), and Open Data/Code Repository (10). Higher scores unlock Structured, Verified, and Open Science tiers.",
      active: true,
    },
    {
      id: 7,
      question: "How does the 1-Click Non-Commercial Research NDA Dossier protect IP?",
      answer:
        "Translational labs can keep their budgets, milestones, and IRB clearances completely public while placing pre-patent synthesis recipes, wafer yield curves, or clinical biobank protocols inside a 1-click Non-Commercial NDA Dossier. Verified funders accept standard confidentiality terms once and gain an audited timestamped vault entry.",
      active: true,
    },
    {
      id: 8,
      question: "How does the Publishing Hub help researchers select journals and handle revisions?",
      answer:
        "The Publishing Hub matches your manuscript title, abstract, and keywords against curated Q1/A* journals and conferences using lexical and TF-IDF similarity, highlights open-access APC waiver eligibility, tracks milestone submission plans, and provides an interactive point-by-point Reviewer Rebuttal Matrix.",
      active: true,
    },
    {
      id: 9,
      question: "How do University Representatives manage programmes and applicants?",
      answer:
        "Verified University Representatives bind to their institution (such as BUET or TUM) to maintain official degree listings, scholarship records, webinars, and admissions enquiries, and review incoming applicant dossiers with Approved, Needs Info, or Rejected status updates.",
      active: true,
    },
    {
      id: 10,
      question: "How does InsightNest maintain copyright compliance for faculty literature?",
      answer:
        "InsightNest never hosts unauthorized paywalled publisher PDFs. Faculty prerequisite entries store canonical DOI links (https://doi.org/...), concise original abstracts, and structured section outlines while directing readers to official publisher or open-access Zenodo/arXiv sources.",
      active: true,
    },
  ];

  // 23. Contact Messages (4 realistic admin inbox items)
  const contactMessages: ContactMessageDto[] = [
    {
      id: 1,
      name: "Dr. Henrik Lindholm",
      email: "h.lindholm@ethz.ch",
      subject: "Institutional Seat Onboarding for ETH Zürich Doctoral School",
      message:
        "Hello InsightNest Governance team, following Prof. Lukas Meier's pilot in the Autonomous Systems Lab, three additional D-MAVT chairs would like to activate Faculty Hubs and DOI reading gates for our Spring 2027 doctoral recruitment cycle.",
      status: "NEW",
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 2,
      name: "Prof. Mahbubur Rahman",
      email: "registrar@ru.ac.bd",
      subject: "Regional Scholar PPP Domain Verification for University of Rajshahi",
      message:
        "We would like to verify our institutional @ru.ac.bd domain and bind our Graduate Admissions Desk representative so our MSc Environmental Science and CSE students receive automatic Regional PPP eligibility.",
      status: "NEW",
      createdAt: isoOffsetDays(-2),
    },
    {
      id: 3,
      name: "Dr. Priya Nair",
      email: "p.nair@climate-catalyst.org",
      subject: "Exporting Audited Grant Disclosure Cards for Board Diligence",
      message:
        "Our climate philanthropy trustees reviewed four South Asian hydrology campaigns on InsightNest this week. Could we confirm whether the CSV grant portfolio export includes NDA acceptance UTC timestamps?",
      status: "IN_PROGRESS",
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 4,
      name: "AGU Editorial Operations",
      email: "publications@agu.org",
      subject: "2027 Research4Life APC Waiver Update for Water Resources Research",
      message:
        "Confirming our updated 2027 open-access waiver metadata and LaTeX manuscript template link for the InsightNest Publishing Hub venue index.",
      status: "RESOLVED",
      createdAt: isoOffsetDays(-11),
    },
  ];

  // 24. Audit Logs (12 realistic governance entries)
  const auditLogs: AuditLogDto[] = [
    {
      id: 1,
      actorName: kamal.fullName,
      action: "AI_CASCADE_VERIFIED",
      entityType: "AdminAiConfig",
      entityId: 1,
      details:
        "Verified Gemini 2.5 Flash primary + Groq Llama 3.3 70B failover cascade (latency 312 ms).",
      createdAt: isoOffsetMinutes(-90),
    },
    {
      id: 2,
      actorName: sarah.fullName,
      action: "DOI_COMPLIANCE_AUDIT",
      entityType: "FacultyMaterial",
      entityId: farhanReqMaterials()[0]?.id ?? 1,
      details:
        "Verified canonical DOI syntax and section outlines across all active Faculty Hub materials.",
      createdAt: isoOffsetDays(-1),
    },
    {
      id: 3,
      actorName: nusrat.fullName,
      action: "AI_VIVA_COMPLETED",
      entityType: "InterviewSession",
      entityId: 1,
      details:
        "Completed 3-turn technical viva for Prof. Dr. Farhan Rahman (overall=89, priority=QUALIFIED).",
      createdAt: isoOffsetMinutes(-35),
    },
    {
      id: 4,
      actorName: elena.fullName,
      action: "FUNDING_PLEDGE_CREATED",
      entityType: "FundingPledge",
      entityId: 10,
      details: "Backed M1 Formal Glitch-Probing Verification ($9,500, IN-GR-2026-0205).",
      createdAt: isoOffsetDays(-4),
    },
    {
      id: 5,
      actorName: tariq.fullName,
      action: "FUNDING_PLEDGE_CREATED",
      entityType: "FundingPledge",
      entityId: 5,
      details:
        "Backed Phase 1 Multi-Site Conformal Calibration ($3,800, IN-GR-2026-0105).",
      createdAt: isoOffsetDays(-5),
    },
    {
      id: 6,
      actorName: arif.fullName,
      action: "SUBSCRIPTION_ACTIVATED",
      entityType: "UserSubscription",
      entityId: 2,
      details: "RESEARCHER_PRO:PPP_SCHOLAR verified via @du.ac.bd academic domain.",
      createdAt: isoOffsetDays(-6),
    },
    {
      id: 7,
      actorName: claire.fullName,
      action: "APPLICATION_REVIEWED",
      entityType: "ProgramApplication",
      entityId: 5,
      details: "Updated TUM doctoral dossier status to NEEDS_INFO (ECTS syllabus verification).",
      createdAt: isoOffsetDays(-7),
    },
    {
      id: 8,
      actorName: elena.fullName,
      action: "NDA_DOSSIER_UNLOCKED",
      entityType: "FundingCampaign",
      entityId: cKarolinska?.id ?? 1,
      details:
        "Accepted Non-Commercial Research NDA for European oncology biomarker campaign.",
      createdAt: isoOffsetDays(-8),
    },
    {
      id: 9,
      actorName: tariq.fullName,
      action: "NDA_DOSSIER_UNLOCKED",
      entityType: "FundingCampaign",
      entityId: cDengue?.id ?? 1,
      details:
        "Accepted Non-Commercial Research NDA for lyophilized CRISPR-Cas13a dengue assay.",
      createdAt: isoOffsetDays(-9),
    },
    {
      id: 10,
      actorName: sarah.fullName,
      action: "VENUE_METADATA_UPDATED",
      entityType: "AcademicVenue",
      entityId: erlVenue?.id ?? 1,
      details: "Updated 2027 Research4Life LMIC waiver metadata and ISSN indexing tags.",
      createdAt: isoOffsetDays(-11),
    },
    {
      id: 11,
      actorName: tanvir.fullName,
      action: "APPLICATION_REVIEWED",
      entityType: "ProgramApplication",
      entityId: 1,
      details: "Approved Nusrat Jahan for BUET MSc CSE and Merit Assistantship track.",
      createdAt: isoOffsetDays(-14),
    },
    {
      id: 12,
      actorName: kamal.fullName,
      action: "ATLAS_SEED_VERIFIED",
      entityType: "University",
      entityId: buetUni?.id ?? 1,
      details: `Verified Global Academic Atlas catalogue (${universities.length} universities, ${programs.length} programmes, ${academicVenues.length} venues).`,
      createdAt: isoOffsetDays(-20),
    },
  ];

  // 25. Admin AI Config (Matching AiProviderCascadeService & Admin.tsx catalogs)
  const adminAiConfig: AdminAiConfigDto = {
    enabled: true,
    providerOrder: ["gemini", "groq", "openai", "ollama"],
    geminiPrimaryKeyMasked: "AIzaSy••••••9kQ4",
    geminiPrimaryConfigured: true,
    geminiFallbackKeyMasked: "AQ.Ab8R••••••3mVx",
    geminiFallbackConfigured: true,
    groqPrimaryKeyMasked: "gsk_7p••••••W9xL",
    groqPrimaryConfigured: true,
    groqFallbackKeyMasked: null,
    groqFallbackConfigured: false,
    geminiModels: [
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-3-flash-preview",
      "gemini-2.0-flash",
    ],
    availableGeminiCatalog: [
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-3-flash-preview",
      "gemini-3.1-flash-lite-preview",
      "gemini-3.7-flash",
      "gemini-3.7-flash-lite",
      "gemini-3.8-flash",
      "gemini-3.8-flash-lite",
      "gemini-2.0-flash",
      "gemini-2.0-flash-lite",
    ],
    groqModels: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "meta-llama/llama-4-scout-17b-16e-instruct",
    ],
    availableGroqCatalog: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "qwen/qwen3-32b",
      "gemma2-9b-it",
      "mixtral-8x7b-32768",
    ],
    temperature: 0.3,
    timeoutSeconds: 12,
    totalCallsSucceeded: 1482,
    totalFallbacksTriggered: 19,
    lastActiveProvider: "gemini",
    lastActiveModel: "gemini-2.5-flash",
    modelHealth: [
      {
        provider: "gemini",
        model: "gemini-2.5-flash",
        keySlot: "primary",
        coolingDown: false,
        cooldownRemainingSeconds: 0,
        lastError: null,
      },
      {
        provider: "gemini",
        model: "gemini-2.5-flash-lite",
        keySlot: "fallback",
        coolingDown: false,
        cooldownRemainingSeconds: 0,
        lastError: null,
      },
      {
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        keySlot: "primary",
        coolingDown: false,
        cooldownRemainingSeconds: 0,
        lastError: null,
      },
      {
        provider: "groq",
        model: "llama-3.1-8b-instant",
        keySlot: "primary",
        coolingDown: false,
        cooldownRemainingSeconds: 0,
        lastError: null,
      },
    ],
    updatedAt: isoOffsetDays(-1),
  };

  return {
    personas: [...SHOWCASE_PERSONAS],
    users,
    learnerProfiles,
    facultyProfiles,
    scholarlyProfiles,
    preferences,
    subscriptions,
    universities,
    programs,
    scholarships,
    researchProjects,
    facultyMaterials,
    materialReads,
    interviews,
    academicVenues,
    submissionPlans,
    fundingCampaigns,
    fundingPledges,
    fundingNdaUnlocks,
    fundingLabUpdates,
    blogs,
    blogComments,
    blogLikes,
    follows,
    researchCircles,
    forumThreads,
    forumComments,
    resources,
    webinars,
    webinarRegistrations,
    programApplications,
    scholarshipApplications,
    researchRequests,
    savedItems,
    conversations,
    notifications,
    faqs,
    contactMessages,
    auditLogs,
    adminAiConfig,
  };
}
