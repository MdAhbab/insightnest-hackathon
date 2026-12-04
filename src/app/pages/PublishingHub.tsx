import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Columns3,
  Download,
  Edit3,
  FileCode2,
  FileSearch,
  FileText,
  Filter,
  GitBranch,
  Info,
  ListChecks,
  Lock,
  Mail,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Table,
  Tags,
  Target,
  Trash2,
  X,
} from "lucide-react";
import {
  aiBuildRebuttalMatrix,
  type RebuttalMatrixResponse,
} from "../api/aiWorkflowsApi";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import {
  mlClassifyAcademicText,
  type TextClassificationDto,
} from "../api/mlApi";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useSubscription } from "../providers/SubscriptionProvider";
import {
  AcademicVenueDto,
  AssistMode,
  PlanChecklistItemDto,
  PlanMilestoneDto,
  publishingAssist,
  publishingCreatePlan,
  publishingDeletePlan,
  publishingListMyPlans,
  publishingListVenues,
  publishingMatchVenues,
  publishingUpdatePlan,
  ResearcherAssistResponseDto,
  SubmissionPlanDto,
  SubmissionPlanStatus,
  VenueMatchResponseDto,
  VenueMatchResultDto,
  VenueType,
} from "../api/publishingApi";
import { ActionDrawer, Confirm, DField, DGrid, DSection } from "../components/ActionDrawer";
import {
  downloadIcsFile,
  QuartileBadge,
  ScholarlyMarkdown,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import { BezelCard, CleanEmptyState, PillButton, PillLink } from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackLabImageBySeed,
} from "../components/EditorialMedia";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";

type StudioStage = "discover" | "compare" | "toolkit" | "roadmap";
type CascadeRole = "REACH" | "PRIMARY" | "FALLBACK";

interface ManuscriptDraftState {
  title: string;
  abstractText: string;
  keywords: string;
  venueTypeFilter: "" | VenueType;
  openAccessOnly: boolean;
  maxApcInput: string;
  targetVenueId: number | null;
  targetVenueName: string;
  shortlistIds: number[];
  cascadeRoles: Record<number, CascadeRole>;
  assistMode: AssistMode;
  assistNotes: string;
  intakeCollapsed: boolean;
}

const DRAFT_STORAGE_KEY = "insightnest.publishing.draft.v1";
const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const DEFAULT_DRAFT: ManuscriptDraftState = {
  title: "",
  abstractText: "",
  keywords: "",
  venueTypeFilter: "",
  openAccessOnly: false,
  maxApcInput: "",
  targetVenueId: null,
  targetVenueName: "",
  shortlistIds: [],
  cascadeRoles: {},
  assistMode: "ABSTRACT_AUDIT",
  assistNotes: "",
  intakeCollapsed: false,
};

const SAMPLE_MANUSCRIPTS = [
  {
    shortLabel: "Climate",
    title: "Multispectral Sentinel-2 & SAR Fusion for Near-Real-Time Tropical Deforestation Alerts",
    abstractText:
      "Tropical forest loss accelerates regional carbon emissions, yet cloud cover degrades optical satellite monitoring. We propose a lightweight spatiotemporal fusion framework combining Sentinel-1 SAR and Sentinel-2 multispectral earth observation imagery to detect canopy disturbance at 10m resolution. Across 14,200 validation plots in the Amazon and Congo basins, our model improves F1-score by 11.4% over optical baselines while cutting detection latency from 19 days to 4 days.",
    keywords: "remote sensing, satellite imagery, earth observation, deforestation, geospatial",
  },
  {
    shortLabel: "Health",
    title: "Calibrated Early Sepsis Risk Triage from Electronic Health Records in Low-Resource Hospitals",
    abstractText:
      "Early recognition of clinical deterioration remains difficult in resource-constrained wards with sparse laboratory monitoring. We develop an interpretable gradient-boosted clinical decision support pipeline trained on longitudinal electronic health records across 6 hospitals (N=48,300 admissions). External cohort validation achieves 0.89 AUROC and reduces false alarms by 31%, supporting equitable digital health deployment without proprietary hardware.",
    keywords: "digital health, clinical ai, electronic health records, public health, diagnostics",
  },
  {
    shortLabel: "ML",
    title: "Finite-Sample Generalization Bounds for Adaptive Kernel Methods under Distribution Shift",
    abstractText:
      "Modern machine learning systems frequently degrade under covariate shift, yet theoretical guarantees for classical kernel estimators remain loose in finite regimes. We derive tight PAC-Bayesian generalization bounds and an open-source convex optimization solver that adapts kernel bandwidths online. Empirical benchmarks across 18 tabular and scientific datasets confirm a 24% reduction in worst-group error.",
    keywords: "machine learning, statistical learning, kernel methods, optimization, bayesian",
  },
];

const TOOLKIT_MODES: {
  id: AssistMode;
  label: string;
  heading: string;
  helper: string;
  cta: string;
  Icon: typeof FileSearch;
}[] = [
  {
    id: "ABSTRACT_AUDIT",
    label: "Abstract audit",
    heading: "Abstract & structure audit",
    helper: "Check word budget, 5-part structure, quantitative rigor, and scope alignment.",
    cta: "Run abstract audit",
    Icon: FileSearch,
  },
  {
    id: "COVER_LETTER",
    label: "Cover letter",
    heading: "Editor cover letter",
    helper: "Generate a formal, submission-ready cover letter tailored to your target venue.",
    cta: "Draft cover letter",
    Icon: Mail,
  },
  {
    id: "REVIEWER_CRITIQUE",
    label: "Reviewer critique",
    heading: "Simulated Reviewer #2",
    helper: "Surface methodological blind spots and assemble a preemptive rebuttal plan.",
    cta: "Run reviewer critique",
    Icon: MessageSquareWarning,
  },
  {
    id: "KEYWORDS_AND_TITLES",
    label: "Title & keywords",
    heading: "Titles & indexing keywords",
    helper: "Generate 5 focused title alternatives and high-signal indexing terms.",
    cta: "Suggest titles & keywords",
    Icon: Tags,
  },
];

const PIPELINE_STAGES: { id: SubmissionPlanStatus; label: string; shortLabel: string }[] = [
  { id: "PLANNING", label: "Planning", shortLabel: "Plan" },
  { id: "DRAFTING", label: "Drafting", shortLabel: "Draft" },
  { id: "INTERNAL_REVIEW", label: "Internal review", shortLabel: "Review" },
  { id: "SUBMITTED", label: "Submitted", shortLabel: "Submit" },
  { id: "UNDER_REVIEW", label: "Under review", shortLabel: "Peer rev" },
  { id: "REVISION", label: "Revision", shortLabel: "Revise" },
  { id: "ACCEPTED", label: "Accepted", shortLabel: "Accept" },
];

const CASCADE_ROLE_META: Record<
  CascadeRole,
  { label: string; tone: string; bg: string }
> = {
  REACH: {
    label: "Reach",
    tone: "var(--oxford)",
    bg: "color-mix(in srgb, var(--oxford) 11%, var(--paper-raised))",
  },
  PRIMARY: {
    label: "Primary Target",
    tone: "var(--moss)",
    bg: "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
  },
  FALLBACK: {
    label: "Fast Fallback",
    tone: "var(--ink-soft)",
    bg: "var(--paper-deep)",
  },
};

const INPUT_CLASS =
  "mt-1.5 w-full rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-[16px] sm:text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none transition-[border-color,box-shadow] duration-200 focus:border-[var(--oxford)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)]";

function loadDraftFromStorage(): ManuscriptDraftState {
  if (typeof window === "undefined") return DEFAULT_DRAFT;
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return DEFAULT_DRAFT;
    const parsed = JSON.parse(raw) as Partial<ManuscriptDraftState>;
    return {
      ...DEFAULT_DRAFT,
      ...parsed,
      shortlistIds: Array.isArray(parsed.shortlistIds)
        ? parsed.shortlistIds.filter((n): n is number => typeof n === "number").slice(0, 4)
        : [],
      cascadeRoles:
        parsed.cascadeRoles && typeof parsed.cascadeRoles === "object"
          ? parsed.cascadeRoles
          : {},
    };
  } catch {
    return DEFAULT_DRAFT;
  }
}

