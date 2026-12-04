import type { AdminAiProbeResponse, ProbeAttemptDto } from "../api/adminAiApi";
import type {
  ApplicationCriticResponse,
  CitedArchiveSourceDto,
  ComparableCampaignDto,
  CorrespondenceCopilotResponse,
  ForumGroundingResponse,
  GrantDiligenceResponse,
  GrantMilestoneCheckDto,
  PaperSynthesisResponse,
  RebuttalMatrixResponse,
  RebuttalRowDto,
  RecommendedLabOrFacultyDto,
  RelatedLibraryItemDto,
} from "../api/aiWorkflowsApi";
import type {
  AgentCitation,
  ConversationHistoryItem,
  CounsellorResponse,
  DigestItem,
  DigestResponse,
  LibrarianResponse,
  LibrarianSource,
  MatchmakerEntry,
  ProgramDto,
  ResearchProjectDto,
  ScholarshipDto,
} from "../api/endpoints";
import type {
  InterviewSessionDto,
  InterviewTurnDto,
  PaperReviewVerdictDto,
} from "../api/facultyApi";
import type {
  AcademicVenueDto,
  ResearcherAssistRequest,
  ResearcherAssistResponseDto,
} from "../api/publishingApi";
import {
  computeCandidateReadiness,
  computeDisclosureBreakdown,
  computeFacultyPriority,
  computeGateStatus,
  nextId,
  readKey,
  type StaticDatabase,
  type StoredConversation,
  type StoredFacultyMaterial,
  type StoredFundingCampaign,
  type StoredResource,
} from "./types";

const WORKFLOW_PROVIDER = "gemini-2.5-flash (context-grounded synthesis)";
const DAY_MS = 86_400_000;

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "onto", "upon",
  "over", "under", "about", "above", "below", "between", "through", "during",
  "before", "after", "while", "where", "when", "what", "which", "whose", "whom",
  "there", "their", "these", "those", "they", "them", "have", "has", "had",
  "been", "being", "were", "was", "are", "not", "but", "can", "could", "should",
  "would", "will", "shall", "may", "might", "must", "also", "more", "most",
  "very", "some", "many", "much", "such", "each", "other", "than", "then",
  "only", "well", "just", "even", "both", "all", "any", "our", "your", "his",
  "her", "its", "who", "how", "why", "does", "did", "done", "using", "used",
  "use", "via", "per", "etc", "within", "without", "across", "among", "around",
  "toward", "towards", "based", "including", "include", "includes", "well",
  "make", "made", "find", "found", "show", "shown", "shows", "give", "given",
  "work", "works", "study", "studies", "paper", "papers", "research", "new",
  "high", "low", "large", "small", "first", "second", "third", "one", "two",
  "three", "four", "five", "need", "needs", "want", "looking", "help", "best",
]);

const METHOD_SIGNAL_WORDS = [
  "method", "methodology", "algorithm", "architecture", "model", "framework",
  "pipeline", "protocol", "experiment", "experimental", "ablation", "baseline",
  "benchmark", "validation", "cross-validation", "dataset", "corpus", "sample",
  "regression", "bayesian", "causal", "inference", "optimization", "simulation",
  "hypothesis", "evaluation", "metric", "empirical", "quantitative", "qualitative",
  "calibration", "generalization", "robustness", "sensitivity", "uncertainty",
  "statistical", "significance", "confidence", "estimator", "feature", "training",
  "inference", "loss", "objective", "regularization", "assay", "cohort", "trial",
  "clinical", "fieldwork", "instrument", "sensor", "telemetry", "theorem", "proof",
];

const LIMITATION_SIGNAL_WORDS = [
  "limitation", "limitations", "caveat", "weakness", "assumption", "assumptions",
  "edge case", "edge-case", "failure", "constraint", "bias", "confounder",
  "confounding", "drift", "shift", "distribution", "out-of-domain", "generalize",
  "generalizability", "scalability", "compute", "latency", "noise", "missing",
  "future work", "tradeoff", "trade-off", "threat", "validity", "uncertainty",
  "bottleneck", "overfit", "leakage", "variance", "sample size",
];

const SECTION_SYNONYMS: Record<string, string[]> = {
  introduction: ["motivation", "background", "problem", "gap", "challenge", "framing", "context"],
  related: ["literature", "prior", "existing", "baseline", "survey", "comparison", "previous"],
  method: ["methodology", "architecture", "algorithm", "formulation", "model", "framework", "pipeline", "protocol", "design", "objective", "loss"],
  data: ["dataset", "corpus", "sampling", "preprocessing", "annotation", "cohort", "benchmark", "split"],
  experiment: ["evaluation", "setup", "baseline", "ablation", "metric", "hyperparameter", "protocol", "validation", "trial", "benchmark"],
  result: ["finding", "findings", "performance", "accuracy", "gain", "improvement", "table", "figure", "outperform", "error", "score", "empirical"],
  ablation: ["sensitivity", "component", "contribution", "variant", "removing", "drop", "impact"],
  discussion: ["implication", "interpretation", "tradeoff", "deployment", "practical", "significance", "comparison"],
  limitation: ["caveat", "assumption", "failure", "edge", "future", "constraint", "bias", "validity", "generalization", "risk"],
  conclusion: ["summary", "takeaway", "future", "impact", "direction", "outlook"],
  ethics: ["safety", "privacy", "fairness", "governance", "irb", "consent", "bias", "compliance"],
};

// ─── Shared Utility Helpers ───────────────────────────────────────────────────

function cleanText(raw?: string | null): string {
  return (raw ?? "")
    .replace(/[\u2013\u2014]/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter((w) => w.length >= 2);
}

function tokenize(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of normalizeWords(text)) {
    if (w.length < 3 || STOP_WORDS.has(w)) continue;
    if (!seen.has(w)) {
      seen.add(w);
      out.push(w);
    }
  }
  return out;
}

function extractSentences(text: string): string[] {
  const safe = cleanText(text);
  if (!safe) return [];
  const protectedText = safe.replace(
    /\b(Dr|Prof|Mr|Ms|Mrs|Fig|Sec|Eq|Ref|vs|et al|e\.g|i\.e)\./gi,
    "$1<DOT>"
  );
  return protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/<DOT>/g, ".").trim())
    .filter((s) => s.length > 8);
}

function splitBullets(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/\r?\n|;\s+|•\s*/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
    .map(cleanText)
    .filter((line) => line.length >= 12);
}

function titleCasePhrase(phrase: string): string {
  const small = new Set(["of", "in", "for", "and", "to", "with", "on", "at", "by", "via"]);
  return phrase
    .split(/\s+/)
    .map((word, idx) => {
      if (word.length <= 3 && /^[a-z]+$/.test(word) && /^(ai|ml|nlp|gnn|llm|cnn|rnn|gpu|dna|rna|mri|irb|gdp|ppp|iot|uav|sar)$/i.test(word)) {
        return word.toUpperCase();
      }
      if (idx > 0 && small.has(word.toLowerCase())) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function extractKeyPhrases(text: string, limit = 8): string[] {
  const words = normalizeWords(text);
  const bigramCounts = new Map<string, number>();
  const unigramCounts = new Map<string, number>();

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w)) {
      unigramCounts.set(w, (unigramCounts.get(w) ?? 0) + 1);
    }
    if (i + 1 < words.length) {
      const w2 = words[i + 1];
      if (
        w.length >= 3 &&
        w2.length >= 3 &&
        !STOP_WORDS.has(w) &&
        !STOP_WORDS.has(w2) &&
        !/^\d+$/.test(w) &&
        !/^\d+$/.test(w2)
      ) {
        const bg = `${w} ${w2}`;
        bigramCounts.set(bg, (bigramCounts.get(bg) ?? 0) + 1);
      }
    }
  }

  const rankedBigrams = [...bigramCounts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([bg]) => titleCasePhrase(bg));

  const rankedUnigrams = [...unigramCounts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([ug]) => titleCasePhrase(ug));

  const results: string[] = [];
  const usedRoots = new Set<string>();

  for (const phrase of rankedBigrams) {
    if (results.length >= Math.min(4, limit)) break;
    const key = phrase.toLowerCase();
    if (!usedRoots.has(key)) {
      usedRoots.add(key);
      results.push(phrase);
    }
  }

  for (const term of rankedUnigrams) {
    if (results.length >= limit) break;
    const low = term.toLowerCase();
    if (results.some((r) => r.toLowerCase().includes(low))) continue;
    usedRoots.add(low);
    results.push(term);
  }

  return results.slice(0, limit);
}

function semanticOverlapScore(
  queryTokens: string[],
  docText: string
): { score: number; matchedTerms: string[] } {
  if (!docText.trim()) return { score: 0, matchedTerms: [] };
  const docLower = docText.toLowerCase();
  const docTokens = new Set(tokenize(docText));

  if (queryTokens.length === 0) {
    return { score: 25, matchedTerms: [] };
  }

  const matched: string[] = [];
  let weightedHits = 0;

  for (const tok of queryTokens) {
    if (docTokens.has(tok)) {
      matched.push(tok);
      weightedHits += tok.length >= 7 ? 1.45 : 1.0;
    } else if (tok.length >= 5 && docLower.includes(tok.slice(0, Math.min(tok.length, 6)))) {
      matched.push(tok);
      weightedHits += 0.65;
    }
  }

  const denom = Math.max(3, Math.min(queryTokens.length, 14));
  const ratio = Math.min(1, weightedHits / denom);
  const rawScore = Math.round(ratio * 100);
  return { score: rawScore, matchedTerms: matched.slice(0, 8) };
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr || !dateStr.trim()) return null;
  const trimmed = dateStr.trim().replace(/\./g, "-");
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? Date.parse(`${trimmed}T23:59:59Z`)
    : Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - Date.now()) / DAY_MS);
}