function saveDraftToStorage(draft: ManuscriptDraftState): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function parseKeywords(raw: string): string[] {
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

function formatAuthorCost(v: AcademicVenueDto): {
  label: string;
  tone: "diamond" | "gold" | "subscription";
} {
  if (v.openAccess) {
    if (v.apcUsd == null || v.apcUsd <= 0) {
      return { label: "Diamond OA ($0)", tone: "diamond" };
    }
    const waiverHint = v.waiverSummary ? " · Waivers" : "";
    return {
      label: `Gold OA ($${v.apcUsd.toLocaleString()}${waiverHint})`,
      tone: "gold",
    };
  }
  if (v.apcUsd != null && v.apcUsd > 0) {
    return {
      label: `$0 Subscription (+$${v.apcUsd.toLocaleString()} optional OA)`,
      tone: "subscription",
    };
  }
  return { label: "$0 Subscription", tone: "subscription" };
}

function defaultTargetDate(venue?: AcademicVenueDto | null): string {
  if (venue?.nextDeadline) {
    const parsed = new Date(`${venue.nextDeadline}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (!Number.isNaN(parsed.getTime()) && parsed >= today) {
      return venue.nextDeadline;
    }
  }
  const d = new Date();
  d.setDate(d.getDate() + 90);
  return d.toISOString().slice(0, 10);
}

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function daysUntilIso(dateIso?: string | null): number {
  if (!dateIso) return 0;
  const target = new Date(`${dateIso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function rebalanceMilestones(
  milestones: PlanMilestoneDto[],
  targetDeadline: string
): PlanMilestoneDto[] {
  if (!milestones.length || !targetDeadline) return milestones;
  const target = new Date(`${targetDeadline.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return milestones;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const totalDays = Math.max(7, Math.round((target.getTime() - today.getTime()) / 86_400_000));

  const pendingIndices = milestones
    .map((m, idx) => (!m.completed ? idx : -1))
    .filter((idx) => idx >= 0);

  if (pendingIndices.length === 0) return milestones;

  const ratios7 = [0.12, 0.28, 0.45, 0.62, 0.78, 0.9, 1.0];

  return milestones.map((m, idx) => {
    if (m.completed) return m;
    const pos = pendingIndices.indexOf(idx);
    const ratio =
      pendingIndices.length === 7
        ? ratios7[pos]
        : pendingIndices.length === 1
        ? 1.0
        : 0.1 + (0.9 * pos) / (pendingIndices.length - 1);
    const offset = Math.max(1, Math.round(totalDays * ratio));
    const due = pos === pendingIndices.length - 1 ? targetDeadline.slice(0, 10) : addDaysIso(today, offset);
    return { ...m, dueDate: due };
  });
}

function buildGuestPreviewPlan(
  draft: ManuscriptDraftState,
  venue: AcademicVenueDto | null
): SubmissionPlanDto {
  const targetDeadline = defaultTargetDate(venue);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const totalSpan = Math.max(14, daysUntilIso(targetDeadline));
  const atPct = (pct: number) => addDaysIso(today, Math.max(1, Math.round(totalSpan * pct)));
  const venueLabel = venue?.name || draft.targetVenueName || "Target Academic Venue";
  const venueType: VenueType = venue?.venueType ?? "JOURNAL";
  const templateHint = venue?.templateFormat
    ? `Format manuscript in ${venue.templateFormat} (${venue.pageOrWordLimit ?? "venue limit"}).`
    : "Apply the official LaTeX or Word style template and verify figure DPI.";

  const milestones: PlanMilestoneDto[] = [
    {
      id: "preview-1",
      phase: "Scope",
      title: "Lock target scope, abstract & contribution claims",
      dueDate: atPct(0.12),
      completed: Boolean(draft.title.trim() && draft.abstractText.trim()),
      tips: `Confirm alignment with ${venueLabel} aims, review model (${venue?.reviewModel ?? "peer review"}), and contribution delta.`,
    },
    {
      id: "preview-2",
      phase: "Experiments",
      title: "Freeze primary experiments, baselines & ablation tables",
      dueDate: atPct(0.32),
      completed: false,
      tips: "Include error bars, statistical significance tests, and compute/data transparency.",
    },
    {
      id: "preview-3",
      phase: "Draft",
      title: "Complete full IMRaD draft & high-resolution figures",
      dueDate: atPct(0.52),
      completed: false,
      tips: templateHint,
    },
    {
      id: "preview-4",
      phase: "Co-authors",
      title: "Circulate internal review draft to co-authors & advisor",
      dueDate: atPct(0.68),
      completed: false,
      tips: "Collect CRediT author contributions, ORCID iDs, and funding acknowledgments.",
    },
    {
      id: "preview-5",
      phase: "Compliance",
      title: "Run double-blind anonymization, ethics & artifact check",
      dueDate: atPct(0.82),
      completed: false,
      tips: "Strip identifying URLs/self-citations if double-blind and archive replication scripts.",
    },
    {
      id: "preview-6",
      phase: "Package",
      title: "Finalize cover letter, highlights & bibliography check",
      dueDate: atPct(0.92),
      completed: false,
      tips: "Verify every citation has DOI/year and abstract stays inside the word cap.",
    },
    {
      id: "preview-7",
      phase: "Submit",
      title: `Submit final manuscript package to ${venueLabel}`,
      dueDate: targetDeadline,
      completed: false,
      tips: "Upload at least 24 hours before portal cutoff to verify compiled PDF proofs.",
    },
  ];

  const checklist: PlanChecklistItemDto[] = [
    { id: "chk-1", label: `Confirm abstract fits ${venue?.pageOrWordLimit ?? "venue word & page cap"}`, checked: false },
    { id: "chk-2", label: "Verify all co-author ORCID iDs and institutional affiliations", checked: false },
    { id: "chk-3", label: `Check ${venue?.reviewModel ?? "peer-review"} anonymization and self-citation rules`, checked: false },
    { id: "chk-4", label: "Attach data/code availability statement and IRB/ethics declaration", checked: false },
    { id: "chk-5", label: "Compile final PDF and inspect every figure, equation, and table reference", checked: false },
  ];

  const completedCount = milestones.filter((m) => m.completed).length;

  return {
    id: -1,
    venueId: venue?.id ?? null,
    venueName: venueLabel,
    venueType,
    manuscriptTitle: draft.title.trim() || "Untitled Research Manuscript",
    abstractText: draft.abstractText.trim(),
    targetDeadline,
    daysRemaining: daysUntilIso(targetDeadline),
    status: "PLANNING",
    completedMilestones: completedCount,
    totalMilestones: milestones.length,
    progressPct: Math.round((completedCount / milestones.length) * 100),
    milestones,
    checklist,
    fallbackVenueName: null,
    coAuthors: null,
    manuscriptUrl: null,
    repositoryUrl: null,
    notes: null,
  };
}

interface ReadinessTelemetry {
  words: number;
  sentences: number;
  avgWordsPerSentence: number;
  targetMinWords: number;
  targetMaxWords: number;
  budgetStatus: "empty" | "brief" | "optimal" | "over";
  structure: {
    key: string;
    label: string;
    present: boolean;
    hint: string;
  }[];
  doubleBlindRequired: boolean;
  blindFlags: string[];
}

function analyzeManuscriptReadiness(
  title: string,
  abstractText: string,
  venue?: AcademicVenueDto | null
): ReadinessTelemetry {
  const words = countWords(abstractText);
  const sentences = abstractText.trim()
    ? abstractText
        .trim()
        .split(/[.!?]+\s*/)
        .filter((s) => s.trim().length > 0).length
    : 0;
  const avgWordsPerSentence = sentences > 0 ? Number((words / sentences).toFixed(1)) : 0;

  let targetMinWords = 140;
  let targetMaxWords = 260;
  const capSource = `${venue?.pageOrWordLimit ?? ""} ${venue?.formattingNotes ?? ""}`;
  const abstractCapMatch = capSource.match(/abstract[^0-9]{0,20}(\d{2,4})\s*words/i);
  if (abstractCapMatch) {
    const cap = Number(abstractCapMatch[1]);
    if (cap >= 80 && cap <= 600) {
      targetMaxWords = cap;
      targetMinWords = Math.max(80, Math.round(cap * 0.55));
    }
  }

  const budgetStatus: ReadinessTelemetry["budgetStatus"] =
    words === 0
      ? "empty"
      : words < targetMinWords
      ? "brief"
      : words > targetMaxWords
      ? "over"
      : "optimal";

  const combined = `${title} ${abstractText}`;
  const lower = abstractText.toLowerCase();

  const structure = [
    {
      key: "context",
      label: "Context",
      present: words >= 18,
      hint: "Open with a 1-sentence domain framing.",
    },
    {
      key: "gap",
      label: "Gap",
      present: /\b(however|yet|challenge|limitation|gap|remains|lack|bottleneck|despite|difficult|sparse|loose|unresolved)\b/i.test(
        lower
      ),
      hint: "Signal the bottleneck existing methods fail to solve.",
    },
    {
      key: "method",
      label: "Method",
      present: /\b(propose|introduce|develop|design|framework|algorithm|model|pipeline|derive|combine|train|evaluate|method|approach)\b/i.test(
        lower
      ),
      hint: "Name the algorithm, pipeline, or study design explicitly.",
    },
    {
      key: "quant",
      label: "Metrics",
      present: /\b\d+(?:\.\d+)?%?\b/.test(abstractText),
      hint: "Anchor findings with sample size N, deltas, or AUROC/F1.",
    },
    {
      key: "impact",
      label: "Impact",
      present: /\b(improve|reduce|achieve|outperform|confirm|enable|support|demonstrate|significant|advance|impact|equitable)\b/i.test(
        lower
      ),
      hint: "Close with a concrete takeaway for the field.",
    },
  ];

  const doubleBlindRequired = Boolean(
    venue?.reviewModel && /double[- ]?blind/i.test(venue.reviewModel)
  );

  const flags = new Set<string>();
  const urlMatches = combined.match(/(?:https?:\/\/\S+|github\.com\/\S+|gitlab\.com\/\S+)/gi);
  if (urlMatches) {
    urlMatches.slice(0, 2).forEach((u) => flags.add(`Non-anonymized URL (${u.slice(0, 32)})`));
  }
  const selfCiteMatches = combined.match(
    /\b(our previous|we previously|in our earlier|our prior work|our lab|our hospital|our institute)\b/gi
  );
  if (selfCiteMatches) {
    selfCiteMatches.slice(0, 2).forEach((m) => flags.add(`Self-identifying phrase ("${m}")`));
  }
  const instMatches = combined.match(
    /\b(grant\s*#?\s*[a-z0-9-]+|funded by|university of\s+[a-z]+|buet|ruet|kuet|eth zurich|mit\b|stanford|oxford|cambridge)\b/gi
  );
  if (instMatches) {
    instMatches.slice(0, 2).forEach((m) => flags.add(`Affiliation or grant clue ("${m}")`));
  }

  return {
    words,
    sentences,
    avgWordsPerSentence,
    targetMinWords,
    targetMaxWords,
    budgetStatus,
    structure,
    doubleBlindRequired,
    blindFlags: Array.from(flags),
  };
}

function extractSuggestedTitles(markdown: string): string[] {
  if (!markdown) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  const lines = markdown.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (!/^\d+\.\s+/.test(line)) continue;

    // Prefer italic or quoted title after a label (e.g., 1. **Method-First:** *Title Here*)
    const italicMatch = line.match(/\*([^*\n]{14,180})\*(?!\*)/g);
    let candidate = "";
    if (italicMatch && italicMatch.length > 0) {
      const lastItalic = italicMatch[italicMatch.length - 1];
      candidate = lastItalic.replace(/^\*|\*$/g, "").trim();
    } else {
      const quoteMatch = line.match(/"([^"\n]{14,180})"/);
      if (quoteMatch) {
        candidate = quoteMatch[1].trim();
      } else {
        const afterColon = line.replace(/^\d+\.\s+/, "").split(/:\s+/);
        if (afterColon.length >= 2) {
          candidate = afterColon.slice(1).join(": ").replace(/\*\*/g, "").trim();
        }
      }
    }

    candidate = candidate.replace(/^["'*`]+|["'*`]+$/g, "").trim();
    const key = candidate.toLowerCase();
    if (
      candidate.length >= 16 &&
      candidate.length <= 180 &&
      !seen.has(key) &&
      !/^(front-load|anchor with|mirror venue|avoid vague|pre-run|draft a crisp)/i.test(candidate)
    ) {
      seen.add(key);
      results.push(candidate);
    }
  }

  return results.slice(0, 5);
}

function triggerTextDownload(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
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

function slugifyFilename(raw: string, fallback: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return clean || fallback;
}

function escapeLatex(raw: string): string {
  return raw
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([%&#_{}$])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function buildLatexSkeleton(
  plan: SubmissionPlanDto,
  venue: AcademicVenueDto | null,
  authorFallback: string,
  keywordsRaw: string
): string {
  const tpl = (venue?.templateFormat ?? "").toLowerCase();
  let docClass = "\\documentclass[11pt,a4paper]{article}";
  let extraComment = "% Standard academic manuscript template";
  if (tpl.includes("ieee")) {
    docClass = "\\documentclass[conference]{IEEEtran}";
    extraComment = `% Prepared for ${venue?.name ?? plan.venueName} (${venue?.templateFormat})`;
  } else if (tpl.includes("acm")) {
    docClass = "\\documentclass[sigconf,anonymous,review]{acmart}";
    extraComment = `% Prepared for ${venue?.name ?? plan.venueName} (${venue?.templateFormat})`;
  } else if (tpl.includes("elsarticle")) {
    docClass = "\\documentclass[preprint,12pt]{elsarticle}";
    extraComment = `% Prepared for ${venue?.name ?? plan.venueName} (${venue?.templateFormat})`;
  } else if (tpl.includes("llncs") || tpl.includes("springer")) {
    docClass = "\\documentclass[runningheads]{llncs}";
    extraComment = `% Prepared for ${venue?.name ?? plan.venueName} (${venue?.templateFormat})`;
  }

  const authors = plan.coAuthors?.trim() || authorFallback || "Corresponding Author";
  const abstractBody =
    plan.abstractText?.trim() ||
    "Insert your structured abstract summarizing context, gap, methodology, quantitative results, and impact.";
  const kwList = parseKeywords(keywordsRaw);

  return [
    extraComment,
    `% Target Venue: ${plan.venueName}`,
    plan.targetDeadline ? `% Target Deadline: ${plan.targetDeadline}` : "% Target Deadline: Rolling",
    venue?.pageOrWordLimit ? `% Venue Cap: ${venue.pageOrWordLimit}` : "% Check official page/word cap",
    docClass,
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage{amsmath,amssymb}",
    "\\usepackage{graphicx}",
    "\\usepackage{booktabs}",
    "\\usepackage{hyperref}",
    "",
    `\\title{${escapeLatex(plan.manuscriptTitle)}}`,
    `\\author{${escapeLatex(authors)}}`,
    `\\date{${plan.targetDeadline || "\\today"}}`,
    "",
    "\\begin{document}",
    "\\maketitle",
    "",
    "\\begin{abstract}",
    escapeLatex(abstractBody),
    "\\end{abstract}",
    "",
    kwList.length > 0
      ? `\\noindent\\textbf{Keywords:} ${escapeLatex(kwList.join(", "))}\n`
      : "",
    "\\section{Introduction}",
    "% Motivate the problem, articulate the gap, and summarize 3 concrete contributions.",
    "",
    "\\section{Related Work}",
    "% Position this work clearly against prior baselines \\cite{baseline2025}.",
    "",
    "\\section{Methodology}",
    "% Formalize the framework, experimental protocol, and evaluation metrics.",
    "",
    "\\section{Results and Discussion}",
    "% Present primary comparisons, ablations, and statistical significance tests.",
    "",
    "\\section{Limitations and Ethical Considerations}",
    "% Document boundary conditions, failure modes, and IRB/ethics disclosures.",
    "",
    "\\section{Conclusion}",
    "% Summarize takeaways and open research directions.",
    "",
    "\\section*{Data and Code Availability}",
    plan.repositoryUrl
      ? `Replication artifacts are maintained at \\url{${plan.repositoryUrl}}.`
      : "% Add anonymized replication archive or Zenodo DOI prior to submission.",
    "",
    "\\bibliographystyle{plain}",
    "\\bibliography{references}",
    "\\end{document}",
    "",
  ].join("\n");
}

function buildBibtexStarter(
  plan: SubmissionPlanDto,
  venue: AcademicVenueDto | null,
  authorFallback: string
): string {
  const year = (plan.targetDeadline ?? new Date().toISOString()).slice(0, 4);
  const key = slugifyFilename(plan.manuscriptTitle, "manuscript").replace(/-/g, "_");
  const authors = (plan.coAuthors?.trim() || authorFallback || "Corresponding Author")
    .split(/,\s*/)
    .join(" and ");
  const entryType = (plan.venueType ?? venue?.venueType) === "CONFERENCE" ? "inproceedings" : "article";
  const venueField = entryType === "inproceedings" ? "booktitle" : "journal";

  return [
    `@${entryType}{${key}_${year},`,
    `  title = {${plan.manuscriptTitle}},`,
    `  author = {${authors}},`,
    `  ${venueField} = {${plan.venueName}},`,
    `  year = {${year}},`,
    venue?.issn ? `  issn = {${venue.issn}},` : null,
    plan.repositoryUrl ? `  url = {${plan.repositoryUrl}},` : null,
    `  note = {Manuscript in preparation via InsightNest Publishing Studio}`,
    `}`,
    "",
    `@article{baseline2025,`,
    `  title = {Primary Comparative Baseline Study},`,
    `  author = {Author, First and Author, Second},`,
    `  journal = {${plan.venueName}},`,
    `  year = {2025},`,
    `  note = {Replace with verified baseline DOI}`,
    `}`,
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function buildMarkdownChecklistExport(plan: SubmissionPlanDto): string {
  const lines: string[] = [
    `# Submission Roadmap: ${plan.manuscriptTitle}`,
    "",
    `- **Target Venue:** ${plan.venueName} (${plan.venueType ?? "JOURNAL"})`,
    `- **Pipeline Stage:** ${PIPELINE_STAGES.find((s) => s.id === plan.status)?.label ?? plan.status}`,
    `- **Target Deadline:** ${plan.targetDeadline ? fmtDate(plan.targetDeadline) : "Rolling"}`,
    plan.fallbackVenueName ? `- **Fallback Venue:** ${plan.fallbackVenueName}` : "",
    plan.coAuthors ? `- **Co-Authors:** ${plan.coAuthors}` : "",
    plan.manuscriptUrl ? `- **Manuscript Draft:** ${plan.manuscriptUrl}` : "",
    plan.repositoryUrl ? `- **Code / Data Repository:** ${plan.repositoryUrl}` : "",
    "",
    "## Milestone Schedule",
    ...plan.milestones.map(
      (m) => `- [${m.completed ? "x" : " "}] **${m.phase}** (${fmtDate(m.dueDate)}): ${m.title}${m.tips ? ` (${m.tips})` : ""}`
    ),
    "",
    "## Pre-Submission Checklist",
    ...plan.checklist.map((c) => `- [${c.checked ? "x" : " "}] ${c.label}`),
  ];

  if (plan.notes?.trim()) {
    lines.push("", "## Notes", plan.notes.trim());
  }

  return lines.filter((l, idx) => l !== "" || (idx > 0 && lines[idx - 1] !== "")).join("\n");
}

function buildRebuttalMarkdownExport(
  matrix: RebuttalMatrixResponse,
  manuscriptTitle: string,
  targetVenue: string
): string {
  const clean = (s: string) => s.replace(/\u2014/g, " - ").replace(/\|/g, "\\|").replace(/\r?\n+/g, " ");
  const lines: string[] = [
    `# Point-by-Point Reviewer Rebuttal: ${manuscriptTitle || "Untitled Manuscript"}`,
    targetVenue ? `**Target Venue:** ${targetVenue}` : "",
    "",
    "## Cover Note to Editor",
    matrix.coverNoteToEditor.replace(/\u2014/g, " - "),
    "",
    "## Executive Summary",
    matrix.executiveSummary.replace(/\u2014/g, " - "),
    "",
    "## Rebuttal Matrix",
    "| Point | Reviewer Concern | Diplomatic Author Response | Manuscript Action |",
    "| :--- | :--- | :--- | :--- |",
    ...matrix.rows.map(
      (r) =>
        `| **${clean(r.pointId)}** (${clean(r.severity)}) | ${clean(r.reviewerConcern)} | ${clean(
          r.diplomaticResponse
        )} | ${clean(r.manuscriptChange)} |`
    ),
    "",
  ];
  return lines.filter((l, idx) => l !== "" || (idx > 0 && lines[idx - 1] !== "")).join("\n");
}

function buildRebuttalLatexExport(
  matrix: RebuttalMatrixResponse,
  manuscriptTitle: string,
  targetVenue: string
): string {
  const cleanTex = (s: string) => escapeLatex(s.replace(/\u2014/g, " - ").replace(/\r?\n+/g, " "));
  return [
    "% Point-by-Point Reviewer Rebuttal Matrix",
    `% Manuscript: ${manuscriptTitle || "Untitled Manuscript"}`,
    targetVenue ? `% Target Venue: ${targetVenue}` : "% Target Venue: Peer-Reviewed Venue",
    "\\documentclass[11pt,a4paper]{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[margin=1in]{geometry}",
    "\\usepackage{booktabs,tabularx}",
    "\\begin{document}",
    `\\section*{Response to Reviewers: ${cleanTex(manuscriptTitle || "Untitled Manuscript")}}`,
    `\\subsection*{Cover Note to Editor}`,
    cleanTex(matrix.coverNoteToEditor),
    "",
    "\\subsection*{Point-by-Point Rebuttal Matrix}",
    "\\renewcommand{\\arraystretch}{1.35}",
    "\\begin{tabularx}{\\textwidth}{@{}l X X X@{}}",
    "\\toprule",
    "\\textbf{Point} & \\textbf{Reviewer Concern} & \\textbf{Diplomatic Author Response} & \\textbf{Manuscript Action} \\\\",
    "\\midrule",
    ...matrix.rows.map(
      (r) =>
        `${cleanTex(r.pointId)} & ${cleanTex(r.reviewerConcern)} & ${cleanTex(
          r.diplomaticResponse
        )} & ${cleanTex(r.manuscriptChange)} \\\\`
    ),
    "\\bottomrule",
    "\\end{tabularx}",
    "\\end{document}",
    "",
  ].join("\n");
}

export default function PublishingHub() {
  const { query } = useRouter();
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const { isSaved, toggle: toggleSaved } = useSavedItems();

  const [draft, setDraft] = useState<ManuscriptDraftState>(loadDraftFromStorage);
  const [stage, setStage] = useState<StudioStage>(() => {
    const qStage = query.get("stage");
    if (qStage === "discover" || qStage === "compare" || qStage === "toolkit" || qStage === "roadmap") {
      return qStage;
    }
    return "discover";
  });

  // Persist draft automatically to localStorage
  useEffect(() => {
    saveDraftToStorage(draft);
  }, [draft]);

  const updateDraft = useCallback(
    (patch: Partial<ManuscriptDraftState> | ((prev: ManuscriptDraftState) => ManuscriptDraftState)) => {
      setDraft((prev) => (typeof patch === "function" ? patch(prev) : { ...prev, ...patch }));
    },
    []
  );

  const navigateStage = useCallback((nextStage: StudioStage, venueId?: number | null) => {
    setStage(nextStage);
    const sp = new URLSearchParams();
    sp.set("stage", nextStage);
    if (venueId != null) sp.set("venue", String(venueId));
    const nextHash = `#/publishing?${sp.toString()}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  }, []);

  // Venue catalogue & matcher state
  const [directoryVenues, setDirectoryVenues] = useState<AcademicVenueDto[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryField, setDirectoryField] = useState("");
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [directoryType, setDirectoryType] = useState<"" | VenueType>("");
  const [savedOnly, setSavedOnly] = useState(false);

  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState("");
  const [matchResult, setMatchResult] = useState<VenueMatchResponseDto | null>(null);
  const [showDirectory, setShowDirectory] = useState(false);

  // Venue Scope & Template Inspection Drawer
  const [inspectedVenue, setInspectedVenue] = useState<AcademicVenueDto | null>(null);

  // Plans state
  const [plans, setPlans] = useState<SubmissionPlanDto[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [plansError, setPlansError] = useState("");
  const [savingPlanId, setSavingPlanId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SubmissionPlanDto | null>(null);
  const [guestPreviewPlan, setGuestPreviewPlan] = useState<SubmissionPlanDto | null>(null);

  // Plan Creation Drawer
  const [planDrawerOpen, setPlanDrawerOpen] = useState(false);
  const [planForm, setPlanForm] = useState({
    venueId: null as number | null,
    venueName: "",
    venueType: "JOURNAL" as VenueType,
    manuscriptTitle: "",
    abstractText: "",
    targetDeadline: defaultTargetDate(null),
    fallbackVenueName: "",
    coAuthors: "",
    manuscriptUrl: "",
    repositoryUrl: "",
    notes: "",
  });
  const [creatingPlan, setCreatingPlan] = useState(false);

  // Toolkit state
  const [assisting, setAssisting] = useState(false);
  const [assistError, setAssistError] = useState("");
  const [assistResult, setAssistResult] = useState<ResearcherAssistResponseDto | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [pushPlanId, setPushPlanId] = useState<number | "">("");
  const [pushingChecks, setPushingChecks] = useState(false);

  // Stage 1: Multinomial Naive Bayes Discipline Classification state
  const [nbClassification, setNbClassification] = useState<TextClassificationDto | null>(null);
  const [nbPending, setNbPending] = useState(false);
  const debouncedDraftTitle = useDebouncedValue(draft.title, 380);
  const debouncedDraftAbstract = useDebouncedValue(draft.abstractText, 380);

  useEffect(() => {
    const abs = debouncedDraftAbstract.trim();
    if (abs.length < 20) {
      setNbClassification(null);
      return;
    }
    let cancelled = false;
    setNbPending(true);
    mlClassifyAcademicText({
      title: debouncedDraftTitle.trim() || undefined,
      text: abs,
    })
      .then((res) => {
        if (!cancelled) setNbClassification(res);
      })
      .catch(() => {
        if (!cancelled) setNbClassification(null);
      })
      .finally(() => {
        if (!cancelled) setNbPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedDraftTitle, debouncedDraftAbstract]);

  // Embedded Agent 4B: Reviewer Point-by-Point Rebuttal Matrix state
  const [reviewerComments, setReviewerComments] = useState("");
  const [rebuttalPending, setRebuttalPending] = useState(false);
  const [rebuttalError, setRebuttalError] = useState("");
  const [rebuttalNeedPro, setRebuttalNeedPro] = useState(false);
  const [rebuttalResult, setRebuttalResult] = useState<RebuttalMatrixResponse | null>(null);

  const runRebuttalMatrix = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!reviewerComments.trim()) {
      setRebuttalNeedPro(false);
      setRebuttalError("Paste Reviewer #1 / #2 comments before building the rebuttal matrix.");
      return;
    }
    if (!session.signedIn) {
      setRebuttalNeedPro(false);
      setRebuttalError("Sign in to generate a structured reviewer rebuttal matrix.");
      return;
    }
    setRebuttalPending(true);
    setRebuttalError("");
    setRebuttalNeedPro(false);
    try {
      const res = await aiBuildRebuttalMatrix({
        manuscriptTitle: draft.title.trim() || "Untitled Research Manuscript",
        abstractText: draft.abstractText.trim() || undefined,
        targetVenue: draft.targetVenueName.trim() || undefined,
        reviewerComments: reviewerComments.trim(),
      });
      setRebuttalResult(res);
      void refreshSubscription();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 402 || err.status === 403) {
          setRebuttalNeedPro(true);
        }
        setRebuttalError(err.message.replace(/\u2014/g, " - "));
      } else {
        setRebuttalError("Could not build rebuttal matrix right now.");
      }
    } finally {
      setRebuttalPending(false);
    }
  };

  const loadDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    try {
      const list = await publishingListVenues();
      setDirectoryVenues(list);
    } catch {
      // Matcher can still operate independently
    } finally {
      setDirectoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  // Sync URL query params (?stage=...&venue=ID) when route changes
  useEffect(() => {
    const qStage = query.get("stage");
    if (qStage === "discover" || qStage === "compare" || qStage === "toolkit" || qStage === "roadmap") {
      setStage(qStage);
    }
    const qVenue = query.get("venue");
    if (qVenue && directoryVenues.length > 0) {
      const idNum = Number(qVenue);
      const found = directoryVenues.find((v) => v.id === idNum);
      if (found) {
        updateDraft({ targetVenueId: found.id, targetVenueName: found.name });
        if (!qStage || qStage === "discover") {
          setInspectedVenue(found);
        }
      }
    }
  }, [query, directoryVenues, updateDraft]);

  const loadPlans = useCallback(async () => {
    if (!session.signedIn) {
      setPlans([]);
      return;
    }
    setPlansLoading(true);
    setPlansError("");
    try {
      const list = await publishingListMyPlans();
      setPlans(list);
      if (list.length > 0) {
        setPushPlanId((prev) => (prev === "" ? list[0].id : prev));
      }
    } catch (e) {
      setPlansError(e instanceof ApiError ? e.message : "Could not load your submission roadmaps.");
    } finally {
      setPlansLoading(false);
    }
  }, [session.signedIn]);

  useEffect(() => {
    if (session.signedIn) {
      loadPlans();
    } else {
      setPlans([]);
    }
  }, [session.signedIn, loadPlans]);

  const venueById = useMemo(() => {
    const map = new Map<number, AcademicVenueDto>();
    directoryVenues.forEach((v) => map.set(v.id, v));
    matchResult?.matches.forEach((m) => map.set(m.venue.id, m.venue));
    return map;
  }, [directoryVenues, matchResult]);

  const matchByVenueId = useMemo(() => {
    const map = new Map<number, VenueMatchResultDto>();
    matchResult?.matches.forEach((m) => map.set(m.venue.id, m));
    return map;
  }, [matchResult]);

  const activeTargetVenue = useMemo(
    () => (draft.targetVenueId != null ? venueById.get(draft.targetVenueId) ?? null : null),
    [draft.targetVenueId, venueById]
  );

  // Sync guest preview plan when guest draft or target venue changes
  useEffect(() => {
    if (session.signedIn) return;
    setGuestPreviewPlan((prev) => {
      const fresh = buildGuestPreviewPlan(draft, activeTargetVenue);
      if (!prev) return fresh;
      return {
        ...prev,
        manuscriptTitle: draft.title.trim() || prev.manuscriptTitle,
        abstractText: draft.abstractText.trim(),
        venueId: activeTargetVenue?.id ?? prev.venueId,
        venueName: activeTargetVenue?.name || draft.targetVenueName || prev.venueName,
        venueType: activeTargetVenue?.venueType ?? prev.venueType,
      };
    });
  }, [session.signedIn, draft.title, draft.abstractText, draft.targetVenueName, activeTargetVenue]);

  const shortlistedVenues = useMemo(
    () =>
      draft.shortlistIds
        .map((id) => venueById.get(id))
        .filter((v): v is AcademicVenueDto => Boolean(v)),
    [draft.shortlistIds, venueById]
  );

  const directoryFields = useMemo(
    () =>
      Array.from(
        new Set(directoryVenues.map((v) => v.field).filter((f): f is string => Boolean(f)))
      ).sort(),
    [directoryVenues]
  );

  const filteredDirectory = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    return directoryVenues.filter((v) => {
      if (directoryType && v.venueType !== directoryType) return false;
      if (directoryField && v.field !== directoryField) return false;
      if (draft.openAccessOnly && !v.openAccess) return false;
      if (savedOnly && !isSaved("VENUE", v.id)) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.shortName.toLowerCase().includes(q) ||
        (v.publisher ?? "").toLowerCase().includes(q) ||
        (v.field ?? "").toLowerCase().includes(q) ||
        (v.subfields ?? "").toLowerCase().includes(q) ||
        (v.indexing ?? "").toLowerCase().includes(q) ||
        (v.issn ?? "").toLowerCase().includes(q) ||
        v.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [directoryVenues, directoryType, directoryField, draft.openAccessOnly, savedOnly, directoryQuery, isSaved]);

  const abstractWordCount = useMemo(() => countWords(draft.abstractText), [draft.abstractText]);
  const parsedKeywords = useMemo(() => parseKeywords(draft.keywords), [draft.keywords]);

  const readiness = useMemo(
    () => analyzeManuscriptReadiness(draft.title, draft.abstractText, activeTargetVenue),
    [draft.title, draft.abstractText, activeTargetVenue]
  );

  const suggestedTitles = useMemo(
    () => (assistResult ? extractSuggestedTitles(assistResult.outputMarkdown) : []),
    [assistResult]
  );

  const loginNextHref = useMemo(() => {
    const targetPath = `/publishing?stage=${stage}${draft.targetVenueId ? `&venue=${draft.targetVenueId}` : ""}`;
    return `#/login?next=${encodeURIComponent(targetPath)}`;
  }, [stage, draft.targetVenueId]);

  const applySample = (sample: (typeof SAMPLE_MANUSCRIPTS)[number]) => {
    updateDraft({
      title: sample.title,
      abstractText: sample.abstractText,
      keywords: sample.keywords,
      intakeCollapsed: false,
    });
    setMatchError("");
    setAssistError("");
    toast(`Loaded ${sample.shortLabel} sample manuscript.`, "info");
  };

  const toggleShortlist = useCallback(
    (venue: AcademicVenueDto) => {
      updateDraft((prev) => {
        const exists = prev.shortlistIds.includes(venue.id);
        if (exists) {
          const nextRoles = { ...prev.cascadeRoles };
          delete nextRoles[venue.id];
          return {
            ...prev,
            shortlistIds: prev.shortlistIds.filter((id) => id !== venue.id),
            cascadeRoles: nextRoles,
          };
        }
        if (prev.shortlistIds.length >= 4) {
          toast("Compare shortlist holds up to 4 venues. Remove one first.", "info");
          return prev;
        }
        const defaultRole: CascadeRole =
          prev.shortlistIds.length === 0
            ? "PRIMARY"
            : prev.shortlistIds.length === 1
            ? "FALLBACK"
            : "REACH";
        return {
          ...prev,
          shortlistIds: [...prev.shortlistIds, venue.id],
          cascadeRoles: { ...prev.cascadeRoles, [venue.id]: prev.cascadeRoles[venue.id] ?? defaultRole },
        };
      });
    },
    [updateDraft, toast]
  );

  const setCascadeRole = (venueId: number, role: CascadeRole) => {
    updateDraft((prev) => ({
      ...prev,
      cascadeRoles: { ...prev.cascadeRoles, [venueId]: role },
    }));
  };

  const handleBookmarkVenue = async (venue: AcademicVenueDto) => {
    if (!session.signedIn) {
      toast("Your draft is saved locally. Sign in to bookmark venues to your dossier.", "info");
      window.location.hash = loginNextHref;
      return;
    }
    const already = isSaved("VENUE", venue.id);
    await toggleSaved("VENUE", venue.id, {
      title: venue.name,
      subtitle: [venue.publisher, venue.quartileOrTier].filter(Boolean).join(" · "),
      deadline: venue.nextDeadline ?? undefined,
      route: `#/publishing?stage=discover&venue=${venue.id}`,
    });
    toast(already ? `Removed ${venue.shortName} from saved venues.` : `Bookmarked ${venue.shortName}.`, "ok");
  };

  const runMatch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft.title.trim() && !draft.abstractText.trim() && !draft.keywords.trim()) {
      setMatchError("Add a manuscript title, abstract, or keywords to rank matching venues.");
      return;
    }
    setMatching(true);
    setMatchError("");
    try {
      const parsedApc = draft.maxApcInput.trim() ? Number(draft.maxApcInput.trim()) : null;
      const res = await publishingMatchVenues({
        title: draft.title.trim() || undefined,
        abstractText: draft.abstractText.trim() || undefined,
        keywords: draft.keywords.trim() || undefined,
        venueType: draft.venueTypeFilter || null,
        openAccessOnly: draft.openAccessOnly,
        maxApcUsd: parsedApc != null && !Number.isNaN(parsedApc) ? parsedApc : null,
        limit: 12,
      });
      setMatchResult(res);
      setShowDirectory(false);
      updateDraft((prev) => ({
        ...prev,
        intakeCollapsed: true,
        targetVenueId: prev.targetVenueId ?? res.matches[0]?.venue.id ?? null,
        targetVenueName: prev.targetVenueName || res.matches[0]?.venue.name || "",
      }));
    } catch (err) {
      setMatchError(err instanceof ApiError ? err.message : "Could not match venues right now. Please try again.");
    } finally {
      setMatching(false);
    }
  };

  const openAuditForVenue = (venue: AcademicVenueDto) => {
    updateDraft({
      targetVenueId: venue.id,
      targetVenueName: venue.name,
      assistMode: "ABSTRACT_AUDIT",
    });
    setInspectedVenue(null);
    navigateStage("toolkit", venue.id);
  };

  const openPlanBuilder = (venue?: AcademicVenueDto | null, fallbackVenue?: AcademicVenueDto | null) => {
    if (!session.signedIn) {
      if (venue) {
        updateDraft({ targetVenueId: venue.id, targetVenueName: venue.name });
      }
      setInspectedVenue(null);
      navigateStage("roadmap", venue?.id ?? null);
      toast("Previewing interactive roadmap. Sign in any time to save it to your account.", "info");
      return;
    }
    const chosen = venue ?? activeTargetVenue;
    setPlanForm({
      venueId: chosen?.id ?? null,
      venueName: chosen?.name ?? draft.targetVenueName ?? "",
      venueType: chosen?.venueType ?? "JOURNAL",
      manuscriptTitle: draft.title.trim() || "Untitled Research Manuscript",
      abstractText: draft.abstractText.trim(),
      targetDeadline: defaultTargetDate(chosen),
      fallbackVenueName: fallbackVenue?.name ?? "",
      coAuthors: session.name || "",
      manuscriptUrl: "",
      repositoryUrl: "",
      notes: "",
    });
    setInspectedVenue(null);
    setPlanDrawerOpen(true);
  };

  const submitNewPlan = async () => {
    if (!planForm.manuscriptTitle.trim()) {
      toast("Please enter a manuscript title.", "err");
      return;
    }
    setCreatingPlan(true);
    try {
      const created = await publishingCreatePlan({
        venueId: planForm.venueId,
        venueName: planForm.venueName.trim() || "Target Academic Venue",
        venueType: planForm.venueType,
        manuscriptTitle: planForm.manuscriptTitle.trim(),
        abstractText: planForm.abstractText.trim(),
        targetDeadline: planForm.targetDeadline || null,
        fallbackVenueName: planForm.fallbackVenueName.trim() || null,
        coAuthors: planForm.coAuthors.trim() || null,
        manuscriptUrl: planForm.manuscriptUrl.trim() || null,
        repositoryUrl: planForm.repositoryUrl.trim() || null,
        notes: planForm.notes.trim() || null,
      });
      setPlans((prev) => [created, ...prev]);
      setPushPlanId(created.id);
      setPlanDrawerOpen(false);
      navigateStage("roadmap", created.venueId ?? null);
      toast(`Submission roadmap created for ${created.venueName}.`, "ok");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not create submission roadmap.", "err");
    } finally {
      setCreatingPlan(false);
    }
  };

  const updatePlan = async (
    planId: number,
    patch: Parameters<typeof publishingUpdatePlan>[1],
    successToast?: string
  ) => {
    if (!session.signedIn) {
      setGuestPreviewPlan((prev) => {
        if (!prev) return prev;
        const nextMilestones = patch.milestones ?? prev.milestones;
        const nextChecklist = patch.checklist ?? prev.checklist;
        const nextDeadline = patch.targetDeadline !== undefined ? patch.targetDeadline : prev.targetDeadline;
        const completed = nextMilestones.filter((m) => m.completed).length;
        return {
          ...prev,
          status: patch.status ?? prev.status,
          manuscriptTitle: patch.manuscriptTitle ?? prev.manuscriptTitle,
          targetDeadline: nextDeadline,
          daysRemaining: daysUntilIso(nextDeadline),
          fallbackVenueName:
            patch.fallbackVenueName !== undefined ? patch.fallbackVenueName : prev.fallbackVenueName,
          coAuthors: patch.coAuthors !== undefined ? patch.coAuthors : prev.coAuthors,
          manuscriptUrl: patch.manuscriptUrl !== undefined ? patch.manuscriptUrl : prev.manuscriptUrl,
          repositoryUrl: patch.repositoryUrl !== undefined ? patch.repositoryUrl : prev.repositoryUrl,
          notes: patch.notes !== undefined ? patch.notes : prev.notes,
          milestones: nextMilestones,
          checklist: nextChecklist,
          completedMilestones: completed,
          totalMilestones: nextMilestones.length,
          progressPct: nextMilestones.length > 0 ? Math.round((completed / nextMilestones.length) * 100) : 0,
        };
      });
      if (successToast) toast(successToast, "ok");
      return;
    }

    setSavingPlanId(planId);
    try {
      const updated = await publishingUpdatePlan(planId, patch);
      setPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (successToast) toast(successToast, "ok");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Failed to save roadmap update.", "err");
    } finally {
      setSavingPlanId(null);
    }
  };

  const confirmDeletePlan = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    try {
      await publishingDeletePlan(targetId);
      setPlans((prev) => prev.filter((p) => p.id !== targetId));
      toast("Submission roadmap removed.", "info");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not delete roadmap.", "err");
    } finally {
      setDeleteTarget(null);
    }
  };

  const runToolkit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft.title.trim() && !draft.abstractText.trim()) {
      setAssistError("Add a manuscript title or abstract before running this lab tool.");
      return;
    }
    setAssisting(true);
    setAssistError("");
    try {
      const res = await publishingAssist({
        mode: draft.assistMode,
        title: draft.title.trim(),
        abstractText: draft.abstractText.trim(),
        venueName: draft.targetVenueName.trim() || undefined,
        notes: draft.assistNotes.trim() || undefined,
      });
      setAssistResult(res);
      setCopiedOutput(false);
    } catch (err) {
      setAssistError(
        err instanceof ApiError ? err.message : "Editorial lab request failed. Please try again."
      );
    } finally {
      setAssisting(false);
    }
  };

  const pushChecksToPlan = async () => {
    if (!assistResult || assistResult.checklistItems.length === 0) return;
    if (!session.signedIn) {
      if (guestPreviewPlan) {
        const existingLower = new Set(guestPreviewPlan.checklist.map((c) => c.label.toLowerCase()));
        const additions: PlanChecklistItemDto[] = assistResult.checklistItems
          .filter((lbl) => !existingLower.has(lbl.toLowerCase()))
          .map((label, idx) => ({
            id: `lab-${Date.now()}-${idx}`,
            label,
            checked: false,
          }));
        if (additions.length === 0) {
          toast("All checks are already in your preview roadmap.", "info");
          return;
        }
        await updatePlan(-1, { checklist: [...guestPreviewPlan.checklist, ...additions] });
        toast(`Added ${additions.length} checks to your preview roadmap.`, "ok");
      }
      return;
    }

    const targetPlan = plans.find((p) => p.id === pushPlanId) ?? plans[0];
    if (!targetPlan) {
      toast("Create a submission roadmap first to attach these checks.", "info");
      openPlanBuilder(activeTargetVenue);
      return;
    }

    const existingLower = new Set(targetPlan.checklist.map((c) => c.label.toLowerCase()));
    const additions: PlanChecklistItemDto[] = assistResult.checklistItems
      .filter((lbl) => !existingLower.has(lbl.toLowerCase()))
      .map((label, idx) => ({
        id: `lab-${Date.now()}-${idx}`,
        label,
        checked: false,
      }));

    if (additions.length === 0) {
      toast("These checks are already on that roadmap.", "info");
      return;
    }

    setPushingChecks(true);
    try {
      await updatePlan(
        targetPlan.id,
        { checklist: [...targetPlan.checklist, ...additions] },
        `Pushed ${additions.length} check${additions.length === 1 ? "" : "s"} to ${targetPlan.venueName} roadmap.`
      );
    } finally {
      setPushingChecks(false);
    }
  };

  const copyText = async (content: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedOutput(true);
      toast(successMessage, "ok");
      window.setTimeout(() => setCopiedOutput(false), 2000);
    } catch {
      toast("Clipboard access is unavailable in this browser.", "info");
    }
  };

  const activeToolkit = TOOLKIT_MODES.find((m) => m.id === draft.assistMode) ?? TOOLKIT_MODES[0];
  const showingDirectory = !matchResult || showDirectory;

  const primaryCascadeVenue = useMemo(
    () =>
      shortlistedVenues.find((v) => draft.cascadeRoles[v.id] === "PRIMARY") ??
      shortlistedVenues[0] ??
      null,
    [shortlistedVenues, draft.cascadeRoles]
  );

  const fallbackCascadeVenue = useMemo(
    () =>
      shortlistedVenues.find(
        (v) => v.id !== primaryCascadeVenue?.id && draft.cascadeRoles[v.id] === "FALLBACK"
      ) ??
      shortlistedVenues.find((v) => v.id !== primaryCascadeVenue?.id) ??
      null,
    [shortlistedVenues, draft.cascadeRoles, primaryCascadeVenue]
  );

  const stageItems: { id: StudioStage; label: string; count?: number | string }[] = [
    {
      id: "discover",
      label: "1. Venue Discovery",
      count: matchResult ? matchResult.matches.length : undefined,
    },
    {
      id: "compare",
      label: "2. Compare Shortlist",
      count: shortlistedVenues.length,
    },
    {
      id: "toolkit",
      label: "3. Readiness & Writing Lab",
    },
    {
      id: "roadmap",
      label: "4. Submission Roadmaps",
      count: session.signedIn ? plans.length : "Preview",
    },
  ];

  return (
    <main id="main-content" className="min-w-0 pb-28">
      {/* Compact Scholarly Studio Masthead with Documentary Publishing Desk Plate */}
      <section className="mx-auto max-w-[1280px] px-5 pt-24 pb-4 sm:px-8 sm:pt-26">
        <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8">
            <h1 className="editorial-display text-3xl text-[var(--ink)] sm:text-[2.65rem]">
              Manuscript publishing studio
            </h1>
            <p className="mt-1 max-w-[64ch] text-sm text-[var(--ink-soft)]">
              Match your draft against {directoryVenues.length || 32} indexed journals and conferences, audit readiness, and schedule submission milestones.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-soft)]">
              <span>Load sample draft:</span>
              {SAMPLE_MANUSCRIPTS.map((s) => (
                <button
                  key={s.shortLabel}
                  type="button"
                  onClick={() => applySample(s)}
                  className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] transition-colors hover:border-[var(--oxford)] hover:bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper-raised))]"
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="relative h-28 w-full overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] sm:h-32">
              <img
                src={EDITORIAL_GALLERY.publishingDesk}
                alt="Editorial desk with manuscript galley proofs, bibliography volumes, and peer-review notes"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = fallbackLabImageBySeed("publishing-studio");
                }}
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3 py-1.5"
              >
                <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                  Q1 / A* venues · LaTeX, BibTeX &amp; .ics export
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 1. Persistent Active Manuscript Dossier Bar */}
        <div className="surface-academic-aura mt-4 rounded-[22px] border border-[var(--rule-strong)] px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
                  Active manuscript dossier
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                  {abstractWordCount} {abstractWordCount === 1 ? "word" : "words"}
                </span>
                {parsedKeywords.length > 0 && (
                  <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                    · {parsedKeywords.length} {parsedKeywords.length === 1 ? "keyword" : "keywords"}
                  </span>
                )}
                {shortlistedVenues.length > 0 && (
                  <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--oxford)] tabular-nums">
                    Shortlist {shortlistedVenues.length}/4
                  </span>
                )}
                {nbClassification && (
                  <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                    Naive Bayes: {nbClassification.primaryDiscipline.replace(/\u2014/g, " - ")} ({Math.round(nbClassification.confidencePercent)}%)
                  </span>
                )}
              </div>

              <div className="mt-1 whitespace-normal break-words text-sm font-semibold leading-snug text-[var(--ink)] sm:text-[15px]">
                {draft.title.trim() || "Describe your working manuscript below to unlock tailored venue fits, audits, and schedules"}
              </div>

              {draft.targetVenueName && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-soft)]">
                  <Target className="h-3.5 w-3.5 shrink-0 text-[var(--moss)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    Target venue: <strong className="text-[var(--ink)]">{draft.targetVenueName}</strong>
                  </span>
                  {activeTargetVenue?.quartileOrTier && (
                    <QuartileBadge tier={activeTargetVenue.quartileOrTier} />
                  )}
                  <button
                    type="button"
                    onClick={() => updateDraft({ targetVenueId: null, targetVenueName: "" })}
                    className="text-[11px] font-medium text-[var(--ink-faint)] underline-offset-2 hover:text-[var(--ink)] hover:underline"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {stage === "discover" && (
                <button
                  type="button"
                  onClick={() => updateDraft({ intakeCollapsed: !draft.intakeCollapsed })}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)]"
                >
                  {draft.intakeCollapsed ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                      <span>Edit intake</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3.5 w-3.5 text-[var(--ink-soft)]" strokeWidth={1.75} />
                      <span>Collapse intake</span>
                    </>
                  )}
                </button>
              )}
              {stage !== "discover" && (
                <button
                  type="button"
                  onClick={() => {
                    updateDraft({ intakeCollapsed: false });
                    navigateStage("discover", draft.targetVenueId);
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)]"
                >
                  <Edit3 className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                  <span>Edit draft</span>
                </button>
              )}
              {draft.title.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    updateDraft({ ...DEFAULT_DRAFT });
                    setMatchResult(null);
                    setAssistResult(null);
                    toast("Cleared active manuscript draft.", "info");
                  }}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-[var(--ink-faint)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 2. Single-Row <ScrollableTabRow> Stage Rail */}
        <div className="mt-4">
          <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5">
            <ScrollableTabRow ariaLabel="Publishing studio stages">
              {stageItems.map((item) => {
                const active = stage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-active={active ? "true" : undefined}
                    onClick={() => navigateStage(item.id, draft.targetVenueId)}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all duration-200 sm:text-sm ${
                      active
                        ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                        : "text-[var(--ink-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.count !== undefined && (
                      <span
                        className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-semibold tabular-nums ${
                          active
                            ? "bg-[color-mix(in_srgb,var(--oxford)_14%,var(--paper-deep))] text-[var(--oxford)]"
                            : "bg-[var(--paper-raised)] text-[var(--ink-soft)]"
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>
        </div>
      </section>

      {/* Main Stage Content */}
      <section className="mx-auto max-w-[1280px] px-5 pt-2 sm:px-8">
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* STAGE 1: VENUE DISCOVERY                                           */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {stage === "discover" && (
          <motion.div
            key="stage-discover"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: FLUID_EASE }}
            className="space-y-6"
          >
            {/* Compact 2-Column Above-the-Fold Intake Card (collapses neatly once matched) */}
            {!draft.intakeCollapsed && (
              <BezelCard innerClassName="p-5 sm:p-6">
                <form onSubmit={runMatch} className="grid gap-5 lg:grid-cols-12">
                  {/* Left Column: Auto-wrap Title + Keywords + Inline Filters */}
                  <div className="space-y-3.5 lg:col-span-5">
                    <div>
                      <label htmlFor="pub-title" className="block text-xs font-semibold text-[var(--ink-soft)]">
                        Working manuscript title
                      </label>
                      <textarea
                        id="pub-title"
                        rows={2}
                        value={draft.title}
                        onChange={(e) => updateDraft({ title: e.target.value })}
                        placeholder="e.g. Multispectral Sentinel-2 & SAR Fusion for Tropical Forest Alerts"
                        className={`${INPUT_CLASS} min-h-[68px] resize-y leading-snug`}
                      />
                    </div>

                    <div>
                      <label htmlFor="pub-keywords" className="block text-xs font-semibold text-[var(--ink-soft)]">
                        Keywords (comma-separated)
                      </label>
                      <input
                        id="pub-keywords"
                        value={draft.keywords}
                        onChange={(e) => updateDraft({ keywords: e.target.value })}
                        placeholder="e.g. remote sensing, clinical ai, optimization"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="pub-vtype" className="block text-xs font-semibold text-[var(--ink-soft)]">
                          Venue type
                        </label>
                        <select
                          id="pub-vtype"
                          value={draft.venueTypeFilter}
                          onChange={(e) => updateDraft({ venueTypeFilter: e.target.value as "" | VenueType })}
                          className={INPUT_CLASS}
                        >
                          <option value="">All venues</option>
                          <option value="JOURNAL">Journals only</option>
                          <option value="CONFERENCE">Conferences only</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="pub-apc" className="block text-xs font-semibold text-[var(--ink-soft)]">
                          Max APC budget (USD)
                        </label>
                        <input
                          id="pub-apc"
                          type="number"
                          min={0}
                          step={250}
                          value={draft.maxApcInput}
                          onChange={(e) => updateDraft({ maxApcInput: e.target.value })}
                          placeholder="Any (0 = free OA)"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 pt-0.5 text-xs font-medium text-[var(--ink)]">
                      <input
                        type="checkbox"
                        checked={draft.openAccessOnly}
                        onChange={(e) => updateDraft({ openAccessOnly: e.target.checked })}
                        className="h-4 w-4 rounded accent-[var(--oxford)]"
                      />
                      <span>Open Access venues only</span>
                    </label>
                  </div>

                  {/* Right Column: Abstract + Live Word Counter + Primary CTA */}
                  <div className="flex flex-col lg:col-span-7">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="pub-abstract" className="text-xs font-semibold text-[var(--ink-soft)]">
                        Abstract or research summary
                      </label>
                      <span
                        className="font-mono text-[11px] font-medium tabular-nums"
                        style={{
                          color:
                            abstractWordCount === 0
                              ? "var(--ink-faint)"
                              : abstractWordCount >= 140 && abstractWordCount <= 260
                              ? "var(--moss)"
                              : "var(--oxford)",
                        }}
                      >
                        {abstractWordCount} words · Target 150-250
                      </span>
                    </div>
                    <textarea
                      id="pub-abstract"
                      rows={5}
                      value={draft.abstractText}
                      onChange={(e) => updateDraft({ abstractText: e.target.value })}
                      placeholder="Paste your draft abstract, core methods, dataset scale, and headline metrics..."
                      className={`${INPUT_CLASS} min-h-[148px] flex-1 resize-y leading-relaxed`}
                    />

                    {/* Live Multinomial Naive Bayes Discipline Classification Badge */}
                    {(nbClassification || nbPending) && (
                      <div className="mt-3 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/70 px-3.5 py-2.5 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
                              Multinomial Naive Bayes discipline
                            </span>
                            {nbClassification ? (
                              <span className="rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[var(--paper-raised)] px-2.5 py-0.5 font-semibold text-[var(--ink)]">
                                {nbClassification.primaryDiscipline.replace(/\u2014/g, " - ")}
                              </span>
                            ) : (
                              <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                                Classifying abstract...
                              </span>
                            )}
                          </div>
                          {nbClassification && (
                            <span className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              {Math.round(nbClassification.confidencePercent)}% confidence
                            </span>
                          )}
                        </div>

                        {nbClassification && nbClassification.suggestedTags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-[var(--ink-faint)]">
                              Suggested indexing terms:
                            </span>
                            {nbClassification.suggestedTags.slice(0, 5).map((tag) => {
                              const exists = parsedKeywords.some(
                                (k) => k.toLowerCase() === tag.toLowerCase()
                              );
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => {
                                    if (exists) return;
                                    updateDraft((prev) => ({
                                      ...prev,
                                      keywords: prev.keywords.trim()
                                        ? `${prev.keywords.trim()}, ${tag}`
                                        : tag,
                                    }));
                                    toast(`Added "${tag}" to manuscript keywords.`, "ok");
                                  }}
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                                    exists
                                      ? "bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                                      : "border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                                  }`}
                                >
                                  {exists ? `✓ ${tag}` : `+ ${tag}`}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {matchError && (
                      <div
                        role="alert"
                        className="mt-3 rounded-xl bg-[color-mix(in_srgb,var(--oxblood)_9%,transparent)] px-3.5 py-2.5 text-xs font-medium text-[var(--oxblood)] ring-1 ring-[color-mix(in_srgb,var(--oxblood)_25%,transparent)]"
                      >
                        {matchError}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-[var(--ink-faint)]">
                        Draft auto-saves in this browser across stages and sign-in.
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <PillButton
                          type="button"
                          variant="ghost"
                          withIcon={false}
                          onClick={() => navigateStage("toolkit", draft.targetVenueId)}
                        >
                          Open Readiness Lab
                        </PillButton>
                        <PillButton type="submit" disabled={matching} variant="accent">
                          {matching ? "Ranking venues..." : "Rank Matching Venues"}
                        </PillButton>
                      </div>
                    </div>
                  </div>
                </form>
              </BezelCard>
            )}

            {/* Results OR Curated Directory */}
            {matchResult && !showingDirectory ? (
              <section aria-label="Ranked venue matches" className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="serif !text-2xl font-medium text-[var(--ink)]">
                      Top {matchResult.matches.length} matched venues
                    </h2>
                    <p className="mt-1 !text-sm text-[var(--ink-soft)]">
                      Ranked across {matchResult.totalCandidatesEvaluated} indexed journals and conferences.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateDraft({ intakeCollapsed: false })}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)]"
                    >
                      Refine query
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDirectory(true)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
                    >
                      Browse all {directoryVenues.length || 32} venues
                    </button>
                  </div>
                </div>

                {matchResult.matches.length === 0 ? (
                  <CleanEmptyState
                    title="No venues matched all active constraints"
                    description="Your Open Access or max APC budget excluded the closest subject matches. Clear filters and re-rank."
                    action={
                      <PillButton
                        variant="ghost"
                        onClick={() => {
                          updateDraft({
                            venueTypeFilter: "",
                            openAccessOnly: false,
                            maxApcInput: "",
                            intakeCollapsed: false,
                          });
                        }}
                      >
                        Reset constraints
                      </PillButton>
                    }
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {matchResult.matches.map((m) => (
                      <ScholarlyVenueCard
                        key={m.venue.id}
                        venue={m.venue}
                        match={m}
                        saved={isSaved("VENUE", m.venue.id)}
                        inCompare={draft.shortlistIds.includes(m.venue.id)}
                        isTarget={draft.targetVenueId === m.venue.id}
                        onToggleSave={() => handleBookmarkVenue(m.venue)}
                        onToggleCompare={() => toggleShortlist(m.venue)}
                        onInspect={() => setInspectedVenue(m.venue)}
                        onAudit={() => openAuditForVenue(m.venue)}
                        onBuildPlan={() => openPlanBuilder(m.venue)}
                      />
                    ))}
                  </div>
                )}
              </section>
            ) : (
              <section aria-label="Curated venue directory" className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="serif !text-2xl font-medium text-[var(--ink)]">
                      Curated scholarly venue directory
                    </h2>
                    <p className="mt-1 !text-sm text-[var(--ink-soft)]">
                      Showing {filteredDirectory.length} of {directoryVenues.length} indexed journals and conferences.
                    </p>
                  </div>
                  {matchResult && (
                    <PillButton
                      variant="primary"
                      withIcon={false}
                      onClick={() => setShowDirectory(false)}
                    >
                      Back to {matchResult.matches.length} ranked matches
                    </PillButton>
                  )}
                </div>

                {/* Unified Filter Bar */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div
                    role="group"
                    aria-label="Filter by venue type"
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1"
                  >
                    {(
                      [
                        ["", "All"],
                        ["JOURNAL", "Journals"],
                        ["CONFERENCE", "Conferences"],
                      ] as const
                    ).map(([val, label]) => {
                      const active = directoryType === val;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setDirectoryType(val)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                              : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-faint)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      aria-label="Search venues by title, ISSN, indexing, or topic"
                      value={directoryQuery}
                      onChange={(e) => setDirectoryQuery(e.target.value)}
                      placeholder="Search venue, ISSN, indexing..."
                      className="min-h-10 w-full rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] pl-10 pr-4 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:border-[var(--oxford)]"
                    />
                  </div>

                  <div className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5">
                    <Filter className="h-3.5 w-3.5 text-[var(--ink-faint)]" strokeWidth={1.75} aria-hidden="true" />
                    <select
                      aria-label="Filter directory by discipline"
                      value={directoryField}
                      onChange={(e) => setDirectoryField(e.target.value)}
                      className="bg-transparent text-xs font-medium text-[var(--ink)] outline-none"
                    >
                      <option value="">All disciplines</option>
                      {directoryFields.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  {session.signedIn && (
                    <button
                      type="button"
                      onClick={() => setSavedOnly((v) => !v)}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                        savedOnly
                          ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                          : "border-[var(--rule-strong)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Saved only</span>
                    </button>
                  )}
                </div>

                {directoryLoading ? (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {[0, 1, 2, 3].map((i) => (
                      <BezelCard key={i} innerClassName="p-5">
                        <div className="space-y-3 motion-safe:animate-pulse">
                          <div className="h-4 w-28 rounded-full bg-[var(--paper-deep)]" />
                          <div className="h-5 w-3/4 rounded-lg bg-[var(--paper-deep)]" />
                          <div className="h-3.5 w-1/2 rounded-lg bg-[var(--paper-deep)]" />
                        </div>
                      </BezelCard>
                    ))}
                  </div>
                ) : filteredDirectory.length === 0 ? (
                  <CleanEmptyState
                    title="No venues match your current filters"
                    description="Try clearing the search term, switching to All venues, or removing the saved-only toggle."
                    action={
                      <PillButton
                        variant="ghost"
                        onClick={() => {
                          setDirectoryQuery("");
                          setDirectoryField("");
                          setDirectoryType("");
                          setSavedOnly(false);
                          updateDraft({ openAccessOnly: false });
                        }}
                      >
                        Clear filters
                      </PillButton>
                    }
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {filteredDirectory.map((v) => (
                      <ScholarlyVenueCard
                        key={v.id}
                        venue={v}
                        match={matchByVenueId.get(v.id)}
                        saved={isSaved("VENUE", v.id)}
                        inCompare={draft.shortlistIds.includes(v.id)}
                        isTarget={draft.targetVenueId === v.id}
                        onToggleSave={() => handleBookmarkVenue(v)}
                        onToggleCompare={() => toggleShortlist(v)}
                        onInspect={() => setInspectedVenue(v)}
                        onAudit={() => openAuditForVenue(v)}
                        onBuildPlan={() => openPlanBuilder(v)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
          </motion.div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* STAGE 2: COMPARE SHORTLIST & CASCADE STRATEGY                      */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {stage === "compare" && (
          <motion.div
            key="stage-compare"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: FLUID_EASE }}
            className="space-y-6"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="serif !text-2xl font-medium text-[var(--ink)]">
                  Compare shortlist &amp; cascade strategy
                </h2>
                <p className="mt-1 !text-sm text-[var(--ink-soft)]">
                  Evaluate up to 4 candidate venues side-by-side, tag Reach, Primary Target, and Fast Fallback tiers, and launch a cascading roadmap.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {shortlistedVenues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateDraft({ shortlistIds: [], cascadeRoles: {} })}
                    className="inline-flex min-h-9 items-center rounded-full border border-[var(--rule-strong)] px-3.5 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  >
                    Clear shortlist
                  </button>
                )}
                <PillButton
                  variant="ghost"
                  withIcon={false}
                  onClick={() => navigateStage("discover", draft.targetVenueId)}
                >
                  + Add venues from Discovery
                </PillButton>
              </div>
            </div>

            {/* 1-Click Target + Fallback Cascade Banner */}
            {primaryCascadeVenue && (
              <div className="surface-academic-aura rounded-[22px] border border-[var(--rule-strong)] p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--oxford)]">
                      <GitBranch className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Active cascade strategy</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink)]">
                      <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_14%,var(--paper-raised))] px-2.5 py-0.5 text-xs font-semibold text-[var(--moss)]">
                        Primary Target
                      </span>
                      <strong>{primaryCascadeVenue.name}</strong>
                      {fallbackCascadeVenue && (
                        <>
                          <ArrowRight className="h-4 w-4 text-[var(--ink-faint)]" aria-hidden="true" />
                          <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink-soft)]">
                            Fast Fallback
                          </span>
                          <strong>{fallbackCascadeVenue.name}</strong>
                        </>
                      )}
                    </div>
                    <p className="!text-xs text-[var(--ink-soft)]">
                      Builds a 7-milestone roadmap for {primaryCascadeVenue.shortName}
                      {fallbackCascadeVenue
                        ? ` with ${fallbackCascadeVenue.shortName} pre-linked as your immediate transfer fallback.`
                        : ". Tag a second venue as Fast Fallback to pre-link your transfer plan."}
                    </p>
                  </div>

                  <PillButton
                    variant="accent"
                    onClick={() => openPlanBuilder(primaryCascadeVenue, fallbackCascadeVenue)}
                  >
                    {fallbackCascadeVenue
                      ? "Build Target + Fallback Roadmap"
                      : `Build ${primaryCascadeVenue.shortName} Roadmap`}
                  </PillButton>
                </div>
              </div>
            )}

            {shortlistedVenues.length === 0 ? (
              <BezelCard innerClassName="p-6 sm:p-8 space-y-6">
                <div className="text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--oxford)]">
                    <Scale className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <h3 className="serif mt-4 text-xl font-medium text-[var(--ink)]">
                    Your comparison shortlist is empty
                  </h3>
                  <p className="mx-auto mt-2 max-w-[52ch] !text-sm text-[var(--ink-soft)]">
                    Select 2 to 4 journals or conferences using the + Compare toggle in Venue Discovery, or pick quick candidates below.
                  </p>
                </div>

                {directoryVenues.length > 0 && (
                  <div className="border-t border-[var(--rule)] pt-5">
                    <div className="text-xs font-semibold text-[var(--ink-soft)]">
                      Quick-add from {(matchResult?.matches.length ?? 0) > 0 ? "your top matches" : "curated venues"}:
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(matchResult?.matches.length
                        ? matchResult.matches.slice(0, 6).map((m) => m.venue)
                        : directoryVenues.slice(0, 6)
                      ).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => toggleShortlist(v)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{v.shortName}</span>
                          {v.quartileOrTier && (
                            <span className="font-mono text-[10.5px] text-[var(--ink-faint)]">
                              {v.quartileOrTier}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </BezelCard>
            ) : (
              <BezelCard innerClassName="p-0 overflow-hidden">
                <div className="ledger-scroll overflow-x-auto">
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[var(--rule-strong)] bg-[var(--paper-deep)]">
                        <th className="sticky left-0 z-10 w-[168px] min-w-[152px] border-r border-[var(--rule)] bg-[var(--paper-deep)] px-4 py-4 font-mono text-xs font-semibold text-[var(--ink-faint)]">
                          Criterion
                        </th>
                        {shortlistedVenues.map((v) => {
                          const role = draft.cascadeRoles[v.id] ?? "PRIMARY";
                          const meta = CASCADE_ROLE_META[role];
                          return (
                            <th key={v.id} className="min-w-[210px] px-4 py-4 align-top">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span
                                    className="inline-flex rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold"
                                    style={{ color: meta.tone, background: meta.bg }}
                                  >
                                    {meta.label}
                                  </span>
                                  <div className="serif mt-1.5 text-base font-medium leading-snug text-[var(--ink)]">
                                    {v.name}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[11px] text-[var(--ink-faint)]">
                                    {v.shortName}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleShortlist(v)}
                                  aria-label={`Remove ${v.name} from shortlist`}
                                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink-faint)] hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
                                >
                                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                                </button>
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-[var(--rule)]">
                      {/* Row 1: Fit Score */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Fit Score
                        </th>
                        {shortlistedVenues.map((v) => {
                          const m = matchByVenueId.get(v.id);
                          return (
                            <td key={v.id} className="px-4 py-3.5 align-top">
                              {m ? (
                                <span
                                  className="inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                                  style={{
                                    color: m.fitScore >= 78 ? "var(--moss)" : "var(--oxford)",
                                    background:
                                      m.fitScore >= 78
                                        ? "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))"
                                        : "color-mix(in srgb, var(--oxford) 11%, var(--paper-raised))",
                                  }}
                                >
                                  {m.fitScore}% match
                                </span>
                              ) : (
                                <span className="text-xs text-[var(--ink-faint)]">Not ranked yet</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>

                      {/* Row 2: Type & Publisher */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Type &amp; Publisher
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top text-xs text-[var(--ink)]">
                            <div className="font-semibold">
                              {v.venueType === "CONFERENCE" ? "Conference" : "Journal"}
                            </div>
                            <div className="mt-0.5 text-[var(--ink-soft)]">
                              {v.publisher || "Independent society"}
                            </div>
                          </td>
                        ))}
                      </tr>

                      {/* Row 3: Tier & Impact */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Tier &amp; Impact
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top space-y-1.5">
                            {v.quartileOrTier && <QuartileBadge tier={v.quartileOrTier} />}
                            {v.impactMetric && (
                              <div className="font-mono text-xs text-[var(--ink)] tabular-nums">
                                {v.impactMetric}
                              </div>
                            )}
                            {v.acceptanceRatePct != null && (
                              <div className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                                Acceptance ~{v.acceptanceRatePct}%
                              </div>
                            )}
                          </td>
                        ))}
                      </tr>

                      {/* Row 4: ISSN & Indexing */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          ISSN &amp; Indexing
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top font-mono text-xs">
                            <div className="text-[var(--ink)]">{v.issn || "Proceedings / N/A"}</div>
                            <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
                              {v.indexing || "Standard bibliographic index"}
                            </div>
                          </td>
                        ))}
                      </tr>

                      {/* Row 5: Author Fee & Waiver Policy */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Author Fee &amp; Waivers
                        </th>
                        {shortlistedVenues.map((v) => {
                          const cost = formatAuthorCost(v);
                          return (
                            <td key={v.id} className="px-4 py-3.5 align-top text-xs">
                              <div
                                className="font-semibold"
                                style={{ color: cost.tone === "diamond" ? "var(--moss)" : "var(--ink)" }}
                              >
                                {cost.label}
                              </div>
                              <div className="mt-1 text-[11px] leading-relaxed text-[var(--ink-soft)]">
                                {v.waiverSummary || "Check publisher LMIC & institutional fee waivers."}
                              </div>
                            </td>
                          );
                        })}
                      </tr>

                      {/* Row 6: Turnaround & Review Model */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Turnaround &amp; Review
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top text-xs">
                            <div className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                              {v.avgReviewWeeks != null ? `~${v.avgReviewWeeks} weeks` : "Varies"}
                            </div>
                            <div className="mt-0.5 text-[var(--ink-soft)]">
                              {v.reviewModel || "Peer-reviewed"}
                            </div>
                          </td>
                        ))}
                      </tr>

                      {/* Row 7: Page / Word Cap & Template */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Cap &amp; LaTeX Template
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top text-xs">
                            <div className="text-[var(--ink)]">{v.pageOrWordLimit || "See author guide"}</div>
                            <div className="mt-0.5 font-mono text-[11px] text-[var(--oxford)]">
                              {v.templateFormat || "Standard LaTeX / DOCX"}
                            </div>
                          </td>
                        ))}
                      </tr>

                      {/* Row 8: Abstract & Paper Deadlines */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Deadlines
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top font-mono text-xs tabular-nums">
                            {v.abstractDeadline && (
                              <div className="text-[var(--ink-soft)]">
                                Abstract: {fmtDate(v.abstractDeadline)}
                              </div>
                            )}
                            <div className="font-semibold text-[var(--ink)]">
                              Paper: {v.nextDeadline ? fmtDate(v.nextDeadline) : "Rolling"}
                            </div>
                          </td>
                        ))}
                      </tr>

                      {/* Row 9: Cascade Tier Tagger */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Cascade Role
                        </th>
                        {shortlistedVenues.map((v) => {
                          const currentRole = draft.cascadeRoles[v.id] ?? "PRIMARY";
                          return (
                            <td key={v.id} className="px-4 py-3.5 align-top">
                              <div className="flex flex-wrap gap-1.5">
                                {(["REACH", "PRIMARY", "FALLBACK"] as CascadeRole[]).map((role) => {
                                  const active = currentRole === role;
                                  return (
                                    <button
                                      key={role}
                                      type="button"
                                      onClick={() => setCascadeRole(v.id, role)}
                                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                        active
                                          ? "bg-[var(--oxford)] text-white"
                                          : "border border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                                      }`}
                                    >
                                      {CASCADE_ROLE_META[role].label}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>

                      {/* Row 10: Actions */}
                      <tr>
                        <th className="sticky left-0 z-10 border-r border-[var(--rule)] bg-[var(--paper-raised)] px-4 py-3.5 text-xs font-semibold text-[var(--ink-soft)]">
                          Next Steps
                        </th>
                        {shortlistedVenues.map((v) => (
                          <td key={v.id} className="px-4 py-3.5 align-top">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => openAuditForVenue(v)}
                                className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                              >
                                Audit Draft
                              </button>
                              <button
                                type="button"
                                onClick={() => openPlanBuilder(v, fallbackCascadeVenue?.id !== v.id ? fallbackCascadeVenue : null)}
                                className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] px-3 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:bg-[var(--oxford)] hover:text-white transition-colors"
                              >
                                Build Roadmap
                              </button>
                            </div>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </BezelCard>
            )}
          </motion.div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* STAGE 3: READINESS & WRITING LAB                                   */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {stage === "toolkit" && (
          <motion.div
            key="stage-toolkit"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: FLUID_EASE }}
            className="space-y-6"
          >
            {/* Instant Client-Side Telemetry Strip */}
            <div className="grid gap-4 lg:grid-cols-3">
              {/* Telemetry 1: Word Budget */}
              <BezelCard innerClassName="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ink-faint)]">
                    Word budget &amp; cadence
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                    style={{
                      color:
                        readiness.budgetStatus === "optimal"
                          ? "var(--moss)"
                          : readiness.budgetStatus === "over"
                          ? "var(--oxblood)"
                          : "var(--oxford)",
                      background:
                        readiness.budgetStatus === "optimal"
                          ? "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))"
                          : readiness.budgetStatus === "over"
                          ? "color-mix(in srgb, var(--oxblood) 12%, var(--paper-raised))"
                          : "color-mix(in srgb, var(--oxford) 11%, var(--paper-raised))",
                    }}
                  >
                    {readiness.budgetStatus === "empty"
                      ? "Add abstract"
                      : readiness.budgetStatus === "optimal"
                      ? "On target"
                      : readiness.budgetStatus === "brief"
                      ? "Brief"
                      : "Over cap"}
                  </span>
                </div>
                <div className="mt-2.5 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--ink)]">
                    {readiness.words}
                  </span>
                  <span className="text-xs text-[var(--ink-soft)]">
                    words (target {readiness.targetMinWords}-{readiness.targetMaxWords})
                  </span>
                </div>
                <p className="mt-1.5 !text-xs text-[var(--ink-faint)]">
                  {readiness.sentences > 0
                    ? `${readiness.sentences} sentences · ${readiness.avgWordsPerSentence} words/sentence`
                    : "Paste your abstract to measure cadence."}
                  {activeTargetVenue?.pageOrWordLimit ? ` · Full paper: ${activeTargetVenue.pageOrWordLimit}` : ""}
                </p>
              </BezelCard>

              {/* Telemetry 2: 5-Part IMRaD Structure */}
              <BezelCard innerClassName="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ink-faint)]">
                    5-part IMRaD check
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                    {readiness.structure.filter((s) => s.present).length}/5 present
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {readiness.structure.map((part) => (
                    <span
                      key={part.key}
                      title={part.hint}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                      style={{
                        color: part.present ? "var(--moss)" : "var(--ink-soft)",
                        background: part.present
                          ? "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))"
                          : "var(--paper-deep)",
                      }}
                    >
                      {part.present ? (
                        <Check className="h-3 w-3" strokeWidth={2.2} />
                      ) : (
                        <Info className="h-3 w-3 opacity-60" strokeWidth={1.75} />
                      )}
                      {part.label}
                    </span>
                  ))}
                </div>
                <p className="mt-2 !text-xs text-[var(--ink-faint)]">
                  {readiness.structure.find((s) => !s.present)?.hint ??
                    "All five scholarly abstract elements are clearly signaled."}
                </p>
              </BezelCard>

              {/* Telemetry 3: Double-Blind Self-Citation Check */}
              <BezelCard innerClassName="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--ink-faint)]">
                    Double-blind scan
                  </span>
                  <span className="font-mono text-[11px] text-[var(--ink-soft)]">
                    {activeTargetVenue?.reviewModel || "General check"}
                  </span>
                </div>
                <div className="mt-2.5 flex items-start gap-2.5">
                  {readiness.blindFlags.length === 0 ? (
                    <>
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--moss)]" strokeWidth={1.75} />
                      <div className="text-xs leading-relaxed text-[var(--ink-soft)]">
                        <strong className="text-[var(--ink)]">No identity leaks detected</strong> in title or abstract.
                        {readiness.doubleBlindRequired && " Ready for double-blind review screening."}
                      </div>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxblood)]" strokeWidth={1.75} />
                      <div className="space-y-1 text-xs">
                        <div className="font-semibold text-[var(--oxblood)]">
                          {readiness.blindFlags.length} anonymization warning
                          {readiness.blindFlags.length === 1 ? "" : "s"}
                        </div>
                        <ul className="space-y-0.5 text-[11px] text-[var(--ink-soft)]">
                          {readiness.blindFlags.map((flag) => (
                            <li key={flag}>· {flag}</li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                </div>
              </BezelCard>
            </div>

            {/* Mode Selector in <ScrollableTabRow> */}
            <div className="max-w-full rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5">
              <ScrollableTabRow ariaLabel="Writing lab editorial modes">
                {TOOLKIT_MODES.map((m) => {
                  const active = draft.assistMode === m.id;
                  const ToolIcon = m.Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-active={active ? "true" : undefined}
                      onClick={() => updateDraft({ assistMode: m.id })}
                      className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all sm:text-sm ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                          : "text-[var(--ink-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <ToolIcon
                        className={`h-4 w-4 shrink-0 ${active ? "text-[var(--oxford)]" : ""}`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </ScrollableTabRow>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
              {/* Lab Input Card */}
              <BezelCard className="sticky-rail" innerClassName="p-5 sm:p-6">
                <form onSubmit={runToolkit} className="space-y-4">
                  <div>
                    <h2 className="serif !text-xl font-medium text-[var(--ink)]">{activeToolkit.heading}</h2>
                    <p className="mt-1 !text-xs text-[var(--ink-soft)]">{activeToolkit.helper}</p>
                  </div>

                  {!session.signedIn && (
                    <div className="rounded-xl border border-[color-mix(in_srgb,var(--oxford)_22%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_7%,var(--paper-raised))] px-3.5 py-2.5 text-xs text-[var(--ink-soft)]">
                      Guest preview active: runs deterministic editorial checks immediately.{" "}
                      <a
                        href={loginNextHref}
                        className="font-semibold text-[var(--oxford)] underline underline-offset-2"
                      >
                        Sign in
                      </a>{" "}
                      to unlock Gemini synthesis and save checks to roadmaps.
                    </div>
                  )}

                  <div>
                    <label htmlFor="tk-venue-select" className="block text-xs font-semibold text-[var(--ink-soft)]">
                      Bind to venue (optional)
                    </label>
                    <select
                      id="tk-venue-select"
                      value={draft.targetVenueId ?? ""}
                      onChange={(e) => {
                        const id = e.target.value ? Number(e.target.value) : null;
                        const found = id != null ? venueById.get(id) : null;
                        updateDraft({
                          targetVenueId: id,
                          targetVenueName: found ? found.name : "",
                        });
                      }}
                      className={INPUT_CLASS}
                    >
                      <option value="">Custom or general scholarly venue</option>
                      {shortlistedVenues.length > 0 && (
                        <optgroup label="Compare Shortlist">
                          {shortlistedVenues.map((v) => (
                            <option key={`sl-${v.id}`} value={v.id}>
                              {v.name} ({v.shortName})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Curated Venues">
                        {directoryVenues.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.shortName})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {draft.targetVenueId == null && (
                    <div>
                      <label htmlFor="tk-venue-custom" className="block text-xs font-semibold text-[var(--ink-soft)]">
                        Or enter custom venue name
                      </label>
                      <input
                        id="tk-venue-custom"
                        value={draft.targetVenueName}
                        onChange={(e) => updateDraft({ targetVenueName: e.target.value })}
                        placeholder="e.g. Nature Climate Change, ICML 2027"
                        className={INPUT_CLASS}
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="tk-title" className="block text-xs font-semibold text-[var(--ink-soft)]">
                      Manuscript title
                    </label>
                    <textarea
                      id="tk-title"
                      rows={2}
                      value={draft.title}
                      onChange={(e) => updateDraft({ title: e.target.value })}
                      placeholder="Enter working manuscript title"
                      className={`${INPUT_CLASS} resize-y leading-snug`}
                    />
                  </div>

                  <div>
                    <label htmlFor="tk-abstract" className="block text-xs font-semibold text-[var(--ink-soft)]">
                      Abstract or summary
                    </label>
                    <textarea
                      id="tk-abstract"
                      rows={5}
                      value={draft.abstractText}
                      onChange={(e) => updateDraft({ abstractText: e.target.value })}
                      placeholder="Paste your abstract or research summary..."
                      className={`${INPUT_CLASS} min-h-[132px] resize-y leading-relaxed`}
                    />
                  </div>

                  <div>
                    <label htmlFor="tk-notes" className="block text-xs font-semibold text-[var(--ink-soft)]">
                      Editorial notes (optional)
                    </label>
                    <textarea
                      id="tk-notes"
                      rows={2}
                      value={draft.assistNotes}
                      onChange={(e) => updateDraft({ assistNotes: e.target.value })}
                      placeholder="e.g. Special issue submission, IRB approval number, open dataset..."
                      className={`${INPUT_CLASS} resize-y`}
                    />
                  </div>

                  {assistError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-[color-mix(in_srgb,var(--oxblood)_9%,transparent)] px-3.5 py-2.5 text-xs font-medium text-[var(--oxblood)] ring-1 ring-[color-mix(in_srgb,var(--oxblood)_25%,transparent)]"
                    >
                      {assistError}
                    </div>
                  )}

                  <PillButton type="submit" disabled={assisting} variant="accent" className="w-full justify-between">
                    {assisting ? "Running editorial analysis..." : activeToolkit.cta}
                  </PillButton>
                </form>
              </BezelCard>

              {/* Formatted Output Panel */}
              <BezelCard innerClassName="p-5 sm:p-7 min-h-[440px]">
                {assisting ? (
                  <div className="space-y-4 py-4 motion-safe:animate-pulse" role="status" aria-label="Preparing editorial output">
                    <div className="h-5 w-44 rounded-full bg-[var(--paper-deep)]" />
                    <div className="h-4 w-full rounded-lg bg-[var(--paper-deep)]" />
                    <div className="h-4 w-11/12 rounded-lg bg-[var(--paper-deep)]" />
                    <div className="h-4 w-4/5 rounded-lg bg-[var(--paper-deep)]" />
                  </div>
                ) : !assistResult ? (
                  <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--oxford)]">
                      <FileSearch className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h3 className="serif mt-4 text-xl font-medium text-[var(--ink)]">
                      Editorial output ready when you are
                    </h3>
                    <p className="mt-2 max-w-[46ch] !text-sm text-[var(--ink-soft)]">
                      Live word budget, IMRaD structure, and double-blind checks above update as you type. Run any of the 4 lab modes for full copy-ready output.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Output Action Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--moss)]">
                          {assistResult.provider === "gemini" ? "Gemini editorial AI" : "Deterministic editorial lab"}
                        </span>
                        <span className="text-xs font-medium text-[var(--ink-soft)]">
                          {TOOLKIT_MODES.find((m) => m.id === assistResult.mode)?.label ?? assistResult.mode}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(assistResult.outputMarkdown, "Copied editorial output.")}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)]"
                        >
                          {copiedOutput ? (
                            <Check className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} />
                          ) : (
                            <ClipboardCopy className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                          )}
                          <span>{copiedOutput ? "Copied" : "Copy"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerTextDownload(
                              `${slugifyFilename(draft.title, "editorial-output")}-${assistResult.mode.toLowerCase()}.md`,
                              assistResult.outputMarkdown,
                              "text/markdown;charset=utf-8"
                            )
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 font-mono text-[11px] font-medium text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
                        >
                          <Download className="h-3 w-3" strokeWidth={1.75} />
                          <span>.md</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const texBody = [
                              `% InsightNest Editorial Lab Export (${assistResult.mode})`,
                              `\\documentclass[11pt]{article}`,
                              `\\usepackage[utf8]{inputenc}`,
                              `\\begin{document}`,
                              `\\section*{${escapeLatex(draft.title || "Editorial Draft")}}`,
                              escapeLatex(assistResult.outputMarkdown),
                              `\\end{document}`,
                              "",
                            ].join("\n");
                            triggerTextDownload(
                              `${slugifyFilename(draft.title, "editorial-output")}-${assistResult.mode.toLowerCase()}.tex`,
                              texBody,
                              "application/x-tex;charset=utf-8"
                            );
                          }}
                          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 font-mono text-[11px] font-medium text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
                        >
                          <FileCode2 className="h-3 w-3" strokeWidth={1.75} />
                          <span>.tex</span>
                        </button>
                      </div>
                    </div>

                    {/* 1-Click Apply Suggested Titles */}
                    {suggestedTitles.length > 0 && (
                      <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/65 p-4">
                        <div className="text-xs font-semibold text-[var(--ink)]">
                          1-click apply suggested title
                        </div>
                        <div className="mt-2.5 space-y-2">
                          {suggestedTitles.map((cand) => (
                            <div
                              key={cand}
                              className="flex flex-col gap-2 rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <span className="text-xs font-medium leading-snug text-[var(--ink)]">
                                {cand}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  updateDraft({ title: cand });
                                  toast("Applied suggested title to active manuscript dossier.", "ok");
                                }}
                                className="shrink-0 self-start rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] px-3 py-1 text-[11px] font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--oxford)] hover:text-white sm:self-center"
                              >
                                Apply Suggested Title
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Main Rendered Markdown */}
                    <ScholarlyMarkdown content={assistResult.outputMarkdown} />

                    {/* 1-Click Add Keyword */}
                    {assistResult.suggestedKeywords.length > 0 && (
                      <div className="border-t border-[var(--rule)] pt-5">
                        <div className="text-xs font-semibold text-[var(--ink)]">
                          Suggested indexing keywords (click to add)
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {assistResult.suggestedKeywords.map((kw) => {
                            const already = parsedKeywords.some(
                              (k) => k.toLowerCase() === kw.toLowerCase()
                            );
                            return (
                              <button
                                key={kw}
                                type="button"
                                onClick={() => {
                                  if (already) return;
                                  updateDraft((prev) => ({
                                    ...prev,
                                    keywords: prev.keywords.trim()
                                      ? `${prev.keywords.trim()}, ${kw}`
                                      : kw,
                                  }));
                                  toast(`Added "${kw}" to manuscript keywords.`, "ok");
                                }}
                                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                                  already
                                    ? "bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                                    : "border border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                                }`}
                              >
                                {already ? `✓ ${kw}` : `+ Add Keyword: ${kw}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Push Checks to Submission Roadmap */}
                    {assistResult.checklistItems.length > 0 && (
                      <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/65 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                            <ListChecks className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                            <span>Actionable pre-submission checks</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {session.signedIn && plans.length > 1 && (
                              <select
                                aria-label="Select target submission roadmap"
                                value={pushPlanId}
                                onChange={(e) => setPushPlanId(Number(e.target.value))}
                                className="min-h-8 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs text-[var(--ink)] outline-none"
                              >
                                {plans.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.venueName}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={pushingChecks}
                              onClick={pushChecksToPlan}
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[var(--oxford)] px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                              <span>
                                {pushingChecks ? "Pushing..." : "Push Checks to Submission Roadmap"}
                              </span>
                            </button>
                          </div>
                        </div>

                        <ul className="mt-3 space-y-2">
                          {assistResult.checklistItems.map((item, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--ink-soft)]"
                            >
                              <CheckCircle2
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--moss)]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </BezelCard>
            </div>

            {/* Embedded Agent 4B: Reviewer Point-by-Point Rebuttal Matrix */}
            <BezelCard innerClassName="p-5 sm:p-7 space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--oxford)]">
                    <Table className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Revision studio · Point-by-point rebuttal</span>
                  </div>
                  <h2 className="serif mt-1 text-xl font-medium text-[var(--ink)] sm:text-2xl">
                    Reviewer Point-by-Point Rebuttal Matrix
                  </h2>
                  <p className="mt-1 max-w-[64ch] text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                    Paste peer-reviewer critiques from your decision letter to organize each concern into a diplomatic response, concrete manuscript revision, and copy-ready Markdown or LaTeX rebuttal table.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setReviewerComments(
                      "Reviewer 1: (1) The baseline comparison omits recent calibration methods under covariate shift. (2) Clarify confidence intervals and random seed variance across Table 2.\nReviewer 2: (1) Discuss computational overhead and memory footprint on commodity hardware. (2) Expand the limitations section regarding out-of-region generalization."
                    )
                  }
                  className="shrink-0 self-start rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] transition-colors hover:border-[var(--oxford)]"
                >
                  Load sample decision letter
                </button>
              </div>

              <form onSubmit={runRebuttalMatrix} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="rebuttal-reviewer-comments"
                    className="block text-xs font-semibold text-[var(--ink-soft)]"
                  >
                    Reviewer #1 / #2 / Associate Editor comments
                  </label>
                  <textarea
                    id="rebuttal-reviewer-comments"
                    rows={4}
                    value={reviewerComments}
                    onChange={(e) => setReviewerComments(e.target.value)}
                    placeholder="Paste numbered or paragraph-level reviewer comments from your journal or conference decision letter..."
                    className={`${INPUT_CLASS} resize-y leading-relaxed`}
                  />
                </div>

                {rebuttalError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_8%,var(--paper))] px-4 py-3 text-xs text-[var(--oxblood)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>{rebuttalError}</span>
                    {rebuttalNeedPro && (
                      <a
                        href="#/pricing"
                        className="font-semibold text-[var(--oxford)] underline underline-offset-2"
                      >
                        Upgrade to Researcher Pro -&gt;
                      </a>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3">
                  <PillButton
                    type="submit"
                    variant="accent"
                    withIcon={false}
                    disabled={rebuttalPending}
                  >
                    {rebuttalPending
                      ? "Building rebuttal matrix..."
                      : "Build Point-by-Point Rebuttal Matrix"}
                  </PillButton>
                </div>
              </form>

              {rebuttalResult && (
                <div className="space-y-5 border-t border-[var(--rule)] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Structured academic rebuttal ({rebuttalResult.rows.length}{" "}
                        {rebuttalResult.rows.length === 1 ? "point" : "points"})
                      </div>
                      <p className="text-xs text-[var(--ink-soft)]">
                        {rebuttalResult.executiveSummary.replace(/\u2014/g, " - ")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            buildRebuttalMarkdownExport(
                              rebuttalResult,
                              draft.title,
                              draft.targetVenueName
                            ),
                            "Copied Markdown rebuttal matrix."
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)]"
                      >
                        <ClipboardCopy className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                        <span>Copy Markdown</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            buildRebuttalLatexExport(
                              rebuttalResult,
                              draft.title,
                              draft.targetVenueName
                            ),
                            "Copied LaTeX rebuttal matrix."
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)]"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                        <span>Copy LaTeX</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            `${slugifyFilename(draft.title, "manuscript")}-rebuttal-matrix.md`,
                            buildRebuttalMarkdownExport(
                              rebuttalResult,
                              draft.title,
                              draft.targetVenueName
                            ),
                            "text/markdown;charset=utf-8"
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 font-mono text-[11px] font-medium text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
                      >
                        <Download className="h-3 w-3" strokeWidth={1.75} />
                        <span>.md</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload(
                            `${slugifyFilename(draft.title, "manuscript")}-rebuttal-matrix.tex`,
                            buildRebuttalLatexExport(
                              rebuttalResult,
                              draft.title,
                              draft.targetVenueName
                            ),
                            "application/x-tex;charset=utf-8"
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 font-mono text-[11px] font-medium text-[var(--ink-soft)] hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
                      >
                        <Download className="h-3 w-3" strokeWidth={1.75} />
                        <span>.tex</span>
                      </button>
                    </div>
                  </div>

                  {rebuttalResult.coverNoteToEditor && (
                    <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/65 p-4">
                      <div className="text-xs font-semibold text-[var(--oxford)]">
                        Cover note to Associate Editor
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                        {rebuttalResult.coverNoteToEditor.replace(/\u2014/g, " - ")}
                      </p>
                    </div>
                  )}

                  <div className="ledger-scroll overflow-x-auto rounded-2xl border border-[var(--rule)] bg-[var(--paper)]">
                    <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--rule-strong)] bg-[var(--paper-deep)] text-xs font-semibold text-[var(--ink-soft)]">
                          <th className="w-[104px] px-4 py-3">Point</th>
                          <th className="px-4 py-3">Reviewer concern</th>
                          <th className="px-4 py-3">Diplomatic author response</th>
                          <th className="px-4 py-3">Manuscript action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--rule)]">
                        {rebuttalResult.rows.map((row, idx) => (
                          <tr key={`${row.pointId}-${idx}`} className="align-top">
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="font-mono font-bold text-[var(--oxford)] tabular-nums">
                                {row.pointId.replace(/\u2014/g, "-")}
                              </div>
                              <div className="mt-1 inline-flex rounded-full bg-[var(--paper-deep)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-soft)]">
                                {row.severity.replace(/\u2014/g, "-")}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 leading-relaxed text-[var(--ink)]">
                              {row.reviewerConcern.replace(/\u2014/g, " - ")}
                            </td>
                            <td className="px-4 py-3.5 leading-relaxed text-[var(--ink-soft)]">
                              {row.diplomaticResponse.replace(/\u2014/g, " - ")}
                            </td>
                            <td className="px-4 py-3.5 leading-relaxed font-medium text-[var(--ink)]">
                              {row.manuscriptChange.replace(/\u2014/g, " - ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </BezelCard>
          </motion.div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* STAGE 4: SUBMISSION ROADMAPS & EXPORTS                             */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {stage === "roadmap" && (
          <motion.div
            key="stage-roadmap"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: FLUID_EASE }}
            className="space-y-6"
          >
            {!session.signedIn ? (
              <div className="space-y-6">
                {/* Calm Sign-in Banner preserving draft */}
                <div className="surface-academic-aura rounded-[22px] border border-[var(--rule-strong)] p-5 sm:p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]">
                        <Lock className="h-4.5 w-4.5" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <div>
                        <h2 className="serif text-xl font-medium text-[var(--ink)]">
                          Interactive roadmap preview
                        </h2>
                        <p className="mt-1 max-w-[60ch] !text-xs leading-relaxed text-[var(--ink-soft)] sm:!text-sm">
                          Test milestones, rebalance dates, and export .ics / LaTeX / BibTeX right now. Sign in to persist multiple manuscript roadmaps to your account; your draft is automatically preserved.
                        </p>
                      </div>
                    </div>
                    <PillLink href={loginNextHref} variant="accent" className="shrink-0">
                      Sign in &amp; save roadmap
                    </PillLink>
                  </div>
                </div>

                {guestPreviewPlan && (
                  <SubmissionRoadmapCard
                    plan={guestPreviewPlan}
                    linkedVenue={activeTargetVenue}
                    authorFallback="Corresponding Author"
                    keywordsRaw={draft.keywords}
                    saving={false}
                    isPreview
                    onUpdate={(patch, msg) => updatePlan(-1, patch, msg)}
                    onDelete={undefined}
                    toast={toast}
                  />
                )}
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="serif !text-2xl font-medium text-[var(--ink)]">
                      Submission roadmaps &amp; exports
                    </h2>
                    <p className="mt-1 !text-sm text-[var(--ink-soft)]">
                      {plans.length === 0
                        ? "Build a backward-scheduled roadmap from your target venue deadline and export .ics, LaTeX, BibTeX, or Markdown."
                        : `Tracking ${plans.length} active manuscript ${plans.length === 1 ? "roadmap" : "roadmaps"} across the 7-stage scholarly pipeline.`}
                    </p>
                  </div>
                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={() => openPlanBuilder(activeTargetVenue, fallbackCascadeVenue)}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      New submission roadmap
                    </span>
                  </PillButton>
                </div>

                {plansLoading ? (
                  <div className="space-y-5">
                    {[0, 1].map((i) => (
                      <BezelCard key={i} innerClassName="p-6">
                        <div className="space-y-4 motion-safe:animate-pulse">
                          <div className="h-5 w-1/3 rounded-full bg-[var(--paper-deep)]" />
                          <div className="h-6 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
                          <div className="h-2 w-full rounded-full bg-[var(--paper-deep)]" />
                        </div>
                      </BezelCard>
                    ))}
                  </div>
                ) : plansError ? (
                  <CleanEmptyState
                    title="Could not load submission roadmaps"
                    description={plansError}
                    action={
                      <PillButton variant="ghost" onClick={loadPlans}>
                        Retry
                      </PillButton>
                    }
                  />
                ) : plans.length === 0 ? (
                  <CleanEmptyState
                    title="No saved submission roadmaps yet"
                    description="Pick a venue in Discovery or Compare Shortlist to generate a 7-milestone schedule with .ics calendar and LaTeX starter exports."
                    action={
                      <div className="flex flex-wrap justify-center gap-3">
                        <PillButton variant="accent" onClick={() => navigateStage("discover", null)}>
                          Discover venues
                        </PillButton>
                        <PillButton variant="ghost" onClick={() => openPlanBuilder(null)}>
                          Create custom roadmap
                        </PillButton>
                      </div>
                    }
                  />
                ) : (
                  <div className="space-y-6">
                    {plans.map((plan) => (
                      <SubmissionRoadmapCard
                        key={plan.id}
                        plan={plan}
                        linkedVenue={plan.venueId != null ? venueById.get(plan.venueId) ?? null : null}
                        authorFallback={session.name || "Corresponding Author"}
                        keywordsRaw={draft.keywords}
                        saving={savingPlanId === plan.id}
                        onUpdate={(patch, msg) => updatePlan(plan.id, patch, msg)}
                        onDelete={() => setDeleteTarget(plan)}
                        toast={toast}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </section>

      {/* Floating Bottom Compare Dock (visible on Stage 1 when >= 1 venue shortlisted) */}
      {stage === "discover" && shortlistedVenues.length > 0 && (
        <div
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-[920px] rounded-[22px] border border-[var(--rule-strong)] bg-[var(--paper-elevated)]/95 px-4 py-3 backdrop-blur-md sm:px-5"
          style={{
            boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)",
            paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--oxford)]">
                <Columns3 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Compare ({shortlistedVenues.length}/4)</span>
              </span>
              {shortlistedVenues.map((v) => (
                <span
                  key={v.id}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]"
                >
                  <span className="max-w-[120px] truncate">{v.shortName}</span>
                  <button
                    type="button"
                    onClick={() => toggleShortlist(v)}
                    aria-label={`Remove ${v.shortName} from compare`}
                    className="text-[var(--ink-faint)] hover:text-[var(--oxblood)]"
                  >
                    <X className="h-3 w-3" strokeWidth={2} />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => updateDraft({ shortlistIds: [], cascadeRoles: {} })}
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]"
              >
                Clear
              </button>
              <PillButton
                variant="accent"
                onClick={() => navigateStage("compare", draft.targetVenueId)}
                className="!py-2 !px-4 !text-xs"
              >
                Compare Shortlist ({shortlistedVenues.length})
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {/* Venue Scope & Template Inspection Drawer */}
      <ActionDrawer
        open={inspectedVenue !== null}
        onClose={() => setInspectedVenue(null)}
        kicker={
          inspectedVenue
            ? `${inspectedVenue.venueType === "CONFERENCE" ? "Conference" : "Journal"} · ${inspectedVenue.shortName}`
            : ""
        }
        title={inspectedVenue?.name ?? "Venue Details"}
        footer={
          inspectedVenue && (
            <>
              <PillButton
                variant="ghost"
                withIcon={false}
                onClick={() => openAuditForVenue(inspectedVenue)}
              >
                Audit Draft for Venue
              </PillButton>
              <PillButton
                variant="accent"
                onClick={() => openPlanBuilder(inspectedVenue)}
              >
                Build Roadmap
              </PillButton>
            </>
          )
        }
      >
        {inspectedVenue && (
          <>
            <DSection title="Bibliometric profile" index="01">
              <div className="flex flex-wrap items-center gap-2">
                {inspectedVenue.quartileOrTier && <QuartileBadge tier={inspectedVenue.quartileOrTier} />}
                <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs text-[var(--ink)]">
                  {formatAuthorCost(inspectedVenue).label}
                </span>
                {inspectedVenue.impactMetric && (
                  <span className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-xs text-[var(--ink-soft)]">
                    {inspectedVenue.impactMetric}
                  </span>
                )}
              </div>

              <dl className="divide-y divide-[var(--rule)] text-xs sm:text-sm">
                {[
                  ["Publisher", inspectedVenue.publisher || "Not listed"],
                  ["Discipline", [inspectedVenue.field, inspectedVenue.subfields].filter(Boolean).join(" · ") || "General"],
                  ["ISSN", inspectedVenue.issn || "Proceedings / N/A"],
                  ["Indexing", inspectedVenue.indexing || "Standard bibliographic index"],
                  ["Peer-review model", inspectedVenue.reviewModel || "Peer-reviewed"],
                  [
                    "Turnaround & acceptance",
                    [
                      inspectedVenue.avgReviewWeeks != null ? `~${inspectedVenue.avgReviewWeeks} weeks` : null,
                      inspectedVenue.acceptanceRatePct != null ? `${inspectedVenue.acceptanceRatePct}% acceptance` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Varies",
                  ],
                  [
                    "Abstract deadline",
                    inspectedVenue.abstractDeadline ? fmtDate(inspectedVenue.abstractDeadline) : "Not separate",
                  ],
                  [
                    "Next paper deadline",
                    inspectedVenue.nextDeadline ? fmtDate(inspectedVenue.nextDeadline) : "Rolling submissions",
                  ],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-xs font-medium text-[var(--ink-faint)]">{label}</dt>
                    <dd className="text-right font-mono text-xs font-medium text-[var(--ink)]">{val}</dd>
                  </div>
                ))}
              </dl>
            </DSection>

            <DSection title="Aims & scope" index="02">
              <p className="!text-sm leading-relaxed text-[var(--ink-soft)]">
                {inspectedVenue.aimsAndScope || "No detailed aims and scope summary recorded yet."}
              </p>
              {inspectedVenue.keywords.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {inspectedVenue.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              )}
            </DSection>

            <DSection title="Formatting, template & waivers" index="03">
              <div className="space-y-3 text-xs sm:text-sm text-[var(--ink-soft)]">
                <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
                  <div className="font-mono text-xs font-semibold text-[var(--ink-faint)]">
                    Page / word cap &amp; LaTeX template
                  </div>
                  <div className="mt-1 font-semibold text-[var(--ink)]">
                    {inspectedVenue.pageOrWordLimit || "Check official author instructions"}
                  </div>
                  {inspectedVenue.templateFormat && (
                    <div className="mt-0.5 font-mono text-xs text-[var(--oxford)]">
                      Template: {inspectedVenue.templateFormat}
                    </div>
                  )}
                  {inspectedVenue.formattingNotes && (
                    <p className="mt-2 !text-xs leading-relaxed text-[var(--ink-soft)]">
                      {inspectedVenue.formattingNotes}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper)] p-3.5">
                  <div className="font-mono text-xs font-semibold text-[var(--ink-faint)]">
                    Fee &amp; waiver policy
                  </div>
                  <div className="mt-1 font-semibold text-[var(--ink)]">
                    {formatAuthorCost(inspectedVenue).label}
                  </div>
                  <p className="mt-1 !text-xs leading-relaxed text-[var(--ink-soft)]">
                    {inspectedVenue.waiverSummary ||
                      "Check publisher institutional agreements and Research4Life LMIC waiver eligibility."}
                  </p>
                </div>

                {inspectedVenue.submissionUrl && (
                  <a
                    href={inspectedVenue.submissionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
                  >
                    Open official submission guidelines
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </a>
                )}
              </div>
            </DSection>
          </>
        )}
      </ActionDrawer>

      {/* Plan Creation Drawer */}
      <ActionDrawer
        open={planDrawerOpen}
        onClose={() => setPlanDrawerOpen(false)}
        kicker="Submission Roadmap"
        title="Create 7-milestone roadmap"
        footer={
          <>
            <PillButton variant="ghost" withIcon={false} onClick={() => setPlanDrawerOpen(false)}>
              Cancel
            </PillButton>
            <PillButton variant="accent" disabled={creatingPlan} onClick={submitNewPlan}>
              {creatingPlan ? "Creating roadmap..." : "Create roadmap"}
            </PillButton>
          </>
        }
      >
        <DSection title="Target & manuscript" index="01">
          <DField
            label="Manuscript title"
            required
            value={planForm.manuscriptTitle}
            onChange={(t) => setPlanForm((f) => ({ ...f, manuscriptTitle: t }))}
            placeholder="Working manuscript title"
          />
          <DGrid>
            <DField
              label="Target venue"
              required
              value={planForm.venueName}
              onChange={(t) => setPlanForm((f) => ({ ...f, venueName: t }))}
              placeholder="e.g. Nature Climate Change"
            />
            <DField
              label="Venue type"
              value={planForm.venueType}
              onChange={(t) => setPlanForm((f) => ({ ...f, venueType: (t || "JOURNAL") as VenueType }))}
              options={["JOURNAL", "CONFERENCE"]}
            />
          </DGrid>
          <DGrid>
            <DField
              label="Target submission deadline"
              type="date"
              value={planForm.targetDeadline}
              onChange={(t) => setPlanForm((f) => ({ ...f, targetDeadline: t }))}
            />
            <DField
              label="Fallback venue (cascade)"
              value={planForm.fallbackVenueName}
              onChange={(t) => setPlanForm((f) => ({ ...f, fallbackVenueName: t }))}
              placeholder="Optional secondary target"
            />
          </DGrid>
        </DSection>

        <DSection title="Collaboration & links" index="02">
          <DField
            label="Co-authors"
            value={planForm.coAuthors}
            onChange={(t) => setPlanForm((f) => ({ ...f, coAuthors: t }))}
            placeholder="e.g. Dr. Farhan Rahman, Nusrat Jahan"
          />
          <DGrid>
            <DField
              label="Manuscript URL (Overleaf / Docs)"
              type="url"
              value={planForm.manuscriptUrl}
              onChange={(t) => setPlanForm((f) => ({ ...f, manuscriptUrl: t }))}
              placeholder="https://overleaf.com/project/..."
            />
            <DField
              label="Code / data repository URL"
              type="url"
              value={planForm.repositoryUrl}
              onChange={(t) => setPlanForm((f) => ({ ...f, repositoryUrl: t }))}
              placeholder="https://github.com/..."
            />
          </DGrid>
          <DField
            label="Abstract snapshot (optional)"
            textarea
            value={planForm.abstractText}
            onChange={(t) => setPlanForm((f) => ({ ...f, abstractText: t }))}
          />
          <DField
            label="Roadmap notes (optional)"
            textarea
            value={planForm.notes}
            onChange={(t) => setPlanForm((f) => ({ ...f, notes: t }))}
            placeholder="Funding grant IDs, IRB status, or rebuttal reminders..."
          />
        </DSection>
      </ActionDrawer>

      {/* Delete Plan Confirm Dialog */}
      <Confirm
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeletePlan}
        title="Delete submission roadmap?"
        body={
          <p className="!text-sm">
            Remove <strong>{deleteTarget?.manuscriptTitle}</strong> ({deleteTarget?.venueName}) and all milestone progress? This cannot be undone.
          </p>
        }
        confirmLabel="Delete roadmap"
        danger
      />
    </main>
  );
}

// ─── Unified Scholarly Venue Card ─────────────────────────────────────────────

function ScholarlyVenueCard({
  venue,
  match,
  saved,
  inCompare,
  isTarget,
  onToggleSave,
  onToggleCompare,
  onInspect,
  onAudit,
  onBuildPlan,
}: {
  venue: AcademicVenueDto;
  match?: VenueMatchResultDto;
  saved: boolean;
  inCompare: boolean;
  isTarget: boolean;
  onToggleSave: () => void;
  onToggleCompare: () => void;
  onInspect: () => void;
  onAudit: () => void;
  onBuildPlan: () => void;
}) {
  const cost = formatAuthorCost(venue);
  const strongFit = Boolean(match && match.fitScore >= 78);

  return (
    <BezelCard interactive innerClassName="flex h-full flex-col p-5 sm:p-6">
      <article className="flex h-full flex-col space-y-3.5">
        {/* Header: Venue Name + Tier + Bookmark + Fit Score */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-soft)]">
                {venue.venueType === "CONFERENCE" ? "Conference" : "Journal"}
              </span>
              {venue.quartileOrTier && <QuartileBadge tier={venue.quartileOrTier} />}
              {isTarget && (
                <span className="rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--moss)]">
                  Target
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onInspect}
              className="mt-2 block text-left"
            >
              <h3 className="serif text-lg font-medium leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]">
                {venue.name}
              </h3>
            </button>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-soft)]">
              <span className="font-mono font-medium text-[var(--ink-faint)]">{venue.shortName}</span>
              {venue.publisher && <span>· {venue.publisher}</span>}
              {venue.field && <span>· {venue.field}</span>}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {match && (
              <span
                className="rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
                style={{
                  background: strongFit
                    ? "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))"
                    : "color-mix(in srgb, var(--oxford) 11%, var(--paper-raised))",
                  color: strongFit ? "var(--moss)" : "var(--oxford)",
                }}
              >
                {match.fitScore}% fit
              </span>
            )}
            <button
              type="button"
              onClick={onToggleSave}
              aria-label={saved ? `Remove ${venue.name} from saved venues` : `Bookmark ${venue.name}`}
              title={saved ? "Saved to dossier" : "Bookmark venue"}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                saved
                  ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                  : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink-faint)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              }`}
            >
              <Bookmark
                className="h-4 w-4"
                strokeWidth={1.75}
                fill={saved ? "currentColor" : "none"}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Scholarly Telemetry Grid */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/55 px-3.5 py-3 text-xs">
          <div className="min-w-0">
            <dt className="text-[11px] text-[var(--ink-faint)]">Author cost</dt>
            <dd
              className="mt-0.5 font-semibold leading-snug"
              style={{ color: cost.tone === "diamond" ? "var(--moss)" : "var(--ink)" }}
            >
              {cost.label}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] text-[var(--ink-faint)]">Review &amp; speed</dt>
            <dd className="mt-0.5 font-medium text-[var(--ink)]">
              {[
                venue.reviewModel || "Peer-reviewed",
                venue.avgReviewWeeks != null ? `~${venue.avgReviewWeeks} wks` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] text-[var(--ink-faint)]">ISSN &amp; indexing</dt>
            <dd className="mt-0.5 truncate font-mono text-[11px] text-[var(--ink)]">
              {[venue.issn, venue.indexing].filter(Boolean).join(" · ") || "Indexed proceedings"}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[11px] text-[var(--ink-faint)]">Deadlines</dt>
            <dd className="mt-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--ink)]">
              {venue.abstractDeadline ? `Abs ${fmtDate(venue.abstractDeadline)} · ` : ""}
              {venue.nextDeadline ? fmtDate(venue.nextDeadline) : "Rolling"}
            </dd>
          </div>

          {venue.pageOrWordLimit && (
            <div className="col-span-2 min-w-0 border-t border-[var(--rule)] pt-2">
              <dt className="inline text-[11px] text-[var(--ink-faint)]">Limit &amp; template: </dt>
              <dd className="inline font-mono text-[11px] text-[var(--ink)]">
                {venue.pageOrWordLimit}
                {venue.templateFormat ? ` · ${venue.templateFormat}` : ""}
              </dd>
            </div>
          )}
        </dl>

        {/* Plain-English Match Rationale or Scope Preview */}
        {match ? (
          <div className="space-y-2">
            <p className="!text-xs leading-relaxed text-[var(--ink-soft)]">{match.whyItFits}</p>
            {match.matchedKeywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {match.matchedKeywords.slice(0, 5).map((kw) => (
                  <span
                    key={kw}
                    className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_9%,var(--paper-raised))] px-2.5 py-0.5 text-[11px] font-medium text-[var(--oxford)]"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          venue.aimsAndScope && (
            <p className="line-clamp-2 !text-xs leading-relaxed text-[var(--ink-soft)]">
              {venue.aimsAndScope}
            </p>
          )
        )}

        {/* Action Row */}
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-3.5">
          <button
            type="button"
            onClick={onToggleCompare}
            className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors ${
              inCompare
                ? "border-[var(--oxford)] bg-[var(--oxford)] text-white"
                : "border-[var(--rule-strong)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
            }`}
          >
            {inCompare ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>In Compare</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Compare</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onInspect}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--ink)]"
          >
            Scope &amp; Template
          </button>

          <button
            type="button"
            onClick={onAudit}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
          >
            Audit Draft
          </button>

          <button
            type="button"
            onClick={onBuildPlan}
            className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] px-3.5 text-xs font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--oxford)] hover:text-white"
          >
            <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Build Roadmap</span>
          </button>
        </div>
      </article>
    </BezelCard>
  );
}

// ─── Stage 4 Interactive Roadmap & Export Card ────────────────────────────────

function SubmissionRoadmapCard({
  plan,
  linkedVenue,
  authorFallback,
  keywordsRaw,
  saving,
  isPreview = false,
  onUpdate,
  onDelete,
  toast,
}: {
  plan: SubmissionPlanDto;
  linkedVenue: AcademicVenueDto | null;
  authorFallback: string;
  keywordsRaw: string;
  saving: boolean;
  isPreview?: boolean;
  onUpdate: (patch: Parameters<typeof publishingUpdatePlan>[1], successToast?: string) => Promise<void>;
  onDelete?: () => void;
  toast: ReturnType<typeof useToast>;
}) {
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaForm, setMetaForm] = useState({
    manuscriptTitle: plan.manuscriptTitle,
    targetDeadline: plan.targetDeadline ?? "",
    fallbackVenueName: plan.fallbackVenueName ?? "",
    coAuthors: plan.coAuthors ?? "",
    manuscriptUrl: plan.manuscriptUrl ?? "",
    repositoryUrl: plan.repositoryUrl ?? "",
    notes: plan.notes ?? "",
  });

  const [addingMilestone, setAddingMilestone] = useState(false);
  const [newMilestone, setNewMilestone] = useState({
    phase: "Custom",
    title: "",
    dueDate: plan.targetDeadline ?? defaultTargetDate(linkedVenue),
    tips: "",
  });

  const [newCheckLabel, setNewCheckLabel] = useState("");

  useEffect(() => {
    setMetaForm({
      manuscriptTitle: plan.manuscriptTitle,
      targetDeadline: plan.targetDeadline ?? "",
      fallbackVenueName: plan.fallbackVenueName ?? "",
      coAuthors: plan.coAuthors ?? "",
      manuscriptUrl: plan.manuscriptUrl ?? "",
      repositoryUrl: plan.repositoryUrl ?? "",
      notes: plan.notes ?? "",
    });
  }, [
    plan.id,
    plan.manuscriptTitle,
    plan.targetDeadline,
    plan.fallbackVenueName,
    plan.coAuthors,
    plan.manuscriptUrl,
    plan.repositoryUrl,
    plan.notes,
  ]);

  const daysText =
    plan.daysRemaining > 0
      ? `${plan.daysRemaining} days left`
      : plan.daysRemaining === 0
      ? "Due today"
      : `${Math.abs(plan.daysRemaining)} days past target`;

  const daysTone =
    plan.daysRemaining < 0
      ? "var(--oxblood)"
      : plan.daysRemaining <= 14
      ? "var(--oxford)"
      : "var(--moss)";

  const checkedCount = plan.checklist.filter((c) => c.checked).length;

  const handleSaveMeta = async () => {
    if (!metaForm.manuscriptTitle.trim()) {
      toast("Manuscript title cannot be empty.", "err");
      return;
    }
    await onUpdate(
      {
        manuscriptTitle: metaForm.manuscriptTitle.trim(),
        targetDeadline: metaForm.targetDeadline || null,
        fallbackVenueName: metaForm.fallbackVenueName.trim() || null,
        coAuthors: metaForm.coAuthors.trim() || null,
        manuscriptUrl: metaForm.manuscriptUrl.trim() || null,
        repositoryUrl: metaForm.repositoryUrl.trim() || null,
        notes: metaForm.notes.trim() || null,
      },
      "Roadmap metadata updated."
    );
    setEditingMeta(false);
  };

  const handleRebalance = async () => {
    const deadlineToUse = metaForm.targetDeadline || plan.targetDeadline;
    if (!deadlineToUse) {
      toast("Set a target submission deadline first.", "info");
      return;
    }
    const rebalanced = rebalanceMilestones(plan.milestones, deadlineToUse);
    await onUpdate(
      {
        targetDeadline: deadlineToUse,
        milestones: rebalanced,
      },
      "Rebalanced milestone due dates to match target deadline."
    );
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestone.title.trim()) {
      toast("Enter a title for the custom milestone.", "err");
      return;
    }
    const item: PlanMilestoneDto = {
      id: `custom-${Date.now()}`,
      phase: newMilestone.phase.trim() || "Custom",
      title: newMilestone.title.trim(),
      dueDate: newMilestone.dueDate || plan.targetDeadline || defaultTargetDate(linkedVenue),
      completed: false,
      tips: newMilestone.tips.trim() || "Custom researcher milestone.",
    };
    const nextList = [...plan.milestones, item].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    await onUpdate({ milestones: nextList }, "Added custom milestone.");
    setNewMilestone({
      phase: "Custom",
      title: "",
      dueDate: plan.targetDeadline ?? defaultTargetDate(linkedVenue),
      tips: "",
    });
    setAddingMilestone(false);
  };

  const handleAddCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheckLabel.trim()) return;
    const item: PlanChecklistItemDto = {
      id: `chk-${Date.now()}`,
      label: newCheckLabel.trim(),
      checked: false,
    };
    await onUpdate({ checklist: [...plan.checklist, item] }, "Added checklist item.");
    setNewCheckLabel("");
  };

  const exportIcs = () => {
    const events = [
      ...(plan.targetDeadline
        ? [
            {
              uid: `plan-${plan.id}-deadline@insightnest.org`,
              title: `[Deadline] ${plan.venueName}: ${plan.manuscriptTitle}`,
              startIso: plan.targetDeadline,
              description: `Target submission deadline for ${plan.manuscriptTitle} at ${plan.venueName}.`,
            },
          ]
        : []),
      ...plan.milestones
        .filter((m) => Boolean(m.dueDate))
        .map((m) => ({
          uid: `plan-${plan.id}-ms-${m.id}@insightnest.org`,
          title: `[${m.phase}] ${m.title} (${plan.venueName})`,
          startIso: m.dueDate,
          description: `${plan.manuscriptTitle}. ${m.tips}`,
        })),
    ];
    if (events.length === 0) {
      toast("Add a deadline or milestone date before exporting .ics.", "info");
      return;
    }
    downloadIcsFile(`${slugifyFilename(plan.manuscriptTitle, "submission-roadmap")}.ics`, events);
    toast(`Exported ${events.length} calendar events (.ics).`, "ok");
  };

  const exportLatex = () => {
    const tex = buildLatexSkeleton(plan, linkedVenue, authorFallback, keywordsRaw);
    triggerTextDownload(
      `${slugifyFilename(plan.manuscriptTitle, "manuscript")}.tex`,
      tex,
      "application/x-tex;charset=utf-8"
    );
    toast("Downloaded LaTeX starter skeleton (.tex).", "ok");
  };

  const exportBibtex = () => {
    const bib = buildBibtexStarter(plan, linkedVenue, authorFallback);
    triggerTextDownload(
      `${slugifyFilename(plan.manuscriptTitle, "references")}.bib`,
      bib,
      "application/x-bibtex;charset=utf-8"
    );
    toast("Downloaded BibTeX starter file (.bib).", "ok");
  };

  const copyMarkdownChecklist = async () => {
    const md = buildMarkdownChecklistExport(plan);
    try {
      await navigator.clipboard.writeText(md);
      toast("Copied Markdown roadmap & checklist to clipboard.", "ok");
    } catch {
      toast("Clipboard access unavailable.", "info");
    }
  };

  return (
    <BezelCard innerClassName="p-5 sm:p-7">
      <article className="space-y-6">
        {/* Card Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--paper-deep)] px-3 py-0.5 text-xs font-semibold text-[var(--ink)]">
                {plan.venueName}
              </span>
              {plan.fallbackVenueName && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                  <GitBranch className="h-3 w-3 text-[var(--oxford)]" strokeWidth={1.75} />
                  Fallback: {plan.fallbackVenueName}
                </span>
              )}
              <span
                className="rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                style={{
                  background: `color-mix(in srgb, ${daysTone} 12%, var(--paper-raised))`,
                  color: daysTone,
                }}
              >
                {daysText}
              </span>
              {isPreview && (
                <span className="rounded-full border border-[var(--rule-strong)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-faint)]">
                  Local Preview
                </span>
              )}
            </div>

            <h3 className="serif mt-2.5 text-xl font-medium leading-snug text-[var(--ink)] sm:text-2xl">
              {plan.manuscriptTitle}
            </h3>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-[var(--ink-soft)]">
              <span>Target: {plan.targetDeadline ? fmtDate(plan.targetDeadline) : "Rolling"}</span>
              <span>
                {plan.completedMilestones}/{plan.totalMilestones} milestones ({plan.progressPct}%)
              </span>
              {plan.coAuthors && <span className="font-sans">Co-authors: {plan.coAuthors}</span>}
            </div>

            {(plan.manuscriptUrl || plan.repositoryUrl) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                {plan.manuscriptUrl && (
                  <a
                    href={plan.manuscriptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Manuscript draft
                    <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} />
                  </a>
                )}
                {plan.repositoryUrl && (
                  <a
                    href={plan.repositoryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--oxford)] hover:underline"
                  >
                    <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Code / data repo
                    <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingMeta((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)]"
            >
              <Edit3 className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
              <span>{editingMeta ? "Close editor" : "Edit dossier"}</span>
            </button>
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                aria-label={`Delete roadmap ${plan.manuscriptTitle}`}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--rule)] text-[var(--ink-faint)] transition-colors hover:border-[var(--oxblood)] hover:text-[var(--oxblood)]"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 7-Stage Pipeline Status Stepper */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono text-xs font-semibold text-[var(--ink-faint)]">
              7-stage publication pipeline
            </span>
            <span className="font-mono text-xs font-semibold text-[var(--oxford)]">
              {PIPELINE_STAGES.find((s) => s.id === plan.status)?.label ?? plan.status}
            </span>
          </div>
          <div className="max-w-full rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5">
            <ScrollableTabRow ariaLabel="Submission pipeline stage">
              {PIPELINE_STAGES.map((st, idx) => {
                const currentIdx = PIPELINE_STAGES.findIndex((s) => s.id === plan.status);
                const active = st.id === plan.status;
                const passed = currentIdx >= 0 && idx < currentIdx;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={saving}
                    data-active={active ? "true" : undefined}
                    onClick={() => onUpdate({ status: st.id })}
                    className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--oxford)] text-white"
                        : passed
                        ? "bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper-raised))] text-[var(--moss)]"
                        : "text-[var(--ink-soft)] hover:bg-[var(--paper-raised)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span className="font-mono text-[10.5px] opacity-80">{idx + 1}.</span>
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </ScrollableTabRow>
          </div>
        </div>

        {/* 3 Real Researcher Exports Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/55 px-3.5 py-2.5">
          <span className="mr-1 font-mono text-xs font-semibold text-[var(--ink-faint)]">
            Researcher exports
          </span>
          <button
            type="button"
            onClick={exportIcs}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
          >
            <Calendar className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
            <span>Export .ics Deadlines</span>
          </button>
          <button
            type="button"
            onClick={exportLatex}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
          >
            <FileCode2 className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
            <span>LaTeX Skeleton (.tex)</span>
          </button>
          <button
            type="button"
            onClick={exportBibtex}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
            <span>BibTeX (.bib)</span>
          </button>
          <button
            type="button"
            onClick={copyMarkdownChecklist}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
          >
            <ClipboardCopy className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
            <span>Copy Markdown Checklist</span>
          </button>
        </div>

        {/* Inline Editable Dossier Panel */}
        {editingMeta && (
          <div className="space-y-4 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-deep)]/65 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="!text-sm font-semibold text-[var(--ink)]">
                Edit manuscript dossier &amp; deadline schedule
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={handleRebalance}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-3 text-xs font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--oxford)] hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Rebalance milestone dates</span>
              </button>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Manuscript title
                </label>
                <input
                  value={metaForm.manuscriptTitle}
                  onChange={(e) => setMetaForm((f) => ({ ...f, manuscriptTitle: e.target.value }))}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Target deadline
                </label>
                <input
                  type="date"
                  value={metaForm.targetDeadline}
                  onChange={(e) => setMetaForm((f) => ({ ...f, targetDeadline: e.target.value }))}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Fallback venue (cascade)
                </label>
                <input
                  value={metaForm.fallbackVenueName}
                  onChange={(e) => setMetaForm((f) => ({ ...f, fallbackVenueName: e.target.value }))}
                  placeholder="e.g. IEEE TGRS"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Co-authors
                </label>
                <input
                  value={metaForm.coAuthors}
                  onChange={(e) => setMetaForm((f) => ({ ...f, coAuthors: e.target.value }))}
                  placeholder="Comma-separated co-authors"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Manuscript URL (Overleaf / Docs)
                </label>
                <input
                  type="url"
                  value={metaForm.manuscriptUrl}
                  onChange={(e) => setMetaForm((f) => ({ ...f, manuscriptUrl: e.target.value }))}
                  placeholder="https://overleaf.com/..."
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Code / dataset repository URL
                </label>
                <input
                  type="url"
                  value={metaForm.repositoryUrl}
                  onChange={(e) => setMetaForm((f) => ({ ...f, repositoryUrl: e.target.value }))}
                  placeholder="https://github.com/..."
                  className={INPUT_CLASS}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[var(--ink-soft)]">
                  Submission notes
                </label>
                <textarea
                  rows={2}
                  value={metaForm.notes}
                  onChange={(e) => setMetaForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Funding codes, IRB numbers, editor contact notes..."
                  className={`${INPUT_CLASS} resize-y`}
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <PillButton variant="ghost" withIcon={false} onClick={() => setEditingMeta(false)}>
                Cancel
              </PillButton>
              <PillButton variant="accent" withIcon={false} disabled={saving} onClick={handleSaveMeta}>
                {saving ? "Saving..." : "Save dossier changes"}
              </PillButton>
            </div>
          </div>
        )}

        {/* Progress Bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--paper-deep)]">
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
            style={{ width: `${plan.progressPct}%`, background: "var(--oxford)" }}
          />
        </div>

        {/* Milestones List with Inline Due-Date Editing + Add Custom Milestone */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="!text-sm font-semibold text-[var(--ink)]">
              Milestone schedule ({plan.milestones.length})
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleRebalance}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                <span>Rebalance dates</span>
              </button>
              <button
                type="button"
                onClick={() => setAddingMilestone((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1 text-[11px] font-semibold text-[var(--oxford)] hover:border-[var(--oxford)]"
              >
                <Plus className="h-3 w-3" strokeWidth={2} />
                <span>Add custom milestone</span>
              </button>
            </div>
          </div>

          {addingMilestone && (
            <form
              onSubmit={handleAddMilestone}
              className="mt-3 grid gap-3 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-deep)]/65 p-4 sm:grid-cols-12"
            >
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">Phase</label>
                <input
                  value={newMilestone.phase}
                  onChange={(e) => setNewMilestone((m) => ({ ...m, phase: e.target.value }))}
                  placeholder="e.g. IRB / Data"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">
                  Milestone title
                </label>
                <input
                  value={newMilestone.title}
                  onChange={(e) => setNewMilestone((m) => ({ ...m, title: e.target.value }))}
                  placeholder="e.g. Archive anonymized replication dataset"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-[var(--ink-soft)]">Due date</label>
                <input
                  type="date"
                  value={newMilestone.dueDate}
                  onChange={(e) => setNewMilestone((m) => ({ ...m, dueDate: e.target.value }))}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-9">
                <input
                  value={newMilestone.tips}
                  onChange={(e) => setNewMilestone((m) => ({ ...m, tips: e.target.value }))}
                  placeholder="Optional guidance note..."
                  className={INPUT_CLASS}
                />
              </div>
              <div className="flex items-end justify-end gap-2 sm:col-span-3">
                <button
                  type="button"
                  onClick={() => setAddingMilestone(false)}
                  className="rounded-full px-3 py-2 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[var(--oxford)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <ol className="mt-3 space-y-2">
            {plan.milestones.map((m) => (
              <li
                key={m.id}
                className={`flex flex-col gap-3 rounded-2xl p-3.5 transition-all sm:flex-row sm:items-start sm:justify-between ${
                  m.completed
                    ? "bg-[var(--paper-deep)]/50 opacity-80"
                    : "bg-[var(--paper)] ring-1 ring-[var(--rule)]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const next = plan.milestones.map((item) =>
                        item.id === m.id ? { ...item, completed: !item.completed } : item
                      );
                      onUpdate({ milestones: next });
                    }}
                    aria-label={`Mark ${m.title} ${m.completed ? "incomplete" : "complete"}`}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      m.completed
                        ? "border-[var(--moss)] bg-[var(--moss)] text-white"
                        : "border-[var(--rule-strong)] bg-[var(--paper-raised)] hover:border-[var(--oxford)]"
                    }`}
                  >
                    {m.completed && <Check className="h-3 w-3" strokeWidth={2.5} />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--oxford)]">
                        {m.phase}
                      </span>
                      <span
                        className={`text-sm font-semibold text-[var(--ink)] ${
                          m.completed ? "line-through text-[var(--ink-soft)]" : ""
                        }`}
                      >
                        {m.title}
                      </span>
                    </div>
                    {m.tips && <p className="mt-1 !text-xs text-[var(--ink-soft)]">{m.tips}</p>}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0">
                  <input
                    type="date"
                    aria-label={`Due date for ${m.title}`}
                    value={m.dueDate ? m.dueDate.slice(0, 10) : ""}
                    disabled={saving}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      if (!nextDate) return;
                      const next = plan.milestones.map((item) =>
                        item.id === m.id ? { ...item, dueDate: nextDate } : item
                      );
                      onUpdate({ milestones: next });
                    }}
                    className="rounded-lg border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-2.5 py-1 font-mono text-[11px] tabular-nums text-[var(--ink)] outline-none focus:border-[var(--oxford)]"
                  />
                  {plan.milestones.length > 1 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        onUpdate(
                          { milestones: plan.milestones.filter((item) => item.id !== m.id) },
                          "Removed milestone."
                        )
                      }
                      aria-label={`Remove milestone ${m.title}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--oxblood)]"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* Pre-Submission Checklist + Add Custom Item */}
        <details open className="group rounded-2xl bg-[var(--paper-deep)]/55 px-4 py-3.5 ring-1 ring-[var(--rule)]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
            <span className="inline-flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
              <span>Pre-submission checklist</span>
              <span className="rounded-full bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-soft)]">
                {checkedCount}/{plan.checklist.length}
              </span>
            </span>
            <ChevronDown
              className="h-4 w-4 text-[var(--ink-faint)] transition-transform duration-200 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>

          <div className="mt-3.5 space-y-2.5 border-t border-[var(--rule)] pt-3.5">
            <ul className="space-y-2">
              {plan.checklist.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-xl bg-[var(--paper-raised)] p-2.5"
                >
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const next = plan.checklist.map((c) =>
                        c.id === item.id ? { ...c, checked: !c.checked } : c
                      );
                      onUpdate({ checklist: next });
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        item.checked
                          ? "border-[var(--moss)] bg-[var(--moss)] text-white"
                          : "border-[var(--rule-strong)] bg-[var(--paper)]"
                      }`}
                      aria-hidden="true"
                    >
                      {item.checked && <Check className="h-2.5 w-2.5" strokeWidth={2.5} />}
                    </span>
                    <span
                      className={`text-xs leading-relaxed ${
                        item.checked ? "text-[var(--ink-faint)] line-through" : "text-[var(--ink)]"
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onUpdate({ checklist: plan.checklist.filter((c) => c.id !== item.id) })
                    }
                    aria-label={`Remove check ${item.label}`}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--ink-faint)] hover:text-[var(--oxblood)]"
                  >
                    <X className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                </li>
              ))}
            </ul>

            <form onSubmit={handleAddCheck} className="flex flex-col gap-2 pt-1 sm:flex-row">
              <input
                value={newCheckLabel}
                onChange={(e) => setNewCheckLabel(e.target.value)}
                placeholder="Add a custom pre-submission check..."
                className="min-h-9 flex-1 rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none focus:border-[var(--oxford)]"
              />
              <button
                type="submit"
                disabled={saving || !newCheckLabel.trim()}
                className="inline-flex min-h-9 items-center justify-center gap-1 rounded-xl bg-[var(--oxford)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Add check</span>
              </button>
            </form>
          </div>
        </details>

        {plan.notes?.trim() && (
          <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] px-4 py-3 text-xs leading-relaxed text-[var(--ink-soft)]">
            <span className="font-semibold text-[var(--ink)]">Notes: </span>
            {plan.notes}
          </div>
        )}
      </article>
    </BezelCard>
  );
}