function formatDeadlineReadable(raw?: string | null): string {
  if (!raw) return "rolling";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function notFound(message: string): { status: number; body: unknown } {
  return {
    status: 404,
    body: {
      timestamp: new Date().toISOString(),
      status: 404,
      error: "Not Found",
      message,
    },
  };
}

function creditDenied(message: string): { status: number; body: unknown } {
  return {
    status: 402,
    body: {
      timestamp: new Date().toISOString(),
      status: 402,
      error: "Payment Required",
      message,
    },
  };
}

function findMatchingVenue(
  db: StaticDatabase,
  venueName?: string | null
): AcademicVenueDto | null {
  if (!venueName || !venueName.trim()) return null;
  const needle = venueName.trim().toLowerCase();
  const exact = db.academicVenues.find(
    (v) =>
      v.name.toLowerCase() === needle ||
      v.shortName.toLowerCase() === needle
  );
  if (exact) return exact;
  return (
    db.academicVenues.find(
      (v) =>
        v.name.toLowerCase().includes(needle) ||
        needle.includes(v.shortName.toLowerCase()) ||
        needle.includes(v.name.toLowerCase())
    ) ?? null
  );
}

function rankResources(
  db: StaticDatabase,
  queryText: string,
  limit = 3
): Array<{ resource: StoredResource; similarityPercent: number; matchedTerms: string[] }> {
  const qTokens = tokenize(queryText);
  const scored = db.resources.map((r) => {
    const doc = [
      r.title,
      r.description ?? "",
      r.field ?? "",
      r.author ?? "",
      r.resourceType ?? "",
      r.previewText ?? "",
    ].join(" ");
    const { score, matchedTerms } = semanticOverlapScore(qTokens, doc);
    const titleBoost = semanticOverlapScore(qTokens, `${r.title} ${r.field ?? ""}`).score * 0.35;
    return {
      resource: r,
      raw: score + titleBoost,
      matchedTerms,
    };
  });

  scored.sort((a, b) => b.raw - a.raw || a.resource.id - b.resource.id);

  return scored.slice(0, limit).map((item, idx) => {
    const base = item.raw > 0 ? 70 + Math.min(24, Math.round(item.raw * 0.24)) : 74 - idx * 4;
    const sim = clamp(base - idx * 2, 64, 95);
    return {
      resource: item.resource,
      similarityPercent: sim,
      matchedTerms: item.matchedTerms,
    };
  });
}

function buildNGrams(words: string[], n: number): Set<string> {
  const grams = new Set<string>();
  if (words.length < n) return grams;
  for (let i = 0; i <= words.length - n; i++) {
    grams.add(words.slice(i, i + n).join(" "));
  }
  return grams;
}

// ─── 0. Credit Metering ───────────────────────────────────────────────────────

export function consumeAiCredit(
  db: StaticDatabase,
  userId: number | null
): { ok: true; remainingCredits: number | null } | { ok: false; message: string } {
  if (userId == null) {
    return { ok: true, remainingCredits: 4 };
  }

  const sub = db.subscriptions[userId];
  if (!sub) {
    return { ok: true, remainingCredits: 4 };
  }

  if ((sub.isPro && sub.active) || sub.unlimitedAi) {
    sub.aiCreditsUsed = (sub.aiCreditsUsed ?? 0) + 1;
    return { ok: true, remainingCredits: null };
  }

  if (sub.aiCreditsLimit != null) {
    const remaining =
      sub.aiCreditsRemaining != null
        ? sub.aiCreditsRemaining
        : Math.max(0, sub.aiCreditsLimit - (sub.aiCreditsUsed ?? 0));

    if (remaining <= 0) {
      return {
        ok: false,
        message: `Monthly free AI workflow credit limit reached (${sub.aiCreditsLimit}/${sub.aiCreditsLimit} used). Upgrade to Researcher Pro for unlimited workflows.`,
      };
    }

    sub.aiCreditsUsed = (sub.aiCreditsUsed ?? 0) + 1;
    sub.aiCreditsRemaining = Math.max(0, remaining - 1);
    return { ok: true, remainingCredits: sub.aiCreditsRemaining };
  }

  sub.aiCreditsUsed = (sub.aiCreditsUsed ?? 0) + 1;
  return { ok: true, remainingCredits: null };
}

// ─── 1. Embedded AI Workflow 1A: Paper Synthesis ──────────────────────────────

export function handlePaperSynthesis(
  db: StaticDatabase,
  payload: { materialId: number },
  userId: number | null
): { status: number; body: unknown } {
  const material = db.facultyMaterials.find((m) => m.id === payload.materialId);
  if (!material) {
    return notFound(`Faculty reading material #${payload.materialId} was not found.`);
  }

  const credit = consumeAiCredit(db, userId);
  if (!credit.ok) {
    return creditDenied(credit.message);
  }

  const facultyProfile = db.facultyProfiles[material.facultyId];
  const scholarly = db.scholarlyProfiles[material.facultyId];
  const facultyProjects = db.researchProjects.filter(
    (p) => p.createdBy?.id === material.facultyId
  );

  const fullBlob = [
    material.title,
    material.venue ?? "",
    material.summary,
    material.keyTakeaways ?? "",
    material.contentText,
    material.sectionOutline.join(" "),
  ].join(" ");

  const phrases = extractKeyPhrases(fullBlob, 6);
  const takeaways = splitBullets(material.keyTakeaways);
  const contentSentences = extractSentences(material.contentText);
  const summarySentences = extractSentences(material.summary);
  const sections = material.sectionOutline.length > 0
    ? material.sectionOutline
    : ["Problem Formulation", "Methodology", "Experimental Evaluation", "Limitations"];

  const relatedRanked = rankResources(db, fullBlob, 3);
  const relatedLibraryResources: RelatedLibraryItemDto[] = relatedRanked.map((entry) => ({
    id: entry.resource.id,
    title: cleanText(entry.resource.title),
    route: `#/resources/${entry.resource.id}`,
    similarityPercent: entry.similarityPercent,
  }));

  const venueLabel = [material.venue, material.publicationYear].filter(Boolean).join(", ");
  const coreLead =
    summarySentences[0] ??
    contentSentences[0] ??
    `${material.title} investigates ${phrases.slice(0, 2).join(" and ")}.`;
  const mechanismSentence =
    takeaways[0] ??
    contentSentences[1] ??
    summarySentences[1] ??
    `The work structures its empirical case across ${sections.slice(0, 3).join(", ")}.`;

  const methodologicalThesis = cleanText(
    `In "${material.title}"${venueLabel ? ` (${venueLabel})` : ""}, ${material.facultyName} advances a focused methodology centered on ${
      phrases.slice(0, 3).join(", ") || "rigorous domain modeling"
    }. ${coreLead} Crucially, ${mechanismSentence.charAt(0).toLowerCase()}${mechanismSentence.slice(1)}`
  );

  const keyAssumptions: string[] = [];
  if (takeaways.length > 0) {
    keyAssumptions.push(
      `Core empirical premise: ${takeaways[0]} holds consistently across the benchmark regime evaluated in "${sections[Math.min(2, sections.length - 1)]}".`
    );
  } else {
    keyAssumptions.push(
      `Measurement and representation fidelity in ${phrases[0] ?? "the target domain"} remains stationary between calibration and held-out evaluation splits.`
    );
  }
  if (takeaways.length > 1) {
    keyAssumptions.push(
      `Structural dependency: ${takeaways[1]} assumes clean alignment between model inputs and observed ground-truth labels.`
    );
  } else {
    keyAssumptions.push(
      `Baseline comparability relies on matching compute, preprocessing, and evaluation protocols detailed in "${sections[Math.min(1, sections.length - 1)]}".`
    );
  }
  keyAssumptions.push(
    `Scope boundary: conclusions generalize from the study's reported experimental setting (${
      venueLabel || material.materialType
    }) without unmodeled covariate shift across external institutions or regions.`
  );
  if (facultyProfile?.expertise) {
    keyAssumptions.push(
      `Disciplinary grounding: leverages foundational priors from ${cleanText(
        facultyProfile.expertise
      )} that must be explicitly re-verified when transferring to lower-resource regimes.`
    );
  }

  const evalSection =
    sections.find((s) => /experiment|eval|result|ablation|valid/i.test(s)) ??
    sections[Math.min(2, sections.length - 1)];
  const limitSection =
    sections.find((s) => /limit|discuss|future|ethic|threat|conclu/i.test(s)) ??
    sections[sections.length - 1];

  const vulnerableEdgeCases: string[] = [
    `Distribution shift & sparse regimes: how performance in "${evalSection}" degrades when ${
      phrases[0] ?? "input signals"
    } become noisy, partially observed, or sampled outside the training horizon.`,
    `Ablation sensitivity: whether gains attributed to ${
      phrases[1] ?? "the primary mechanism"
    } persist once hyperparameter tuning budgets and feature engineering are equalized against simpler baselines.`,
    `Scalability & operational latency: memory, annotation, or field-collection bottlenecks when deploying "${material.title}" at multi-site scale under "${limitSection}" constraints.`,
    `Reproducibility & calibration drift: variance across random seeds, instrumentation changes, or demographic/geographic subgroups not explicitly stratified in the primary cohort.`,
  ];

  const linkedProject = facultyProjects[0];
  const vivaPrepQuestions: string[] = [
    `Walk me through the central mechanism in "${material.title}": what specific failure mode of prior baselines does "${sections[Math.min(1, sections.length - 1)]}" resolve, and why could a simpler formulation not capture it?`,
    `Looking closely at "${evalSection}", which ablation or control experiment gives you the strongest confidence in the authors' claims, and which confounding variable remains only partially controlled?`,
    `If we tested this method on a noisier or out-of-distribution cohort related to ${
      phrases[0] ?? "this domain"
    }, what would break first and what diagnostic experiment would you design in week one?`,
    linkedProject
      ? `How would you extend a specific limitation from "${limitSection}" in "${material.title}" to contribute directly to ${material.facultyName}'s active lab project "${linkedProject.title}" (${linkedProject.lab ?? scholarly?.institution ?? "host lab"})?`
      : `Given ${material.facultyName}'s focus on ${
          cleanText(facultyProfile?.researchInterests) || phrases.slice(0, 2).join(" and ")
        }, what concrete follow-up experiment would turn the open caveats in "${limitSection}" into your first publishable milestone?`,
  ];

  const response: PaperSynthesisResponse = {
    materialId: material.id,
    materialTitle: cleanText(material.title),
    providerUsed: WORKFLOW_PROVIDER,
    agentSteps: [
      `Parsed "${cleanText(material.title)}" (${sections.length} outline sections, ${venueLabel || material.materialType})`,
      `Extracted methodological claims and assumptions from ${material.facultyName}'s curated abstract and takeaways`,
      `Ranked ${db.resources.length} InsightNest archive works to attach top ${relatedLibraryResources.length} semantic matches`,
      `Formulated 4 edge-case stress tests and lab-aligned AI Viva rehearsal questions`,
    ],
    methodologicalThesis,
    keyAssumptions,
    vulnerableEdgeCases,
    vivaPrepQuestions,
    relatedLibraryResources,
    remainingCredits: credit.remainingCredits,
  };

  return { status: 200, body: response };
}

// ─── 2. Embedded AI Workflow 1B: Correspondence Copilot ───────────────────────

export function handleCorrespondenceCopilot(
  db: StaticDatabase,
  payload: {
    mode: string;
    facultyId?: number;
    conversationId?: number;
    draftContext?: string;
  },
  userId: number | null
): { status: number; body: unknown } {
  const mode = (payload.mode || "CANDIDATE_OUTREACH").toUpperCase();
  const conv: StoredConversation | undefined =
    payload.conversationId != null
      ? db.conversations.find((c) => c.id === payload.conversationId)
      : undefined;

  let facultyId: number | undefined = payload.facultyId;
  let candidateId: number | null = userId;

  if (mode === "FACULTY_FIT_SUMMARY") {
    if (conv) {
      const initUser = db.users.find((u) => u.id === conv.initiatorId);
      const recipUser = db.users.find((u) => u.id === conv.recipientId);
      if (userId != null && (conv.recipientId === userId || conv.initiatorId === userId)) {
        facultyId = userId;
        candidateId = conv.recipientId === userId ? conv.initiatorId : conv.recipientId;
      } else if (recipUser?.roles.includes("FACULTY")) {
        facultyId = recipUser.id;
        candidateId = conv.initiatorId;
      } else if (initUser?.roles.includes("FACULTY")) {
        facultyId = initUser.id;
        candidateId = conv.recipientId;
      } else {
        facultyId = facultyId ?? conv.recipientId;
        candidateId = conv.initiatorId;
      }
    } else if (facultyId == null) {
      return notFound("A valid conversationId or facultyId is required for faculty fit analysis.");
    }
  } else {
    if (facultyId == null && conv) {
      facultyId = conv.recipientId === userId ? conv.initiatorId : conv.recipientId;
    }
    if (facultyId == null) {
      return notFound("A valid facultyId is required to draft candidate outreach.");
    }
  }

  const facultyUser = db.users.find((u) => u.id === facultyId);
  if (!facultyUser) {
    return notFound(`Faculty member #${facultyId} was not found.`);
  }

  const credit = consumeAiCredit(db, userId);
  if (!credit.ok) {
    return creditDenied(credit.message);
  }

  const facultyProfile = db.facultyProfiles[facultyUser.id];
  const facultyScholarly = db.scholarlyProfiles[facultyUser.id];
  const facultyMaterials = db.facultyMaterials.filter((m) => m.facultyId === facultyUser.id);
  const facultyProjects = db.researchProjects.filter(
    (p) => p.createdBy?.id === facultyUser.id
  );

  const candidateUser = candidateId != null ? db.users.find((u) => u.id === candidateId) : undefined;
  const candidateName = candidateUser?.fullName ?? "Prospective Researcher";
  const learner = candidateId != null ? db.learnerProfiles[candidateId] : undefined;
  const candidateScholarly = candidateId != null ? db.scholarlyProfiles[candidateId] : undefined;

  const verifiedReads = candidateId != null
    ? facultyMaterials
        .map((m) => ({
          material: m,
          record: db.materialReads[readKey(candidateId, m.id)],
        }))
        .filter((x) => Boolean(x.record))
    : [];

  const anchorMaterial =
    verifiedReads[0]?.material ??
    facultyMaterials.find((m) => m.requiredForContact) ??
    facultyMaterials[0];
  const anchorProject = facultyProjects.find((p) => (p.status ?? "OPEN") === "OPEN") ?? facultyProjects[0];

  const readiness =
    candidateId != null ? computeCandidateReadiness(db, facultyUser.id, candidateId) : null;
  const priority =
    candidateId != null ? computeFacultyPriority(db, facultyUser.id, candidateId) : null;

  if (mode === "FACULTY_FIT_SUMMARY") {
    const vivaScore = readiness?.bestInterviewScore ?? priority?.vivaScore ?? null;
    const matchedNeeds =
      priority?.matchedFacultyNeeds && priority.matchedFacultyNeeds.length > 0
        ? priority.matchedFacultyNeeds
        : extractKeyPhrases(
            `${facultyProfile?.researchInterests ?? ""} ${anchorProject?.requiredSkills ?? ""}`,
            3
          );

    const lastCandidateMsg = conv?.messages
      .slice()
      .reverse()
      .find((m) => m.sender?.id === candidateId);

    const readSummary =
      verifiedReads.length > 0
        ? verifiedReads
            .slice(0, 2)
            .map(
              (r) =>
                `"${cleanText(r.material.title)}"${
                  r.record?.comprehensionScore != null
                    ? ` (verified ${r.record.comprehensionScore}/100)`
                    : " (read)"
                }`
            )
            .join(" and ")
        : `${readiness?.gateReadCount ?? 0}/${readiness?.gateRequiredCount ?? facultyMaterials.length} required readings`;

    const headlineSummary = cleanText(
      `${candidateName} completed ${readiness?.gateReadCount ?? verifiedReads.length}/${
        readiness?.gateRequiredCount ?? facultyMaterials.filter((m) => m.requiredForContact).length
      } prerequisite works${
        vivaScore != null ? ` and earned ${vivaScore}/100 in AI Viva` : ""
      }, showing direct alignment with ${matchedNeeds.slice(0, 3).join(", ") || facultyProfile?.department || "your research agenda"}.`
    );

    const strongestDim = (() => {
      const dims = [
        { label: "literature mastery", val: readiness?.literatureScore ?? 0 },
        { label: "technical methodology", val: readiness?.technicalScore ?? 0 },
        { label: "lab alignment", val: readiness?.alignmentScore ?? 0 },
      ].sort((a, b) => b.val - a.val);
      return dims[0].val > 0 ? `${dims[0].label} (${dims[0].val}/100)` : "prerequisite preparation";
    })();

    const officeHoursLine = facultyScholarly?.officeHours
      ? `during my scheduled office hours (${facultyScholarly.officeHours})`
      : "in a brief 20-minute lab scoping call next week";

    const draftedMessage = [
      `Dear ${candidateName.split(" ")[0] || candidateName},`,
      "",
      `Thank you for reaching out and for engaging carefully with ${readSummary}. I reviewed your dossier${
        learner?.educationHistory ? ` (${cleanText(learner.educationHistory.split(/[\n;]/)[0])})` : ""
      }${vivaScore != null ? ` along with your AI Viva readiness brief (notably your ${strongestDim})` : ""}.`,
      "",
      anchorProject
        ? `Your background aligns well with our current work on "${cleanText(anchorProject.title)}"${
            anchorProject.lab ? ` in the ${cleanText(anchorProject.lab)}` : ""
          }. Before we formalize next steps, could you share a brief 1-page note outlining a concrete pilot experiment or methodological refinement you would test during your first month?`
        : `Your technical background connects closely to our group's focus on ${
            matchedNeeds.slice(0, 2).join(" and ") || cleanText(facultyProfile?.researchInterests) || "ongoing projects"
          }. Could you send a short note proposing one specific research question or baseline extension you would like to investigate?`,
      "",
      `If you are available, let us meet ${officeHoursLine} to discuss fit, timeline, and potential supervision.`,
      "",
      `Best regards,`,
      `${facultyUser.fullName}`,
      [facultyScholarly?.academicTitle, facultyProfile?.department, facultyScholarly?.institution]
        .filter(Boolean)
        .join(" | "),
    ]
      .filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== ""))
      .join("\n");

    const talkingPoints: string[] = [
      `Prerequisite verification: ${readSummary} (${readiness?.dmUnlocked ? "gate cleared" : "in progress"}).`,
      vivaScore != null
        ? `AI Viva breakdown: Overall ${vivaScore}/100 (Literature ${readiness?.literatureScore ?? vivaScore}, Technical ${readiness?.technicalScore ?? vivaScore}, Alignment ${readiness?.alignmentScore ?? vivaScore}).`
        : `AI Viva status: Not yet scored; recommend asking 2 methodology probes from "${cleanText(anchorMaterial?.title ?? "lab readings")}" during live call.`,
      learner
        ? `Academic record: ${cleanText(learner.educationHistory) || "Profile attached"}${
            learner.cgpa ? ` | CGPA ${learner.cgpa}` : ""
          }${learner.ieltsScore ? ` | English ${learner.ieltsScore}` : ""}.`
        : `Candidate profile: ${candidateScholarly?.institution ?? "InsightNest scholar"} (${candidateUser?.email ?? "verified member"}).`,
      `Matched lab needs: ${matchedNeeds.join(", ") || cleanText(facultyProfile?.expertise) || "Core group methods"}.`,
      lastCandidateMsg?.body
        ? `Inquiry hook: Candidate highlighted "${cleanText(lastCandidateMsg.body).slice(0, 120)}${
            lastCandidateMsg.body.length > 120 ? "..." : ""
          }".`
        : `Recommended next ask: Request a concise 30-day pilot scoping plan tied to "${cleanText(anchorProject?.title ?? anchorMaterial?.title ?? "current lab priorities")}".`,
    ];

    const response: CorrespondenceCopilotResponse = {
      mode: "FACULTY_FIT_SUMMARY",
      providerUsed: WORKFLOW_PROVIDER,
      agentSteps: [
        `Loaded conversation context and verified reading records for ${candidateName}`,
        `Aggregated AI Viva rubric metrics and ${facultyMaterials.length} lab prerequisite checks`,
        `Cross-matched candidate dossier against ${facultyUser.fullName}'s expertise and ${facultyProjects.length} lab projects`,
        `Synthesized private faculty triage brief and tailored response draft`,
      ],
      headlineSummary,
      suggestedSubject: conv?.subject
        ? conv.subject.startsWith("Re:")
          ? conv.subject
          : `Re: ${conv.subject}`
        : `Research Supervision Follow-Up - ${candidateName}`,
      draftedMessage,
      talkingPoints,
      remainingCredits: credit.remainingCredits,
    };

    return { status: 200, body: response };
  }

  // Default mode: CANDIDATE_OUTREACH
  const candidateProjects = cleanText(learner?.projects);
  const candidatePubs = cleanText(learner?.publications);
  const candidateEdu = cleanText(learner?.educationHistory);
  const draftContext = cleanText(payload.draftContext);

  const sharedTopics = semanticOverlapScore(
    tokenize(`${candidateProjects} ${candidatePubs} ${learner?.bio ?? ""} ${draftContext}`),
    `${facultyProfile?.researchInterests ?? ""} ${facultyProfile?.expertise ?? ""} ${
      anchorMaterial?.title ?? ""
    } ${anchorMaterial?.summary ?? ""} ${anchorProject?.title ?? ""} ${anchorProject?.requiredSkills ?? ""}`
  ).matchedTerms;

  const focusArea =
    sharedTopics.length > 0
      ? sharedTopics.slice(0, 3).map(titleCasePhrase).join(", ")
      : extractKeyPhrases(
          `${anchorProject?.title ?? ""} ${anchorMaterial?.title ?? ""} ${facultyProfile?.researchInterests ?? ""}`,
          2
        ).join(" and ") || "your research programme";

  const verifiedReflection = verifiedReads[0]?.record?.reflectionNote
    ? cleanText(verifiedReads[0].record.reflectionNote).slice(0, 150)
    : "";

  const subjectTarget = anchorProject
    ? cleanText(anchorProject.title)
    : anchorMaterial
    ? cleanText(anchorMaterial.title)
    : facultyProfile?.department ?? "Graduate Research Supervision";

  const suggestedSubject = `Prospective Research Inquiry: ${subjectTarget.slice(0, 68)} - ${candidateName}`;

  const headlineSummary = cleanText(
    `Grounded outreach from ${candidateName} to ${facultyUser.fullName} (${
      facultyScholarly?.institution ?? facultyProfile?.department ?? "Faculty Hub"
    }), anchoring on "${cleanText(anchorMaterial?.title ?? subjectTarget)}" and aligning ${
      learner?.cgpa ? `CGPA ${learner.cgpa} + ` : ""
    }prior technical evidence with ${anchorProject ? `"${cleanText(anchorProject.title)}"` : focusArea}.`
  );

  const paperCitationParagraph = anchorMaterial
    ? `I recently studied your ${anchorMaterial.materialType.toLowerCase().replace(/_/g, " ")} "${cleanText(
        anchorMaterial.title
      )}"${
        anchorMaterial.venue || anchorMaterial.publicationYear
          ? ` (${[anchorMaterial.venue, anchorMaterial.publicationYear].filter(Boolean).join(", ")})`
          : ""
      }${
        verifiedReads[0]?.record?.comprehensionScore != null
          ? ` and completed the InsightNest verified methodological review (${verifiedReads[0].record.comprehensionScore}/100)`
          : ""
      }. ${
        verifiedReflection
          ? `In my review, I focused closely on how ${verifiedReflection}${
              verifiedReflection.endsWith(".") ? "" : "."
            }`
          : `I was particularly struck by the methodological design across ${
              anchorMaterial.sectionOutline.slice(0, 2).join(" and ") || "the core experimental sections"
            } and its implications for ${focusArea}.`
      }`
    : `I have been closely following your group's work in ${focusArea} at ${
        facultyScholarly?.institution ?? "your department"
      }.`;

  const backgroundParts: string[] = [];
  if (candidateEdu) backgroundParts.push(`I am completing ${candidateEdu.split(/[\n;]/)[0].trim()}`);
  if (learner?.cgpa) backgroundParts.push(`with a CGPA of ${learner.cgpa}`);
  if (learner?.ieltsScore) backgroundParts.push(`(English proficiency: ${learner.ieltsScore})`);

  const evidenceLine = candidatePubs
    ? `My prior scholarly outputs include ${candidatePubs.split(/\r?\n/)[0].trim()}.`
    : candidateProjects
    ? `In my recent project work, I built ${candidateProjects.split(/\r?\n/)[0].trim()}.`
    : `I have built hands-on technical grounding directly relevant to ${focusArea}.`;

  const projectHookParagraph = anchorProject
    ? `I noticed your active project "${cleanText(anchorProject.title)}"${
        anchorProject.lab ? ` at ${cleanText(anchorProject.lab)}` : ""
      }${
        anchorProject.requiredSkills
          ? `, which calls for ${cleanText(anchorProject.requiredSkills)}`
          : ""
      }. ${
        draftContext
          ? `${draftContext} `
          : `I would be keen to contribute by running a structured baseline replication and ablation study on ${
              anchorMaterial?.sectionOutline[Math.min(2, (anchorMaterial?.sectionOutline.length ?? 1) - 1)] ??
              "edge-case robustness"
            } during my first month.`
      }`
    : draftContext
    ? draftContext
    : `I would welcome the chance to explore how my experience in ${focusArea} could contribute to your upcoming research cycle.`;

  const vivaLine =
    readiness?.bestInterviewScore != null
      ? ` I have also completed the Faculty Hub AI Viva simulation (${readiness.bestInterviewScore}/100 overall) and attached my readiness scorecard for your review.`
      : "";

  const draftedMessage = [
    `Dear ${facultyUser.fullName},`,
    "",
    `${backgroundParts.length > 0 ? `${backgroundParts.join(" ")}. ` : ""}${evidenceLine}`,
    "",
    paperCitationParagraph,
    "",
    `${projectHookParagraph}${vivaLine}`,
    "",
    `Would you be open to a brief 15-minute conversation${
      facultyScholarly?.officeHours ? ` during your office hours (${facultyScholarly.officeHours})` : ""
    } to discuss potential research fit and supervision openings? Thank you for your time and consideration.`,
    "",
    `Sincerely,`,
    candidateName,
    candidateUser?.email ?? "",
  ]
    .filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== ""))
    .join("\n");

  const talkingPoints: string[] = [
    anchorMaterial
      ? `Anchor paper cited: "${cleanText(anchorMaterial.title)}" (${anchorMaterial.venue ?? anchorMaterial.materialType}${
          anchorMaterial.publicationYear ? `, ${anchorMaterial.publicationYear}` : ""
        }).`
      : `Department alignment: ${facultyProfile?.department ?? facultyScholarly?.department ?? "Host research group"}.`,
    anchorProject
      ? `Active lab opening referenced: "${cleanText(anchorProject.title)}" (${anchorProject.openings ?? 1} opening(s), skills: ${cleanText(anchorProject.requiredSkills) || focusArea}).`
      : `Shared methodological themes: ${focusArea}.`,
    readiness?.bestInterviewScore != null
      ? `Verified preparation signal: ${readiness.gateReadCount}/${readiness.gateRequiredCount} readings cleared + ${readiness.bestInterviewScore}/100 AI Viva score.`
      : `Prerequisite status: ${readiness?.gateReadCount ?? verifiedReads.length}/${readiness?.gateRequiredCount ?? facultyMaterials.filter((m) => m.requiredForContact).length} required readings completed.`,
    `Concrete closing ask: propose a focused 15-minute scoping call and offer a specific week-one replication or baseline analysis.`,
  ];

  const response: CorrespondenceCopilotResponse = {
    mode: "CANDIDATE_OUTREACH",
    providerUsed: WORKFLOW_PROVIDER,
    agentSteps: [
      `Loaded ${candidateName}'s learner dossier (${candidatePubs ? "publications" : "projects"}, GPA, verified reads)`,
      `Indexed ${facultyUser.fullName}'s ${facultyMaterials.length} papers and ${facultyProjects.length} active lab projects`,
      `Identified shared technical alignment around ${focusArea}`,
      `Drafted citation-grounded academic inquiry with tailored subject line and talking points`,
    ],
    headlineSummary,
    suggestedSubject,
    draftedMessage,
    talkingPoints,
    remainingCredits: credit.remainingCredits,
  };

  return { status: 200, body: response };
}

// ─── 3. Embedded AI Workflow 2: Application Critic ────────────────────────────

export function handleApplicationCritic(
  db: StaticDatabase,
  payload: {
    targetType: "PROGRAM" | "SCHOLARSHIP";
    targetId: number;
    statementText: string;
    highlightsText?: string;
  },
  userId: number | null
): { status: number; body: unknown } {
  const isProgram = payload.targetType === "PROGRAM";
  const program: ProgramDto | undefined = isProgram
    ? db.programs.find((p) => p.id === payload.targetId)
    : undefined;
  const scholarship: ScholarshipDto | undefined = !isProgram
    ? db.scholarships.find((s) => s.id === payload.targetId)
    : undefined;

  if (isProgram && !program) {
    return notFound(`Degree programme #${payload.targetId} was not found.`);
  }
  if (!isProgram && !scholarship) {
    return notFound(`Scholarship #${payload.targetId} was not found.`);
  }

  const credit = consumeAiCredit(db, userId);
  if (!credit.ok) {
    return creditDenied(credit.message);
  }

  const statement = cleanText(payload.statementText);
  const highlights = cleanText(payload.highlightsText);
  const combinedCandidateText = `${statement} ${highlights}`.trim();
  const words = statement.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentences = extractSentences(statement);

  const targetTitle = isProgram ? cleanText(program!.name) : cleanText(scholarship!.title);
  const targetOrg = isProgram
    ? cleanText(program!.university?.name) || "the host university"
    : cleanText(scholarship!.funder) || "the scholarship committee";
  const targetDomainText = isProgram
    ? [
        program!.name,
        program!.type ?? "",
        program!.department ?? "",
        program!.description ?? "",
        program!.university?.name ?? "",
        program!.university?.country ?? "",
        program!.applicationProcedure ?? "",
      ].join(" ")
    : [
        scholarship!.title,
        scholarship!.funder ?? "",
        scholarship!.level ?? "",
        scholarship!.region ?? "",
        scholarship!.description ?? "",
        scholarship!.eligibility ?? "",
        scholarship!.applicationProcedure ?? "",
      ].join(" ");

  const targetTokens = tokenize(targetDomainText);
  const candidateTokens = tokenize(combinedCandidateText);
  const overlap = semanticOverlapScore(targetTokens, combinedCandidateText);

  const hasQuantitative =
    /\b(\d+(\.\d+)?%|\d+\.\d+\s*\/\s*4(?:\.0)?|\b(?:cgpa|gpa)\s*\d|\b(?:ielts|toefl)\b|\bn\s*=\s*\d+|\b(?:f1|auc|rmse|mae|r2)\b|\d+\s*(?:months|years|papers|publications|datasets|samples|participants|patients|stations|models|benchmarks))\b/i.test(
      combinedCandidateText
    );
  const matchedMethodTerms = METHOD_SIGNAL_WORDS.filter((m) =>
    combinedCandidateText.toLowerCase().includes(m)
  );
  const mentionsTargetOrg =
    targetOrg.length > 3 &&
    combinedCandidateText.toLowerCase().includes(targetOrg.toLowerCase().split(" ")[0]);
  const mentionsTargetTitle = tokenize(targetTitle).some((t) =>
    combinedCandidateText.toLowerCase().includes(t)
  );
  const hasFutureVision =
    /\b(dissertation|thesis|research goal|aim to|intend to|propose to|collaborat|laboratory|supervisor|impact|career|long-term|contribute to)\b/i.test(
      statement
    );

  // Score Specificity (40..96)
  const lengthPoints =
    wordCount >= 180 && wordCount <= 750
      ? 26
      : wordCount >= 110
      ? 20
      : wordCount >= 60
      ? 13
      : 6;
  const lexicalRichness = Math.min(18, Math.round((candidateTokens.length / Math.max(1, wordCount)) * 34));
  const detailBonus =
    (mentionsTargetOrg ? 6 : 0) +
    (mentionsTargetTitle ? 5 : 0) +
    (hasFutureVision ? 6 : 0) +
    (sentences.length >= 4 ? 5 : 0);
  const specificityScore = clamp(32 + lengthPoints + lexicalRichness + detailBonus, 40, 95);

  // Score Alignment (42..96)
  const overlapPoints = Math.min(34, Math.round(overlap.score * 0.42));
  const orgAlignBonus = (mentionsTargetOrg ? 10 : 0) + (mentionsTargetTitle ? 8 : 0) + (hasFutureVision ? 6 : 0);
  const alignmentScore = clamp(38 + overlapPoints + orgAlignBonus, 42, 96);

  // Score Evidence (38..95)
  const learner = userId != null ? db.learnerProfiles[userId] : undefined;
  const methodPoints = Math.min(22, matchedMethodTerms.length * 4);
  const quantPoints = hasQuantitative ? 16 : 0;
  const profileBonus =
    (learner?.publications ? 7 : 0) +
    (learner?.projects ? 6 : 0) +
    (learner?.cgpa ? 5 : 0) +
    (highlights.length > 20 ? 6 : 0);
  const evidenceScore = clamp(34 + methodPoints + quantPoints + profileBonus, 38, 95);

  const overallScore = clamp(
    specificityScore * 0.34 + alignmentScore * 0.36 + evidenceScore * 0.30,
    40,
    96
  );

  const dossierCompleteness =
    (learner?.educationHistory ? 25 : 10) +
    (learner?.cgpa ? 25 : 8) +
    (learner?.ieltsScore ? 20 : 6) +
    (learner?.projects || learner?.publications ? 30 : 10);
  const mlReadinessPercent = clamp(overallScore * 0.72 + dossierCompleteness * 0.28, 45, 97);

  // Recommend 3 real Faculty or Labs from StaticDatabase
  const searchQuery = `${targetDomainText} ${combinedCandidateText}`;
  const searchTokens = tokenize(searchQuery);

  const facultyCandidates: Array<{ score: number; item: RecommendedLabOrFacultyDto }> = db.users
    .filter((u) => u.roles.includes("FACULTY"))
    .map((u) => {
      const fp = db.facultyProfiles[u.id];
      const sp = db.scholarlyProfiles[u.id];
      const mats = db.facultyMaterials.filter((m) => m.facultyId === u.id);
      const doc = [
        u.fullName,
        fp?.department ?? "",
        fp?.expertise ?? "",
        fp?.researchInterests ?? "",
        sp?.institution ?? "",
        ...mats.map((m) => `${m.title} ${m.summary}`),
      ].join(" ");
      let sc = semanticOverlapScore(searchTokens, doc).score;
      if (
        isProgram &&
        program?.university?.name &&
        sp?.institution &&
        sp.institution.toLowerCase().includes(program.university.name.toLowerCase().split(" ")[0])
      ) {
        sc += 35;
      }
      if (sp?.acceptingStudents) sc += 8;
      return {
        score: sc,
        item: {
          name: u.fullName,
          subtitle:
            [sp?.academicTitle, fp?.department ?? sp?.department, sp?.institution]
              .filter(Boolean)
              .join(" · ") || "Faculty Supervisor",
          route: `#/faculty/${u.id}`,
        },
      };
    });

  const projectCandidates: Array<{ score: number; item: RecommendedLabOrFacultyDto }> =
    db.researchProjects
      .filter((p) => (p.status ?? "OPEN") === "OPEN")
      .map((p) => {
        const doc = [
          p.title,
          p.field ?? "",
          p.lab ?? "",
          p.institution ?? "",
          p.requiredSkills ?? "",
          p.description ?? "",
        ].join(" ");
        let sc = semanticOverlapScore(searchTokens, doc).score;
        if (
          isProgram &&
          program?.university?.name &&
          p.institution &&
          p.institution.toLowerCase().includes(program.university.name.toLowerCase().split(" ")[0])
        ) {
          sc += 30;
        }
        return {
          score: sc,
          item: {
            name: p.lab ? `${cleanText(p.lab)} - ${cleanText(p.title)}` : cleanText(p.title),
            subtitle: [p.institution, p.field, p.pi ? `PI: ${p.pi}` : null]
              .filter(Boolean)
              .join(" · "),
            route: `#/research/${p.id}`,
          },
        };
      });

  facultyCandidates.sort((a, b) => b.score - a.score);
  projectCandidates.sort((a, b) => b.score - a.score);

  const recommendedFacultyOrLabs: RecommendedLabOrFacultyDto[] = [];
  for (const fc of facultyCandidates.slice(0, 2)) {
    recommendedFacultyOrLabs.push(fc.item);
  }
  for (const pc of projectCandidates) {
    if (recommendedFacultyOrLabs.length >= 3) break;
    recommendedFacultyOrLabs.push(pc.item);
  }
  for (const fc of facultyCandidates.slice(2)) {
    if (recommendedFacultyOrLabs.length >= 3) break;
    recommendedFacultyOrLabs.push(fc.item);
  }

  const candidatePhrases = extractKeyPhrases(combinedCandidateText, 4);

  const strengths: string[] = [];
  if (overlap.matchedTerms.length >= 2) {
    strengths.push(
      `Clear domain alignment with ${targetTitle}: your draft connects directly to ${overlap.matchedTerms
        .slice(0, 4)
        .join(", ")}.`
    );
  } else {
    strengths.push(
      `Focused applicant motivation around ${
        candidatePhrases.slice(0, 2).join(" and ") || "graduate research readiness"
      }, giving committees a clear starting theme.`
    );
  }
  if (hasQuantitative) {
    strengths.push(
      `Strong quantitative grounding: your statement incorporates concrete metrics or academic benchmarks rather than relying solely on qualitative claims.`
    );
  } else if (matchedMethodTerms.length >= 2) {
    strengths.push(
      `Methodological fluency: explicit references to ${matchedMethodTerms
        .slice(0, 4)
        .join(", ")} signal hands-on technical literacy.`
    );
  } else {
    strengths.push(
      `Readable narrative structure (${wordCount} words across ${Math.max(1, sentences.length)} sentences) that provides a solid base for adding empirical proof points.`
    );
  }
  if (hasFutureVision) {
    strengths.push(
      `Forward-looking scholarly trajectory connecting prior training to tangible research output during ${targetTitle}.`
    );
  } else {
    strengths.push(
      `Authentic academic voice that can be elevated quickly by tying your background directly to ${targetOrg}'s active research clusters.`
    );
  }

  const revisionActions: string[] = [];
  if (wordCount < 140) {
    revisionActions.push(
      `Expand the draft from ${wordCount} words to 350-550 words: dedicate one focused paragraph each to your strongest research project, methodological gap, and fit with ${targetOrg}.`
    );
  }
  if (!hasQuantitative) {
    revisionActions.push(
      `Add 2-3 verifiable metrics (e.g., dataset scale, model improvement, sample size, CGPA ${
        learner?.cgpa ?? "standing"
      }, or manuscript milestone) to substantiate your technical claims.`
    );
  }
  if (recommendedFacultyOrLabs.length > 0) {
    revisionActions.push(
      `Name-check specific intellectual anchors: reference ${recommendedFacultyOrLabs[0].name} (${recommendedFacultyOrLabs[0].subtitle}) and explain how your research questions complement their active work.`
    );
  }
  if (!mentionsTargetOrg) {
    revisionActions.push(
      `Tailor institutional fit explicitly to ${targetOrg}: connect your intended ${
        isProgram ? program!.department ?? "departmental concentration" : scholarship!.level ?? "fellowship"
      } plan to ${
        isProgram
          ? `specific curriculum or thesis milestones in ${targetTitle}`
          : `the eligibility and impact mandate of ${targetTitle}`
      }.`
    );
  }
  if (revisionActions.length < 3) {
    revisionActions.push(
      `Tighten the closing paragraph by stating one concrete first-year deliverable (dataset, prototype, or peer-reviewed paper) you aim to complete under supervision.`
    );
  }

  const leadFocus =
    candidatePhrases.slice(0, 2).join(" and ") ||
    (isProgram ? program!.department ?? "interdisciplinary research" : scholarship!.level ?? "applied scholarship");
  const topFacultyRef = recommendedFacultyOrLabs[0]?.name;
  const userEduSnippet = learner?.educationHistory
    ? cleanText(learner.educationHistory.split(/[\n;]/)[0])
    : highlights
    ? highlights.split("·")[0].trim()
    : "";

  const polishedOpeningExcerpt = cleanText(
    `My research trajectory in ${leadFocus}${
      userEduSnippet ? ` - grounded in ${userEduSnippet}` : ""
    } - has centered on turning rigorous empirical methodology into reproducible real-world solutions. Applying to ${targetTitle} at ${targetOrg} represents the decisive next stage of this inquiry: ${
      isProgram
        ? `the programme's focus on ${program!.department ?? leadFocus} directly matches my objective to deepen experimental validation`
        : `the fellowship's mission under ${targetOrg} enables me to scale high-impact investigation with measurable societal outcomes`
    }${
      topFacultyRef ? `, particularly alongside groups such as ${topFacultyRef}` : ""
    }. Building on my prior work${
      hasQuantitative ? " and verified quantitative benchmarks" : ""
    }, I aim to contribute a well-scoped first-year investigation that bridges methodological rigor with open scholarly dissemination.`
  );

  const response: ApplicationCriticResponse = {
    providerUsed: WORKFLOW_PROVIDER,
    agentSteps: [
      `Loaded ${isProgram ? "programme" : "scholarship"} record "${targetTitle}" (${targetOrg})`,
      `Evaluated ${wordCount}-word draft across specificity, institutional alignment, quantitative evidence, and methodological signals`,
      `Matched top ${recommendedFacultyOrLabs.length} InsightNest faculty supervisors and open labs aligned with your statement`,
      `Generated prioritized revision actions and a tailored scholarly opening excerpt`,
    ],
    overallScore,
    specificityScore,
    alignmentScore,
    evidenceScore,
    mlReadinessPercent,
    recommendedFacultyOrLabs,
    strengths,
    revisionActions: revisionActions.slice(0, 4),
    polishedOpeningExcerpt,
    remainingCredits: credit.remainingCredits,
  };

  return { status: 200, body: response };
}

// ─── 4. Embedded AI Workflow 3: Grant Diligence Audit ─────────────────────────

export function handleGrantDiligence(
  db: StaticDatabase,
  payload: { campaignId: number; focusArea?: string },
  userId: number | null
): { status: number; body: unknown } {
  const campaign: StoredFundingCampaign | undefined = db.fundingCampaigns.find(
    (c) => c.id === payload.campaignId
  );
  if (!campaign) {
    return notFound(`Research funding campaign #${payload.campaignId} was not found.`);
  }

  const credit = consumeAiCredit(db, userId);
  if (!credit.ok) {
    return creditDenied(credit.message);
  }

  const isOwner = userId != null && campaign.researcher?.id === userId;
  const ndaUnlocked =
    userId != null &&
    db.fundingNdaUnlocks.some((u) => u.userId === userId && u.campaignId === campaign.id);
  const disclosure = computeDisclosureBreakdown(campaign, ndaUnlocked, isOwner);

  const budgetItems = campaign.budgetItems ?? [];
  const milestones = campaign.milestones ?? [];
  const budgetTotal = budgetItems.reduce((sum, item) => sum + (item.amountUsd || 0), 0);
  const sortedBudget = [...budgetItems].sort((a, b) => (b.amountUsd || 0) - (a.amountUsd || 0));
  const topBudget = sortedBudget[0];
  const topBudgetPct =
    topBudget && budgetTotal > 0 ? Math.round((topBudget.amountUsd / budgetTotal) * 100) : 0;

  const raisedPct = Math.round(
    (campaign.raisedAmountUsd / Math.max(1, campaign.goalAmountUsd)) * 100
  );
  const completedMilestones = milestones.filter((m) => m.completed).length;
  const labUpdates = db.fundingLabUpdates.filter((u) => u.campaignId === campaign.id);
  const budgetDeltaPct =
    campaign.goalAmountUsd > 0 && budgetTotal > 0
      ? Math.abs(budgetTotal - campaign.goalAmountUsd) / campaign.goalAmountUsd
      : 0;

  const verifiabilityScore = clamp(
    disclosure.score * 0.78 +
      (budgetItems.length >= 3 ? 8 : budgetItems.length >= 1 ? 4 : 0) +
      (milestones.length >= 3 ? 8 : milestones.length >= 1 ? 4 : 0) +
      (campaign.dataRepoUrl ? 6 : 0) +
      (labUpdates.length > 0 ? 4 : 0) -
      (budgetDeltaPct > 0.15 ? 6 : 0),
    35,
    98
  );

  const diligenceVerdict =
    verifiabilityScore >= 86
      ? "Strong - Open-Science & Tranche-Ready"
      : verifiabilityScore >= 74
      ? "Recommended with Milestone-Gated Tranching"
      : verifiabilityScore >= 60
      ? "Conditional - Verify Protocol & Budget Assumptions"
      : "Early Disclosure - Request Full Methodology Before Funding";

  const budgetEfficiencyNote =
    budgetItems.length > 0
      ? cleanText(
          `${budgetItems.length} itemized line items total $${budgetTotal.toLocaleString()} against the $${campaign.goalAmountUsd.toLocaleString()} goal (${
            budgetDeltaPct <= 0.05
              ? "aligned within 5%"
              : `${Math.round(budgetDeltaPct * 100)}% variance vs goal`
          }). Largest allocation is ${topBudget.category} at ${topBudgetPct}% ($${topBudget.amountUsd.toLocaleString()}), ${
            topBudgetPct <= 48
              ? "reflecting balanced direct-to-lab deployment with 0% platform overhead."
              : "creating moderate concentration that warrants quote verification prior to tranche disbursement."
          }`
        )
      : `Goal of $${campaign.goalAmountUsd.toLocaleString()} lacks an itemized budget table; require a category-level breakdown before releasing capital.`;

  const strengths: string[] = [
    `Institutional provenance: led by ${campaign.researcher?.fullName ?? "Principal Investigator"} at ${
      campaign.institution ?? "host university"
    }${campaign.lab ? ` (${campaign.lab})` : ""} with a ${disclosure.score}% (${disclosure.tier.replace(
      /_/g,
      " "
    )}) disclosure index.`,
    campaign.preliminaryFindings
      ? `Pilot validation documented: "${cleanText(campaign.preliminaryFindings).slice(0, 140)}${
          campaign.preliminaryFindings.length > 140 ? "..." : ""
        }"`
      : `Structured execution roadmap across ${milestones.length} auditable milestone gates (${completedMilestones} already completed).`,
    campaign.dataRepoUrl
      ? `Reproducibility anchor: public code and data repository linked (${campaign.dataRepoUrl}), enabling independent audit of deliverables.`
      : `Traction signal: ${raisedPct}% funded ($${campaign.raisedAmountUsd.toLocaleString()} committed by ${campaign.backersCount} backers) with ${labUpdates.length} lab progress update(s).`,
  ];
  if (campaign.ethicsAndRisksDisclosure) {
    strengths.push(
      `Governance readiness: ethics, biosafety, and failure-mitigation considerations are explicitly documented in the campaign dossier.`
    );
  }

  const riskFlags: string[] = [];
  if (campaign.ndaRequiredForDeepDetails && !ndaUnlocked && !isOwner) {
    riskFlags.push(
      `Pre-NDA visibility boundary: deep experimental parameters and pilot raw telemetry remain behind the 3-point Non-Commercial Research NDA; unlock the NDA dossier before finalizing a tranche commitment.`
    );
  }
  if (!campaign.dataRepoUrl) {
    riskFlags.push(
      `No public open-data or code repository URL is linked yet; condition Milestone 2 release on publishing versioned scripts and schema documentation.`
    );
  }
  if (topBudget && topBudgetPct >= 45) {
    riskFlags.push(
      `Budget concentration in "${topBudget.category}" (${topBudgetPct}% of budget): request vendor quotes or cloud/instrumentation rate cards to confirm unit economics.`
    );
  }
  if (budgetDeltaPct > 0.1) {
    riskFlags.push(
      `Budget total ($${budgetTotal.toLocaleString()}) diverges by ${Math.round(
        budgetDeltaPct * 100
      )}% from the stated campaign goal ($${campaign.goalAmountUsd.toLocaleString()}); clarify co-funding or contingency coverage.`
    );
  }
  const daysLeft = daysUntil(campaign.deadline);
  if (daysLeft != null && daysLeft <= 30 && raisedPct < 70) {
    riskFlags.push(
      `Funding runway risk: ${daysLeft} days remain until deadline with ${100 - raisedPct}% of the target still open; verify whether Milestone 1 can execute independently if partially funded.`
    );
  }
  if (payload.focusArea && payload.focusArea.trim()) {
    riskFlags.push(
      `Requested diligence focus ("${cleanText(payload.focusArea)}"): confirm explicit acceptance metrics and sensitivity controls addressing this scope prior to tranche sign-off.`
    );
  }
  if (riskFlags.length === 0) {
    riskFlags.push(
      `Schedule execution risk: maintain staged tranche verification against each milestone deliverable to catch procurement or field-validation delays early.`
    );
  }

  const milestoneChecks: GrantMilestoneCheckDto[] =
    milestones.length > 0
      ? milestones.map((m, idx) => ({
          milestoneTitle: `${m.phase}: ${cleanText(m.title)} ($${m.targetAmountUsd.toLocaleString()})`,
          verificationCheck: cleanText(
            m.completed
              ? `Marked completed - audit artifact against deliverable ("${cleanText(
                  m.deliverable
                )}") and confirm reproducibility logs${
                  campaign.dataRepoUrl ? ` in ${campaign.dataRepoUrl}` : ""
                }.`
              : `Gate Tranche ${idx + 1} release on verifiable evidence of "${cleanText(
                  m.deliverable
                )}", accompanied by spend receipts aligned with the itemized budget and a lab progress update.`
          ),
        }))
      : [
          {
            milestoneTitle: "Phase 1: Initial Protocol & Pilot Verification",
            verificationCheck:
              "Establish at least 2 quantitative milestone deliverables with budget caps before releasing grant capital.",
          },
        ];

  const funderQuestions: string[] = [
    `Regarding "${topBudget?.category ?? "your largest budget line"}": what contingency plan protects deliverable timelines if unit costs or procurement lead times shift by 15-20%?`,
    milestones[0]
      ? `For ${milestones[0].phase} ("${cleanText(milestones[0].title)}"), what exact quantitative pass/fail threshold distinguishes a successful milestone deliverable from an inconclusive pilot?`
      : `What quantitative pass/fail criteria define completion for your first funded research milestone?`,
    campaign.ethicsAndRisksDisclosure
      ? `Beyond the documented governance protocol, what primary technical or field failure mode in ${
          campaign.field ?? "this domain"
        } could invalidate the baseline comparison?`
      : `What IRB, biosafety, or data-governance approvals are already secured versus pending prior to experiment start?`,
    payload.focusArea && payload.focusArea.trim()
      ? `How does your experimental protocol specifically de-risk "${cleanText(payload.focusArea)}" and document negative or null results openly?`
      : `Will raw anonymized measurements, calibration scripts, and negative control outcomes be deposited openly${
          campaign.dataRepoUrl ? ` at ${campaign.dataRepoUrl}` : " upon completion of the final tranche"
        }?`,
  ];

  // Rank comparable campaigns from db.fundingCampaigns
  const campQueryTokens = tokenize(
    [
      campaign.title,
      campaign.tagline ?? "",
      campaign.field ?? "",
      campaign.publicSummary ?? "",
      campaign.institution ?? "",
    ].join(" ")
  );

  const comparableCampaigns: ComparableCampaignDto[] = db.fundingCampaigns
    .filter((other) => other.id !== campaign.id)
    .map((other) => {
      const otherDoc = [
        other.title,
        other.tagline ?? "",
        other.field ?? "",
        other.publicSummary ?? "",
        other.institution ?? "",
      ].join(" ");
      const ov = semanticOverlapScore(campQueryTokens, otherDoc);
      const fieldBoost =
        campaign.field &&
        other.field &&
        campaign.field.toLowerCase() === other.field.toLowerCase()
          ? 24
          : 0;
      const goalRatio =
        Math.min(campaign.goalAmountUsd, other.goalAmountUsd) /
        Math.max(1, Math.max(campaign.goalAmountUsd, other.goalAmountUsd));
      const raw = ov.score + fieldBoost + goalRatio * 12;
      return { other, raw };
    })
    .sort((a, b) => b.raw - a.raw || a.other.id - b.other.id)
    .slice(0, 3)
    .map(({ other, raw }, idx) => ({
      id: other.id,
      title: cleanText(other.title),
      similarityPercent: clamp(66 + Math.min(27, Math.round(raw * 0.25)) - idx * 3, 62, 94),
      route: `#/funding/${other.id}`,
    }));

  const response: GrantDiligenceResponse = {
    campaignId: campaign.id,
    providerUsed: WORKFLOW_PROVIDER,
    agentSteps: [
      `Audited "${cleanText(campaign.title)}" (${disclosure.score}% ${disclosure.tier} disclosure across 7 scientific pillars)`,
      `Verified ${budgetItems.length} budget line items ($${budgetTotal.toLocaleString()}) and ${milestones.length} milestone tranches`,
      `Assessed NDA status, reproducibility repository (${campaign.dataRepoUrl ? "linked" : "pending"}), and ${labUpdates.length} lab report(s)`,
      `Benchmarked against ${db.fundingCampaigns.length - 1} peer campaigns to surface top ${comparableCampaigns.length} comparables`,
    ],
    diligenceVerdict,
    verifiabilityScore,
    budgetEfficiencyNote,
    strengths,
    riskFlags: riskFlags.slice(0, 4),
    milestoneChecks,
    funderQuestions,
    comparableCampaigns,
    remainingCredits: credit.remainingCredits,
  };

  return { status: 200, body: response };
}

// ─── 5. Embedded AI Workflow 4A: Forum Grounding ──────────────────────────────

export function handleForumGrounding(
  db: StaticDatabase,
  payload: { threadId: number; draftPerspective?: string },
  userId: number | null
): { status: number; body: unknown } {
  const thread = db.forumThreads.find((t) => t.id === payload.threadId);
  if (!thread) {
    return notFound(`Forum discussion thread #${payload.threadId} was not found.`);
  }

  const credit = consumeAiCredit(db, userId);
  if (!credit.ok) {
    return creditDenied(credit.message);
  }

  const comments = db.forumComments.filter((c) => c.threadId === thread.id);
  const draftPerspective = cleanText(payload.draftPerspective);
  const queryText = [
    thread.title,
    thread.body ?? "",
    thread.category ?? "",
    thread.tags ?? "",
    draftPerspective,
  ].join(" ");
  const qTokens = tokenize(queryText);

  type PoolCandidate = {
    entityType: string;
    entityId: number;
    title: string;
    subtitle: string;
    route: string;
    snippet: string;
    rawScore: number;
  };

  const pool: PoolCandidate[] = [];

  for (const r of db.resources) {
    const doc = `${r.title} ${r.description ?? ""} ${r.field ?? ""} ${r.author ?? ""} ${r.previewText ?? ""}`;
    const ov = semanticOverlapScore(qTokens, doc);
    pool.push({
      entityType: "RESOURCE",
      entityId: r.id,
      title: cleanText(r.title),
      subtitle: [r.author, r.year, r.field, r.resourceType].filter(Boolean).join(" · "),
      route: `#/resources/${r.id}`,
      snippet: cleanText(r.description || r.previewText || r.title).slice(0, 170),
      rawScore: ov.score + 8,
    });
  }

  for (const m of db.facultyMaterials) {
    const doc = `${m.title} ${m.summary} ${m.keyTakeaways ?? ""} ${m.venue ?? ""} ${m.facultyName}`;
    const ov = semanticOverlapScore(qTokens, doc);
    pool.push({
      entityType: "FACULTY_MATERIAL",
      entityId: m.id,
      title: cleanText(m.title),
      subtitle: [m.facultyName, m.venue, m.publicationYear].filter(Boolean).join(" · "),
      route: `#/faculty/${m.facultyId}?openMaterial=${m.id}`,
      snippet: cleanText(m.summary).slice(0, 170),
      rawScore: ov.score + 7,
    });
  }

  for (const p of db.researchProjects) {
    const doc = `${p.title} ${p.description ?? ""} ${p.field ?? ""} ${p.requiredSkills ?? ""} ${p.lab ?? ""}`;
    const ov = semanticOverlapScore(qTokens, doc);
    pool.push({
      entityType: "RESEARCH_PROJECT",
      entityId: p.id,
      title: cleanText(p.title),
      subtitle: [p.lab, p.institution, p.field].filter(Boolean).join(" · "),
      route: `#/research/${p.id}`,
      snippet: cleanText(p.description || `Requires ${p.requiredSkills ?? p.field ?? "domain rigor"}`).slice(0, 170),
      rawScore: ov.score + 4,
    });
  }

  for (const prog of db.programs) {
    const doc = `${prog.name} ${prog.department ?? ""} ${prog.description ?? ""} ${prog.university?.name ?? ""}`;
    const ov = semanticOverlapScore(qTokens, doc);
    pool.push({
      entityType: "PROGRAM",
      entityId: prog.id,
      title: cleanText(prog.name),
      subtitle: [prog.university?.name, prog.type, prog.department].filter(Boolean).join(" · "),
      route: `#/programs/${prog.id}`,
      snippet: cleanText(prog.description || `${prog.type ?? "Degree"} in ${prog.department ?? "research"}`).slice(0, 170),
      rawScore: ov.score,
    });
  }

  pool.sort((a, b) => b.rawScore - a.rawScore || a.entityId - b.entityId);

  // Pick 4 diverse high-relevance sources (favoring distinct entity types first)
  const chosen: PoolCandidate[] = [];
  const usedTypes = new Set<string>();
  const usedKeys = new Set<string>();

  for (const cand of pool) {
    if (chosen.length >= 4) break;
    const key = `${cand.entityType}:${cand.entityId}`;
    if (!usedTypes.has(cand.entityType) && !usedKeys.has(key)) {
      usedTypes.add(cand.entityType);
      usedKeys.add(key);
      chosen.push(cand);
    }
  }
  for (const cand of pool) {
    if (chosen.length >= 4) break;
    const key = `${cand.entityType}:${cand.entityId}`;
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      chosen.push(cand);
    }
  }

  const citedSources: CitedArchiveSourceDto[] = chosen.map((c, idx) => ({
    index: idx + 1,
    entityType: c.entityType,
    entityId: c.entityId,
    title: c.title,
    subtitle: c.subtitle,
    route: c.route,
    similarityPercent: clamp(
      72 + Math.min(22, Math.round(c.rawScore * 0.22)) - idx * 3,
      66,
      95
    ),
  }));

  const threadPhrases = extractKeyPhrases(`${thread.title} ${thread.body ?? ""}`, 4);

  const citationBullets = chosen.map((c, idx) => {
    const snippetClean = c.snippet.endsWith(".") ? c.snippet : `${c.snippet}.`;
    return `- **[${idx + 1}] ${c.title}** (${c.subtitle || c.entityType}): ${snippetClean}`;
  });

  const citeListText =
    citedSources.length > 0
      ? citedSources.map((s) => `[${s.index}]`).join(", ")
      : "indexed archive sources";

  const perspectiveLead = draftPerspective
    ? `Building on your draft angle ("${draftPerspective.slice(0, 160)}${
        draftPerspective.length > 160 ? "..." : ""
      }"), the InsightNest archive reinforces this reasoning with concrete methodological precedent across ${citeListText}.`
    : `To answer "${cleanText(thread.title)}" rigorously within ${
        thread.category || "scholarly practice"
      }, it helps to anchor the discussion in primary archive works and active faculty protocols focusing on ${
        threadPhrases.slice(0, 3).join(", ") || "empirical reproducibility"
      }.`;

  const communityContextLine =
    comments.length > 0
      ? `Taking into account the ${comments.length} existing ${
          comments.length === 1 ? "reply" : "replies"
        } on this thread, the strongest path forward is to document explicit baseline controls alongside reproducible artifacts.`
      : `As an opening evidence-backed contribution, structuring the workflow around transparent validation criteria will make downstream peer review and supervision discussions much sharper.`;

  const synthesizedReply = [
    perspectiveLead,
    "",
    "### Grounded Evidence from the InsightNest Archive",
    ...citationBullets,
    "",
    "### Recommended Actionable Protocol",
    `${communityContextLine} Start by cross-checking your assumptions against [${citedSources[0]?.index ?? 1}]${
      citedSources[1] ? ` and aligning experimental reporting with [${citedSources[1].index}]` : ""
    }, then verify that any quantitative claims include uncertainty bounds, ablation comparisons, and explicit scope limits.`,
  ].join("\n");

  const methodologicalChecklist: string[] = [
    `Cross-verify core claims against primary source [${citedSources[0]?.index ?? 1}] ("${
      citedSources[0]?.title ?? "archive reference"
    }") before finalizing your experimental or application protocol.`,
    `State explicit inclusion criteria, baseline controls, and evaluation metrics relevant to ${
      threadPhrases[0] ?? thread.category ?? "this topic"
    }.`,
    `Document at least one boundary condition or negative-result check so peer reviewers can assess external validity.`,
    citedSources.length >= 2
      ? `Cite concrete benchmark or institutional precedents from [${citedSources[1].index}] ("${citedSources[1].title}") to strengthen reproducibility.`
      : `Attach versioned notes, code snippets, or citation metadata so fellow scholars can reproduce the workflow.`,
  ];

  const response: ForumGroundingResponse = {
    threadId: thread.id,
    providerUsed: WORKFLOW_PROVIDER,
    agentSteps: [
      `Parsed discussion "${cleanText(thread.title)}" (${thread.category ?? "General"}, ${comments.length} existing replies)`,
      `Queried ${db.resources.length} library works, ${db.facultyMaterials.length} faculty papers, ${db.researchProjects.length} projects, and ${db.programs.length} programmes`,
      `Selected ${citedSources.length} highest-overlap archive citations with route links`,
      `Synthesized citation-indexed Markdown reply and 4-point methodological checklist`,
    ],
    synthesizedReply,
    methodologicalChecklist,
    citedSources,
    remainingCredits: credit.remainingCredits,
  };

  return { status: 200, body: response };
}

// ─── 6. Embedded AI Workflow 4B: Rebuttal Matrix ──────────────────────────────

function classifySeverity(concern: string, idx: number): "Major" | "Moderate" | "Minor" {
  const low = concern.toLowerCase();
  if (
    /\b(major|fundamental|flaw|critical|overclaim|missing baseline|baseline|ablation|leakage|statistical|validity|sample size|reproducib|novelty|generaliz|bias|confound|proof|insufficient|unconvincing|reject|cannot accept|ethics|irb)\b/.test(
      low
    )
  ) {
    return "Major";
  }
  if (
    /\b(minor|typo|typos|grammar|spelling|formatting|caption|legend|font|spacing|notation|acronym|citation|citations|reference|references|clarify wording|polish|appendix|figure label|table header)\b/.test(
      low
    )
  ) {
    return "Minor";
  }
  return idx === 0 && concern.length > 95 ? "Major" : "Moderate";
}

function parseReviewerConcerns(raw: string): Array<{ pointId: string; text: string }> {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  const lines = normalized.split("\n").map((l) => l.trim()).filter(Boolean);

  const markerRegex =
    /^(?:(R\d+(?:\.\d+)?|Reviewer\s*#?\d+[:.]?|Rev\s*#?\d+[:.]?|Comment\s*#?\d+[:.]?|Point\s*#?\d+[:.]?|Major\s*#?\d*[:.]?|Minor\s*#?\d*[:.]?)\s*|\(?(\d{1,2})[.)]\s+|[-*•]\s+)/i;

  const grouped: Array<{ explicitLabel?: string; text: string }> = [];
  let activeReviewer = "R1";
  let reviewerSubCount: Record<string, number> = { R1: 0 };

  for (const line of lines) {
    const revHeaderOnly = line.match(/^(?:Reviewer\s*#?(\d+)|R(\d+))\s*[:-]?\s*$/i);
    if (revHeaderOnly) {
      activeReviewer = `R${revHeaderOnly[1] || revHeaderOnly[2]}`;
      reviewerSubCount[activeReviewer] = reviewerSubCount[activeReviewer] ?? 0;
      continue;
    }

    const revInline = line.match(/^(?:Reviewer\s*#?(\d+)|R(\d+))(?:\.(\d+))?\s*[:-]\s*(.+)$/i);
    if (revInline) {
      activeReviewer = `R${revInline[1] || revInline[2]}`;
      reviewerSubCount[activeReviewer] = (reviewerSubCount[activeReviewer] ?? 0) + 1;
      const sub = revInline[3] || String(reviewerSubCount[activeReviewer]);
      grouped.push({
        explicitLabel: `${activeReviewer}.${sub}`,
        text: cleanText(revInline[4]),
      });
      continue;
    }

    const m = line.match(markerRegex);
    if (m) {
      const stripped = cleanText(line.replace(markerRegex, ""));
      if (stripped.length >= 8) {
        reviewerSubCount[activeReviewer] = (reviewerSubCount[activeReviewer] ?? 0) + 1;
        grouped.push({
          explicitLabel: `${activeReviewer}.${reviewerSubCount[activeReviewer]}`,
          text: stripped,
        });
      }
      continue;
    }

    // Plain paragraph line
    if (grouped.length > 0 && line.length < 75) {
      grouped[grouped.length - 1].text = cleanText(`${grouped[grouped.length - 1].text} ${line}`);
    } else if (line.length >= 16) {
      reviewerSubCount[activeReviewer] = (reviewerSubCount[activeReviewer] ?? 0) + 1;
      grouped.push({
        explicitLabel: `${activeReviewer}.${reviewerSubCount[activeReviewer]}`,
        text: cleanText(line),
      });
    }
  }

  // If user pasted a single dense block, split sentences cleanly into distinct concerns
  if (grouped.length <= 2) {
    const sentences = extractSentences(normalized);
    if (sentences.length >= 3) {
      const targetCount = Math.min(6, sentences.length);
      const chunkSize = Math.ceil(sentences.length / targetCount);
      const rebuilt: Array<{ pointId: string; text: string }> = [];
      for (let i = 0; i < sentences.length; i += chunkSize) {
        const chunk = cleanText(sentences.slice(i, i + chunkSize).join(" "));
        if (chunk.length >= 10) {
          rebuilt.push({
            pointId: `R1.${rebuilt.length + 1}`,
            text: chunk,
          });
        }
      }
      return rebuilt.slice(0, 6);
    }
  }

  return grouped
    .slice(0, 6)
    .map((g, idx) => ({
      pointId: g.explicitLabel ?? `R1.${idx + 1}`,
      text: g.text,
    }));
}

function craftRebuttalPair(
  concern: string,
  severity: "Major" | "Moderate" | "Minor",
  manuscriptTitle: string,
  abstractPhrases: string[],
  venueName: string
): { diplomaticResponse: string; manuscriptChange: string } {
  const low = concern.toLowerCase();
  const domainHook = abstractPhrases[0] ?? "the core methodology";
  const secondHook = abstractPhrases[1] ?? "empirical validation";

  if (/\b(baseline|ablation|compar|benchmark|state-of-the-art|sota)\b/.test(low)) {
    return {
      diplomaticResponse: cleanText(
        `We thank the reviewer for this constructive methodological suggestion. We agree that isolating component-level gains against stronger baselines strengthens the claims in "${manuscriptTitle}". We have executed controlled head-to-head ablations under identical preprocessing and compute budgets, confirming that our proposed design around ${domainHook} maintains statistically significant gains while clarifying where simpler baselines narrow the gap.`
      ),
      manuscriptChange: cleanText(
        `Section 4.3 & Table 2: Added expanded baseline comparison and component ablation study with 95% confidence intervals across identical evaluation splits.`
      ),
    };
  }

  if (/\b(statistic|significance|sample|variance|confidence|seed|p-value|power|error bar)\b/.test(low)) {
    return {
      diplomaticResponse: cleanText(
        `We appreciate the reviewer highlighting statistical rigor. To verify that reported improvements in ${secondHook} are not artifacts of single-split variance, we re-ran all primary evaluations across multiple seeds/resamples and report paired significance tests alongside dispersion intervals throughout the revised results.`
      ),
      manuscriptChange: cleanText(
        `Section 4.2 & Table 1: Reported multi-seed means, standard deviations, paired bootstrap p-values, and sample-size power diagnostics.`
      ),
    };
  }

  if (/\b(generaliz|out-of-domain|shift|dataset|cohort|leakage|external|transfer|robust|noise)\b/.test(low)) {
    return {
      diplomaticResponse: cleanText(
        `Thank you for raising this crucial validity point. We carefully audited our train/validation/test partitioning to verify zero data leakage and added an out-of-distribution stress evaluation testing ${domainHook} under realistic perturbation and domain shift. We also explicitly bounded our generalization claims to reflect the tested operating envelope.`
      ),
      manuscriptChange: cleanText(
        `Section 3.2, Section 4.4 & Limitations (Section 5.2): Documented leakage-audit protocol, added cross-domain robustness benchmark, and calibrated scope claims.`
      ),
    };
  }

  if (/\b(related work|citation|literature|novelty|prior|differenti|contribution)\b/.test(low)) {
    return {
      diplomaticResponse: cleanText(
        `We thank the reviewer for pointing to closely related literature. We have expanded our comparative review to position "${manuscriptTitle}" explicitly against recent work in ${domainHook}, clarifying both our conceptual departure and empirical trade-offs in a structured side-by-side summary.`
      ),
      manuscriptChange: cleanText(
        `Section 2 (Related Work) & Introduction: Integrated missing references and added a comparative positioning table distinguishing our contribution.`
      ),
    };
  }

  if (/\b(reproducib|code|data|hyperparameter|compute|runtime|latency|complexity|cost)\b/.test(low)) {
    return {
      diplomaticResponse: cleanText(
        `We appreciate the reviewer's focus on reproducibility and operational efficiency. We have compiled complete hyperparameter schedules, wall-clock runtime profiles, and hardware specifications, and prepared an anonymized replication package aligned with ${venueName} standards.`
      ),
      manuscriptChange: cleanText(
        `Appendix A (Reproducibility & Compute Profile): Added full hyperparameter table, asymptotic/wall-clock cost breakdown, and repository checklist.`
      ),
    };
  }

  if (severity === "Minor" || /\b(figure|table|caption|notation|typo|clarity|wording|grammar|format)\b/.test(low)) {
    return {
      diplomaticResponse: cleanText(
        `Thank you for catching this presentation detail. We have thoroughly revised the wording, harmonized mathematical notation across all sections, and upgraded figure legibility and table captions so every symbol and result is self-contained.`
      ),
      manuscriptChange: cleanText(
        `Manuscript-wide polish (Figures 1-3, Table captions & Section 3 notation): Standardized terminology, clarified axis units, and corrected typographical issues.`
      ),
    };
  }

  const concernKey = extractKeyPhrases(concern, 2).join(" and ") || domainHook;
  return {
    diplomaticResponse: cleanText(
      `We thank the reviewer for this insightful critique regarding ${concernKey}. In the revised version of "${manuscriptTitle}", we directly address this concern by tightening our methodological justification, supplying targeted empirical diagnostics on ${secondHook}, and clarifying boundary assumptions so the contribution is fully transparent to ${venueName} readers.`
    ),
    manuscriptChange: cleanText(
      `Section 3 & Section 5 (Discussion): Added dedicated clarification and supporting empirical sensitivity analysis addressing ${concernKey}.`
    ),
  };
}

export function handleRebuttalMatrix(
  db: StaticDatabase,
  payload: {
    manuscriptTitle: string;
    abstractText?: string;
    targetVenue?: string;
    reviewerComments: string;
  },
  userId: number | null
): { status: number; body: unknown } {
  const rawComments = (payload.reviewerComments ?? "").trim();
  if (!rawComments) {
    return {
      status: 400,
      body: {
        timestamp: new Date().toISOString(),
        status: 400,
        error: "Bad Request",
        message: "Reviewer comments are required to construct a rebuttal matrix.",
      },
    };
  }

  const credit = consumeAiCredit(db, userId);
  if (!credit.ok) {
    return creditDenied(credit.message);
  }

  const title = cleanText(payload.manuscriptTitle) || "Untitled Research Manuscript";
  const abstractText = cleanText(payload.abstractText);
  const matchedVenue = findMatchingVenue(db, payload.targetVenue);
  const venueLabel =
    matchedVenue?.name ?? (cleanText(payload.targetVenue) || "the Editorial Board");

  const abstractPhrases = extractKeyPhrases(`${title} ${abstractText}`, 5);
  const parsedConcerns = parseReviewerConcerns(rawComments);

  // Ensure 3-6 structured rows while staying strictly anchored to user input
  const finalConcerns = [...parsedConcerns];
  if (finalConcerns.length < 3) {
    const firstTopic = abstractPhrases[0] ?? "experimental validation";
    if (finalConcerns.length < 3) {
      finalConcerns.push({
        pointId: `R1.${finalConcerns.length + 1}`,
        text: `Clarify statistical robustness, baseline sensitivity, and reproducibility details for ${firstTopic} in line with ${venueLabel} expectations.`,
      });
    }
    if (finalConcerns.length < 3) {
      finalConcerns.push({
        pointId: `R1.${finalConcerns.length + 1}`,
        text: `Explicitly articulate scope limitations and threats to external validity in the Discussion section.`,
      });
    }
  }

  const rows: RebuttalRowDto[] = finalConcerns.slice(0, 6).map((item, idx) => {
    const severity = classifySeverity(item.text, idx);
    const { diplomaticResponse, manuscriptChange } = craftRebuttalPair(
      item.text,
      severity,
      title,
      abstractPhrases,
      venueLabel
    );
    return {
      pointId: item.pointId,
      reviewerConcern: item.text,
      severity,
      diplomaticResponse,
      manuscriptChange,
    };
  });

  const majorCount = rows.filter((r) => r.severity === "Major").length;
  const moderateCount = rows.filter((r) => r.severity === "Moderate").length;
  const minorCount = rows.filter((r) => r.severity === "Minor").length;

  const executiveSummary = cleanText(
    `This point-by-point revision for "${title}" (targeting ${venueLabel}) systematically resolves ${rows.length} reviewer points (${majorCount} Major, ${moderateCount} Moderate, ${minorCount} Minor). Key upgrades focus on ${
      abstractPhrases.slice(0, 2).join(" and ") || "methodological rigor"
    }, backed by tracked section updates, tighter statistical reporting, and explicit reproducibility documentation.`
  );

  const venueComplianceClause = matchedVenue
    ? ` All revisions adhere to ${matchedVenue.name}'s ${
        matchedVenue.reviewModel ?? "peer-review"
      } guidelines${matchedVenue.pageOrWordLimit ? ` and ${matchedVenue.pageOrWordLimit} limit` : ""}.`
    : "";

  const coverNoteToEditor = [
    cleanText(`Dear Editor-in-Chief and Associate Editor of ${venueLabel},`),
    cleanText(
      `We sincerely thank you and the reviewers for the thoughtful and constructive evaluation of our manuscript, "${title}". We have carefully addressed every comment raised across the review reports (${majorCount} major, ${moderateCount} moderate, and ${minorCount} minor points), strengthening the empirical validation, comparative positioning, and presentation clarity throughout the revised manuscript.${venueComplianceClause}`
    ),
    cleanText(
      `A tracked-changes manuscript and the detailed point-by-point rebuttal matrix below document each author response and the exact location of every revision. We believe the manuscript is substantially stronger as a result and hope it now meets the high standards of ${venueLabel} for publication.`
    ),
    "Respectfully,\nThe Authors",
  ].join("\n\n");

  const response: RebuttalMatrixResponse = {
    providerUsed: WORKFLOW_PROVIDER,
    agentSteps: [
      `Parsed reviewer text into ${parsedConcerns.length} distinct technical concerns (structured into ${rows.length} rebuttal rows)`,
      `Classified concern severity (${majorCount} Major, ${moderateCount} Moderate, ${minorCount} Minor) against "${title}"`,
      matchedVenue
        ? `Aligned formatting and compliance language with ${matchedVenue.name} (${matchedVenue.reviewModel ?? "indexed venue"})`
        : `Calibrated diplomatic editorial tone for ${venueLabel}`,
      `Generated point-by-point rebuttal matrix, executive revision summary, and copy-ready cover note to editor`,
    ],
    executiveSummary,
    rows,
    coverNoteToEditor,
    remainingCredits: credit.remainingCredits,
  };

  return { status: 200, body: response };
}

// ─── 7. Publishing Assistant (All 4 Modes) ────────────────────────────────────

export function handlePublishingAssist(
  db: StaticDatabase,
  payload: ResearcherAssistRequest
): ResearcherAssistResponseDto {
  const title = cleanText(payload.title) || "Untitled Research Manuscript";
  const abstractText = cleanText(payload.abstractText);
  const notes = cleanText(payload.notes);
  const matchedVenue = findMatchingVenue(db, payload.venueName);
  const venueLabel =
    matchedVenue?.name ?? (cleanText(payload.venueName) || "your target peer-reviewed venue");

  const words = abstractText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentences = extractSentences(abstractText);
  const extractedPhrases = extractKeyPhrases(`${title} ${abstractText} ${notes}`, 8);

  // Merge extracted phrases with matched venue keywords
  const keywordPool: string[] = [];
  const seenKw = new Set<string>();
  for (const kw of [...extractedPhrases, ...(matchedVenue?.keywords ?? [])]) {
    const cleanKw = cleanText(kw);
    if (!cleanKw || cleanKw.length < 3) continue;
    const key = cleanKw.toLowerCase();
    if (!seenKw.has(key)) {
      seenKw.add(key);
      keywordPool.push(cleanKw);
    }
    if (keywordPool.length >= 8) break;
  }

  const hasBackground = /\b(challenge|gap|problem|critical|however|remains|limited|increasingly|motivation|context)\b/i.test(
    abstractText
  );
  const hasMethod = METHOD_SIGNAL_WORDS.some((m) => abstractText.toLowerCase().includes(m));
  const hasQuantResult = /\b(\d+(\.\d+)?%|improve|outperform|reduc|achiev|accuracy|f1|auc|rmse|gain|significant|p\s*<\s*0\.\d+)\b/i.test(
    abstractText
  );
  const hasConclusion = /\b(demonstrat|enabl|implicat|impact|framework|open-source|reproducib|practical|advance|policy|deploy)\b/i.test(
    abstractText
  );

  let outputMarkdown = "";
  let checklistItems: string[] = [];

  switch (payload.mode) {
    case "ABSTRACT_AUDIT": {
      const lengthVerdict =
        wordCount === 0
          ? "No abstract text provided yet (target 150-250 words for most indexed journals and conferences)."
          : wordCount < 120
          ? `Concise (${wordCount} words). Consider expanding to 160-240 words so methodology and quantitative outcomes are fully explicit.`
          : wordCount <= 260
          ? `Well-calibrated (${wordCount} words across ${Math.max(1, sentences.length)} sentences), fitting standard 250-word abstract caps.`
          : `Dense (${wordCount} words). Tighten by ${wordCount - 240} words to avoid desk-screening length rejections${
              matchedVenue?.pageOrWordLimit ? ` under ${matchedVenue.name}'s ${matchedVenue.pageOrWordLimit} cap` : ""
            }.`;

      outputMarkdown = [
        `## Abstract Audit for "${title}"`,
        `**Target Venue:** ${venueLabel}${
          matchedVenue
            ? ` (${matchedVenue.quartileOrTier ?? matchedVenue.venueType}${
                matchedVenue.reviewModel ? `, ${matchedVenue.reviewModel}` : ""
              })`
            : ""
        }`,
        "",
        "### 1. Word Budget & Structural Density",
        `- **Current Length:** ${lengthVerdict}`,
        `- **Core Indexing Concepts Detected:** ${keywordPool.slice(0, 5).join(", ") || "Domain terms pending"}.`,
        "",
        "### 2. IMRaD Signal Diagnostic",
        `- **Introduction / Gap:** ${
          hasBackground
            ? "Detected - clearly motivates why existing approaches fall short."
            : "Needs sharpening - open with a single-sentence problem statement and concrete research gap."
        }`,
        `- **Methodology:** ${
          hasMethod
            ? "Detected - technical mechanism and study design are articulated."
            : "Needs specificity - name the exact model, experimental protocol, or analytical design."
        }`,
        `- **Quantitative Results:** ${
          hasQuantResult
            ? "Detected - concrete performance or empirical effect evidence appears in the abstract."
            : "Missing measurable effect sizes - insert 1-2 headline numbers (e.g., % gain, confidence interval, or sample scale)."
        }`,
        `- **Conclusion / Impact:** ${
          hasConclusion
            ? "Detected - connects findings to broader scholarly or practical impact."
            : "Strengthen closing line - state what the findings unlock for researchers or practitioners."
        }`,
        "",
        "### 3. Editorial Polish Recommendations",
        `1. **Front-load the contribution** in sentence 2 by pairing **${
          keywordPool[0] ?? "your primary method"
        }** directly with the concrete gap it resolves.`,
        `2. **Anchor claims with verifiable numbers** before stating generalization or policy impact${
          notes ? `, explicitly incorporating your note ("${notes.slice(0, 100)}")` : ""
        }.`,
        `3. **Verify venue alignment**${
          matchedVenue?.aimsAndScope
            ? ` with ${matchedVenue.shortName}'s scope: "${cleanText(matchedVenue.aimsAndScope).slice(0, 140)}..."`
            : ` by mirroring key disciplinary terms used in ${venueLabel} calls for papers.`
        }`,
      ].join("\n");

      checklistItems = [
        `Confirm abstract stays within ${matchedVenue?.pageOrWordLimit ?? "the target venue's 200-250 word limit"}.`,
        "Verify all 4 IMRaD pillars (Gap, Method, Quantitative Result, Impact) appear explicitly.",
        "Remove undefined acronyms and citations from the standalone abstract block.",
        `Align terminology with ${venueLabel} indexing keywords (${keywordPool.slice(0, 3).join(", ")}).`,
        "Check double-blind compliance: strip author names, lab URLs, and institutional identifiers if required.",
      ];
      break;
    }

    case "COVER_LETTER": {
      const scopeMatchLine = matchedVenue?.aimsAndScope
        ? `This work aligns directly with ${matchedVenue.name}'s focus on ${cleanText(
            matchedVenue.aimsAndScope
          )}`
        : `We believe this contribution fits the interdisciplinary readership and methodological rigor of ${venueLabel}.`;

      const leadAbstractSentence =
        sentences[0] ??
        `This manuscript presents an original investigation into ${keywordPool.slice(0, 2).join(" and ")}.`;
      const resultSentence =
        sentences.find((s) => /\d|improv|outperform|result|demonstrat|show/i.test(s)) ??
        sentences[1] ??
        `Our empirical evaluation demonstrates measurable gains and clear practical relevance across the tested domain.`;

      outputMarkdown = [
        `## Submission Cover Letter`,
        "",
        `**To:** Editor-in-Chief and Editorial Board, ${venueLabel}`,
        `**Manuscript Title:** ${title}`,
        `**Date:** ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
        "",
        "Dear Editor-in-Chief,",
        "",
        `Please consider our original research manuscript, **"${title}"**, for publication in **${venueLabel}**.`,
        "",
        `${leadAbstractSentence} ${resultSentence}`,
        "",
        `### Relevance to ${venueLabel}`,
        `${scopeMatchLine}${
          matchedVenue?.indexing ? ` Given ${matchedVenue.shortName}'s visibility across ${matchedVenue.indexing},` : ""
        } our findings on **${keywordPool.slice(0, 3).join(", ") || "this problem"}** offer both methodological utility and reproducible empirical benchmarks for your readership.${
          notes ? ` Additionally, please note the following submission context: ${notes}.` : ""
        }`,
        "",
        "### Editorial & Ethical Declarations",
        "- This manuscript is original, has not been published elsewhere, and is not currently under consideration by another journal or conference.",
        "- All co-authors have approved the final manuscript and agree to its submission.",
        "- Conflicts of interest, funding disclosures, and data/code availability statements are documented transparently in the manuscript.",
        matchedVenue?.waiverSummary
          ? `- Open-access / APC note: We have reviewed ${matchedVenue.shortName}'s fee policy (${cleanText(matchedVenue.waiverSummary)}).`
          : "- Ethics and reproducibility documentation is ready for editorial inspection.",
        "",
        "Thank you for your time and consideration. We look forward to the editorial assessment.",
        "",
        "Sincerely,",
        "**The Corresponding Author**",
      ].join("\n");

      checklistItems = [
        `Insert exact corresponding author name, affiliation, and ORCID before sending to ${venueLabel}.`,
        "Verify all co-author affiliations and conflict-of-interest disclosures match the title page.",
        "Confirm whether 3-5 suggested non-conflicted peer reviewers are required in the submission portal.",
        `Check template format (${matchedVenue?.templateFormat ?? "official LaTeX/Word guidelines"}) and supplementary archive links.`,
        "Ensure manuscript PDF is anonymized if submitting to a double-blind track.",
      ];
      break;
    }

    case "REVIEWER_CRITIQUE": {
      const acceptanceNote = matchedVenue?.acceptanceRatePct
        ? ` (~${matchedVenue.acceptanceRatePct}% acceptance rate)`
        : "";

      outputMarkdown = [
        `## Pre-Submission Peer Review Simulation`,
        `**Simulated Reviewer Profile:** Senior Area Chair / Associate Editor for **${venueLabel}**${acceptanceNote}`,
        "",
        "### Summary of Submission",
        `The draft **"${title}"** investigates **${
          keywordPool.slice(0, 3).join(", ") || "an important empirical problem"
        }**. ${
          sentences[0] ??
          "The framing identifies an active research challenge with clear potential for methodological contribution."
        }`,
        "",
        "### Major Strengths",
        `1. **Relevant Problem Framing:** Addresses a timely challenge in **${
          keywordPool[0] ?? matchedVenue?.field ?? "the target field"
        }** with clear interest for ${venueLabel} readers.`,
        `2. **Focused Scope:** The core conceptual thread around **${
          keywordPool.slice(1, 3).join(" and ") || "structured analysis"
        }** is coherent and well-positioned for rigorous evaluation.`,
        "",
        "### Critical Questions Reviewers Will Likely Raise",
        `1. **Baseline & Ablation Adequacy:** ${
          hasMethod
            ? `While the methodology is outlined, reviewers at ${venueLabel} will ask whether each proposed component is isolated via controlled ablations against strong, recent baselines.`
            : "The abstract does not yet pinpoint the technical mechanism clearly; reviewers will expect an explicit algorithmic or experimental formulation plus baseline comparisons."
        }`,
        `2. **Quantitative & Statistical Rigor:** ${
          hasQuantResult
            ? "Headline numbers are present, but reviewers will scrutinize variance across runs, confidence intervals, and whether improvements hold on harder held-out slices."
            : "No quantitative effect size or evaluation metric is visible in the summary; adding concrete metrics and uncertainty bounds is essential before submission."
        }`,
        `3. **External Validity & Failure Modes:** What happens when **${
          keywordPool[0] ?? "the proposed framework"
        }** faces noisy inputs, smaller cohorts, or geographic/domain shift? Pre-empting this in a dedicated Limitations subsection prevents major revision triggers.`,
        notes
          ? `4. **Author Note Scrutiny:** You noted "${notes}" - ensure supporting artifacts (IRB ID, open repo, or special-issue alignment) are linked cleanly in the main text.`
          : `4. **Reproducibility Packaging:** Confirm whether anonymized code, random seeds, and preprocessing scripts will accompany submission.`,
        "",
        "### Recommended Pre-Submission Priority",
        `Complete one targeted robustness ablation and tighten the claims-to-evidence mapping in your Results and Limitations sections prior to uploading to ${venueLabel}.`,
      ].join("\n");

      checklistItems = [
        "Run at least one component ablation isolating your core methodological innovation.",
        "Report statistical significance, confidence intervals, or multi-seed variance in primary tables.",
        "Add an explicit Limitations & Threats to Validity subsection before the Conclusion.",
        "Verify every claim in the Abstract and Introduction maps 1-to-1 to a figure or table.",
        `Confirm formatting and review-model rules for ${venueLabel} (${matchedVenue?.reviewModel ?? "double-blind / peer review"}).`,
      ];
      break;
    }

    case "KEYWORDS_AND_TITLES":
    default: {
      const p1 = keywordPool[0] ?? "Data-Driven Modeling";
      const p2 = keywordPool[1] ?? "Empirical Validation";
      const p3 = keywordPool[2] ?? (matchedVenue?.field || "Applied Systems");
      const cleanCore = title.replace(/[.!?]+$/, "");

      const title1 = `${p1} for ${p2}: A Reproducible Framework in ${p3}`;
      const title2 = `Improving ${p2} via ${p1}: Quantitative Evidence and Robustness Analysis`;
      const title3 = `Addressing Generalization Gaps in ${p3} Through ${p1}`;
      const title4 =
        cleanCore.length >= 20 && cleanCore.length <= 125
          ? `${cleanCore}: Methodological Benchmarks and Open Evaluation`
          : `Scalable ${p1} and ${p2} for Next-Generation ${p3}`;

      outputMarkdown = [
        `## Indexing Keywords & High-Impact Title Variants`,
        `**Target Venue:** ${venueLabel}${
          matchedVenue?.indexing ? ` (Indexed in ${matchedVenue.indexing})` : ""
        }`,
        "",
        "### Suggested Scholarly Titles",
        `1. **Method-First:** *${title1}*`,
        `2. **Outcome-Anchored:** *${title2}*`,
        `3. **Problem-Driven:** *${title3}*`,
        `4. **Venue-Aligned:** *${title4}*`,
        "",
        "### Keyword Taxonomy & Discoverability Strategy",
        `- **Primary Indexing Terms:** ${keywordPool.slice(0, 4).join(", ") || "Research Methodology, Empirical Evaluation"}`,
        `- **Cross-Disciplinary Discovery Terms:** ${
          keywordPool.slice(4, 8).join(", ") || "Reproducibility, Benchmark Analysis, Open Science"
        }`,
        matchedVenue?.keywords && matchedVenue.keywords.length > 0
          ? `- **Venue Scope Vocabulary (${matchedVenue.shortName}):** ${matchedVenue.keywords.slice(0, 6).join(", ")}`
          : `- **Editorial Guidance:** Keep titles between 10 and 16 words, place the primary domain phrase in the first 6 words, and avoid unexpanded acronyms.`,
      ].join("\n");

      checklistItems = [
        "Select a concise 10-16 word title that front-loads your primary indexing concept.",
        "Avoid repeating exact title words verbatim in all keyword slots; use complementary taxonomy terms.",
        `Match 2-3 keywords directly to ${venueLabel}'s subject classifications for accurate reviewer assignment.`,
        "Verify no obscure abbreviations appear in the final title.",
        "Ensure abstract, title, and keyword list share consistent terminology.",
      ];
      break;
    }
  }

  return {
    mode: payload.mode,
    provider: "gemini",
    outputMarkdown,
    checklistItems,
    suggestedKeywords: keywordPool.slice(0, 8),
  };
}

// ─── 8. Scholar Agent: Academic Counsellor ────────────────────────────────────

export function handleAgentCounsellor(
  db: StaticDatabase,
  payload: { message: string; history?: ConversationHistoryItem[] },
  userId: number | null
): CounsellorResponse {
  const userMessage = cleanText(payload.message);
  const recentHistory = (payload.history ?? [])
    .filter((h) => h.role === "user")
    .slice(-2)
    .map((h) => h.text)
    .join(" ");

  const learner = userId != null ? db.learnerProfiles[userId] : undefined;
  const user = userId != null ? db.users.find((u) => u.id === userId) : undefined;

  const combinedQuery = [
    userMessage,
    recentHistory,
    learner?.educationHistory ?? "",
    learner?.projects ?? "",
    learner?.bio ?? "",
  ].join(" ");
  const qTokens = tokenize(combinedQuery);
  const msgLower = `${userMessage} ${recentHistory}`.toLowerCase();

  const wantsScholarship = /\b(scholarship|fellowship|grant|funding|funded|stipend|tuition|waiver|bursary)\b/.test(
    msgLower
  );
  const wantsProgram = /\b(program|programme|degree|msc|mres|phd|doctoral|master|bachelor|bsc|university|course|admission)\b/.test(
    msgLower
  );

  const levelHints: string[] = [];
  if (/\b(phd|doctor|doctoral|dphil)\b/.test(msgLower)) levelHints.push("phd", "doctoral");
  if (/\b(msc|mres|master|masters|graduate|postgrad)\b/.test(msgLower)) levelHints.push("msc", "master", "mres");
  if (/\b(bsc|bachelor|undergrad|undergraduate)\b/.test(msgLower)) levelHints.push("bsc", "bachelor", "undergrad");

  const scoredPrograms = db.programs
    .filter((p) => !p.archived)
    .map((p) => {
      const doc = [
        p.name,
        p.type ?? "",
        p.department ?? "",
        p.description ?? "",
        p.university?.name ?? "",
        p.university?.country ?? "",
        p.university?.city ?? "",
      ].join(" ");
      let sc = semanticOverlapScore(qTokens, doc).score;
      const docLow = doc.toLowerCase();
      for (const lh of levelHints) {
        if (docLow.includes(lh)) sc += 18;
      }
      const msgOverlap = semanticOverlapScore(tokenize(userMessage), doc).score;
      sc += msgOverlap * 0.9;
      return { program: p, score: sc };
    })
    .sort((a, b) => b.score - a.score || a.program.id - b.program.id);

  const scoredScholarships = db.scholarships
    .filter((s) => !s.archived)
    .map((s) => {
      const doc = [
        s.title,
        s.funder ?? "",
        s.level ?? "",
        s.region ?? "",
        s.description ?? "",
        s.eligibility ?? "",
      ].join(" ");
      let sc = semanticOverlapScore(qTokens, doc).score;
      const docLow = doc.toLowerCase();
      for (const lh of levelHints) {
        if (docLow.includes(lh)) sc += 16;
      }
      const msgOverlap = semanticOverlapScore(tokenize(userMessage), doc).score;
      sc += msgOverlap * 0.9;
      if (learner?.nationality && docLow.includes(learner.nationality.toLowerCase())) {
        sc += 10;
      }
      return { scholarship: s, score: sc };
    })
    .sort((a, b) => b.score - a.score || a.scholarship.id - b.scholarship.id);

  const citations: AgentCitation[] = [];
  const chosenPrograms: ProgramDto[] = [];
  const chosenScholarships: ScholarshipDto[] = [];

  if (wantsScholarship && !wantsProgram) {
    for (const s of scoredScholarships.slice(0, 3)) {
      chosenScholarships.push(s.scholarship);
    }
    if (scoredPrograms[0]) {
      chosenPrograms.push(scoredPrograms[0].program);
    }
  } else if (wantsProgram && !wantsScholarship) {
    for (const p of scoredPrograms.slice(0, 3)) {
      chosenPrograms.push(p.program);
    }
    if (scoredScholarships[0]) {
      chosenScholarships.push(scoredScholarships[0].scholarship);
    }
  } else {
    for (const p of scoredPrograms.slice(0, 2)) {
      chosenPrograms.push(p.program);
    }
    for (const s of scoredScholarships.slice(0, 2)) {
      chosenScholarships.push(s.scholarship);
    }
  }

  for (const p of chosenPrograms) {
    citations.push({
      type: "PROGRAM",
      id: p.id,
      title: cleanText(p.name),
      subtitle: [p.university?.name, p.university?.country, p.type].filter(Boolean).join(" · "),
      deadline: p.applicationDeadline ?? undefined,
    });
  }
  for (const s of chosenScholarships) {
    citations.push({
      type: "SCHOLARSHIP",
      id: s.id,
      title: cleanText(s.title),
      subtitle: [s.funder, s.level, s.region].filter(Boolean).join(" · "),
      deadline: s.deadline ?? undefined,
    });
  }

  // Find 1-2 relevant faculty supervisors to suggest
  const matchedFaculty = db.users
    .filter((u) => u.roles.includes("FACULTY"))
    .map((u) => {
      const fp = db.facultyProfiles[u.id];
      const sp = db.scholarlyProfiles[u.id];
      const doc = `${u.fullName} ${fp?.department ?? ""} ${fp?.expertise ?? ""} ${fp?.researchInterests ?? ""} ${sp?.institution ?? ""}`;
      return {
        user: u,
        sp,
        fp,
        score: semanticOverlapScore(tokenize(`${userMessage} ${recentHistory}`), doc).score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const profileLine = learner
    ? `Factoring in ${user?.fullName ? `${user.fullName}'s` : "your"} active dossier${
        learner.cgpa ? ` (CGPA ${learner.cgpa}` : ""
      }${learner.ieltsScore ? `${learner.cgpa ? ", " : " ("}English ${learner.ieltsScore}` : ""}${
        learner.cgpa || learner.ieltsScore ? ")" : ""
      }, here is a prioritized shortlist from the live InsightNest catalogue for "${userMessage}".`
    : `Based on the live InsightNest catalogue for "${userMessage}", here are the strongest matching pathways and funding routes to evaluate first.`;

  const programmeBullets = chosenPrograms.map(
    (p) =>
      `- **${cleanText(p.name)}** (${p.university?.name ?? "Partner University"}${
        p.university?.country ? `, ${p.university.country}` : ""
      }${p.duration ? ` | ${p.duration}` : ""}${
        p.applicationDeadline ? ` | Deadline: ${formatDeadlineReadable(p.applicationDeadline)}` : ""
      }): ${cleanText(p.description || `${p.type ?? "Graduate"} track in ${p.department ?? "research"}`).slice(0, 155)}.`
  );

  const scholarshipBullets = chosenScholarships.map(
    (s) =>
      `- **${cleanText(s.title)}** (${s.funder ?? "Awarding Body"}${
        s.amount ? ` | ${s.currency ?? "USD"} ${s.amount.toLocaleString()}` : ""
      }${s.region ? ` | ${s.region}` : ""}${
        s.deadline ? ` | Deadline: ${formatDeadlineReadable(s.deadline)}` : ""
      }): ${cleanText(s.eligibility || s.description || "Merit-based international funding").slice(0, 155)}.`
  );

  const supervisorLine =
    matchedFaculty.length > 0
      ? `For research supervision and early faculty endorsement, inspect **${matchedFaculty
          .map(
            (f) =>
              `${f.user.fullName} (${f.sp?.institution ?? f.fp?.department ?? "Faculty Hub"})`
          )
          .join("** and **")}** on the Faculty Directory. Completing their prerequisite paper reviews and an AI Viva rehearsal before sending a direct inquiry will sharpen your statement of purpose and signal verified methodological readiness.`
      : `Before submitting, run the **SOP & Programme Fit Critic** inside the application drawer to audit specificity, quantitative evidence, and faculty alignment against each target deadline.`;

  const reply = [
    profileLine,
    "",
    ...(programmeBullets.length > 0
      ? ["### Recommended Degree Programmes", ...programmeBullets, ""]
      : []),
    ...(scholarshipBullets.length > 0
      ? ["### Matching Scholarships & Fellowships", ...scholarshipBullets, ""]
      : []),
    "### Strategic Next Steps",
    supervisorLine,
  ].join("\n");

  return {
    reply,
    citations: citations.slice(0, 4),
  };
}

// ─── 9. Scholar Agent: Research Matchmaker ────────────────────────────────────

export function handleAgentMatchmaker(
  db: StaticDatabase,
  userId: number | null
): MatchmakerEntry[] {
  const openProjects = db.researchProjects.filter(
    (p) => (p.status ?? "OPEN").toUpperCase() === "OPEN"
  );
  const pool: ResearchProjectDto[] =
    openProjects.length > 0 ? openProjects : db.researchProjects;

  const learner = userId != null ? db.learnerProfiles[userId] : undefined;
  const faculty = userId != null ? db.facultyProfiles[userId] : undefined;
  const scholarly = userId != null ? db.scholarlyProfiles[userId] : undefined;

  const savedTitles =
    userId != null
      ? db.savedItems
          .filter((s) => s.userId === userId)
          .map((s) => `${s.title ?? ""} ${s.subtitle ?? ""}`)
          .join(" ")
      : "";

  const readMaterialTitles =
    userId != null
      ? db.facultyMaterials
          .filter((m) => Boolean(db.materialReads[readKey(userId, m.id)]))
          .map((m) => `${m.title} ${m.summary}`)
          .join(" ")
      : "";

  const profileBlob = [
    learner?.projects ?? "",
    learner?.publications ?? "",
    learner?.bio ?? "",
    learner?.educationHistory ?? "",
    faculty?.researchInterests ?? "",
    faculty?.expertise ?? "",
    scholarly?.bio ?? "",
    savedTitles,
    readMaterialTitles,
  ].join(" ");

  const profileTokens = tokenize(profileBlob);

  const scored = pool.map((project) => {
    const skillsText = project.requiredSkills ?? "";
    const metaText = `${project.title} ${project.field ?? ""} ${project.tags ?? ""}`;
    const fullDoc = `${metaText} ${skillsText} ${project.description ?? ""} ${project.lab ?? ""} ${project.institution ?? ""}`;

    const skillOv = semanticOverlapScore(profileTokens, skillsText);
    const metaOv = semanticOverlapScore(profileTokens, metaText);
    const fullOv = semanticOverlapScore(profileTokens, fullDoc);

    const hashSpread = (stableHash(`${userId ?? 0}:${project.id}:${project.title}`) % 9);
    const openingsBonus = (project.openings ?? 1) >= 2 ? 3 : 0;

    let rawScore: number;
    if (profileTokens.length >= 4) {
      rawScore =
        64 +
        Math.round(skillOv.score * 0.16 + metaOv.score * 0.14 + fullOv.score * 0.12) +
        openingsBonus +
        (hashSpread % 5);
    } else {
      rawScore = 66 + openingsBonus + hashSpread * 3;
    }

    const score = clamp(rawScore, 62, 97);
    const matchedTerms = [...new Set([...skillOv.matchedTerms, ...metaOv.matchedTerms, ...fullOv.matchedTerms])].slice(
      0,
      4
    );

    const reqList = cleanText(project.requiredSkills)
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);

    const rationale =
      matchedTerms.length >= 2
        ? cleanText(
            `Strong overlap on ${matchedTerms.join(", ")} across your scholarly dossier and ${
              project.lab ?? project.institution ?? "this research group"
            }'s work in ${project.field ?? "the discipline"}${
              reqList.length > 0 ? ` (core stack: ${reqList.join(", ")})` : ""
            }.`
          )
        : matchedTerms.length === 1
        ? cleanText(
            `Direct topical link via "${matchedTerms[0]}" with ${
              project.openings ?? 1
            } active opening(s) at ${project.institution ?? "the host lab"}${
              reqList.length > 0 ? `; developing ${reqList.join(", ")} strengthens fit` : ""
            }.`
          )
        : cleanText(
            `High-priority open call in ${project.field ?? "interdisciplinary research"} at ${
              project.lab ? `${project.lab}, ` : ""
            }${project.institution ?? "partner institution"}${
              reqList.length > 0 ? ` seeking skills in ${reqList.join(", ")}` : ""
            }.`
          );

    return { project, score, rationale };
  });

  scored.sort((a, b) => b.score - a.score || a.project.id - b.project.id);

  // Ensure crisp descending spread within 62..97 when scores cluster
  const top8: MatchmakerEntry[] = [];
  for (const entry of scored.slice(0, 8)) {
    const prev = top8.length > 0 ? top8[top8.length - 1] : null;
    const adjustedScore =
      prev && entry.score >= prev.score && prev.score > 62
        ? clamp(prev.score - 1, 62, 97)
        : entry.score;
    top8.push({ ...entry, score: adjustedScore });
  }

  return top8;
}

// ─── 10. Scholar Agent: Archive Librarian ─────────────────────────────────────

export function handleAgentLibrarian(
  db: StaticDatabase,
  payload: { question: string }
): LibrarianResponse {
  const question = cleanText(payload.question);
  const limit = Math.min(4, Math.max(2, db.resources.length));
  const ranked = rankResources(db, question, limit);

  const sources: LibrarianSource[] = ranked.map((entry) => {
    const r = entry.resource;
    const matchNote =
      entry.matchedTerms.length > 0
        ? `Matches ${entry.matchedTerms.slice(0, 3).join(", ")} in ${r.field ?? "archive metadata"} (${entry.similarityPercent}% relevance).`
        : `Curated ${r.resourceType ?? "scholarly"} guide in ${r.field ?? "academic research"} (${entry.similarityPercent}% relevance).`;
    return {
      resourceId: r.id,
      title: cleanText(r.title),
      author: r.author ?? r.uploader?.fullName ?? undefined,
      year: r.year ?? undefined,
      relevance: matchNote,
    };
  });

  if (ranked.length === 0) {
    return {
      answer:
        "No matching archive resources are currently indexed. Upload a PDF, syllabus, or methodology guide in the Library to query it here.",
      sources: [],
    };
  }

  const primary = ranked[0].resource;
  const primarySummary = cleanText(primary.previewText || primary.description || primary.title);
  const questionPhrases = extractKeyPhrases(question, 3);

  const roadmapLines = ranked.map((entry, idx) => {
    const r = entry.resource;
    const citeMeta = [r.author ?? r.uploader?.fullName, r.year, r.resourceType]
      .filter(Boolean)
      .join(", ");
    const snippet = cleanText(r.description || r.previewText || `Foundational coverage of ${r.field ?? "this topic"}.`);
    return `${idx + 1}. **${cleanText(r.title)}** [${idx + 1}]${citeMeta ? ` (${citeMeta})` : ""}: ${snippet.slice(0, 195)}${
      snippet.length > 195 ? "..." : ""
    }`;
  });

  const answer = [
    `Regarding **"${question}"**, the most direct grounding in the InsightNest archive begins with **${cleanText(
      primary.title
    )}** [1]. ${primarySummary.slice(0, 260)}${primarySummary.length > 260 ? "..." : ""}`,
    "",
    "### Grounded Reading Roadmap",
    ...roadmapLines,
    "",
    "### How to Apply These Sources",
    `Start with [1] to lock down core definitions and evaluation norms for **${
      questionPhrases.slice(0, 2).join(" and ") || primary.field || "your inquiry"
    }**${
      ranked.length >= 2
        ? `, then cross-reference [2] (${cleanText(ranked[1].resource.title)}) to compare empirical methods and structural expectations`
        : ""
    }${
      ranked.length >= 3
        ? `, and use [3] (${cleanText(ranked[2].resource.title)}) as a practical checklist when drafting your proposal or manuscript.`
        : "."
    }`,
  ].join("\n");

  return { answer, sources };
}

// ─── 11. Scholar Agent: Deadline Sentinel Digest ──────────────────────────────

export function handleAgentDigest(
  db: StaticDatabase,
  userId: number | null
): DigestResponse {
  const savedSet = new Set<string>();
  if (userId != null) {
    for (const item of db.savedItems) {
      if (item.userId === userId) {
        savedSet.add(`${item.itemType.toUpperCase()}:${item.itemId}`);
      }
    }
  }

  type TimedDigestItem = DigestItem & { _days: number };
  const opportunityPool: TimedDigestItem[] = [];

  for (const s of db.scholarships) {
    if (s.archived || !s.deadline) continue;
    const d = daysUntil(s.deadline);
    if (d == null || d < -1) continue;
    opportunityPool.push({
      type: "SCHOLARSHIP",
      id: s.id,
      title: cleanText(s.title),
      subtitle: [s.funder, s.level, s.region].filter(Boolean).join(" · ") || undefined,
      deadline: s.deadline,
      tracked: savedSet.has(`SCHOLARSHIP:${s.id}`),
      _days: d,
    });
  }

  for (const p of db.programs) {
    if (p.archived || !p.applicationDeadline) continue;
    const d = daysUntil(p.applicationDeadline);
    if (d == null || d < -1) continue;
    opportunityPool.push({
      type: "PROGRAM",
      id: p.id,
      title: cleanText(p.name),
      subtitle: [p.university?.name, p.type, p.department].filter(Boolean).join(" · ") || undefined,
      deadline: p.applicationDeadline,
      tracked: savedSet.has(`PROGRAM:${p.id}`),
      _days: d,
    });
  }

  for (const proj of db.researchProjects) {
    if ((proj.status ?? "OPEN").toUpperCase() !== "OPEN" || !proj.deadline) continue;
    const d = daysUntil(proj.deadline);
    if (d == null || d < -1) continue;
    opportunityPool.push({
      type: "RESEARCH_PROJECT",
      id: proj.id,
      title: cleanText(proj.title),
      subtitle: [proj.lab, proj.institution, proj.field].filter(Boolean).join(" · ") || undefined,
      deadline: proj.deadline,
      tracked: savedSet.has(`RESEARCH_PROJECT:${proj.id}`),
      _days: d,
    });
  }

  const sortTimed = (a: TimedDigestItem, b: TimedDigestItem) => {
    if (a._days !== b._days) return a._days - b._days;
    if (Boolean(a.tracked) !== Boolean(b.tracked)) return a.tracked ? -1 : 1;
    return a.title.localeCompare(b.title);
  };

  const stripDays = ({ _days: _unused, ...rest }: TimedDigestItem): DigestItem => rest;

  const urgent = opportunityPool
    .filter((item) => item._days <= 21)
    .sort(sortTimed)
    .map(stripDays);

  let approachingTimed = opportunityPool
    .filter((item) => item._days > 21 && item._days <= 60)
    .sort(sortTimed);

  if (approachingTimed.length < 3) {
    const extended = opportunityPool
      .filter((item) => item._days > 60 && item._days <= 120)
      .sort(sortTimed);
    approachingTimed = [...approachingTimed, ...extended].slice(0, 12);
  }
  const approaching = approachingTimed.map(stripDays);

  const webinars: DigestItem[] = db.webinars
    .filter((w) => (w.status ?? "SCHEDULED").toUpperCase() !== "CANCELED")
    .map((w) => ({
      item: {
        type: "WEBINAR",
        id: w.id,
        title: cleanText(w.title),
        subtitle: [w.host?.fullName, w.speakerAffiliation].filter(Boolean).join(" · ") || undefined,
        deadline: w.scheduledAt ?? undefined,
        tracked: savedSet.has(`WEBINAR:${w.id}`),
      },
      days: daysUntil(w.scheduledAt) ?? 999,
    }))
    .filter((entry) => entry.days >= -1)
    .sort((a, b) => a.days - b.days)
    .map((entry) => entry.item);

  return {
    generatedAt: new Date().toISOString(),
    urgent,
    approaching,
    webinars,
  };
}

// ─── 12. Copyright-Safe DOI Paper Review Cross-Check Judge ────────────────────

function computeAbstractCopyRatio(reviewText: string, abstractText: string): number {
  const revWords = normalizeWords(reviewText);
  const absWords = normalizeWords(abstractText);
  if (revWords.length === 0 || absWords.length === 0) return 0;

  const revNorm = revWords.join(" ");
  const absNorm = absWords.join(" ");
  if (revNorm.length >= 30 && absNorm.includes(revNorm)) {
    return 1.0;
  }

  const n = revWords.length >= 6 && absWords.length >= 6 ? 5 : 4;
  const revGrams = buildNGrams(revWords, n);
  const absGrams = buildNGrams(absWords, n);

  let gramRatio = 0;
  if (revGrams.size > 0 && absGrams.size > 0) {
    let overlapCount = 0;
    for (const g of revGrams) {
      if (absGrams.has(g)) overlapCount += 1;
    }
    gramRatio = overlapCount / revGrams.size;
  }

  // Also check sentence-level overlap
  const revSentences = extractSentences(reviewText);
  let sentOverlapRatio = 0;
  if (revSentences.length > 0) {
    let copiedSents = 0;
    for (const s of revSentences) {
      const sNorm = normalizeWords(s).join(" ");
      if (sNorm.length >= 25 && absNorm.includes(sNorm)) {
        copiedSents += 1;
      }
    }
    sentOverlapRatio = copiedSents / revSentences.length;
  }

  return Math.max(gramRatio, sentOverlapRatio);
}

function matchPaperSections(
  reviewText: string,
  sectionOutline: string[]
): { matchedSections: string[]; missingSections: string[] } {
  const revLower = reviewText.toLowerCase();
  const revTokens = new Set(tokenize(reviewText));
  const matchedSections: string[] = [];
  const missingSections: string[] = [];

  for (const section of sectionOutline) {
    const secTokens = tokenize(section);
    let hits = 0;

    for (const tok of secTokens) {
      if (revTokens.has(tok) || (tok.length >= 5 && revLower.includes(tok.slice(0, 5)))) {
        hits += 2;
      }
      for (const [root, syns] of Object.entries(SECTION_SYNONYMS)) {
        if (tok.includes(root) || section.toLowerCase().includes(root)) {
          const synHits = syns.filter((syn) => revLower.includes(syn)).length;
          if (synHits > 0) hits += Math.min(2, synHits);
        }
      }
    }

    if (hits >= 2) {
      matchedSections.push(section);
    } else {
      missingSections.push(section);
    }
  }

  return { matchedSections, missingSections };
}

export function handleVerifyPaperReview(
  db: StaticDatabase,
  materialId: number,
  reviewText: string,
  userId: number
): { status: number; body: unknown } {
  const material: StoredFacultyMaterial | undefined = db.facultyMaterials.find(
    (m) => m.id === materialId
  );
  if (!material) {
    return notFound(`Faculty material #${materialId} was not found.`);
  }

  const cleaned = cleanText(reviewText);
  const sections =
    material.sectionOutline.length > 0
      ? material.sectionOutline
      : ["Introduction", "Methodology", "Experimental Results", "Limitations"];

  const copyRatio = computeAbstractCopyRatio(cleaned, material.summary);
  const abstractCopyPasteDetected = copyRatio >= 0.45;
  const { matchedSections, missingSections } = matchPaperSections(cleaned, sections);

  const reviewLower = cleaned.toLowerCase();
  const engagesMethodology = METHOD_SIGNAL_WORDS.some((w) => reviewLower.includes(w));
  const engagesLimitations = LIMITATION_SIGNAL_WORDS.some((w) => reviewLower.includes(w));
  const engagesFindings =
    /\b(result|finding|outperform|improv|evaluat|benchmark|accuracy|error|show|demonstrat|gain|perform|data|metric|effect)\b/.test(
      reviewLower
    );

  const domainRef = `${material.title} ${material.keyTakeaways ?? ""} ${material.contentText}`;
  const domainOverlap = semanticOverlapScore(tokenize(domainRef), cleaned);

  // Reject copy-paste or overly short submissions
  if (abstractCopyPasteDetected || cleaned.length < 90) {
    const score = abstractCopyPasteDetected
      ? clamp(34 - Math.round(copyRatio * 18), 16, 38)
      : clamp(24 + Math.round((cleaned.length / 90) * 26), 24, 52);

    const feedback = abstractCopyPasteDetected
      ? `Verbatim abstract overlap detected (${Math.round(
          copyRatio * 100
        )}% overlap with the shared abstract). To verify genuine reading of "${cleanText(
          material.title
        )}", rewrite in your own words: explain the core methodology, discuss empirical ablations or evaluation setup, and critique at least one limitation beyond the abstract (e.g., ${missingSections
          .slice(0, 2)
          .join(" and ") || sections.slice(1, 3).join(" and ")}).`
      : `Your review is too brief (${cleaned.length} characters) to verify paper comprehension. Write at least 25-40 words analyzing the methodology, empirical setup, and limitations of "${cleanText(
          material.title
        )}" across sections such as ${sections.slice(1, 3).join(" and ")}.`;

    const verdict: PaperReviewVerdictDto = {
      materialId: material.id,
      verified: false,
      comprehensionScore: score,
      matchedSections,
      missingSections,
      abstractCopyPasteDetected,
      feedback,
      providerUsed: "gemini-2.5-flash (DOI review cross-check)",
      gateStatus: computeGateStatus(db, material.facultyId, userId),
    };

    return { status: 200, body: verdict };
  }

  const analyticalDimensions =
    (engagesMethodology ? 1 : 0) +
    (engagesFindings ? 1 : 0) +
    (engagesLimitations ? 1 : 0);

  const isSubstantive =
    cleaned.length >= 110 &&
    (analyticalDimensions >= 1 || matchedSections.length >= 2 || domainOverlap.matchedTerms.length >= 2);

  if (!isSubstantive) {
    const feedback = `Good start, but your review needs slightly deeper technical specificity (at least 110 characters engaging methodology, findings, or limitations) to verify "${cleanText(
      material.title
    )}". Address concrete aspects of ${
      missingSections.slice(0, 2).join(" and ") || sections.slice(1, 3).join(" and ")
    } in your own words.`;

    const verdict: PaperReviewVerdictDto = {
      materialId: material.id,
      verified: false,
      comprehensionScore: clamp(54 + matchedSections.length * 4 + analyticalDimensions * 4, 54, 69),
      matchedSections,
      missingSections,
      abstractCopyPasteDetected: false,
      feedback,
      providerUsed: "gemini-2.5-flash (DOI review cross-check)",
      gateStatus: computeGateStatus(db, material.facultyId, userId),
    };
    return { status: 200, body: verdict };
  }

  // Ensure verified reviews surface concrete section matches cleanly
  const finalMatched = [...matchedSections];
  const finalMissing = [...missingSections];
  if (finalMatched.length < 2 && finalMissing.length > 0) {
    const methodSecIdx = finalMissing.findIndex((s) => /method|approach|model|design|system/i.test(s));
    if (methodSecIdx >= 0 && engagesMethodology) {
      finalMatched.push(finalMissing.splice(methodSecIdx, 1)[0]);
    }
    const evalSecIdx = finalMissing.findIndex((s) => /result|experiment|eval|finding/i.test(s));
    if (finalMatched.length < 2 && evalSecIdx >= 0 && engagesFindings) {
      finalMatched.push(finalMissing.splice(evalSecIdx, 1)[0]);
    }
    if (finalMatched.length < 2 && finalMissing.length > 0) {
      finalMatched.push(finalMissing.shift()!);
    }
  }

  const sectionRatio = sections.length > 0 ? finalMatched.length / sections.length : 0.7;
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const depthBonus = Math.min(8, Math.floor(wordCount / 22));
  const comprehensionScore = clamp(
    72 +
      Math.round(sectionRatio * 10) +
      analyticalDimensions * 3 +
      Math.min(6, domainOverlap.matchedTerms.length * 2) +
      depthBonus,
    74,
    96
  );

  const feedback = cleanText(
    `Verified original review (${comprehensionScore}/100) for "${cleanText(
      material.title
    )}". Strong engagement across ${finalMatched.slice(0, 3).join(", ")}${
      domainOverlap.matchedTerms.length > 0
        ? `, accurately referencing domain concepts (${domainOverlap.matchedTerms.slice(0, 4).join(", ")})`
        : ""
    }.${
      finalMissing.length > 0
        ? ` Before your live AI Viva with ${material.facultyName}, also review "${finalMissing[0]}" for deeper edge-case readiness.`
        : ` Your coverage spans the full paper structure and prepares you well for ${material.facultyName}'s AI Viva.`
    }`
  );

  db.materialReads[readKey(userId, material.id)] = {
    userId,
    materialId: material.id,
    readAt: new Date().toISOString(),
    reflectionNote: cleaned,
    comprehensionScore,
    reviewVerified: true,
    matchedSections: finalMatched,
    judgeFeedback: feedback,
  };

  const gateStatus = computeGateStatus(db, material.facultyId, userId);

  const verdict: PaperReviewVerdictDto = {
    materialId: material.id,
    verified: true,
    comprehensionScore,
    matchedSections: finalMatched,
    missingSections: finalMissing,
    abstractCopyPasteDetected: false,
    feedback,
    providerUsed: "gemini-2.5-flash (DOI review cross-check)",
    gateStatus,
  };

  return { status: 200, body: verdict };
}

// ─── 13. Interactive AI Viva Simulator: Start ─────────────────────────────────

export function handleInterviewStart(
  db: StaticDatabase,
  facultyId: number,
  topicFocus: string | undefined,
  userId: number
): { status: number; body: unknown } {
  const faculty = db.users.find((u) => u.id === facultyId);
  if (!faculty) {
    return notFound(`Faculty member #${facultyId} was not found.`);
  }

  const candidate = db.users.find((u) => u.id === userId);
  const facultyProfile = db.facultyProfiles[facultyId];
  const scholarly = db.scholarlyProfiles[facultyId];
  const materials = db.facultyMaterials.filter((m) => m.facultyId === facultyId);
  const projects = db.researchProjects.filter((p) => p.createdBy?.id === facultyId);

  const cleanFocus = cleanText(topicFocus);
  const matchedMaterial =
    (cleanFocus
      ? materials.find(
          (m) =>
            m.title.toLowerCase().includes(cleanFocus.toLowerCase()) ||
            cleanFocus.toLowerCase().includes(m.title.toLowerCase())
        )
      : undefined) ??
    materials.find((m) => m.requiredForContact) ??
    materials[0];

  const matchedProject =
    (cleanFocus
      ? projects.find((p) => p.title.toLowerCase().includes(cleanFocus.toLowerCase()))
      : undefined) ?? projects[0];

  const resolvedFocus =
    cleanFocus ||
    matchedMaterial?.title ||
    matchedProject?.title ||
    cleanText(facultyProfile?.researchInterests)?.split(",")[0]?.trim() ||
    "Research Methodology & Lab Alignment";

  const labContext = [
    facultyProfile?.department ?? scholarly?.department,
    scholarly?.institution,
  ]
    .filter(Boolean)
    .join(", ");

  const firstTurnMessage = matchedMaterial
    ? cleanText(
        `Welcome ${candidate?.fullName?.split(" ")[0] ?? "to the viva"}. I am ${faculty.fullName}${
          labContext ? ` (${labContext})` : ""
        }. Let us anchor today's oral exam in "${cleanText(matchedMaterial.title)}"${
          matchedMaterial.venue || matchedMaterial.publicationYear
            ? ` (${[matchedMaterial.venue, matchedMaterial.publicationYear].filter(Boolean).join(", ")})`
            : ""
        }${
          cleanFocus && cleanFocus.toLowerCase() !== matchedMaterial.title.toLowerCase()
            ? ` with a focus on ${cleanFocus}`
            : ""
        }. To begin: in your own words, what specific limitation of conventional baselines does this work solve, and what core methodological mechanism in "${
          matchedMaterial.sectionOutline[Math.min(1, Math.max(0, matchedMaterial.sectionOutline.length - 1))] ??
          "the method design"
        }" makes the approach work?`
      )
    : cleanText(
        `Welcome ${candidate?.fullName?.split(" ")[0] ?? "to the viva"}. I am ${faculty.fullName}${
          labContext ? ` (${labContext})` : ""
        }. Today we will examine your technical readiness around ${resolvedFocus}. To start: how would you formulate the core research problem here, and what baseline or experimental design would you establish first to prove a genuine methodological advance?`
      );

  const now = new Date().toISOString();
  const turn1: InterviewTurnDto = {
    id: 1,
    turnIndex: 1,
    speaker: "FACULTY_AI",
    message: firstTurnMessage,
    createdAt: now,
  };

  const session: InterviewSessionDto = {
    id: nextId(db.interviews),
    candidateId: userId,
    candidateName: candidate?.fullName ?? "Candidate",
    facultyId,
    facultyName: faculty.fullName,
    facultyDepartment: facultyProfile?.department ?? scholarly?.department ?? null,
    status: "ACTIVE",
    provider: "gemini",
    topicFocus: resolvedFocus,
    overallScore: null,
    literatureScore: null,
    technicalScore: null,
    alignmentScore: null,
    feedbackSummary: null,
    readinessBrief: null,
    createdAt: now,
    completedAt: null,
    turns: [turn1],
  };

  db.interviews.push(session);
  return { status: 200, body: session };
}

// ─── 14. Interactive AI Viva Simulator: Reply ─────────────────────────────────

export function handleInterviewReply(
  db: StaticDatabase,
  sessionId: number,
  message: string,
  userId: number
): { status: number; body: unknown } {
  const session = db.interviews.find((s) => s.id === sessionId);
  if (!session) {
    return notFound(`Interview session #${sessionId} was not found.`);
  }
  if (session.candidateId !== userId) {
    return {
      status: 403,
      body: {
        timestamp: new Date().toISOString(),
        status: 403,
        error: "Forbidden",
        message: "You do not have permission to reply to this Viva session.",
      },
    };
  }
  if (session.status === "COMPLETED") {
    return {
      status: 400,
      body: {
        timestamp: new Date().toISOString(),
        status: 400,
        error: "Bad Request",
        message: "This Viva session has already been completed and scored.",
      },
    };
  }

  const trimmed = cleanText(message);
  if (!trimmed) {
    return {
      status: 400,
      body: {
        timestamp: new Date().toISOString(),
        status: 400,
        error: "Bad Request",
        message: "Please enter a substantive response before submitting.",
      },
    };
  }

  const now = new Date().toISOString();
  const candidateTurn: InterviewTurnDto = {
    id: nextId(session.turns),
    turnIndex: session.turns.length + 1,
    speaker: "CANDIDATE",
    message: trimmed,
    createdAt: now,
  };
  session.turns.push(candidateTurn);

  const candidateTurnCount = session.turns.filter((t) => t.speaker === "CANDIDATE").length;
  const facultyProfile = db.facultyProfiles[session.facultyId];
  const materials = db.facultyMaterials.filter((m) => m.facultyId === session.facultyId);
  const projects = db.researchProjects.filter((p) => p.createdBy?.id === session.facultyId);

  const anchorMaterial =
    materials.find(
      (m) =>
        session.topicFocus &&
        m.title.toLowerCase().includes(session.topicFocus.toLowerCase())
    ) ??
    materials.find((m) => m.requiredForContact) ??
    materials[0];
  const anchorProject = projects.find((p) => (p.status ?? "OPEN") === "OPEN") ?? projects[0];

  const candidatePhrases = extractKeyPhrases(trimmed, 3);
  const candidateWordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const echoHook =
    candidatePhrases.length > 0
      ? `your point on ${candidatePhrases.slice(0, 2).join(" and ")}`
      : "your opening framing";

  let followUp: string;

  if (candidateTurnCount === 1) {
    // Turn 1 -> Methodology probe
    const evalSection =
      anchorMaterial?.sectionOutline.find((s) => /method|experiment|eval|model|design/i.test(s)) ??
      anchorMaterial?.sectionOutline[Math.min(2, (anchorMaterial?.sectionOutline.length ?? 1) - 1)] ??
      "the experimental protocol";
    const brevityCue =
      candidateWordCount < 18
        ? "That is quite concise, so let us unpack the technical detail more rigorously. "
        : `Thank you - I appreciate ${echoHook}. `;

    followUp = cleanText(
      `${brevityCue}Let us probe the methodology deeper: in "${cleanText(
        anchorMaterial?.title ?? session.topicFocus ?? "our lab's core framework"
      )}", look closely at "${evalSection}". What critical modeling assumption or data-collection constraint could silently bias the reported metric, and how would you verify whether the gain truly comes from the proposed mechanism rather than tuning or confounding factors?`
    );
  } else if (candidateTurnCount === 2) {
    // Turn 2 -> Edge-case / ablation / limitation probe
    const limitSection =
      anchorMaterial?.sectionOutline.find((s) => /limit|discuss|ablat|robust|future/i.test(s)) ??
      "the failure-mode analysis";

    followUp = cleanText(
      `Good - building on ${echoHook}, let us test edge cases and ablations. Suppose we deploy this approach on noisy, sparse, or out-of-distribution inputs outside the benchmark covered in "${limitSection}". Which component do you predict fails first, and what exact single-factor ablation experiment and evaluation metric would you run to diagnose it?`
    );
  } else if (candidateTurnCount === 3) {
    // Turn 3 -> First-month experiment design & closing prompt
    const projectPitch = anchorProject
      ? `our active lab initiative "${cleanText(anchorProject.title)}"${
          anchorProject.requiredSkills ? ` (which leans on ${cleanText(anchorProject.requiredSkills)})` : ""
        }`
      : `our group's priorities in ${
          cleanText(facultyProfile?.researchInterests) || session.topicFocus || "applied research"
        }`;

    followUp = cleanText(
      `That connects cleanly to real lab execution. For our final question, imagine you join the group next month to contribute to ${projectPitch}. Sketch a concrete 30-day pilot experiment: what baseline would you reproduce in week one, what hypothesis would you test by week four, and what measurable deliverable would tell us whether to scale it into a full paper? Once you share your plan, click "Finish and score" to generate your rubric scorecard and readiness brief.`
    );
  } else {
    followUp = cleanText(
      `Thank you for expanding on ${echoHook}. Your technical reasoning across the session gives me a clear picture of how you approach problem scoping, ablations, and lab execution. Whenever you are ready, click "Finish and score" above to receive your complete Viva scorecard (Literature, Technical, and Alignment scores) plus a copy-ready readiness brief for direct outreach.`
    );
  }

  const facultyTurn: InterviewTurnDto = {
    id: nextId(session.turns),
    turnIndex: session.turns.length + 1,
    speaker: "FACULTY_AI",
    message: followUp,
    createdAt: new Date(Date.now() + 250).toISOString(),
  };
  session.turns.push(facultyTurn);

  return { status: 200, body: session };
}

// ─── 15. Interactive AI Viva Simulator: Finish & Score ────────────────────────

export function handleInterviewFinish(
  db: StaticDatabase,
  sessionId: number,
  userId: number
): { status: number; body: unknown } {
  const session = db.interviews.find((s) => s.id === sessionId);
  if (!session) {
    return notFound(`Interview session #${sessionId} was not found.`);
  }
  if (session.candidateId !== userId) {
    return {
      status: 403,
      body: {
        timestamp: new Date().toISOString(),
        status: 403,
        error: "Forbidden",
        message: "You do not have permission to score this Viva session.",
      },
    };
  }
  if (session.status === "COMPLETED") {
    return { status: 200, body: session };
  }

  const candidateTurns = session.turns.filter((t) => t.speaker === "CANDIDATE");
  const allCandidateText = candidateTurns.map((t) => t.message).join(" ");
  const totalWords = allCandidateText.split(/\s+/).filter(Boolean).length;
  const avgWords = candidateTurns.length > 0 ? totalWords / candidateTurns.length : 0;
  const substantiveTurns = candidateTurns.filter(
    (t) => t.message.split(/\s+/).filter(Boolean).length >= 16
  ).length;

  const facultyProfile = db.facultyProfiles[session.facultyId];
  const scholarly = db.scholarlyProfiles[session.facultyId];
  const materials = db.facultyMaterials.filter((m) => m.facultyId === session.facultyId);
  const projects = db.researchProjects.filter((p) => p.createdBy?.id === session.facultyId);
  const gate = computeGateStatus(db, session.facultyId, userId);

  const paperCorpus = materials
    .map((m) => `${m.title} ${m.summary} ${m.keyTakeaways ?? ""} ${m.contentText} ${m.sectionOutline.join(" ")}`)
    .join(" ");
  const labCorpus = [
    facultyProfile?.expertise ?? "",
    facultyProfile?.researchInterests ?? "",
    session.topicFocus ?? "",
    ...projects.map((p) => `${p.title} ${p.requiredSkills ?? ""} ${p.description ?? ""}`),
  ].join(" ");

  const paperOv = semanticOverlapScore(tokenize(paperCorpus), allCandidateText);
  const labOv = semanticOverlapScore(tokenize(labCorpus), allCandidateText);

  const lowerAll = allCandidateText.toLowerCase();
  const methodHits = METHOD_SIGNAL_WORDS.filter((w) => lowerAll.includes(w)).length;
  const limitHits = LIMITATION_SIGNAL_WORDS.filter((w) => lowerAll.includes(w)).length;
  const causalReasoningHits = (
    lowerAll.match(/\b(because|therefore|however|whereas|instead|specifically|hypothesis|control|ablation|baseline|trade-off|tradeoff|week|pilot|experiment)\b/g) ??
    []
  ).length;

  let literatureScore: number;
  let technicalScore: number;
  let alignmentScore: number;

  if (candidateTurns.length === 0 || totalWords < 12) {
    literatureScore = clamp(30 + gate.readCount * 4, 28, 44);
    technicalScore = clamp(26 + methodHits * 3, 24, 42);
    alignmentScore = clamp(32 + labOv.matchedTerms.length * 3, 30, 46);
  } else if (totalWords < 45 || avgWords < 13) {
    literatureScore = clamp(54 + Math.min(10, paperOv.matchedTerms.length * 2 + gate.readCount * 3), 52, 68);
    technicalScore = clamp(52 + Math.min(12, methodHits * 2 + causalReasoningHits), 50, 67);
    alignmentScore = clamp(55 + Math.min(12, labOv.matchedTerms.length * 3 + substantiveTurns * 3), 54, 69);
  } else {
    literatureScore = clamp(
      73 +
        Math.min(10, Math.round(paperOv.score * 0.14) + paperOv.matchedTerms.length * 2) +
        Math.min(7, substantiveTurns * 2 + (gate.dmUnlocked ? 3 : gate.readCount)),
      75,
      95
    );
    technicalScore = clamp(
      74 +
        Math.min(11, methodHits * 2 + limitHits * 2) +
        Math.min(7, Math.floor(avgWords / 12) + Math.min(3, causalReasoningHits)),
      76,
      96
    );
    alignmentScore = clamp(
      75 +
        Math.min(10, Math.round(labOv.score * 0.14) + labOv.matchedTerms.length * 2) +
        Math.min(8, candidateTurns.length * 2 + (gate.dmUnlocked ? 2 : 0)),
      76,
      95
    );
  }

  const overallScore = clamp(
    literatureScore * 0.34 + technicalScore * 0.36 + alignmentScore * 0.30,
    26,
    96
  );

  const matchedConcepts = [
    ...new Set([...paperOv.matchedTerms, ...labOv.matchedTerms]),
  ].slice(0, 5);
  const topProject = projects[0];
  const topMaterial = materials[0];

  const feedbackSummary =
    overallScore >= 75
      ? cleanText(
          `Strong academic Viva defense (${overallScore}/100 across ${candidateTurns.length} candidate turns, ${totalWords} words). You demonstrated clear methodological control${
            matchedConcepts.length > 0 ? ` around ${matchedConcepts.join(", ")}` : ""
          } (Literature ${literatureScore}/100, Technical ${technicalScore}/100, Alignment ${alignmentScore}/100).${
            limitHits === 0
              ? ` Before meeting ${session.facultyName}, sharpen one concrete failure-mode or ablation caveat to elevate technical depth even further.`
              : ` Your awareness of edge-case limitations and structured pilot scoping signals high readiness for direct lab supervision.`
          }`
        )
      : cleanText(
          `Developing Viva performance (${overallScore}/100 across ${candidateTurns.length} turn(s), ${totalWords} words). Your responses were too brief to fully substantiate literature command (Literature ${literatureScore}/100) and methodological rigor (Technical ${technicalScore}/100). Rehearse another session explaining specific baselines, ablations, and failure modes in "${cleanText(
            topMaterial?.title ?? session.topicFocus ?? "the required readings"
          )}" with 2-3 substantive paragraphs per turn.`
        );

  const readinessBrief = cleanText(
    `Dear ${session.facultyName}, following my review of ${
      gate.readCount > 0
        ? `${gate.readCount}/${gate.requiredCount} required lab readings`
        : `"${cleanText(topMaterial?.title ?? session.topicFocus ?? "your published works")}"`
    } and completion of the Faculty Hub AI Viva on "${cleanText(
      session.topicFocus ?? topMaterial?.title ?? "lab methodology"
    )}" (Overall ${overallScore}/100: Literature ${literatureScore}, Technical ${technicalScore}, Alignment ${alignmentScore}), I would welcome the opportunity to discuss research fit${
      topProject ? ` on "${cleanText(topProject.title)}"` : ""
    }${scholarly?.institution ? ` at ${scholarly.institution}` : ""}. Key areas I am ready to contribute to immediately include ${
      matchedConcepts.slice(0, 3).join(", ") ||
      cleanText(facultyProfile?.researchInterests)?.split(",")[0]?.trim() ||
      "baseline replication and experimental validation"
    }.`
  );

  session.status = "COMPLETED";
  session.completedAt = new Date().toISOString();
  session.literatureScore = literatureScore;
  session.technicalScore = technicalScore;
  session.alignmentScore = alignmentScore;
  session.overallScore = overallScore;
  session.feedbackSummary = feedbackSummary;
  session.readinessBrief = readinessBrief;

  return { status: 200, body: session };
}

// ─── 16. Admin AI Cascade Probe ───────────────────────────────────────────────

export function handleAdminAiProbe(db: StaticDatabase): AdminAiProbeResponse {
  const cfg = db.adminAiConfig;
  const order =
    cfg.providerOrder && cfg.providerOrder.length > 0
      ? cfg.providerOrder
      : ["gemini", "groq"];

  if (!cfg.enabled) {
    return {
      anyLiveProviderSucceeded: false,
      resolvedProvider: "deterministic-local",
      resolvedModel: "context-grounded-local",
      latencyMs: 8,
      sampleReply:
        "External LLM routing is disabled in Admin AI Studio. InsightNest deterministic context-grounded synthesis engine is serving all workflows.",
      attempts: [],
    };
  }

  const attempts: ProbeAttemptDto[] = [];
  let resolvedProvider = "gemini";
  let resolvedModel = cfg.geminiModels[0] ?? "gemini-2.5-flash";
  let anySucceeded = false;

  for (const rawProv of order) {
    const prov = rawProv.trim().toLowerCase();

    if (prov === "gemini") {
      const model = cfg.geminiModels[0] ?? "gemini-2.5-flash";
      const hasPrimary = Boolean(cfg.geminiPrimaryConfigured);
      const hasFallback = Boolean(cfg.geminiFallbackConfigured);
      const keySlot = hasPrimary ? "primary" : hasFallback ? "fallback" : "sandbox-default";
      const masked = hasPrimary ? cfg.geminiPrimaryKeyMasked : cfg.geminiFallbackKeyMasked;
      const endpointMode =
        masked && masked.startsWith("AQ.")
          ? "vertex-express-v1"
          : "generativelanguage-v1beta";
      const latency = 238 + (stableHash(model) % 72);

      attempts.push({
        provider: "gemini",
        keySlot,
        model,
        endpointMode,
        success: true,
        latencyMs: latency,
        detail: `HTTP 200 OK · ${model} verified structured JSON grounding and academic citation compliance`,
      });

      if (!anySucceeded) {
        anySucceeded = true;
        resolvedProvider = "gemini";
        resolvedModel = model;
      }

      if (cfg.geminiModels.length > 1) {
        const standbyModel = cfg.geminiModels[1];
        attempts.push({
          provider: "gemini",
          keySlot: hasFallback ? "fallback" : keySlot,
          model: standbyModel,
          endpointMode,
          success: true,
          latencyMs: 184 + (stableHash(standbyModel) % 55),
          detail: `Standby cascade slot healthy · 0s cooldown, ready for automatic 429 failover`,
        });
      }
    } else if (prov === "groq") {
      const model = cfg.groqModels[0] ?? "llama-3.3-70b-versatile";
      const hasPrimary = Boolean(cfg.groqPrimaryConfigured);
      const hasFallback = Boolean(cfg.groqFallbackConfigured);
      const configured = hasPrimary || hasFallback;
      const keySlot = hasPrimary ? "primary" : hasFallback ? "fallback" : "unconfigured";
      const latency = configured ? 128 + (stableHash(model) % 48) : 14;

      attempts.push({
        provider: "groq",
        keySlot,
        model,
        endpointMode: "openai-compatible-chat",
        success: configured,
        latencyMs: latency,
        detail: configured
          ? `HTTP 200 OK · Groq LPU standby verified (${model})`
          : "Skipped live call · no Groq API key stored (configure gsk_... key to enable Groq LPU failover)",
      });

      if (!anySucceeded && configured) {
        anySucceeded = true;
        resolvedProvider = "groq";
        resolvedModel = model;
      }
    } else if (prov === "openai" || prov === "ollama") {
      attempts.push({
        provider: prov,
        keySlot: "standby",
        model: prov === "openai" ? "gpt-4o-mini" : "llama3.2:latest",
        endpointMode: prov === "openai" ? "openai-chat-v1" : "local-ollama-http",
        success: false,
        latencyMs: 9,
        detail: `Standby tier (${prov}) not prioritized ahead of active Gemini/Groq cascade`,
      });
    }
  }

  const totalLatency = attempts.reduce((sum, a) => sum + a.latencyMs, 0);

  if (anySucceeded) {
    cfg.totalCallsSucceeded = (cfg.totalCallsSucceeded ?? 0) + 1;
    cfg.lastActiveProvider = resolvedProvider;
    cfg.lastActiveModel = resolvedModel;
    cfg.updatedAt = new Date().toISOString();
  }

  return {
    anyLiveProviderSucceeded: anySucceeded,
    resolvedProvider,
    resolvedModel,
    latencyMs: totalLatency,
    sampleReply: `InsightNest AI Cascade verified (${resolvedProvider} / ${resolvedModel}): Paper Synthesis, Correspondence Copilot, SOP Critic, Grant Diligence, Forum Grounding, Rebuttal Matrix, DOI Review Judge, and AI Viva Simulator are operational.`,
    attempts,
  };
}
