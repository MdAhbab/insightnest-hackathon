/**
 * Client-side Classical ML, 256d Concept-Manifold Vector Search & Hybrid RRF Engine
 * for the standalone frontend-only edition of InsightNest.
 *
 * Algorithms implemented deterministically in-browser (<25ms, zero network calls):
 *  1. 256d Dense Semantic Embeddings (32 Academic Concept Manifolds + 224d Signed FNV-1a CountSketch)
 *  2. Inverted-Index Okapi BM25 + TF-IDF Cosine + Explicit Keyword/Entity Priority Ranking
 *  3. Hybrid Reciprocal Rank Fusion (RRF, k = 60) across 7 Discovery entity catalogues
 *  4. Cosine k-NN Similar Entity Retrieval across all 8 catalog vector namespaces
 *  5. Deterministic Spherical K-Means++ (Arthur-Vassilvitskii D^2 seeding) Research Clustering
 *  6. Calibrated L2-Regularized Logistic Regression (6-Feature Admission Readiness + Pro What-If)
 *  7. Multinomial Naive Bayes (Laplace alpha = 0.5) 8-Discipline Academic Text Classifier
 *  8. Hybrid Semantic + BM25/TF-IDF Academic Venue Matcher
 */

import type {
  DiscoveryEntityType,
  DiscoverySearchResponseDto,
  DiscoverySearchResultDto,
  RecommendedProfessorDto,
  RecommendedResearchDto,
  RecommendedSubjectDto,
  UniversityRecommendationsDto,
} from "../api/discoveryApi";
import type {
  FacultyProfileDto,
  ProgramDto,
  ResearchProjectDto,
  ScholarshipDto,
  UniversityDto,
} from "../api/endpoints";
import type {
  AdmissionReadinessDto,
  AdmissionReadinessRequest,
  ClusterExemplarDto,
  DisciplineProbabilityDto,
  FeatureAttributionDto,
  ResearchClusterDto,
  SimilarEntityItemDto,
  TextClassificationDto,
  VectorStatusDto,
} from "../api/mlApi";
import type {
  AcademicVenueDto,
  VenueMatchRequest,
  VenueMatchResponseDto,
  VenueMatchResultDto,
} from "../api/publishingApi";
import {
  computeDisclosureBreakdown,
  type StaticDatabase,
  type StoredFundingCampaign,
  type StoredResource,
  type StoredUser,
} from "./types";

// ─── Constants ────────────────────────────────────────────────────────────────

const DIMENSION = 256;
const CONCEPT_DIMS = 32;
const HASH_SPAN = DIMENSION - CONCEPT_DIMS; // 224
const RRF_K = 60;

const DISCOVERY_HYBRID_ENGINE_LABEL =
  "Hybrid RRF (256d Concept-Manifold Cosine + BM25 Lexical, k=60)";
const VECTOR_STATUS_HYBRID_LABEL = "BM25/TF-IDF + 256d Cosine RRF (k=60)";
const VECTOR_PROVIDER_LABEL = "local-semantic-256d";
const ADMISSION_MODEL_LABEL =
  "Calibrated L2 Logistic Regression (6-Feature Log-Odds)";
const NB_MODEL_LABEL = "Multinomial Naive Bayes (alpha=0.5, 8 Disciplines)";
const VENUE_MATCH_ENGINE_LABEL =
  "Hybrid Semantic Venue Matcher (256d Cosine + BM25/TF-IDF)";

const CANONICAL_VECTOR_ENTITY_TYPES = [
  "UNIVERSITY",
  "PROGRAM",
  "FACULTY",
  "RESEARCH",
  "SCHOLARSHIP",
  "FUNDING",
  "RESOURCE",
  "VENUE",
] as const;

const DISCOVERY_ENTITY_TYPES: DiscoveryEntityType[] = [
  "UNIVERSITY",
  "PROGRAM",
  "LAB",
  "PERSON",
  "RESEARCH",
  "SCHOLARSHIP",
  "FUNDING",
];

// ─── Text Normalization, Stopwords & Stemming ─────────────────────────────────

const EMBED_STOP_WORDS = new Set<string>([
  "a", "an", "the", "and", "or", "but", "of", "in", "on", "to", "for", "with",
  "by", "at", "from", "is", "are", "was", "were", "be", "been", "being", "that",
  "this", "these", "those", "as", "it", "its", "into", "about", "over", "after",
  "under", "between", "through", "during", "before", "all", "any", "both",
  "each", "few", "more", "most", "other", "some", "such", "no", "not", "only",
  "own", "same", "so", "than", "too", "very", "can", "will", "just", "should",
  "now", "we", "our", "you", "your", "they", "their", "which", "what", "where",
  "when", "how", "also", "using", "use", "used", "based", "via", "within",
  "across", "among", "have", "has", "had", "may", "might", "would",
]);

const LEXICAL_STOP_WORDS = new Set<string>([
  ...EMBED_STOP_WORDS,
  "above", "below", "up", "down", "out", "off", "nor", "us", "he", "she", "his",
  "her", "who", "why", "do", "does", "did", "if", "then", "because", "while",
  "per", "etc", "must", "could", "study", "paper", "work", "researcher",
  "approach", "method", "methods", "results", "new",
]);

const PROTECTED_TERMS = new Set<string>([
  "ai", "ml", "dl", "rl", "cv", "se", "cs", "ee", "uk", "us", "eu", "mit",
  "eth", "cmu", "ucl", "nyu", "nlp", "iot", "llm", "llms", "gpu", "hci", "chi",
  "acl", "gis", "rna", "dna", "bio", "med", "api", "sql", "fmri", "crispr",
  "covid", "stem", "phd", "msc", "buet", "du", "nsu", "brac",
]);

const GENERIC_INSTITUTION_WORDS = new Set<string>([
  "university", "universities", "institute", "institution", "college", "school",
  "technology", "science", "sciences", "national", "state", "royal", "imperial",
  "center", "centre", "academy", "of", "the", "and", "for", "in", "at", "de",
  "la",
]);

const GENERIC_CLUSTER_STOPWORDS = new Set<string>([
  "msc", "phd", "master", "masters", "doctoral", "program", "programme",
  "university", "research", "project", "lab", "laboratory", "department",
  "science", "sciences", "engineering", "studies", "international", "global",
  "advanced", "applied", "general", "open", "disclosure", "verified", "basic",
  "united", "kingdom", "states", "germany", "active", "funded", "structured",
  "bangladesh", "china", "australia", "canada", "switzerland", "singapore",
  "japan", "france", "netherlands", "sweden", "india", "korea", "south",
  "europe", "america", "degree", "track", "faculty", "school", "institute",
]);

const STEP2_STEM_RULES: ReadonlyArray<readonly [string, string]> = [
  ["ational", "ate"],
  ["tional", "tion"],
  ["ization", "ize"],
  ["isation", "ize"],
  ["ication", "ic"],
  ["fulness", "ful"],
  ["iveness", "ive"],
  ["ousness", "ous"],
  ["bility", "ble"],
  ["ality", "al"],
  ["ivity", "ive"],
  ["ology", "olog"],
  ["ation", "at"],
  ["ator", "at"],
  ["ment", ""],
  ["ness", ""],
  ["ical", "ic"],
  ["ally", "al"],
  ["able", ""],
  ["ible", ""],
  ["ity", ""],
  ["ics", "ic"],
  ["ist", ""],
  ["ive", ""],
  ["ize", ""],
  ["ise", ""],
  ["al", ""],
  ["ly", ""],
];

const ASCII_ONLY_RE = /^[\x00-\x7F]*$/;
const NON_ALNUM_RE = /[^a-z0-9]+/g;

function normalizeText(raw: string | null | undefined): string {
  if (!raw) return "";
  if (ASCII_ONLY_RE.test(raw)) {
    return raw.toLowerCase().replace(NON_ALNUM_RE, " ").trim();
  }
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(NON_ALNUM_RE, " ")
    .trim();
}

function lightStem(token: string): string {
  if (!token || token.length <= 3) return token || "";
  let t = token;
  if (t.endsWith("ies") && t.length > 4) {
    t = t.slice(0, -3) + "y";
  } else if (
    t.endsWith("es") &&
    t.length > 5 &&
    (t.endsWith("sses") || t.endsWith("ches") || t.endsWith("shes"))
  ) {
    t = t.slice(0, -2);
  } else if (
    t.endsWith("s") &&
    !t.endsWith("ss") &&
    !t.endsWith("us") &&
    !t.endsWith("is") &&
    t.length > 4
  ) {
    t = t.slice(0, -1);
  }
  if (t.endsWith("ing") && t.length > 5) {
    t = t.slice(0, -3);
  } else if (t.endsWith("tion") && t.length > 6) {
    t = t.slice(0, -3);
  } else if (t.endsWith("ical") && t.length > 6) {
    t = t.slice(0, -2);
  } else if (t.endsWith("ed") && t.length > 5) {
    t = t.slice(0, -2);
  }
  return t;
}

function containsVowel(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "a" || c === "e" || c === "i" || c === "o" || c === "u" || c === "y") {
      return true;
    }
  }
  return false;
}

function undoDoubleConsonant(base: string): string {
  const len = base.length;
  if (len >= 4) {
    const last = base[len - 1];
    const prev = base[len - 2];
    if (last === prev && last !== "l" && last !== "s" && last !== "z") {
      return base.slice(0, len - 1);
    }
  }
  return base;
}

function porterStem(rawToken: string): string {
  if (!rawToken) return "";
  let t = rawToken.toLowerCase().trim();
  if (t.length <= 3 || PROTECTED_TERMS.has(t)) return t;

  // Step 1a: Plurals
  if (t.endsWith("sses") && t.length > 5) {
    t = t.slice(0, -2);
  } else if (t.endsWith("ies") && t.length > 4) {
    t = t.slice(0, -3) + "y";
  } else if (
    t.endsWith("s") &&
    !t.endsWith("ss") &&
    !t.endsWith("us") &&
    !t.endsWith("is") &&
    t.length > 4
  ) {
    t = t.slice(0, -1);
  }

  // Step 1b: Past / progressive participles
  if (t.endsWith("eed") && t.length > 4) {
    t = t.slice(0, -1);
  } else if (t.endsWith("ing") && t.length > 5) {
    const base = t.slice(0, -3);
    if (containsVowel(base)) t = undoDoubleConsonant(base);
  } else if (t.endsWith("ed") && t.length > 4) {
    const base = t.slice(0, -2);
    if (containsVowel(base)) t = undoDoubleConsonant(base);
  }

  // Step 2: Derivational suffixes
  for (let i = 0; i < STEP2_STEM_RULES.length; i++) {
    const [suffix, repl] = STEP2_STEM_RULES[i];
    if (t.endsWith(suffix)) {
      const base = t.slice(0, t.length - suffix.length);
      if (base.length >= 3 && containsVowel(base)) {
        t = base + repl;
        break;
      }
    }
  }

  // Step 3: Silent trailing 'e' and trailing 'y' -> 'i'
  if (t.endsWith("e") && t.length > 4 && !t.endsWith("ee")) {
    t = t.slice(0, -1);
  }
  if (t.endsWith("y") && t.length > 4) {
    t = t.slice(0, -1) + "i";
  }
  return t;
}

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Murmur3 32-bit avalanche finalizer
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Small General Utilities ──────────────────────────────────────────────────

function notBlank(s: string | null | undefined): s is string {
  return typeof s === "string" && s.trim().length > 0;
}

function blankToNull(s: string | null | undefined): string | null {
  return notBlank(s) ? s.trim() : null;
}

function joinNonBlank(sep: string, ...parts: Array<string | null | undefined>): string {
  const out: string[] = [];
  for (const p of parts) {
    if (notBlank(p)) out.push(p.trim());
  }
  return out.join(sep);
}

function toStringList(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const item of raw) {
      if (notBlank(item)) out.push(item.trim());
    }
    return out;
  }
  const out: string[] = [];
  for (const part of raw.split(/[,;|]+/)) {
    const trimmed = part.trim();
    if (trimmed.length > 0) out.push(trimmed);
  }
  return out;
}

function dedupeLimit(items: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!notBlank(item)) continue;
    const trimmed = item.trim();
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
      if (out.length >= max) break;
    }
  }
  return out;
}

function truncateText(s: string | null | undefined, maxLen: number): string {
  if (!s) return "";
  const clean = s.trim();
  return clean.length <= maxLen ? clean : clean.slice(0, maxLen - 1).trimEnd() + "...";
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function isFutureOrToday(dateStr: string | null | undefined): boolean {
  if (!notBlank(dateStr)) return false;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return false;
  return parsed >= Date.now() - 86_400_000;
}

function capitalizeAcronymAware(word: string): string {
  if (!word) return "";
  if (
    word === "ai" ||
    word === "ml" ||
    word === "nlp" ||
    word === "llm" ||
    word === "slam" ||
    word === "iot" ||
    word === "gis" ||
    word === "vlsi" ||
    word === "crispr"
  ) {
    return word.toUpperCase();
  }
  return word[0].toUpperCase() + word.slice(1);
}

// ─── 1. 256d Academic Concept-Manifold + Signed Feature Hashing Embeddings ───

interface ConceptManifoldSpec {
  readonly dim: number;
  readonly label: string;
  readonly terms: readonly string[];
}

const CONCEPT_MANIFOLD: readonly ConceptManifoldSpec[] = [
  {
    dim: 0,
    label: "Deep Learning & Neural Architectures",
    terms: [
      "neural", "deep learning", "transformer", "attention", "llm", "large language model",
      "foundation model", "representation", "pytorch", "tensorflow", "backpropagation",
      "cnn", "gnn", "diffusion", "generative ai", "pretraining", "fine tuning", "autoencoder",
      "ai", "artificial intelligence",
    ],
  },
  {
    dim: 1,
    label: "Natural Language Processing & Speech",
    terms: [
      "nlp", "natural language", "computational linguistics", "translation", "machine translation",
      "sentiment", "tokenization", "bangla", "multilingual", "speech", "asr", "dialogue",
      "question answering", "rag", "retrieval augmented", "corpus", "text mining", "semantics",
    ],
  },
  {
    dim: 2,
    label: "Computer Vision & Multimodal Imaging",
    terms: [
      "computer vision", "image processing", "object detection", "segmentation", "multimodal",
      "visual", "video", "3d reconstruction", "nerf", "radiology", "microscopy",
      "hyperspectral", "optical", "photogrammetry", "scene understanding",
    ],
  },
  {
    dim: 3,
    label: "Statistical ML, Causal Inference & Optimization",
    terms: [
      "machine learning", "ml", "bayesian", "probabilistic", "causal inference", "reinforcement learning",
      "bandit", "convex", "stochastic", "gradient", "markov", "regression", "classification",
      "clustering", "statistical learning", "uncertainty", "nonparametric", "monte carlo",
      "statistics", "data science", "forecasting",
    ],
  },
  {
    dim: 4,
    label: "Hydrology, Flood Resilience & Water Filtration",
    terms: [
      "hydrology", "hydrological", "flood", "flooding", "river", "monsoon", "watershed", "delta",
      "groundwater", "arsenic", "water", "filtration", "biosand", "purification", "adsorption",
      "desalination", "aquifer", "irrigation", "drainage", "coastal", "estuary",
      "bathymetry", "hydraulic", "salinity", "wetland", "brahmaputra", "ganges",
    ],
  },
  {
    dim: 5,
    label: "Climate Science, Atmospheric & Remote Sensing GIS",
    terms: [
      "climate", "atmospheric", "meteorology", "carbon", "emissions", "greenhouse",
      "deforestation", "remote sensing", "satellite", "geospatial", "gis", "drought",
      "cyclone", "sea level", "earth observation", "adaptation", "mitigation", "warming",
      "environmental",
    ],
  },
  {
    dim: 6,
    label: "Renewable Energy, Smart Grids & Power Systems",
    terms: [
      "renewable", "solar", "photovoltaic", "wind turbine", "microgrid", "smart grid",
      "battery", "energy storage", "hydrogen", "fuel cell", "power electronics", "inverter",
      "decarbonization", "grid", "electrification", "clean energy", "sustainability",
    ],
  },
  {
    dim: 7,
    label: "Genomics, CRISPR & Bioinformatics",
    terms: [
      "genomics", "genomic", "genome", "crispr", "gene editing", "transcriptomics", "rna", "dna",
      "sequencing", "proteomics", "protein", "bioinformatics", "phylogenetics", "single cell",
      "epigenetics", "molecular biology", "mutation", "cell biology",
    ],
  },
  {
    dim: 8,
    label: "Clinical Medicine, Oncology & Biomedical Diagnostics",
    terms: [
      "clinical", "oncology", "cancer", "tumor", "biomedical", "pathology", "biomarker",
      "therapeutics", "trial", "cardiology", "patient", "triage", "ehr", "diagnostic",
      "immunotherapy", "pharmacology", "drug discovery", "surgical", "medical",
    ],
  },
  {
    dim: 9,
    label: "Public Health, Epidemiology & Global Health",
    terms: [
      "epidemiology", "public health", "infectious", "pandemic", "vaccine", "immunology",
      "pathogen", "antimicrobial", "malaria", "dengue", "cholera", "maternal", "nutrition",
      "surveillance", "global health", "biostatistics", "healthcare",
    ],
  },
  {
    dim: 10,
    label: "Neuroscience, Brain Imaging & Cognition",
    terms: [
      "neuroscience", "cognitive", "brain", "neural decoding", "eeg", "fmri", "neuroimaging",
      "bci", "synaptic", "connectome", "neurodegenerative", "alzheimer", "psychology",
      "perception", "behavioral", "psychiatric",
    ],
  },
  {
    dim: 11,
    label: "Robotics, Autonomous Systems & Control",
    terms: [
      "robotics", "robot", "robotic", "control", "slam", "autonomous", "drone", "uav",
      "aerial", "legged", "manipulation", "kinematics", "locomotion", "mechatronics",
      "actuator", "trajectory", "motion planning", "navigation",
    ],
  },
  {
    dim: 12,
    label: "Embedded Systems, VLSI & Edge IoT",
    terms: [
      "embedded", "sensor", "sensors", "iot", "edge computing", "fpga", "asic", "vlsi",
      "microcontroller", "firmware", "tinyml", "wearable", "wireless sensor", "low power",
      "hardware", "cyber physical", "semiconductor", "circuit",
    ],
  },
  {
    dim: 13,
    label: "Cybersecurity, Cryptography & Privacy",
    terms: [
      "cryptography", "cryptographic", "security", "cybersecurity", "privacy", "zero knowledge",
      "zkp", "post quantum", "encryption", "differential privacy", "intrusion", "malware",
      "authentication", "adversarial", "attestation", "federated learning",
    ],
  },
  {
    dim: 14,
    label: "Distributed Systems, Cloud & Networking",
    terms: [
      "distributed", "consensus", "byzantine", "cloud", "kubernetes", "microservices",
      "5g", "6g", "wireless", "protocol", "latency", "throughput", "operating system",
      "kernel", "compiler", "parallel", "high performance computing", "hpc",
    ],
  },
  {
    dim: 15,
    label: "Software Engineering, Verification & Programming Languages",
    terms: [
      "software engineering", "program analysis", "formal verification", "model checking",
      "static analysis", "fuzzing", "testing", "debugging", "refactoring", "type system",
      "programming language", "devops", "reliability", "theorem proving",
    ],
  },
  {
    dim: 16,
    label: "Data Systems, Knowledge Graphs & Retrieval",
    terms: [
      "database", "sql", "query optimization", "data warehouse", "streaming", "graph",
      "knowledge graph", "vector database", "indexing", "information retrieval", "recommender",
      "data engineering", "big data", "analytics",
    ],
  },
  {
    dim: 17,
    label: "Human-Computer Interaction, Accessibility & EdTech",
    terms: [
      "hci", "human computer", "usability", "accessibility", "assistive", "visualization",
      "augmented reality", "virtual reality", "xr", "edtech", "pedagogy", "crowdsourcing",
      "interaction design", "collaborative",
    ],
  },
  {
    dim: 18,
    label: "Quantum Physics, Photonics & Astrophysics",
    terms: [
      "quantum", "qubit", "entanglement", "superconducting", "photonics", "laser", "optics",
      "plasmonics", "condensed matter", "topological", "spintronics", "astrophysics",
      "cosmology", "particle physics", "relativity",
    ],
  },
  {
    dim: 19,
    label: "Materials Science, Nanotechnology & Chemistry",
    terms: [
      "materials", "nanotechnology", "nanomaterials", "graphene", "polymer", "catalysis",
      "electrochemistry", "perovskite", "metallurgy", "composite", "chemical engineering",
      "thermodynamics", "membrane", "thin film", "organic chemistry", "chemistry",
    ],
  },
  {
    dim: 20,
    label: "Civil, Structural & Urban Architecture",
    terms: [
      "civil engineering", "structural", "seismic", "earthquake", "concrete", "geotechnical",
      "bridge", "transportation", "traffic", "transit", "urban planning", "smart city",
      "construction", "pavement", "architecture", "urban",
    ],
  },
  {
    dim: 21,
    label: "Agriculture, Ecology, Marine & Food Security",
    terms: [
      "agriculture", "agronomy", "crop", "rice", "aquaculture", "fisheries", "soil",
      "forestry", "biodiversity", "ecology", "conservation", "microplastic", "marine",
      "oceanography", "food security", "sustainable",
    ],
  },
  {
    dim: 22,
    label: "Economics, Econometrics & Development",
    terms: [
      "econometrics", "economics", "economic", "macroeconomics", "microeconomics",
      "development", "poverty", "microfinance", "labor", "trade", "fiscal", "monetary",
      "inequality", "industrial", "randomized controlled",
    ],
  },
  {
    dim: 23,
    label: "Public Policy, Law, Governance & Ethics",
    terms: [
      "policy", "governance", "regulation", "constitutional", "international law", "law",
      "human rights", "ethics", "fairness", "accountability", "diplomacy", "geopolitics",
      "migration", "institutions", "democracy", "justice",
    ],
  },
  {
    dim: 24,
    label: "Quantitative Finance, Operations Research & Mechanism Design",
    terms: [
      "finance", "financial", "fintech", "quant", "quantitative", "portfolio", "actuarial",
      "derivatives", "risk", "supply chain", "logistics", "operations research", "scheduling",
      "integer programming", "game theory", "mechanism design", "auction",
    ],
  },
  {
    dim: 25,
    label: "Pure & Applied Mathematics",
    terms: [
      "mathematics", "mathematical", "algebra", "topology", "differential equation", "pde",
      "numerical analysis", "combinatorics", "number theory", "geometry", "harmonic",
      "dynamical systems", "measure theory",
    ],
  },
  {
    dim: 26,
    label: "Humanities, History, Linguistics & Sociology",
    terms: [
      "history", "historical", "philosophy", "sociology", "anthropology", "literature",
      "heritage", "archaeology", "ethnography", "cultural", "gender", "media", "humanities",
    ],
  },
  {
    dim: 27,
    label: "Scholarships, Fellowships & Full Stipends",
    terms: [
      "fellowship", "stipend", "tuition", "scholarship", "grant", "fully funded", "waiver",
      "bursary", "financial aid", "allowance", "living allowance", "airfare", "daad",
      "chevening", "fulbright", "commonwealth", "erasmus", "mext", "gates", "rhodes",
    ],
  },
  {
    dim: 28,
    label: "Doctoral & Postdoctoral Research Pathways",
    terms: [
      "phd", "doctoral", "doctorate", "dphil", "postdoctoral", "dissertation", "thesis",
      "supervisor", "principal investigator", "laboratory", "graduate school", "viva",
    ],
  },
  {
    dim: 29,
    label: "Master's & Postgraduate Degree Tracks",
    terms: [
      "msc", "master", "masters", "mphil", "mba", "meng", "postgraduate", "coursework",
      "capstone", "practicum", "curriculum", "admissions", "applicant",
    ],
  },
  {
    dim: 30,
    label: "Academic Publishing, Peer Review & Open Science",
    terms: [
      "journal", "conference", "peer review", "manuscript", "citation", "impact factor",
      "open access", "open science", "reproducibility", "benchmark", "dataset", "doi",
      "preprint", "rebuttal", "proceedings", "quartile", "fair data",
    ],
  },
  {
    dim: 31,
    label: "Philanthropic Grants, Milestones & IRB Governance",
    terms: [
      "micro grant", "tranche", "milestone", "deliverable", "irb", "ethics approval",
      "nda", "intellectual property", "patent", "translational", "pilot", "seed funding",
      "philanthropy", "disclosure", "budget",
    ],
  },
];

interface PhraseTrigger {
  readonly phrase: string;
  readonly dim: number;
}

const UNIGRAM_CONCEPT_INDEX = new Map<string, number[]>();
const PHRASE_TRIGGERS: PhraseTrigger[] = [];

(function buildConceptIndices() {
  for (const cluster of CONCEPT_MANIFOLD) {
    for (const rawTerm of cluster.terms) {
      const norm = normalizeText(rawTerm);
      if (!norm) continue;
      if (norm.includes(" ")) {
        PHRASE_TRIGGERS.push({ phrase: ` ${norm} `, dim: cluster.dim });
      } else {
        const list = UNIGRAM_CONCEPT_INDEX.get(norm);
        if (list) {
          if (!list.includes(cluster.dim)) list.push(cluster.dim);
        } else {
          UNIGRAM_CONCEPT_INDEX.set(norm, [cluster.dim]);
        }
        const stemmed = lightStem(norm);
        if (stemmed && stemmed !== norm) {
          const sList = UNIGRAM_CONCEPT_INDEX.get(stemmed);
          if (sList) {
            if (!sList.includes(cluster.dim)) sList.push(cluster.dim);
          } else {
            UNIGRAM_CONCEPT_INDEX.set(stemmed, [cluster.dim]);
          }
        }
      }
    }
  }
})();

function projectSignedFeature(vec: Float32Array, feature: string, weight: number): void {
  const h = fnv1a32(feature);
  const bucket = CONCEPT_DIMS + ((h >>> 1) % HASH_SPAN);
  const sign = (h & 1) === 0 ? 1.0 : -1.0;
  vec[bucket] += sign * weight;
}

function l2NormalizeInPlace(vec: Float32Array): Float32Array {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  if (sumSq <= 1e-12) {
    vec[0] = 1.0;
    return vec;
  }
  const invNorm = 1.0 / Math.sqrt(sumSq);
  for (let i = 0; i < vec.length; i++) {
    vec[i] *= invNorm;
  }
  return vec;
}

/**
 * Deterministic 256-dimensional Academic Semantic Embedding.
 * - Dims 0..31: 32 curated Academic Concept Manifolds (phrase & unigram hits, sublinear log1p).
 * - Dims 32..255: Signed FNV-1a CountSketch projections of stemmed unigrams, bigrams, and char 4-grams.
 * - L2-normalized to unit length so cosine similarity equals the dot product.
 */
export function embed256(text: string): Float32Array {
  const vec = new Float32Array(DIMENSION);
  const norm = normalizeText(text);
  if (!norm) {
    vec[0] = 1.0;
    return vec;
  }

  const padded = ` ${norm} `;
  const conceptHits = new Int32Array(CONCEPT_DIMS);

  // 1. Multi-word academic phrase concept triggers
  for (let i = 0; i < PHRASE_TRIGGERS.length; i++) {
    const trig = PHRASE_TRIGGERS[i];
    let idx = padded.indexOf(trig.phrase);
    while (idx >= 0) {
      conceptHits[trig.dim] += 2;
      idx = padded.indexOf(trig.phrase, idx + trig.phrase.length - 1);
    }
  }

  const rawTokens = norm.split(" ");
  const tokens: string[] = [];
  const stems: string[] = [];
  const stemTf = new Map<string, number>();

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (tok.length < 2 || EMBED_STOP_WORDS.has(tok)) continue;
    tokens.push(tok);
    const st = lightStem(tok);
    stems.push(st);
    stemTf.set(st, (stemTf.get(st) ?? 0) + 1);

    const dims = UNIGRAM_CONCEPT_INDEX.get(tok) ?? UNIGRAM_CONCEPT_INDEX.get(st);
    if (dims) {
      for (let j = 0; j < dims.length; j++) {
        conceptHits[dims[j]] += 1;
      }
    }
  }

  // Project concept hits into dims 0..31 with sublinear dampening
  for (let d = 0; d < CONCEPT_DIMS; d++) {
    if (conceptHits[d] > 0) {
      vec[d] = 3.25 * Math.log1p(conceptHits[d]);
    }
  }

  // 2. Signed feature hashing across dims 32..255
  stemTf.forEach((tf, st) => {
    const weight = 1.0 + Math.log(tf);
    projectSignedFeature(vec, `u:${st}`, weight);
    projectSignedFeature(vec, `u2:${st}`, weight * 0.55);
  });

  // Adjacent stemmed bigrams
  for (let i = 0; i < stems.length - 1; i++) {
    projectSignedFeature(vec, `b:${stems[i]}_${stems[i + 1]}`, 1.15);
  }

  // Character 4-gram subwords over unique tokens
  const uniqueTokens = new Set(tokens);
  uniqueTokens.forEach((tok) => {
    if (tok.length >= 4) {
      const framed = `#${tok}#`;
      for (let i = 0; i <= framed.length - 4; i++) {
        projectSignedFeature(vec, `g:${framed.slice(i, i + 4)}`, 0.32);
      }
    }
  });

  return l2NormalizeInPlace(vec);
}

/** 4-way loop-unrolled unit-vector dot product cosine similarity. */
function unitDotProductCosine(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  const unrolled = len & ~3;
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let i = 0;
  for (; i < unrolled; i += 4) {
    s0 += a[i] * b[i];
    s1 += a[i + 1] * b[i + 1];
    s2 += a[i + 2] * b[i + 2];
    s3 += a[i + 3] * b[i + 3];
  }
  let dot = s0 + s1 + s2 + s3;
  for (; i < len; i++) {
    dot += a[i] * b[i];
  }
  return clamp(dot, -1.0, 1.0);
}

function sharedConceptLabels(a: Float32Array, b: Float32Array, limit: number): string[] {
  const hits: Array<{ label: string; prod: number }> = [];
  for (let d = 0; d < CONCEPT_DIMS; d++) {
    if (a[d] > 0.02 && b[d] > 0.02) {
      hits.push({ label: CONCEPT_MANIFOLD[d].label, prod: a[d] * b[d] });
    }
  }
  hits.sort((x, y) => y.prod - x.prod);
  return hits.slice(0, limit).map((h) => h.label);
}

function topConceptLabels(
  v: Float32Array,
  limit: number,
  domainOnly = false
): string[] {
  const maxDim = domainOnly ? 27 : CONCEPT_DIMS;
  const hits: Array<{ label: string; weight: number }> = [];
  for (let d = 0; d < maxDim; d++) {
    if (v[d] > 0.02) {
      hits.push({ label: CONCEPT_MANIFOLD[d].label, weight: v[d] });
    }
  }
  hits.sort((x, y) => y.weight - x.weight);
  return hits.slice(0, limit).map((h) => h.label);
}

function calibrateSimilarityPercent(cosine: number, floor = 40): number {
  const c = clamp(cosine, 0, 1);
  const span = 99 - floor;
  return clamp(Math.round(floor + span * Math.pow(c, 0.72)), floor, 99);
}

// Lightweight document vector cache keyed by entity type + id + title (+ content sig)
const MAX_VEC_CACHE = 4000;
const docVectorCache = new Map<string, Float32Array>();

function getCachedEntityVector(
  entityType: string,
  entityId: number,
  title: string,
  searchableText: string
): Float32Array {
  const sig = fnv1a32(searchableText);
  const key = `${entityType}:${entityId}:${title}:${sig}`;
  const hit = docVectorCache.get(key);
  if (hit) return hit;

  if (docVectorCache.size >= MAX_VEC_CACHE) {
    docVectorCache.clear();
  }
  const vec = embed256(searchableText);
  docVectorCache.set(key, vec);
  return vec;
}

// ─── 2. Classical IR Lexical Engine (Inverted-Index BM25 + TF-IDF + Priority) ─

const BM25_K1 = 1.5;
const BM25_B = 0.75;

interface IndexedDocument {
  docKey: string;
  title: string;
  secondaryNames: string[];
  explicitKeywords: string[];
  bodyText: string;
  priorQuality: number;
}

interface LexicalMatch {
  docKey: string;
  score: number;
  rawScore: number;
  tfidfCosine: number;
  bm25Score: number;
  keywordBoost: number;
  exactKeywordMatch: boolean;
  exactTitleMatch: boolean;
  matchedKeywords: string[];
  matchReason: string;
}

interface PreparedKeyword {
  normKeyword: string;
  originalKeyword: string;
  uniqueTokens: string[];
  tokenStems: string[];
}

interface PreparedDoc {
  doc: IndexedDocument;
  termWeights: Map<string, number>;
  length: number;
  dNorm: number;
  normTitle: string;
  normSecondary: string[];
  preparedKeywords: PreparedKeyword[];
  titleAndKeywordStems: Set<string>;
}

interface Posting {
  docIndex: number;
  dWeight: number;
  bm25TermScore: number;
}

interface PreparedCorpus {
  docs: PreparedDoc[];
  df: Map<string, number>;
  invertedIndex: Map<string, Posting[]>;
}

const MAX_CACHED_CORPORA = 8;
const preparedCorpusCache = new Map<string, PreparedCorpus>();

function extractDisplayTokens(raw: string | null | undefined): string[] {
  const norm = normalizeText(raw);
  if (!norm) return [];
  const parts = norm.split(" ");
  const tokens: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.length < 2 || LEXICAL_STOP_WORDS.has(p)) continue;
    tokens.push(p);
  }
  if (tokens.length === 0) {
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].length >= 2) tokens.push(parts[i]);
    }
  }
  return tokens;
}

function extractUniqueDisplayTokens(raw: string | null | undefined): string[] {
  return Array.from(new Set(extractDisplayTokens(raw)));
}

function extractLexicalFeatures(raw: string | null | undefined): string[] {
  const display = extractDisplayTokens(raw);
  if (display.length === 0) return [];
  const stems = display.map(porterStem);
  const features: string[] = [...stems];
  for (let i = 0; i < stems.length - 1; i++) {
    features.push(`${stems[i]}_${stems[i + 1]}`);
  }
  return features;
}

function extractTopKeywords(text: string, maxKeywords: number): string[] {
  const tokens = extractDisplayTokens(text);
  if (tokens.length === 0) return [];
  const freq = new Map<string, number>();
  const rep = new Map<string, string>();
  for (const tok of tokens) {
    if (tok.length < 3 && !PROTECTED_TERMS.has(tok)) continue;
    const st = porterStem(tok);
    freq.set(st, (freq.get(st) ?? 0) + 1);
    if (!rep.has(st)) rep.set(st, tok);
  }
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxKeywords)
    .map(([st]) => rep.get(st) ?? st);
}

function computeIdf(nDocs: number, docFreq: number): number {
  return Math.log((nDocs - docFreq + 0.5) / (docFreq + 0.5) + 1.0);
}

function computeCorpusFingerprint(corpus: IndexedDocument[]): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < corpus.length; i++) {
    const d = corpus[i];
    const kh = fnv1a32(d.docKey);
    const th = fnv1a32(d.title);
    h1 = Math.imul(h1 ^ kh, 0x01000193) >>> 0;
    h1 = Math.imul(h1 ^ th, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (d.bodyText.length + d.explicitKeywords.length * 31), 0x85ebca6b) >>> 0;
    h2 = Math.imul(h2 ^ Math.round(d.priorQuality * 1000), 0xc2b2ae35) >>> 0;
  }
  return `${corpus.length}:${h1.toString(16)}:${h2.toString(16)}`;
}

function addWeightedFeatures(target: Map<string, number>, text: string | null | undefined, weight: number): void {
  if (!notBlank(text)) return;
  const feats = extractLexicalFeatures(text);
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    target.set(f, (target.get(f) ?? 0) + weight);
  }
}

function getOrBuildPreparedCorpus(corpus: IndexedDocument[]): PreparedCorpus {
  const fp = computeCorpusFingerprint(corpus);
  const cached = preparedCorpusCache.get(fp);
  if (cached) {
    // Refresh LRU position
    preparedCorpusCache.delete(fp);
    preparedCorpusCache.set(fp, cached);
    return cached;
  }

  const nDocs = corpus.length;
  const df = new Map<string, number>();
  const rawDocs: Array<{
    doc: IndexedDocument;
    termWeights: Map<string, number>;
    length: number;
    normTitle: string;
    normSecondary: string[];
    preparedKeywords: PreparedKeyword[];
    titleAndKeywordStems: Set<string>;
  }> = [];

  let totalDocLength = 0;
  for (let i = 0; i < nDocs; i++) {
    const doc = corpus[i];
    const termWeights = new Map<string, number>();
    addWeightedFeatures(termWeights, doc.title, 3.0);
    for (const sec of doc.secondaryNames) addWeightedFeatures(termWeights, sec, 2.0);
    for (const kw of doc.explicitKeywords) addWeightedFeatures(termWeights, kw, 2.5);
    addWeightedFeatures(termWeights, doc.bodyText, 1.0);

    let len = 0;
    termWeights.forEach((w, term) => {
      len += w;
      df.set(term, (df.get(term) ?? 0) + 1);
    });
    const safeLen = Math.max(1.0, len);
    totalDocLength += safeLen;

    const normTitle = normalizeText(doc.title);
    const normSecondary: string[] = [];
    for (const sec of doc.secondaryNames) {
      const n = normalizeText(sec);
      if (n) normSecondary.push(n);
    }

    const titleAndKeywordStems = new Set<string>();
    for (const tok of extractDisplayTokens(doc.title)) {
      titleAndKeywordStems.add(porterStem(tok));
    }
    for (const sec of normSecondary) {
      for (const tok of extractDisplayTokens(sec)) {
        titleAndKeywordStems.add(porterStem(tok));
      }
    }

    const seenKw = new Set<string>();
    const preparedKeywords: PreparedKeyword[] = [];
    for (const kw of doc.explicitKeywords) {
      if (!notBlank(kw)) continue;
      const nkw = normalizeText(kw);
      if (!nkw || seenKw.has(nkw)) continue;
      seenKw.add(nkw);
      const uniqueTokens = extractUniqueDisplayTokens(nkw);
      const tokenStems = uniqueTokens.map(porterStem);
      for (const st of tokenStems) titleAndKeywordStems.add(st);
      preparedKeywords.push({
        normKeyword: nkw,
        originalKeyword: kw.trim(),
        uniqueTokens,
        tokenStems,
      });
    }

    rawDocs.push({
      doc,
      termWeights,
      length: safeLen,
      normTitle,
      normSecondary,
      preparedKeywords,
      titleAndKeywordStems,
    });
  }

  const avgDl = Math.max(1.0, totalDocLength / Math.max(1, nDocs));
  const preparedDocs: PreparedDoc[] = [];
  const invertedIndex = new Map<string, Posting[]>();

  for (let docIdx = 0; docIdx < nDocs; docIdx++) {
    const raw = rawDocs[docIdx];
    let dNormSq = 0;
    const bm25DenomBase = BM25_K1 * (1.0 - BM25_B + BM25_B * (raw.length / avgDl));

    raw.termWeights.forEach((tf, term) => {
      const idf = computeIdf(nDocs, df.get(term) ?? 0);
      const dWeight = (1.0 + Math.log(tf)) * idf * (term.includes("_") ? 1.2 : 1.0);
      dNormSq += dWeight * dWeight;
      const bm25TermScore = idf * ((tf * (BM25_K1 + 1.0)) / (tf + bm25DenomBase));
      let postings = invertedIndex.get(term);
      if (!postings) {
        postings = [];
        invertedIndex.set(term, postings);
      }
      postings.push({ docIndex: docIdx, dWeight, bm25TermScore });
    });

    preparedDocs.push({
      doc: raw.doc,
      termWeights: raw.termWeights,
      length: raw.length,
      dNorm: Math.sqrt(dNormSq),
      normTitle: raw.normTitle,
      normSecondary: raw.normSecondary,
      preparedKeywords: raw.preparedKeywords,
      titleAndKeywordStems: raw.titleAndKeywordStems,
    });
  }

  const built: PreparedCorpus = { docs: preparedDocs, df, invertedIndex };
  if (preparedCorpusCache.size >= MAX_CACHED_CORPORA) {
    const oldestKey = preparedCorpusCache.keys().next().value;
    if (oldestKey !== undefined) preparedCorpusCache.delete(oldestKey);
  }
  preparedCorpusCache.set(fp, built);
  return built;
}

function containsWordOrPhrase(haystack: string, needle: string): boolean {
  if (!needle || needle.length > haystack.length) return false;
  if (haystack === needle) return true;
  if (needle.length >= 4) return haystack.includes(needle);
  let idx = haystack.indexOf(needle);
  while (idx >= 0) {
    const leftOk = idx === 0 || haystack[idx - 1] === " ";
    const end = idx + needle.length;
    const rightOk = end === haystack.length || haystack[end] === " ";
    if (leftOk && rightOk) return true;
    idx = haystack.indexOf(needle, idx + 1);
  }
  return false;
}

function rankLexical(
  query: string,
  explicitQueryKeywords: string[],
  corpus: IndexedDocument[],
  includeZeroMatches: boolean
): LexicalMatch[] {
  if (corpus.length === 0) return [];

  const normQuery = normalizeText(query);
  const queryUniqueDisplay = extractUniqueDisplayTokens(query);
  const queryFeatures = extractLexicalFeatures(query);

  const cleanQueryKeywords: string[] = [];
  const cleanQueryKeywordSet = new Set<string>();
  for (const kw of explicitQueryKeywords) {
    const nkw = normalizeText(kw);
    if (nkw) {
      cleanQueryKeywords.push(nkw);
      cleanQueryKeywordSet.add(nkw);
      queryFeatures.push(...extractLexicalFeatures(nkw));
    }
  }

  if (!normQuery && cleanQueryKeywords.length === 0) {
    return corpus
      .map((doc) => ({
        docKey: doc.docKey,
        score: clamp(Math.round(52 + 40 * doc.priorQuality), 1, 100),
        rawScore: doc.priorQuality,
        tfidfCosine: 0,
        bm25Score: 0,
        keywordBoost: 0,
        exactKeywordMatch: false,
        exactTitleMatch: false,
        matchedKeywords: doc.explicitKeywords.slice(0, 3),
        matchReason: "Featured catalog match ranked by activity and institutional strength",
      }))
      .sort((a, b) => b.rawScore - a.rawScore || a.docKey.localeCompare(b.docKey));
  }

  const prepared = getOrBuildPreparedCorpus(corpus);
  const nDocs = prepared.docs.length;

  // Query TF-IDF vector
  const qTf = new Map<string, number>();
  for (const f of queryFeatures) qTf.set(f, (qTf.get(f) ?? 0) + 1);

  const qVec = new Map<string, number>();
  let qNormSq = 0;
  qTf.forEach((tf, term) => {
    const idf = computeIdf(nDocs, prepared.df.get(term) ?? 0);
    const w = (1.0 + Math.log(tf)) * idf * (term.includes("_") ? 1.25 : 1.0);
    qVec.set(term, w);
    qNormSq += w * w;
  });
  const qNorm = Math.sqrt(qNormSq);

  const dots = new Float64Array(nDocs);
  const bm25s = new Float64Array(nDocs);
  qVec.forEach((qWeight, term) => {
    const postings = prepared.invertedIndex.get(term);
    if (!postings) return;
    for (let i = 0; i < postings.length; i++) {
      const p = postings[i];
      dots[p.docIndex] += qWeight * p.dWeight;
      bm25s[p.docIndex] += p.bm25TermScore;
    }
  });

  const queryUniqueDisplaySet = new Set(queryUniqueDisplay);
  const queryDisplayStems = queryUniqueDisplay.map(porterStem);
  const queryStems = new Set<string>(queryDisplayStems);
  const queryKwTokens: Array<Array<{ token: string; stem: string }>> = [];
  for (const kw of cleanQueryKeywords) {
    const toks = extractUniqueDisplayTokens(kw);
    const pairs = toks.map((token) => {
      const st = porterStem(token);
      queryStems.add(st);
      return { token, stem: st };
    });
    queryKwTokens.push(pairs);
  }

  const scored: LexicalMatch[] = [];
  for (let docIdx = 0; docIdx < nDocs; docIdx++) {
    const pd = prepared.docs[docIdx];
    const dot = dots[docIdx];
    const cosine = qNorm > 0 && pd.dNorm > 0 && dot > 0 ? dot / (qNorm * pd.dNorm) : 0;
    const bm25 = bm25s[docIdx];
    const bm25Sat = bm25 > 0 ? bm25 / (bm25 + 2.2) : 0;

    // Explicit keyword & entity-name priority boost
    let boost = 0;
    let exactMatch = false;
    let exactTitleMatch = false;
    let headline: string | null = null;
    const priorityHits: string[] = [];

    if (normQuery && pd.normTitle) {
      if (pd.normTitle === normQuery) {
        boost += 4.2;
        exactMatch = true;
        exactTitleMatch = true;
        headline = "Exact title/entity match";
        priorityHits.push(pd.doc.title);
      } else if (pd.normTitle.startsWith(`${normQuery} `) || pd.normTitle.startsWith(normQuery)) {
        boost += 2.8;
        exactMatch = true;
        headline = "Prefix entity-name match";
        priorityHits.push(pd.doc.title);
      } else if (normQuery.length >= 3 && containsWordOrPhrase(pd.normTitle, normQuery)) {
        boost += 2.3;
        exactMatch = true;
        headline = "Exact entity phrase match";
        priorityHits.push(normQuery);
      } else if (pd.normTitle.length >= 3 && normQuery.includes(pd.normTitle)) {
        boost += 2.1;
        exactMatch = true;
        headline = "Query names this entity directly";
        priorityHits.push(pd.doc.title);
      }
    }

    if (normQuery) {
      for (let i = 0; i < pd.normSecondary.length; i++) {
        const sec = pd.normSecondary[i];
        if (!sec) continue;
        if (sec === normQuery) {
          boost += 3.2;
          exactMatch = true;
          if (!headline) headline = "Exact affiliation/short-name match";
          priorityHits.push(sec);
          break;
        } else if (
          normQuery.length >= 3 &&
          (sec.startsWith(normQuery) || containsWordOrPhrase(sec, normQuery))
        ) {
          boost += 1.9;
          exactMatch = true;
          if (!headline) headline = "Direct affiliation/entity match";
          priorityHits.push(sec);
          break;
        } else if (sec.length >= 3 && containsWordOrPhrase(normQuery, sec)) {
          boost += 1.4;
          exactMatch = true;
          if (!headline) headline = "Affiliation keyword match";
          priorityHits.push(sec);
          break;
        }
      }
    }

    let explicitKwBoost = 0;
    for (let i = 0; i < pd.preparedKeywords.length; i++) {
      const pk = pd.preparedKeywords[i];
      if (normQuery && pk.normKeyword === normQuery) {
        explicitKwBoost += 2.0;
        exactMatch = true;
        priorityHits.push(pk.originalKeyword);
      } else if (
        normQuery &&
        pk.normKeyword.length >= 3 &&
        containsWordOrPhrase(normQuery, pk.normKeyword)
      ) {
        explicitKwBoost += 1.15;
        exactMatch = true;
        priorityHits.push(pk.originalKeyword);
      } else if (cleanQueryKeywordSet.has(pk.normKeyword)) {
        explicitKwBoost += 1.15;
        exactMatch = true;
        priorityHits.push(pk.originalKeyword);
      } else {
        let tokenExact = false;
        for (let t = 0; t < pk.uniqueTokens.length; t++) {
          if (
            queryUniqueDisplaySet.has(pk.uniqueTokens[t]) ||
            queryStems.has(pk.tokenStems[t])
          ) {
            tokenExact = true;
            break;
          }
        }
        if (tokenExact) {
          explicitKwBoost += 0.55;
          priorityHits.push(pk.originalKeyword);
          if (queryUniqueDisplaySet.has(pk.normKeyword)) exactMatch = true;
        }
      }
    }
    boost += Math.min(2.6, explicitKwBoost);

    if (queryStems.size > 0) {
      let matchedInCore = 0;
      queryStems.forEach((qs) => {
        if (pd.titleAndKeywordStems.has(qs)) matchedInCore++;
      });
      const coverage = matchedInCore / queryStems.size;
      if (matchedInCore > 0) {
        boost += 0.75 * coverage;
        if (coverage >= 1.0 && queryStems.size >= 2) {
          boost += 0.55;
          exactMatch = true;
          if (!headline) headline = "All query keywords matched";
        }
      }
    }

    if (!headline && priorityHits.length > 0) {
      headline = "Explicit keyword priority match";
    }

    const hasAnySignal = cosine > 0 || bm25 > 0 || boost > 0;
    if (!hasAnySignal && !includeZeroMatches) continue;

    let rawScore: number;
    let finalScore: number;
    if (!hasAnySignal) {
      rawScore = 0.05 * pd.doc.priorQuality;
      finalScore = clamp(Math.round(32 + 22 * pd.doc.priorQuality), 1, 100);
    } else {
      rawScore = 0.85 * cosine + 0.95 * bm25Sat + boost + 0.08 * pd.doc.priorQuality;
      finalScore = clamp(Math.round(100.0 * (1.0 - Math.exp(-0.92 * rawScore))), 1, 100);
    }

    // Collect matched display keywords
    const matchedSet = new Set<string>();
    const matchedKeywords: string[] = [];
    const pushKw = (item: string) => {
      if (!notBlank(item) || item.length > 42 || matchedKeywords.length >= 6) return;
      const k = item.toLowerCase();
      if (!matchedSet.has(k)) {
        matchedSet.add(k);
        matchedKeywords.push(item.trim());
      }
    };
    for (const hit of priorityHits) pushKw(hit);
    for (let i = 0; i < queryUniqueDisplay.length && matchedKeywords.length < 6; i++) {
      if (pd.termWeights.has(queryDisplayStems[i])) pushKw(queryUniqueDisplay[i]);
    }
    for (let i = 0; i < queryKwTokens.length && matchedKeywords.length < 6; i++) {
      for (const pair of queryKwTokens[i]) {
        if (pd.termWeights.has(pair.stem)) pushKw(pair.token);
      }
    }

    let matchReason: string;
    if (!hasAnySignal) {
      matchReason = "Institutional catalog match (no direct profile overlap yet)";
    } else {
      const preview =
        matchedKeywords.length === 0
          ? ""
          : ` (${matchedKeywords.slice(0, 3).join(", ")})`;
      if (headline) {
        matchReason = `${headline}${preview} · TF-IDF + BM25 verified`;
      } else if (cosine >= 0.25 && bm25 > 0.5) {
        matchReason = `Strong TF-IDF cosine & BM25 topical alignment${preview}`;
      } else {
        matchReason = `TF-IDF & BM25 lexical overlap${preview}`;
      }
    }

    scored.push({
      docKey: pd.doc.docKey,
      score: finalScore,
      rawScore,
      tfidfCosine: round3(cosine),
      bm25Score: round3(bm25),
      keywordBoost: round3(boost),
      exactKeywordMatch: exactMatch,
      exactTitleMatch,
      matchedKeywords,
      matchReason,
    });
  }

  scored.sort(
    (a, b) =>
      b.rawScore - a.rawScore ||
      Number(b.exactKeywordMatch) - Number(a.exactKeywordMatch) ||
      a.docKey.localeCompare(b.docKey)
  );
  return scored;
}

// ─── Shared Catalog Builders & University Affiliation Helper ──────────────────

function isActiveFacultyUser(db: StaticDatabase, u: StoredUser): boolean {
  if (u.suspended || u.enabled === false) return false;
  return (
    (Array.isArray(u.roles) && u.roles.includes("FACULTY")) ||
    Boolean(db.facultyProfiles[u.id])
  );
}

function matchesUniversityName(
  candidateText: string | null | undefined,
  universityName: string | null | undefined
): boolean {
  if (!notBlank(candidateText) || !notBlank(universityName)) return false;
  const normCand = normalizeText(candidateText);
  const normUni = normalizeText(universityName);
  if (!normCand || !normUni) return false;
  if (normCand.includes(normUni) || normUni.includes(normCand)) return true;

  const distinctive = normUni
    .split(" ")
    .filter((t) => t.length >= 3 && !GENERIC_INSTITUTION_WORDS.has(t));
  if (distinctive.length === 0) return false;

  const candTokens = new Set(normCand.split(" "));
  let matched = 0;
  for (const tok of distinctive) {
    if (candTokens.has(tok)) matched++;
  }
  return (
    matched > 0 &&
    (matched === distinctive.length || (distinctive.length >= 2 && matched >= 2))
  );
}

// ─── 3. Handler #1: Unified Hybrid RRF Discovery Search ───────────────────────

interface DiscoveryCandidateMeta {
  entityType: DiscoveryEntityType;
  id: number;
  title: string;
  subtitle: string;
  summary: string;
  institution: string | null;
  location: string | null;
  tags: string[];
  route: string;
  searchableText: string;
}

function parseDiscoveryTypeFilter(typeParam?: string): DiscoveryEntityType | null {
  if (!notBlank(typeParam) || typeParam.trim().toUpperCase() === "ALL") {
    return null;
  }
  const upper = typeParam.trim().toUpperCase() as DiscoveryEntityType;
  return DISCOVERY_ENTITY_TYPES.includes(upper) ? upper : null;
}

interface DiscoveryCatalogSnapshot {
  fingerprint: string;
  documents: IndexedDocument[];
  metaByKey: Map<string, DiscoveryCandidateMeta>;
  vectors: Float32Array[];
}

let cachedDiscoveryCatalog: DiscoveryCatalogSnapshot | null = null;
let cachedVectorCatalog: { fingerprint: string; entries: VectorCatalogEntry[] } | null = null;

function computeDbCatalogFingerprint(db: StaticDatabase): string {
  let h = 0x811c9dc5;
  const mix = (n: number) => {
    h ^= n;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  mix(db.universities.length);
  for (let i = 0; i < db.universities.length; i++) {
    const u = db.universities[i];
    mix(u.id ^ (u.name.length << 8) ^ (u.archived ? 1 : 0));
  }
  mix(db.programs.length);
  for (let i = 0; i < db.programs.length; i++) {
    const p = db.programs[i];
    mix(p.id ^ (p.name.length << 8) ^ (p.archived ? 1 : 0));
  }
  mix(db.researchProjects.length);
  for (let i = 0; i < db.researchProjects.length; i++) {
    const r = db.researchProjects[i];
    mix(r.id ^ (r.title.length << 8) ^ (r.status === "OPEN" ? 2 : r.status === "ARCHIVED" ? 1 : 0));
  }
  mix(db.scholarships.length);
  for (let i = 0; i < db.scholarships.length; i++) {
    const s = db.scholarships[i];
    mix(s.id ^ (s.title.length << 8) ^ (s.archived ? 1 : 0));
  }
  mix(db.fundingCampaigns.length);
  for (let i = 0; i < db.fundingCampaigns.length; i++) {
    const c = db.fundingCampaigns[i];
    mix(c.id ^ (c.title.length << 8) ^ Math.round(c.raisedAmountUsd));
  }
  mix(db.users.length);
  for (let i = 0; i < db.users.length; i++) {
    const u = db.users[i];
    mix(u.id ^ (u.fullName.length << 8) ^ (u.suspended ? 1 : 0));
  }
  mix(db.resources.length);
  for (let i = 0; i < db.resources.length; i++) {
    const r = db.resources[i];
    mix(r.id ^ (r.title.length << 8) ^ (r.publicAccess === false ? 1 : 0));
  }
  mix(db.academicVenues.length);
  for (let i = 0; i < db.academicVenues.length; i++) {
    const v = db.academicVenues[i];
    mix(v.id ^ (v.name.length << 8));
  }
  return `${h.toString(16)}:${db.universities.length}:${db.programs.length}:${db.researchProjects.length}:${db.scholarships.length}:${db.fundingCampaigns.length}:${db.users.length}:${db.resources.length}:${db.academicVenues.length}`;
}

function getDiscoveryCatalog(db: StaticDatabase): DiscoveryCatalogSnapshot {
  const fingerprint = computeDbCatalogFingerprint(db);
  if (cachedDiscoveryCatalog && cachedDiscoveryCatalog.fingerprint === fingerprint) {
    return cachedDiscoveryCatalog;
  }

  const universities = db.universities.filter((u) => !u.archived);
  const programs = db.programs.filter((p) => !p.archived);
  const projects = db.researchProjects.filter((p) => p.status !== "ARCHIVED");
  const scholarships = db.scholarships.filter((s) => !s.archived);
  const campaigns = db.fundingCampaigns.filter((c) => c.status !== "PAUSED");
  const facultyUsers = db.users.filter((u) => isActiveFacultyUser(db, u));

  const programsByUniId = new Map<number, ProgramDto[]>();
  for (const p of programs) {
    const uid = p.university?.id;
    if (uid != null) {
      const list = programsByUniId.get(uid) ?? [];
      list.push(p);
      programsByUniId.set(uid, list);
    }
  }

  const projectsByPiId = new Map<number, ResearchProjectDto[]>();
  for (const rp of projects) {
    const piId = rp.createdBy?.id;
    if (piId != null) {
      const list = projectsByPiId.get(piId) ?? [];
      list.push(rp);
      projectsByPiId.set(piId, list);
    }
  }

  const documents: IndexedDocument[] = [];
  const metaByKey = new Map<string, DiscoveryCandidateMeta>();

  // 1. Universities
  for (const u of universities) {
    const key = `UNIVERSITY:${u.id}`;
    const tags = toStringList(u.tags);
    const depts = toStringList(u.departments);
    const uniPrograms = programsByUniId.get(u.id) ?? [];

    const secondary: string[] = [];
    if (notBlank(u.city)) secondary.push(u.city.trim());
    if (notBlank(u.country)) secondary.push(u.country.trim());

    const explicitKeywords = [...tags, ...depts];
    const progParts: string[] = [];
    for (const p of uniPrograms) {
      if (notBlank(p.department)) explicitKeywords.push(p.department.trim());
      if (notBlank(p.name)) progParts.push(p.name.trim());
      if (notBlank(p.type)) progParts.push(p.type.trim());
    }

    const location = joinNonBlank(", ", u.city, u.country);
    const subtitle = joinNonBlank(
      " · ",
      location,
      u.ranking != null ? `World Rank #${u.ranking}` : null,
      uniPrograms.length > 0 ? `${uniPrograms.length} programs` : null
    );
    const summary = notBlank(u.description)
      ? u.description
      : `${u.name} in ${location || "global academia"} offering postgraduate and research programs.`;
    const prior =
      u.ranking != null
        ? Math.max(0.2, 1.0 - Math.min(u.ranking, 200) / 220.0)
        : 0.55;
    const bodyText = joinNonBlank(" ", u.description, progParts.join(" "), location);
    const dedupedKw = dedupeLimit(explicitKeywords, 20);

    documents.push({
      docKey: key,
      title: u.name,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "UNIVERSITY",
      id: u.id,
      title: u.name,
      subtitle: subtitle || "Academic Institution",
      summary: truncateText(summary, 240),
      institution: u.name,
      location: blankToNull(location),
      tags: dedupeLimit(tags, 6),
      route: `#/universities/${u.id}`,
      searchableText: joinNonBlank(" ", u.name, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  }

  // 2. Labs (aggregated from researchProjects with lab)
  const labGroups = new Map<string, ResearchProjectDto[]>();
  for (const rp of projects) {
    if (!notBlank(rp.lab)) continue;
    const gKey = `${normalizeText(rp.lab)}|${normalizeText(rp.institution)}`;
    const group = labGroups.get(gKey) ?? [];
    group.push(rp);
    labGroups.set(gKey, group);
  }
  labGroups.forEach((group) => {
    const sortedGroup = [...group].sort(
      (a, b) =>
        (a.status === "OPEN" ? 0 : 1) - (b.status === "OPEN" ? 0 : 1) || a.id - b.id
    );
    const primary = sortedGroup[0];
    const labName = (primary.lab ?? "").trim();
    const institution =
      group.map((g) => g.institution).find((inst) => notBlank(inst))?.trim() ?? null;

    const piNames = new Set<string>();
    const fieldsAndTags: string[] = [];
    const bodyParts: string[] = [];
    let totalOpenings = 0;

    for (const rp of group) {
      const piName = rp.createdBy?.fullName ?? rp.pi;
      if (notBlank(piName)) piNames.add(piName.trim());
      if (notBlank(rp.field)) fieldsAndTags.push(rp.field.trim());
      fieldsAndTags.push(...toStringList(rp.tags));
      fieldsAndTags.push(...toStringList(rp.requiredSkills));
      if (notBlank(rp.title)) bodyParts.push(rp.title.trim());
      if (notBlank(rp.description)) bodyParts.push(rp.description.trim());
      if (rp.openings != null && rp.status === "OPEN") totalOpenings += rp.openings;
    }

    const piList = Array.from(piNames);
    const key = `LAB:${primary.id}`;
    const secondary: string[] = [];
    if (institution) secondary.push(institution);
    secondary.push(...piList);

    const dedupedKw = dedupeLimit(fieldsAndTags, 16);
    const subtitle = joinNonBlank(
      " · ",
      institution,
      piList.length > 0 ? `PI: ${piList.slice(0, 2).join(", ")}` : null,
      `${group.length} ${group.length === 1 ? "project" : "projects"}`
    );
    const summary = notBlank(primary.description)
      ? primary.description
      : `${labName} conducts active research in ${dedupedKw.slice(0, 4).join(", ")}.`;
    const prior = Math.min(1.0, 0.48 + 0.14 * group.length + (totalOpenings > 0 ? 0.15 : 0));
    const bodyText = bodyParts.join(" ");

    documents.push({
      docKey: key,
      title: labName,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "LAB",
      id: primary.id,
      title: labName,
      subtitle: subtitle || "Research Laboratory",
      summary: truncateText(summary, 240),
      institution,
      location: institution,
      tags: dedupeLimit(fieldsAndTags, 6),
      route: `#/research/${primary.id}`,
      searchableText: joinNonBlank(" ", labName, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  });

  // 3. People (Faculty researchers)
  for (const faculty of facultyUsers) {
    const fp = db.facultyProfiles[faculty.id];
    const sp = db.scholarlyProfiles[faculty.id];
    const ownProjects = projectsByPiId.get(faculty.id) ?? [];

    const department = fp?.department ?? sp?.department ?? null;
    const expertise = fp?.expertise ?? null;
    const interests = fp?.researchInterests ?? null;
    const institution =
      sp?.institution ??
      ownProjects.map((rp) => rp.institution).find((i) => notBlank(i)) ??
      faculty.representedUniversityName ??
      null;
    const lab = ownProjects.map((rp) => rp.lab).find((l) => notBlank(l)) ?? null;

    const secondary: string[] = [];
    if (notBlank(department)) secondary.push(department.trim());
    if (notBlank(institution)) secondary.push(institution.trim());
    if (notBlank(lab)) secondary.push(lab.trim());

    const keywords: string[] = [
      ...toStringList(expertise),
      ...toStringList(interests),
    ];
    for (const rp of ownProjects) {
      if (notBlank(rp.field)) keywords.push(rp.field.trim());
      keywords.push(...toStringList(rp.tags));
    }

    const bodyParts: string[] = [];
    if (fp) {
      if (notBlank(fp.bio)) bodyParts.push(fp.bio);
      if (notBlank(fp.researchInterests)) bodyParts.push(fp.researchInterests);
      if (notBlank(fp.taughtCourses)) bodyParts.push(fp.taughtCourses);
      if (notBlank(fp.publications)) bodyParts.push(fp.publications);
    }
    if (sp && notBlank(sp.bio)) bodyParts.push(sp.bio);
    for (const rp of ownProjects) {
      if (notBlank(rp.title)) bodyParts.push(rp.title);
      if (notBlank(rp.description)) bodyParts.push(rp.description);
    }

    const key = `PERSON:${faculty.id}`;
    const subtitle = joinNonBlank(
      " · ",
      notBlank(department) ? department : "Faculty Researcher",
      institution,
      ownProjects.length > 0 ? `${ownProjects.length} active research` : null
    );
    const summary = notBlank(fp?.bio)
      ? fp!.bio!
      : notBlank(sp?.bio)
      ? sp!.bio!
      : notBlank(interests)
      ? `Research focus: ${interests}`
      : ownProjects.length > 0
      ? `Leads ${ownProjects[0].title}`
      : "Faculty researcher on InsightNest.";
    const prior = Math.min(
      1.0,
      0.48 + (fp ? 0.18 : 0) + Math.min(0.32, ownProjects.length * 0.12)
    );
    const dedupedKw = dedupeLimit(keywords, 18);
    const bodyText = bodyParts.join(" ");

    documents.push({
      docKey: key,
      title: faculty.fullName,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "PERSON",
      id: faculty.id,
      title: faculty.fullName,
      subtitle,
      summary: truncateText(summary, 240),
      institution: blankToNull(institution),
      location: blankToNull(lab ?? department),
      tags: dedupeLimit(keywords, 6),
      route: `#/faculty/${faculty.id}`,
      searchableText: joinNonBlank(" ", faculty.fullName, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  }

  // 4. Research Projects
  for (const rp of projects) {
    const key = `RESEARCH:${rp.id}`;
    const secondary: string[] = [];
    if (notBlank(rp.lab)) secondary.push(rp.lab.trim());
    if (notBlank(rp.institution)) secondary.push(rp.institution.trim());
    const piName = rp.createdBy?.fullName ?? rp.pi;
    if (notBlank(piName)) secondary.push(piName.trim());

    const keywords: string[] = [];
    if (notBlank(rp.field)) keywords.push(rp.field.trim());
    keywords.push(...toStringList(rp.tags));
    keywords.push(...toStringList(rp.requiredSkills));

    const subtitle = joinNonBlank(
      " · ",
      rp.field,
      rp.lab,
      rp.institution,
      rp.openings != null && rp.status === "OPEN" ? `${rp.openings} openings` : null
    );
    const prior =
      rp.status === "OPEN"
        ? Math.min(1.0, 0.65 + (rp.openings != null ? Math.min(0.25, rp.openings * 0.05) : 0))
        : 0.3;
    const dedupedKw = dedupeLimit(keywords, 16);
    const bodyText = joinNonBlank(
      " ",
      rp.description,
      rp.requiredSkills,
      rp.field,
      rp.lab,
      rp.institution
    );

    documents.push({
      docKey: key,
      title: rp.title,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "RESEARCH",
      id: rp.id,
      title: rp.title,
      subtitle: subtitle || "Research Project",
      summary: truncateText(notBlank(rp.description) ? rp.description : rp.title, 240),
      institution: blankToNull(rp.institution),
      location: blankToNull(rp.lab),
      tags: dedupeLimit(keywords, 6),
      route: `#/research/${rp.id}`,
      searchableText: joinNonBlank(" ", rp.title, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  }

  // 5. Academic Programmes
  for (const p of programs) {
    const key = `PROGRAM:${p.id}`;
    const u = p.university;
    const uniName = u?.name ?? null;
    const location = u ? joinNonBlank(", ", u.city, u.country) : "";
    const secondary: string[] = [];
    if (notBlank(uniName)) secondary.push(uniName.trim());
    if (notBlank(p.department)) secondary.push(p.department.trim());
    if (notBlank(p.type)) secondary.push(p.type.trim());
    if (notBlank(u?.country)) secondary.push(u!.country!.trim());

    const keywords: string[] = [];
    if (notBlank(p.type)) keywords.push(p.type.trim());
    if (notBlank(p.department)) keywords.push(p.department.trim());
    if (notBlank(u?.country)) keywords.push(u!.country!.trim());
    if (notBlank(p.duration)) keywords.push(p.duration.trim());

    const subtitle = joinNonBlank(
      " · ",
      p.type,
      uniName,
      p.department,
      notBlank(p.applicationDeadline) ? `Deadline ${p.applicationDeadline}` : null
    );
    const prior = isFutureOrToday(p.applicationDeadline) ? 0.74 : 0.48;
    const dedupedKw = dedupeLimit(keywords, 12);
    const bodyText = joinNonBlank(
      " ",
      p.description,
      p.department,
      p.type,
      uniName,
      location,
      p.tuition
    );

    documents.push({
      docKey: key,
      title: p.name,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "PROGRAM",
      id: p.id,
      title: p.name,
      subtitle: subtitle || "Academic Programme",
      summary: truncateText(notBlank(p.description) ? p.description : p.name, 240),
      institution: blankToNull(uniName),
      location: blankToNull(location),
      tags: dedupeLimit(keywords, 6),
      route: `#/programs/${p.id}`,
      searchableText: joinNonBlank(" ", p.name, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  }

  // 6. Scholarships
  for (const sc of scholarships) {
    const key = `SCHOLARSHIP:${sc.id}`;
    const secondary: string[] = [];
    if (notBlank(sc.funder)) secondary.push(sc.funder.trim());
    if (notBlank(sc.region)) secondary.push(sc.region.trim());
    if (notBlank(sc.level)) secondary.push(sc.level.trim());

    const keywords: string[] = [];
    if (notBlank(sc.level)) keywords.push(sc.level.trim());
    if (notBlank(sc.region)) keywords.push(sc.region.trim());
    if (notBlank(sc.funder)) keywords.push(sc.funder.trim());

    const amountLabel =
      sc.amount != null
        ? `${notBlank(sc.currency) ? `${sc.currency.trim()} ` : ""}${sc.amount.toLocaleString("en-US")}`
        : null;
    const subtitle = joinNonBlank(" · ", sc.funder, amountLabel, sc.level, sc.region);
    const prior = isFutureOrToday(sc.deadline) ? 0.78 : 0.45;
    const dedupedKw = dedupeLimit(keywords, 12);
    const bodyText = joinNonBlank(
      " ",
      sc.description,
      sc.eligibility,
      sc.funder,
      sc.region,
      sc.level,
      "scholarship fellowship stipend funding"
    );

    documents.push({
      docKey: key,
      title: sc.title,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "SCHOLARSHIP",
      id: sc.id,
      title: sc.title,
      subtitle: subtitle || "Scholarship",
      summary: truncateText(notBlank(sc.description) ? sc.description : sc.title, 240),
      institution: blankToNull(sc.funder),
      location: blankToNull(sc.region),
      tags: dedupeLimit(keywords, 6),
      route: `#/scholarships/${sc.id}`,
      searchableText: joinNonBlank(" ", sc.title, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  }

  // 7. Research Funding Campaigns
  for (const c of campaigns) {
    const key = `FUNDING:${c.id}`;
    const disclosure = computeDisclosureBreakdown(c, false, false);
    const secondary: string[] = [];
    if (notBlank(c.institution)) secondary.push(c.institution.trim());
    if (notBlank(c.lab)) secondary.push(c.lab.trim());
    if (notBlank(c.field)) secondary.push(c.field.trim());
    if (notBlank(c.researcher?.fullName)) secondary.push(c.researcher!.fullName.trim());

    const keywords: string[] = [];
    if (notBlank(c.field)) keywords.push(c.field.trim());
    keywords.push(disclosure.tier.replace(/_/g, " "));
    if (notBlank(c.institution)) keywords.push(c.institution.trim());

    const goalLabel = `$${Math.round(c.goalAmountUsd).toLocaleString("en-US")} goal`;
    const subtitle = joinNonBlank(
      " · ",
      c.institution,
      c.field,
      `${disclosure.score}% disclosure`,
      goalLabel
    );
    const prior = Math.min(1.0, 0.5 + disclosure.score / 250.0);
    const dedupedKw = dedupeLimit(keywords, 12);
    const bodyText = joinNonBlank(
      " ",
      c.tagline,
      c.publicSummary,
      c.field,
      c.institution,
      c.lab
    );

    documents.push({
      docKey: key,
      title: c.title,
      secondaryNames: secondary,
      explicitKeywords: dedupedKw,
      bodyText,
      priorQuality: prior,
    });
    metaByKey.set(key, {
      entityType: "FUNDING",
      id: c.id,
      title: c.title,
      subtitle: subtitle || "Research Funding Proposal",
      summary: truncateText(notBlank(c.tagline) ? c.tagline : c.publicSummary, 240),
      institution: blankToNull(c.institution),
      location: blankToNull(c.lab),
      tags: dedupeLimit(keywords, 6),
      route: `#/funding/${c.id}`,
      searchableText: joinNonBlank(" ", c.title, secondary.join(" "), dedupedKw.join(" "), bodyText),
    });
  }

  const vectors = documents.map((doc) => {
    const meta = metaByKey.get(doc.docKey)!;
    return getCachedEntityVector(meta.entityType, meta.id, meta.title, meta.searchableText);
  });

  cachedDiscoveryCatalog = { fingerprint, documents, metaByKey, vectors };
  return cachedDiscoveryCatalog;
}

export function handleDiscoverySearch(
  db: StaticDatabase,
  params: { q: string; type?: string; limit?: number; offset?: number }
): DiscoverySearchResponseDto {
  const safeQuery = (params.q ?? "").trim();
  const filterType = parseDiscoveryTypeFilter(params.type);
  const limit =
    params.limit != null && Number.isFinite(params.limit)
      ? clamp(Math.floor(params.limit), 1, 100)
      : 36;
  const offset =
    params.offset != null && Number.isFinite(params.offset)
      ? Math.max(0, Math.floor(params.offset))
      : 0;

  const { documents, metaByKey, vectors } = getDiscoveryCatalog(db);

  // Rank via Hybrid RRF (when query is non-empty) or curated balanced browse (when empty)
  let rankedMatches: LexicalMatch[];
  const normQ = normalizeText(safeQuery);

  if (!normQ) {
    const browseMatches = rankLexical("", [], documents, true);
    if (!filterType) {
      // Interleave top curated items across all 7 entity types for a rich Explore default view
      const buckets = new Map<DiscoveryEntityType, LexicalMatch[]>();
      for (const t of DISCOVERY_ENTITY_TYPES) buckets.set(t, []);
      for (const m of browseMatches) {
        const meta = metaByKey.get(m.docKey);
        if (meta) buckets.get(meta.entityType)!.push(m);
      }
      const interleaved: LexicalMatch[] = [];
      let cursor = 0;
      let added = true;
      while (added) {
        added = false;
        for (const t of DISCOVERY_ENTITY_TYPES) {
          const list = buckets.get(t)!;
          if (cursor < list.length) {
            interleaved.push(list[cursor]);
            added = true;
          }
        }
        cursor++;
      }
      rankedMatches = interleaved;
    } else {
      rankedMatches = browseMatches;
    }
  } else {
    const lexicalRanked = rankLexical(safeQuery, [], documents, false);
    const lexicalRankByKey = new Map<string, number>();
    const lexicalMatchByKey = new Map<string, LexicalMatch>();
    for (let i = 0; i < lexicalRanked.length; i++) {
      lexicalRankByKey.set(lexicalRanked[i].docKey, i + 1);
      lexicalMatchByKey.set(lexicalRanked[i].docKey, lexicalRanked[i]);
    }

    const queryVec = embed256(safeQuery);
    const vecCandidates: Array<{
      doc: IndexedDocument;
      meta: DiscoveryCandidateMeta;
      vec: Float32Array;
      cosine: number;
    }> = [];
    const vecByKey = new Map<string, { doc: IndexedDocument; vec: Float32Array; cosine: number }>();

    for (let i = 0; i < documents.length; i++) {
      const doc = documents[i];
      const meta = metaByKey.get(doc.docKey);
      if (!meta) continue;
      const docVec = vectors[i];
      const cos = unitDotProductCosine(queryVec, docVec);
      vecByKey.set(doc.docKey, { doc, vec: docVec, cosine: cos });
      if (cos >= 0.18 || lexicalMatchByKey.has(doc.docKey)) {
        vecCandidates.push({ doc, meta, vec: docVec, cosine: cos });
      }
    }

    vecCandidates.sort(
      (a, b) => b.cosine - a.cosine || a.doc.docKey.localeCompare(b.doc.docKey)
    );
    const vectorRankByKey = new Map<string, number>();
    for (let i = 0; i < vecCandidates.length; i++) {
      vectorRankByKey.set(vecCandidates[i].doc.docKey, i + 1);
    }

    const unionKeys = new Set<string>([
      ...lexicalRankByKey.keys(),
      ...vectorRankByKey.keys(),
    ]);

    const fused: Array<{ ordering: number; match: LexicalMatch }> = [];
    unionKeys.forEach((key) => {
      const lexRank = lexicalRankByKey.get(key);
      const vecRank = vectorRankByKey.get(key);
      const lex = lexicalMatchByKey.get(key);
      const vc = vecByKey.get(key);
      const cos = vc?.cosine ?? 0;

      const rrf =
        (lexRank != null ? 1.0 / (RRF_K + lexRank) : 0) +
        (vecRank != null ? 1.0 / (RRF_K + vecRank) : 0);
      const exactTitleAnchor = lex?.exactTitleMatch ? 0.018 : 0;
      const exactAnchor =
        lex && lex.exactKeywordMatch && lex.rawScore >= 2.5 ? 0.02 : 0;
      const fusedOrdering =
        rrf +
        exactTitleAnchor +
        exactAnchor +
        0.0005 * cos +
        (lex ? 0.0012 * lex.rawScore : 0);

      const vecPct = calibrateSimilarityPercent(cos, 38);
      let displayScore: number;
      let matchedKeywords: string[];
      let matchReason: string;
      const exactMatch = Boolean(lex?.exactKeywordMatch);

      if (lex) {
        displayScore = Math.max(
          lex.score,
          Math.min(99, Math.round(0.68 * lex.score + 0.32 * vecPct))
        );
        matchedKeywords = lex.matchedKeywords;
        matchReason =
          cos >= 0.25
            ? `${lex.matchReason} · RRF Vector cos ${cos.toFixed(2)}`
            : `${lex.matchReason} · Hybrid RRF`;
      } else {
        displayScore = Math.min(92, vecPct);
        const concepts = vc ? sharedConceptLabels(queryVec, vc.vec, 3) : [];
        matchedKeywords =
          concepts.length > 0
            ? concepts
            : (vc?.doc.explicitKeywords.slice(0, 3) ?? []);
        matchReason = `256d Semantic Vector concept match (cos ${cos.toFixed(2)}) · Hybrid RRF`;
      }

      fused.push({
        ordering: fusedOrdering,
        match: {
          docKey: key,
          score: clamp(displayScore, 1, 100),
          rawScore: fusedOrdering,
          tfidfCosine: lex ? lex.tfidfCosine : round3(cos),
          bm25Score: lex ? lex.bm25Score : 0,
          keywordBoost: lex ? lex.keywordBoost : 0,
          exactKeywordMatch: exactMatch,
          exactTitleMatch: Boolean(lex?.exactTitleMatch),
          matchedKeywords,
          matchReason,
        },
      });
    });

    fused.sort(
      (a, b) =>
        b.ordering - a.ordering ||
        Number(b.match.exactKeywordMatch) - Number(a.match.exactKeywordMatch) ||
        a.match.docKey.localeCompare(b.match.docKey)
    );
    rankedMatches = fused.map((f) => f.match);
  }

  const countsByType: Record<string, number> = {
    UNIVERSITY: 0,
    PROGRAM: 0,
    LAB: 0,
    PERSON: 0,
    RESEARCH: 0,
    SCHOLARSHIP: 0,
    FUNDING: 0,
  };

  const filteredResults: DiscoverySearchResultDto[] = [];
  for (const match of rankedMatches) {
    const meta = metaByKey.get(match.docKey);
    if (!meta) continue;
    countsByType[meta.entityType] = (countsByType[meta.entityType] ?? 0) + 1;
    if (filterType && meta.entityType !== filterType) continue;

    filteredResults.push({
      entityType: meta.entityType,
      id: meta.id,
      title: meta.title,
      subtitle: meta.subtitle,
      summary: meta.summary,
      institution: meta.institution,
      location: meta.location,
      tags: meta.tags,
      score: match.score,
      exactKeywordMatch: match.exactKeywordMatch,
      matchedKeywords: match.matchedKeywords,
      matchReason: match.matchReason,
      route: meta.route,
    });
  }

  const totalResults = filteredResults.length;
  const pageSlice = filteredResults.slice(offset, offset + limit);

  return {
    query: safeQuery,
    normalizedTokens: extractUniqueDisplayTokens(safeQuery),
    engine: DISCOVERY_HYBRID_ENGINE_LABEL,
    totalResults,
    countsByType,
    results: pageSlice,
  };
}

// ─── 4. Handler #2: University Recommendations ────────────────────────────────

interface UserInterestProfile {
  personalized: boolean;
  queryText: string;
  explicitKeywords: string[];
  queryVec: Float32Array;
  profileSummary: string;
}

function buildUserInterestProfile(
  db: StaticDatabase,
  university: UniversityDto,
  uniPrograms: ProgramDto[],
  allProjects: ResearchProjectDto[],
  currentUserId: number | null
): UserInterestProfile {
  const user =
    currentUserId != null
      ? db.users.find((u) => u.id === currentUserId) ?? null
      : null;

  if (user != null) {
    const textParts: string[] = [];
    const keywords: string[] = [];

    const lp = db.learnerProfiles[user.id];
    if (lp) {
      if (notBlank(lp.educationHistory)) textParts.push(lp.educationHistory);
      if (notBlank(lp.projects)) textParts.push(lp.projects);
      if (notBlank(lp.publications)) textParts.push(lp.publications);
      if (notBlank(lp.hobbies)) {
        textParts.push(lp.hobbies);
        keywords.push(...toStringList(lp.hobbies));
      }
      if (notBlank(lp.bio)) textParts.push(lp.bio);
    }

    const fp = db.facultyProfiles[user.id];
    if (fp) {
      if (notBlank(fp.department)) textParts.push(fp.department);
      if (notBlank(fp.expertise)) {
        textParts.push(fp.expertise);
        keywords.push(...toStringList(fp.expertise));
      }
      if (notBlank(fp.researchInterests)) {
        textParts.push(fp.researchInterests);
        keywords.push(...toStringList(fp.researchInterests));
      }
      if (notBlank(fp.taughtCourses)) textParts.push(fp.taughtCourses);
      if (notBlank(fp.publications)) textParts.push(fp.publications);
      if (notBlank(fp.bio)) textParts.push(fp.bio);
    }

    const sp = db.scholarlyProfiles[user.id];
    if (sp) {
      if (notBlank(sp.department)) {
        textParts.push(sp.department);
        keywords.push(sp.department.trim());
      }
      if (notBlank(sp.funderFocusAreas)) {
        textParts.push(sp.funderFocusAreas);
        keywords.push(...toStringList(sp.funderFocusAreas));
      }
      if (notBlank(sp.bio)) textParts.push(sp.bio);
    }

    for (const rp of allProjects) {
      if (rp.createdBy?.id === user.id) {
        if (notBlank(rp.title)) textParts.push(rp.title);
        if (notBlank(rp.field)) {
          textParts.push(rp.field);
          keywords.push(rp.field.trim());
        }
        if (notBlank(rp.tags)) {
          textParts.push(rp.tags);
          keywords.push(...toStringList(rp.tags));
        }
        if (notBlank(rp.requiredSkills)) textParts.push(rp.requiredSkills);
      }
    }

    const userSaved = db.savedItems.filter((s) => s.userId === user.id);
    if (userSaved.length > 0) {
      const progMap = new Map(db.programs.map((p) => [p.id, p]));
      const projMap = new Map(allProjects.map((rp) => [rp.id, rp]));
      const uniMap = new Map(db.universities.map((u) => [u.id, u]));
      for (const item of userSaved) {
        if (item.itemType === "PROGRAM") {
          const p = progMap.get(item.itemId);
          if (p) {
            if (notBlank(p.name)) textParts.push(p.name);
            if (notBlank(p.department)) {
              textParts.push(p.department);
              keywords.push(p.department.trim());
            }
            if (notBlank(p.description)) textParts.push(p.description);
          }
        } else if (item.itemType === "RESEARCH_PROJECT") {
          const rp = projMap.get(item.itemId);
          if (rp) {
            if (notBlank(rp.title)) textParts.push(rp.title);
            if (notBlank(rp.field)) {
              textParts.push(rp.field);
              keywords.push(rp.field.trim());
            }
            if (notBlank(rp.tags)) {
              textParts.push(rp.tags);
              keywords.push(...toStringList(rp.tags));
            }
          }
        } else if (item.itemType === "UNIVERSITY") {
          const u = uniMap.get(item.itemId);
          if (u) {
            const uTags = toStringList(u.tags);
            textParts.push(...uTags);
            keywords.push(...uTags);
          }
        }
      }
    }

    const assembled = textParts.join(" ").trim();
    const topKeywords = dedupeLimit(
      keywords.length > 0 ? keywords : extractTopKeywords(assembled, 6),
      8
    );

    if (assembled.length > 0 || topKeywords.length > 0) {
      const topicSummary =
        topKeywords.length > 0
          ? topKeywords.slice(0, 5).join(", ")
          : "your academic activity";
      return {
        personalized: true,
        queryText: assembled,
        explicitKeywords: topKeywords,
        queryVec: embed256(`${assembled} ${topKeywords.join(" ")}`),
        profileSummary: `Personalized for ${user.fullName} from profile, saved items, and research focus: ${topicSummary}`,
      };
    }

    // Signed-in user with an empty profile: still mark personalized=true while seeding query with institution strengths
    const instFallback = buildUniversityFallbackProfile(university, uniPrograms, allProjects);
    return {
      ...instFallback,
      personalized: true,
      profileSummary: `Personalized workspace for ${user.fullName} at ${university.name} - add profile interests or bookmarks to refine cosine matches.`,
    };
  }

  return buildUniversityFallbackProfile(university, uniPrograms, allProjects);
}

function buildUniversityFallbackProfile(
  university: UniversityDto,
  uniPrograms: ProgramDto[],
  allProjects: ResearchProjectDto[]
): UserInterestProfile {
  const textParts: string[] = [];
  const keywords: string[] = [...toStringList(university.tags), ...toStringList(university.departments)];
  if (notBlank(university.description)) textParts.push(university.description);
  textParts.push(...keywords);

  for (const p of uniPrograms) {
    if (notBlank(p.department)) {
      textParts.push(p.department);
      keywords.push(p.department.trim());
    }
    if (notBlank(p.name)) textParts.push(p.name);
  }
  for (const rp of allProjects) {
    if (rp.status === "OPEN" && matchesUniversityName(rp.institution, university.name)) {
      if (notBlank(rp.field)) {
        textParts.push(rp.field);
        keywords.push(rp.field.trim());
      }
      if (notBlank(rp.tags)) textParts.push(rp.tags);
    }
  }

  const queryText = textParts.join(" ").trim();
  const cleanKw = dedupeLimit(keywords, 8);
  return {
    personalized: false,
    queryText,
    explicitKeywords: cleanKw,
    queryVec: embed256(`${queryText} ${cleanKw.join(" ")}`),
    profileSummary: `Ranked by ${university.name} departmental strengths and open research activity. Sign in for personalized 256d matching.`,
  };
}

function blendHybridRecommendationScore(
  lexScore: number,
  cosine: number,
  cap = 98
): number {
  const vecPct = calibrateSimilarityPercent(cosine, 38);
  return clamp(Math.round(0.55 * lexScore + 0.45 * vecPct), 35, cap);
}

export function handleUniversityRecommendations(
  db: StaticDatabase,
  universityId: number,
  currentUserId: number | null
): UniversityRecommendationsDto {
  const university =
    db.universities.find((u) => u.id === universityId && !u.archived) ??
    db.universities.find((u) => u.id === universityId);

  if (!university) {
    return {
      universityId,
      universityName: "University",
      personalized: currentUserId != null,
      engine: DISCOVERY_HYBRID_ENGINE_LABEL,
      profileSummary: "University record not found in catalog.",
      subjects: [],
      research: [],
      professors: [],
    };
  }

  const allPrograms = db.programs.filter((p) => !p.archived);
  const allProjects = db.researchProjects.filter((rp) => rp.status !== "ARCHIVED");
  const facultyUsers = db.users.filter((u) => isActiveFacultyUser(db, u));
  const uniPrograms = allPrograms.filter((p) => p.university?.id === universityId);

  const interest = buildUserInterestProfile(
    db,
    university,
    uniPrograms,
    allProjects,
    currentUserId
  );

  // 1. Subjects (Programmes)
  const subjects: RecommendedSubjectDto[] = (() => {
    if (uniPrograms.length === 0) return [];
    const docs: IndexedDocument[] = [];
    const byKey = new Map<string, ProgramDto>();
    const vecByKey = new Map<string, Float32Array>();

    for (const p of uniPrograms) {
      const key = `PROG:${p.id}`;
      const kw: string[] = [];
      if (notBlank(p.department)) kw.push(p.department.trim());
      if (notBlank(p.type)) kw.push(p.type.trim());
      const body = joinNonBlank(" ", p.description, p.department, p.type);
      docs.push({
        docKey: key,
        title: p.name,
        secondaryNames: notBlank(p.department) ? [p.department.trim()] : [],
        explicitKeywords: kw,
        bodyText: body,
        priorQuality: isFutureOrToday(p.applicationDeadline) ? 0.74 : 0.58,
      });
      byKey.set(key, p);
      vecByKey.set(
        key,
        getCachedEntityVector("PROGRAM", p.id, p.name, joinNonBlank(" ", p.name, kw.join(" "), body))
      );
    }

    const lexMatches = rankLexical(interest.queryText, interest.explicitKeywords, docs, true);
    const rescored = lexMatches.map((m) => {
      const vec = vecByKey.get(m.docKey)!;
      const cos = unitDotProductCosine(interest.queryVec, vec);
      const score = blendHybridRecommendationScore(m.score, cos, 98);
      return { match: m, cos, score };
    });
    rescored.sort((a, b) => b.score - a.score || b.cos - a.cos);

    return rescored.slice(0, 6).map(({ match, cos, score }) => {
      const p = byKey.get(match.docKey)!;
      const concepts =
        match.matchedKeywords.length > 0
          ? match.matchedKeywords
          : sharedConceptLabels(interest.queryVec, vecByKey.get(match.docKey)!, 2);
      const reason = interest.personalized
        ? concepts.length > 0
          ? `Matches your profile interests on ${concepts.slice(0, 3).join(", ")} (256d cos ${cos.toFixed(2)})`
          : `Core graduate track in ${p.department || "this faculty"}`
        : `Flagship ${p.type || "academic"} programme in ${p.department || "this institution"}`;
      return {
        programId: p.id,
        name: p.name,
        department: p.department || "General Studies",
        type: p.type || "Postgraduate",
        duration: p.duration ?? null,
        tuition: p.tuition ?? null,
        deadline: p.applicationDeadline ?? null,
        matchScore: score,
        matchedKeywords: concepts.slice(0, 4),
        reason,
      };
    });
  })();

  // 2. Research Projects (affiliated first, cross-institution backfill to 4)
  const scoreResearchPool = (
    pool: ResearchProjectDto[],
    affiliated: boolean,
    maxTake: number
  ): RecommendedResearchDto[] => {
    if (pool.length === 0) return [];
    const docs: IndexedDocument[] = [];
    const byKey = new Map<string, ResearchProjectDto>();
    const vecByKey = new Map<string, Float32Array>();

    for (const rp of pool) {
      const key = `RES:${rp.id}`;
      const secondary: string[] = [];
      if (notBlank(rp.lab)) secondary.push(rp.lab.trim());
      if (notBlank(rp.institution)) secondary.push(rp.institution.trim());
      const kw: string[] = [];
      if (notBlank(rp.field)) kw.push(rp.field.trim());
      kw.push(...toStringList(rp.tags));
      kw.push(...toStringList(rp.requiredSkills));
      const dedupedKw = dedupeLimit(kw, 14);
      const body = joinNonBlank(" ", rp.description, rp.requiredSkills, rp.field);

      docs.push({
        docKey: key,
        title: rp.title,
        secondaryNames: secondary,
        explicitKeywords: dedupedKw,
        bodyText: body,
        priorQuality: rp.status === "OPEN" ? 0.78 : 0.35,
      });
      byKey.set(key, rp);
      vecByKey.set(
        key,
        getCachedEntityVector(
          "RESEARCH",
          rp.id,
          rp.title,
          joinNonBlank(" ", rp.title, secondary.join(" "), dedupedKw.join(" "), body)
        )
      );
    }

    const lexMatches = rankLexical(interest.queryText, interest.explicitKeywords, docs, true);
    const rescored = lexMatches.map((m) => {
      const cos = unitDotProductCosine(interest.queryVec, vecByKey.get(m.docKey)!);
      const cap = affiliated ? 98 : 88;
      const score = blendHybridRecommendationScore(m.score, cos, cap);
      return { match: m, cos, score };
    });
    rescored.sort((a, b) => b.score - a.score || b.cos - a.cos);

    return rescored.slice(0, maxTake).map(({ match, score }) => {
      const rp = byKey.get(match.docKey)!;
      const kws =
        match.matchedKeywords.length > 0
          ? match.matchedKeywords
          : sharedConceptLabels(interest.queryVec, vecByKey.get(match.docKey)!, 2);
      const kwText =
        kws.length > 0 ? kws.slice(0, 3).join(", ") : rp.field || "active research";
      const reason = affiliated
        ? interest.personalized
          ? `Affiliated with ${university.name} · matches your focus on ${kwText}`
          : `Active research at ${university.name} in ${kwText}`
        : `Related cross-institution open research aligned with ${kwText}`;

      return {
        projectId: rp.id,
        title: rp.title,
        lab: rp.lab ?? null,
        field: rp.field ?? null,
        piName: rp.createdBy?.fullName ?? rp.pi ?? null,
        piUserId: rp.createdBy?.id ?? null,
        openings: rp.openings ?? null,
        deadline: rp.deadline ?? null,
        matchScore: score,
        matchedKeywords: kws.slice(0, 4),
        reason,
      };
    });
  };

  const affiliatedResearch = allProjects.filter((rp) =>
    matchesUniversityName(rp.institution, university.name)
  );
  const nonAffiliatedResearch = allProjects.filter(
    (rp) => !matchesUniversityName(rp.institution, university.name)
  );
  const research: RecommendedResearchDto[] = [
    ...scoreResearchPool(affiliatedResearch, true, 6),
  ];
  if (research.length < 4 && nonAffiliatedResearch.length > 0) {
    research.push(...scoreResearchPool(nonAffiliatedResearch, false, 4 - research.length));
  }

  // 3. Professors (affiliated first, cross-institution backfill to 4)
  const projectsByPi = new Map<number, ResearchProjectDto[]>();
  for (const rp of allProjects) {
    const piId = rp.createdBy?.id;
    if (piId != null) {
      const list = projectsByPi.get(piId) ?? [];
      list.push(rp);
      projectsByPi.set(piId, list);
    }
  }

  const affiliatedFaculty: StoredUser[] = [];
  const domainFaculty: StoredUser[] = [];
  for (const u of facultyUsers) {
    const fp = db.facultyProfiles[u.id];
    const sp = db.scholarlyProfiles[u.id];
    const own = projectsByPi.get(u.id) ?? [];
    const isAffiliated =
      u.representedUniversityId === university.id ||
      matchesUniversityName(u.representedUniversityName, university.name) ||
      matchesUniversityName(sp?.institution, university.name) ||
      own.some((rp) => matchesUniversityName(rp.institution, university.name)) ||
      (fp != null &&
        (matchesUniversityName(fp.bio, university.name) ||
          matchesUniversityName(fp.department, university.name)));

    if (isAffiliated) affiliatedFaculty.push(u);
    else domainFaculty.push(u);
  }

  const scoreFacultyPool = (
    pool: StoredUser[],
    affiliated: boolean,
    maxTake: number
  ): RecommendedProfessorDto[] => {
    if (pool.length === 0) return [];
    const docs: IndexedDocument[] = [];
    const byKey = new Map<string, StoredUser>();
    const vecByKey = new Map<string, Float32Array>();

    for (const u of pool) {
      const fp: FacultyProfileDto | undefined = db.facultyProfiles[u.id];
      const sp = db.scholarlyProfiles[u.id];
      const own = projectsByPi.get(u.id) ?? [];
      const key = `FAC:${u.id}`;

      const secondary: string[] = [];
      if (notBlank(fp?.department)) secondary.push(fp!.department!.trim());
      const firstLab = own.map((r) => r.lab).find((l) => notBlank(l));
      const firstInst =
        sp?.institution ?? own.map((r) => r.institution).find((i) => notBlank(i));
      if (notBlank(firstLab)) secondary.push(firstLab.trim());
      if (notBlank(firstInst)) secondary.push(firstInst.trim());

      const kw: string[] = [
        ...toStringList(fp?.expertise),
        ...toStringList(fp?.researchInterests),
      ];
      for (const rp of own) {
        if (notBlank(rp.field)) kw.push(rp.field.trim());
        kw.push(...toStringList(rp.tags));
      }
      const dedupedKw = dedupeLimit(kw, 16);
      const bodyParts = [
        fp?.bio,
        fp?.taughtCourses,
        fp?.publications,
        sp?.bio,
        ...own.flatMap((r) => [r.title, r.description]),
      ].filter(notBlank);
      const body = bodyParts.join(" ");

      docs.push({
        docKey: key,
        title: u.fullName,
        secondaryNames: secondary,
        explicitKeywords: dedupedKw,
        bodyText: body,
        priorQuality: Math.min(1.0, 0.45 + (fp ? 0.2 : 0) + Math.min(0.35, own.length * 0.15)),
      });
      byKey.set(key, u);
      vecByKey.set(
        key,
        getCachedEntityVector(
          "FACULTY",
          u.id,
          u.fullName,
          joinNonBlank(" ", u.fullName, secondary.join(" "), dedupedKw.join(" "), body)
        )
      );
    }

    const lexMatches = rankLexical(interest.queryText, interest.explicitKeywords, docs, true);
    const rescored = lexMatches.map((m) => {
      const cos = unitDotProductCosine(interest.queryVec, vecByKey.get(m.docKey)!);
      const cap = affiliated ? 98 : 86;
      const score = blendHybridRecommendationScore(m.score, cos, cap);
      return { match: m, cos, score };
    });
    rescored.sort((a, b) => b.score - a.score || b.cos - a.cos);

    return rescored.slice(0, maxTake).map(({ match, score }) => {
      const u = byKey.get(match.docKey)!;
      const fp = db.facultyProfiles[u.id];
      const sp = db.scholarlyProfiles[u.id];
      const own = projectsByPi.get(u.id) ?? [];
      const labName = own.map((r) => r.lab).find((l) => notBlank(l)) ?? null;

      const kws =
        match.matchedKeywords.length > 0
          ? match.matchedKeywords
          : sharedConceptLabels(interest.queryVec, vecByKey.get(match.docKey)!, 2);
      const kwText =
        kws.length > 0
          ? kws.slice(0, 3).join(", ")
          : fp?.expertise || "shared research domains";

      const reason = affiliated
        ? `Affiliated faculty at ${university.name}${labName ? ` (${labName})` : ""} · aligns on ${kwText}`
        : `Top domain-matching faculty collaborator (cross-institution match) · aligns on ${kwText}`;

      return {
        userId: u.id,
        fullName: u.fullName,
        department: fp?.department ?? sp?.department ?? null,
        expertise: fp?.expertise ?? null,
        researchInterests: fp?.researchInterests ?? null,
        labName,
        activeProjectCount: own.length,
        matchScore: score,
        matchedKeywords: kws.slice(0, 4),
        reason,
      };
    });
  };

  const professors: RecommendedProfessorDto[] = [
    ...scoreFacultyPool(affiliatedFaculty, true, 6),
  ];
  if (professors.length < 4 && domainFaculty.length > 0) {
    professors.push(...scoreFacultyPool(domainFaculty, false, 4 - professors.length));
  }

  return {
    universityId: university.id,
    universityName: university.name,
    personalized: interest.personalized,
    engine: DISCOVERY_HYBRID_ENGINE_LABEL,
    profileSummary: interest.profileSummary,
    subjects,
    research,
    professors,
  };
}

// ─── 5. Unified 8-Entity Vector Catalog Builder (Status, k-NN, K-Means++) ────

interface VectorCatalogEntry {
  docKey: string;
  entityType: (typeof CANONICAL_VECTOR_ENTITY_TYPES)[number];
  entityId: number;
  title: string;
  subtitle: string;
  route: string;
  keywords: string[];
  vector: Float32Array;
  activeForClustering: boolean;
}

let lastIndexedAtIso = new Date().toISOString();

function normalizeVectorEntityType(raw: string): string {
  const upper = (raw ?? "").trim().toUpperCase();
  switch (upper) {
    case "PERSON":
    case "PROFESSOR":
      return "FACULTY";
    case "LAB":
    case "RESEARCH_PROJECT":
      return "RESEARCH";
    case "FUNDING_CAMPAIGN":
    case "GRANT":
      return "FUNDING";
    case "LIBRARY_RESOURCE":
    case "PAPER":
      return "RESOURCE";
    case "ACADEMIC_VENUE":
    case "JOURNAL":
      return "VENUE";
    default:
      return upper;
  }
}

function collectVectorCatalog(db: StaticDatabase): VectorCatalogEntry[] {
  const fingerprint = computeDbCatalogFingerprint(db);
  if (cachedVectorCatalog && cachedVectorCatalog.fingerprint === fingerprint) {
    return cachedVectorCatalog.entries;
  }

  const entries: VectorCatalogEntry[] = [];

  const programs = db.programs.filter((p) => !p.archived);
  const programsByUniId = new Map<number, ProgramDto[]>();
  for (const p of programs) {
    const uid = p.university?.id;
    if (uid != null) {
      const list = programsByUniId.get(uid) ?? [];
      list.push(p);
      programsByUniId.set(uid, list);
    }
  }

  // 1. UNIVERSITY
  for (const u of db.universities) {
    if (u.archived) continue;
    const uniProgs = programsByUniId.get(u.id) ?? [];
    const kws = [...toStringList(u.tags), ...toStringList(u.departments)];
    for (const p of uniProgs) {
      if (notBlank(p.department)) kws.push(p.department.trim());
    }
    const location = joinNonBlank(", ", u.city, u.country);
    const subtitle = joinNonBlank(
      " · ",
      location,
      u.ranking != null ? `World Rank #${u.ranking}` : null
    );
    const text = joinNonBlank(
      " ",
      u.name,
      location,
      toStringList(u.tags).join(" "),
      toStringList(u.departments).join(" "),
      u.description
    );
    entries.push({
      docKey: `UNIVERSITY:${u.id}`,
      entityType: "UNIVERSITY",
      entityId: u.id,
      title: u.name,
      subtitle: subtitle || "Research University",
      route: `#/universities/${u.id}`,
      keywords: dedupeLimit(kws, 12),
      vector: getCachedEntityVector("UNIVERSITY", u.id, u.name, text),
      activeForClustering: false,
    });
  }

  // 2. PROGRAM
  for (const p of programs) {
    const uniName = p.university?.name ?? null;
    const country = p.university?.country ?? null;
    const kws: string[] = [];
    if (notBlank(p.department)) kws.push(p.department.trim());
    if (notBlank(p.type)) kws.push(p.type.trim());
    if (notBlank(country)) kws.push(country.trim());
    const subtitle = joinNonBlank(" · ", p.type, uniName, p.department);
    const text = joinNonBlank(
      " ",
      p.name,
      p.type,
      p.department,
      uniName,
      country,
      p.description,
      p.tuition
    );
    entries.push({
      docKey: `PROGRAM:${p.id}`,
      entityType: "PROGRAM",
      entityId: p.id,
      title: p.name,
      subtitle: subtitle || "Graduate Programme",
      route: `#/programs/${p.id}`,
      keywords: dedupeLimit(kws, 10),
      vector: getCachedEntityVector("PROGRAM", p.id, p.name, text),
      activeForClustering: true,
    });
  }

  // 3. RESEARCH
  const projects = db.researchProjects.filter((r) => r.status !== "ARCHIVED");
  const projectsByPi = new Map<number, ResearchProjectDto[]>();
  for (const rp of projects) {
    if (rp.createdBy?.id != null) {
      const list = projectsByPi.get(rp.createdBy.id) ?? [];
      list.push(rp);
      projectsByPi.set(rp.createdBy.id, list);
    }
    const kws: string[] = [];
    if (notBlank(rp.field)) kws.push(rp.field.trim());
    kws.push(...toStringList(rp.tags));
    kws.push(...toStringList(rp.requiredSkills));
    const subtitle = joinNonBlank(" · ", rp.field, rp.lab, rp.institution);
    const text = joinNonBlank(
      " ",
      rp.title,
      rp.field,
      rp.lab,
      rp.institution,
      rp.tags,
      rp.requiredSkills,
      rp.description
    );
    entries.push({
      docKey: `RESEARCH:${rp.id}`,
      entityType: "RESEARCH",
      entityId: rp.id,
      title: rp.title,
      subtitle: subtitle || "Research Project",
      route: `#/research/${rp.id}`,
      keywords: dedupeLimit(kws, 12),
      vector: getCachedEntityVector("RESEARCH", rp.id, rp.title, text),
      activeForClustering: rp.status === "OPEN",
    });
  }

  // 4. FACULTY
  for (const u of db.users) {
    if (!isActiveFacultyUser(db, u)) continue;
    const fp = db.facultyProfiles[u.id];
    const sp = db.scholarlyProfiles[u.id];
    const own = projectsByPi.get(u.id) ?? [];
    const dept = fp?.department ?? sp?.department ?? null;
    const inst =
      sp?.institution ??
      own.map((r) => r.institution).find((i) => notBlank(i)) ??
      u.representedUniversityName ??
      null;
    const lab = own.map((r) => r.lab).find((l) => notBlank(l)) ?? null;

    const kws: string[] = [
      ...toStringList(fp?.expertise),
      ...toStringList(fp?.researchInterests),
    ];
    for (const rp of own) {
      if (notBlank(rp.field)) kws.push(rp.field.trim());
      kws.push(...toStringList(rp.tags));
    }

    const text = joinNonBlank(
      " ",
      u.fullName,
      dept,
      inst,
      lab,
      fp?.expertise,
      fp?.researchInterests,
      fp?.bio,
      fp?.publications,
      sp?.bio,
      ...own.flatMap((r) => [r.title, r.description])
    );
    const subtitle = joinNonBlank(
      " · ",
      notBlank(dept) ? dept : "Faculty Researcher",
      inst,
      lab
    );
    entries.push({
      docKey: `FACULTY:${u.id}`,
      entityType: "FACULTY",
      entityId: u.id,
      title: u.fullName,
      subtitle: subtitle || "Faculty Principal Investigator",
      route: `#/faculty/${u.id}`,
      keywords: dedupeLimit(kws, 12),
      vector: getCachedEntityVector("FACULTY", u.id, u.fullName, text),
      activeForClustering: false,
    });
  }

  // 5. SCHOLARSHIP
  for (const sc of db.scholarships) {
    if (sc.archived) continue;
    const kws: string[] = [];
    if (notBlank(sc.level)) kws.push(sc.level.trim());
    if (notBlank(sc.region)) kws.push(sc.region.trim());
    if (notBlank(sc.funder)) kws.push(sc.funder.trim());
    const subtitle = joinNonBlank(" · ", sc.funder, sc.level, sc.region);
    const text = joinNonBlank(
      " ",
      sc.title,
      sc.funder,
      sc.level,
      sc.region,
      sc.description,
      sc.eligibility,
      "scholarship fellowship stipend funding"
    );
    entries.push({
      docKey: `SCHOLARSHIP:${sc.id}`,
      entityType: "SCHOLARSHIP",
      entityId: sc.id,
      title: sc.title,
      subtitle: subtitle || "Academic Scholarship",
      route: `#/scholarships/${sc.id}`,
      keywords: dedupeLimit(kws, 10),
      vector: getCachedEntityVector("SCHOLARSHIP", sc.id, sc.title, text),
      activeForClustering: false,
    });
  }

  // 6. FUNDING
  for (const fc of db.fundingCampaigns) {
    if (fc.status === "PAUSED") continue;
    const disclosure = computeDisclosureBreakdown(fc, false, false);
    const kws: string[] = [];
    if (notBlank(fc.field)) kws.push(fc.field.trim());
    if (notBlank(fc.institution)) kws.push(fc.institution.trim());
    if (notBlank(fc.lab)) kws.push(fc.lab.trim());
    const subtitle = joinNonBlank(
      " · ",
      fc.institution,
      fc.field,
      `${disclosure.score}% disclosure`
    );
    const text = joinNonBlank(
      " ",
      fc.title,
      fc.tagline,
      fc.field,
      fc.institution,
      fc.lab,
      fc.publicSummary
    );
    entries.push({
      docKey: `FUNDING:${fc.id}`,
      entityType: "FUNDING",
      entityId: fc.id,
      title: fc.title,
      subtitle: subtitle || "Research Grant Campaign",
      route: `#/funding/${fc.id}`,
      keywords: dedupeLimit(kws, 10),
      vector: getCachedEntityVector("FUNDING", fc.id, fc.title, text),
      activeForClustering: fc.status === "ACTIVE" || fc.status === "FUNDED",
    });
  }

  // 7. RESOURCE
  for (const res of db.resources as StoredResource[]) {
    if (res.publicAccess === false) continue;
    const kws: string[] = [];
    if (notBlank(res.field)) kws.push(res.field.trim());
    if (notBlank(res.resourceType)) kws.push(res.resourceType.trim());
    if (notBlank(res.author)) kws.push(res.author.trim());
    const subtitle = joinNonBlank(
      " · ",
      res.field,
      res.author,
      res.year != null ? String(res.year) : null
    );
    const text = joinNonBlank(
      " ",
      res.title,
      res.field,
      res.author,
      res.resourceType,
      res.description
    );
    entries.push({
      docKey: `RESOURCE:${res.id}`,
      entityType: "RESOURCE",
      entityId: res.id,
      title: res.title,
      subtitle: subtitle || "Archive Resource",
      route: `#/resources/${res.id}`,
      keywords: dedupeLimit(kws, 10),
      vector: getCachedEntityVector("RESOURCE", res.id, res.title, text),
      activeForClustering: false,
    });
  }

  // 8. VENUE
  for (const v of db.academicVenues) {
    const kws: string[] = [];
    if (notBlank(v.field)) kws.push(v.field.trim());
    kws.push(...toStringList(v.keywords));
    kws.push(...toStringList(v.subfields));
    const subtitle = joinNonBlank(" · ", v.shortName, v.field, v.quartileOrTier, v.publisher);
    const text = joinNonBlank(
      " ",
      v.name,
      v.shortName,
      v.field,
      v.subfields,
      toStringList(v.keywords).join(" "),
      v.aimsAndScope,
      v.publisher
    );
    entries.push({
      docKey: `VENUE:${v.id}`,
      entityType: "VENUE",
      entityId: v.id,
      title: v.name,
      subtitle: subtitle || "Academic Venue",
      route: `#/publishing?venue=${v.id}`,
      keywords: dedupeLimit(kws, 10),
      vector: getCachedEntityVector("VENUE", v.id, v.name, text),
      activeForClustering: false,
    });
  }

  lastIndexedAtIso = new Date().toISOString();
  cachedVectorCatalog = { fingerprint, entries };
  return entries;
}

// ─── 6. Handler #3: Vector Store Status ───────────────────────────────────────

export function handleVectorStatus(db: StaticDatabase): VectorStatusDto {
  const countsByEntity: Record<string, number> = {
    UNIVERSITY: db.universities.filter((u) => !u.archived).length,
    PROGRAM: db.programs.filter((p) => !p.archived).length,
    FACULTY: db.users.filter((u) => isActiveFacultyUser(db, u)).length,
    RESEARCH: db.researchProjects.filter((r) => r.status !== "ARCHIVED").length,
    SCHOLARSHIP: db.scholarships.filter((s) => !s.archived).length,
    FUNDING: db.fundingCampaigns.filter((c) => c.status !== "PAUSED").length,
    RESOURCE: db.resources.filter((r) => r.publicAccess !== false).length,
    VENUE: db.academicVenues.length,
  };

  let totalVectors = 0;
  for (const t of CANONICAL_VECTOR_ENTITY_TYPES) {
    totalVectors += countsByEntity[t] ?? 0;
  }

  return {
    totalVectors,
    dimension: DIMENSION,
    provider: VECTOR_PROVIDER_LABEL,
    hybridEngine: VECTOR_STATUS_HYBRID_LABEL,
    countsByEntity,
    lastIndexedAt: lastIndexedAtIso,
  };
}

// ─── 7. Handler #4: Cosine k-NN Similar Entities ──────────────────────────────

function buildSharedConcepts(
  anchorVec: Float32Array,
  anchorKeywords: string[],
  candidate: VectorCatalogEntry
): string[] {
  const shared: string[] = [];
  const seen = new Set<string>();
  const push = (val: string) => {
    const trimmed = val.trim();
    const k = trimmed.toLowerCase();
    if (trimmed && !seen.has(k) && shared.length < 4) {
      seen.add(k);
      shared.push(trimmed);
    }
  };

  if (anchorKeywords.length > 0 && candidate.keywords.length > 0) {
    const candNorm = new Set(candidate.keywords.map((k) => normalizeText(k)).filter(Boolean));
    for (const kw of anchorKeywords) {
      const n = normalizeText(kw);
      if (n && candNorm.has(n)) {
        push(kw);
        if (shared.length >= 3) break;
      }
    }
  }

  for (const label of sharedConceptLabels(anchorVec, candidate.vector, 3)) {
    push(label);
  }

  if (shared.length === 0) {
    for (const kw of candidate.keywords) {
      push(kw);
      if (shared.length >= 3) break;
    }
  }

  return shared;
}

export function handleSimilarEntities(
  db: StaticDatabase,
  entityType: string,
  entityId: number,
  limit = 4
): SimilarEntityItemDto[] {
  const safeLimit = clamp(Math.floor(limit || 4), 1, 24);
  const normType = normalizeVectorEntityType(entityType);
  if (!normType) return [];

  const catalog = collectVectorCatalog(db);
  const anchor = catalog.find(
    (e) => e.entityType === normType && e.entityId === entityId
  );
  if (!anchor) return [];

  const scoreNeighbors = (sameTypeOnly: boolean, maxTake: number): SimilarEntityItemDto[] => {
    const raw: Array<{ candidate: VectorCatalogEntry; rawCos: number; roundedCos: number }> = [];
    for (let i = 0; i < catalog.length; i++) {
      const cand = catalog[i];
      if (cand.entityType === normType && cand.entityId === entityId) continue;
      if (sameTypeOnly && cand.entityType !== normType) continue;
      if (!sameTypeOnly && cand.entityType === normType) continue;

      const cos = unitDotProductCosine(anchor.vector, cand.vector);
      if (cos <= 0) continue;
      raw.push({ candidate: cand, rawCos: cos, roundedCos: round4(cos) });
    }

    raw.sort(
      (a, b) =>
        b.roundedCos - a.roundedCos || a.candidate.entityId - b.candidate.entityId
    );

    return raw.slice(0, maxTake).map((rn) => ({
      entityType: rn.candidate.entityType,
      entityId: rn.candidate.entityId,
      title: rn.candidate.title,
      subtitle: rn.candidate.subtitle,
      cosineSimilarity: rn.roundedCos,
      matchPercent: calibrateSimilarityPercent(rn.rawCos, 40),
      sharedConcepts: buildSharedConcepts(anchor.vector, anchor.keywords, rn.candidate),
      route: rn.candidate.route,
    }));
  };

  const sameType = scoreNeighbors(true, safeLimit);
  if (sameType.length >= safeLimit) return sameType;

  const combined = [...sameType];
  const seenKeys = new Set(combined.map((d) => `${d.entityType}:${d.entityId}`));
  for (const cross of scoreNeighbors(false, safeLimit)) {
    const k = `${cross.entityType}:${cross.entityId}`;
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      combined.push(cross);
      if (combined.length >= safeLimit) break;
    }
  }
  return combined;
}

// ─── 8. Handler #5: Deterministic Spherical K-Means++ Research Clusters ───────

const MAX_LLOYD_ITERATIONS = 28;
const clusterSnapshotCache = new Map<string, ResearchClusterDto[]>();

function initializeKMeansPlusPlus(
  pool: VectorCatalogEntry[],
  k: number,
  rng: () => number
): Float32Array[] {
  const n = pool.length;
  const centroids: Float32Array[] = new Array(k);
  const chosen = new Uint8Array(n);

  const firstIdx = Math.floor(rng() * n);
  centroids[0] = new Float32Array(pool[firstIdx].vector);
  chosen[firstIdx] = 1;

  const minDistSq = new Float64Array(n).fill(Number.MAX_VALUE);

  for (let c = 1; c < k; c++) {
    let totalWeight = 0;
    const prevCentroid = centroids[c - 1];
    for (let i = 0; i < n; i++) {
      if (chosen[i]) {
        minDistSq[i] = 0;
        continue;
      }
      const cos = unitDotProductCosine(pool[i].vector, prevCentroid);
      const cosineDist = Math.max(0, 1.0 - cos);
      const d2 = cosineDist * cosineDist;
      if (d2 < minDistSq[i]) minDistSq[i] = d2;
      totalWeight += minDistSq[i];
    }

    let nextIdx = -1;
    if (totalWeight > 1e-12) {
      const threshold = rng() * totalWeight;
      let cumulative = 0;
      for (let i = 0; i < n; i++) {
        if (chosen[i]) continue;
        cumulative += minDistSq[i];
        if (cumulative >= threshold) {
          nextIdx = i;
          break;
        }
      }
    }
    if (nextIdx < 0) {
      for (let i = 0; i < n; i++) {
        if (!chosen[i]) {
          nextIdx = i;
          break;
        }
      }
    }
    if (nextIdx < 0) nextIdx = c % n;
    chosen[nextIdx] = 1;
    centroids[c] = new Float32Array(pool[nextIdx].vector);
  }

  return centroids;
}

function extractClusterCandidateTerms(entry: VectorCatalogEntry): string[] {
  const terms: string[] = [];
  for (const kw of entry.keywords) {
    const clean = kw.trim();
    if (
      clean.length >= 3 &&
      clean.length <= 36 &&
      !GENERIC_CLUSTER_STOPWORDS.has(clean.toLowerCase())
    ) {
      terms.push(clean);
    }
  }
  const normTitle = normalizeText(entry.title);
  if (normTitle) {
    for (const tok of normTitle.split(" ")) {
      if (tok.length >= 4 && !GENERIC_CLUSTER_STOPWORDS.has(tok) && !EMBED_STOP_WORDS.has(tok)) {
        terms.push(capitalizeAcronymAware(tok));
      }
    }
  }
  return terms;
}

function rankSalientClusterKeywords(
  memberTermLists: string[][],
  centroid: Float32Array,
  globalDf: Map<string, number>,
  totalDocs: number,
  limit: number
): string[] {
  const tf = new Map<string, number>();
  const displayByNorm = new Map<string, string>();
  for (const list of memberTermLists) {
    for (const term of list) {
      const norm = term.toLowerCase();
      tf.set(norm, (tf.get(norm) ?? 0) + 1);
      if (!displayByNorm.has(norm)) displayByNorm.set(norm, term);
    }
  }

  const scored: Array<{ norm: string; display: string; weight: number }> = [];
  tf.forEach((count, norm) => {
    const df = globalDf.get(norm) ?? 1;
    const idf = Math.log(1.0 + totalDocs / df);
    scored.push({
      norm,
      display: displayByNorm.get(norm) ?? norm,
      weight: count * idf,
    });
  });
  scored.sort((a, b) => b.weight - a.weight || a.norm.localeCompare(b.norm));

  const selected: string[] = [];
  const seenStems = new Set<string>();
  for (const item of scored) {
    const st = lightStem(item.norm);
    if (!seenStems.has(st)) {
      seenStems.add(st);
      selected.push(item.display);
      if (selected.length >= limit) break;
    }
  }

  if (selected.length < 2) {
    for (const concept of topConceptLabels(centroid, 3)) {
      if (!selected.includes(concept)) selected.push(concept);
      if (selected.length >= limit) break;
    }
  }
  return selected;
}

function buildClusterLabel(
  centroid: Float32Array,
  topKeywords: string[],
  usedLabels: Set<string>,
  clusterNumber: number
): string {
  // Prefer scientific domain concept manifolds (dims 0..26) over administrative/degree dims (27..31)
  for (const concept of topConceptLabels(centroid, 4, true)) {
    if (!usedLabels.has(concept.toLowerCase())) return concept;
  }
  for (const concept of topConceptLabels(centroid, 4, false)) {
    if (!usedLabels.has(concept.toLowerCase())) return concept;
  }
  if (topKeywords.length >= 2) {
    const combined = `${topKeywords[0]} & ${topKeywords[1]}`;
    if (!usedLabels.has(combined.toLowerCase())) return combined;
  }
  if (topKeywords.length >= 1) {
    const single = `${topKeywords[0]} Research Cluster`;
    if (!usedLabels.has(single.toLowerCase())) return single;
  }
  return `Interdisciplinary Research Theme ${clusterNumber}`;
}

function projectDomainClusterVector(v: Float32Array): Float32Array {
  const out = new Float32Array(v);
  // Down-weight degree-level & funding-track meta-concepts (dims 27..29) so clusters separate by research domain
  out[27] *= 0.22;
  out[28] *= 0.22;
  out[29] *= 0.22;
  return l2NormalizeInPlace(out);
}

export function handleResearchClusters(
  db: StaticDatabase,
  k = 4
): ResearchClusterDto[] {
  const safeRequestedK = clamp(Math.floor(k || 4), 1, 8);
  const dbFp = computeDbCatalogFingerprint(db);
  const quickKey = `${safeRequestedK}:${dbFp}`;
  const quickHit = clusterSnapshotCache.get(quickKey);
  if (quickHit) return quickHit;

  const catalog = collectVectorCatalog(db);
  const pool = catalog
    .filter(
      (e) =>
        (e.entityType === "RESEARCH" ||
          e.entityType === "FUNDING" ||
          e.entityType === "PROGRAM") &&
        e.activeForClustering
    )
    .sort((a, b) => a.docKey.localeCompare(b.docKey));

  if (pool.length === 0) return [];

  const safeK = Math.min(safeRequestedK, pool.length);
  const clusterPool: VectorCatalogEntry[] = pool.map((e) => ({
    ...e,
    vector: projectDomainClusterVector(e.vector),
  }));

  const n = clusterPool.length;
  const rng = createSeededRng(42 + safeK * 131);
  const centroids = initializeKMeansPlusPlus(clusterPool, safeK, rng);
  const assignments = new Int32Array(n).fill(-1);

  for (let iter = 0; iter < MAX_LLOYD_ITERATIONS; iter++) {
    let changed = false;
    const clusterCounts = new Int32Array(safeK);

    for (let i = 0; i < n; i++) {
      const x = clusterPool[i].vector;
      let bestCluster = 0;
      let bestSim = -2.0;
      for (let c = 0; c < safeK; c++) {
        const sim = unitDotProductCosine(x, centroids[c]);
        if (sim > bestSim) {
          bestSim = sim;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
      clusterCounts[bestCluster]++;
    }

    // Reassign farthest point if any cluster became empty
    for (let c = 0; c < safeK; c++) {
      if (clusterCounts[c] === 0 && n >= safeK) {
        let worstIdx = 0;
        let lowestSim = Number.MAX_VALUE;
        for (let i = 0; i < n; i++) {
          const curC = Math.max(0, assignments[i]);
          const sim = unitDotProductCosine(clusterPool[i].vector, centroids[curC]);
          if (sim < lowestSim) {
            lowestSim = sim;
            worstIdx = i;
          }
        }
        const oldC = assignments[worstIdx];
        if (oldC >= 0) clusterCounts[oldC]--;
        assignments[worstIdx] = c;
        clusterCounts[c]++;
        centroids[c] = new Float32Array(clusterPool[worstIdx].vector);
        changed = true;
      }
    }

    if (!changed && iter > 0) break;

    const nextCentroids = Array.from({ length: safeK }, () => new Float32Array(DIMENSION));
    for (let i = 0; i < n; i++) {
      const dst = nextCentroids[assignments[i]];
      const x = clusterPool[i].vector;
      for (let d = 0; d < DIMENSION; d++) {
        dst[d] += x[d];
      }
    }
    for (let c = 0; c < safeK; c++) {
      if (clusterCounts[c] > 0) {
        centroids[c] = l2NormalizeInPlace(nextCentroids[c]);
      }
    }
  }

  // Global document frequency of candidate terms for per-cluster TF-IDF contrast
  const termsByIndex: string[][] = new Array(n);
  const globalKwDf = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const terms = extractClusterCandidateTerms(clusterPool[i]);
    termsByIndex[i] = terms;
    const seen = new Set<string>();
    for (const term of terms) {
      const norm = term.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        globalKwDf.set(norm, (globalKwDf.get(norm) ?? 0) + 1);
      }
    }
  }

  interface RawCluster {
    centroid: Float32Array;
    members: Array<{ entry: VectorCatalogEntry; terms: string[]; centroidSim: number }>;
  }
  const rawClusters: RawCluster[] = [];
  for (let c = 0; c < safeK; c++) {
    const centroid = centroids[c];
    const members: RawCluster["members"] = [];
    for (let i = 0; i < n; i++) {
      if (assignments[i] === c) {
        const entry = clusterPool[i];
        members.push({
          entry,
          terms: termsByIndex[i],
          centroidSim: unitDotProductCosine(entry.vector, centroid),
        });
      }
    }
    if (members.length > 0) {
      members.sort(
        (a, b) =>
          b.centroidSim - a.centroidSim || a.entry.docKey.localeCompare(b.entry.docKey)
      );
      rawClusters.push({ centroid, members });
    }
  }

  rawClusters.sort(
    (a, b) =>
      b.members.length - a.members.length ||
      a.members[0].entry.docKey.localeCompare(b.members[0].entry.docKey)
  );

  const usedLabels = new Set<string>();
  const result: ResearchClusterDto[] = rawClusters.map((rc, idx) => {
    const topKeywords = rankSalientClusterKeywords(
      rc.members.map((m) => m.terms),
      rc.centroid,
      globalKwDf,
      n,
      5
    );
    const label = buildClusterLabel(rc.centroid, topKeywords, usedLabels, idx + 1);
    usedLabels.add(label.toLowerCase());

    const sampleQuery =
      topKeywords.length >= 2
        ? `${topKeywords[0]} ${topKeywords[1]}`
        : topKeywords[0] ?? label;

    const exemplars: ClusterExemplarDto[] = rc.members.slice(0, 4).map(({ entry }) => ({
      entityType: entry.entityType,
      entityId: entry.entityId,
      title: entry.title,
      subtitle: entry.subtitle,
      route: entry.route,
    }));

    return {
      clusterId: idx,
      label,
      topKeywords,
      memberCount: rc.members.length,
      sampleQuery,
      exemplars,
    };
  });

  if (clusterSnapshotCache.size >= 16) clusterSnapshotCache.clear();
  clusterSnapshotCache.set(quickKey, result);
  return result;
}

// ─── 9. Handler #6: Calibrated L2 Logistic Regression Admission Readiness ─────

function sigmoid(z: number): number {
  if (z >= 20) return 1.0;
  if (z <= -20) return 0.0;
  return 1.0 / (1.0 + Math.exp(-z));
}

const LOGISTIC_MODEL = (function fitCalibratedL2LogisticModel(): {
  weights: number[];
  bias: number;
} {
  // Stratified 16-applicant admissions calibration cohort:
  // [xCgpa, xIelts, xPubs, xProjects, xCosine, xFit]
  const X: readonly (readonly number[])[] = [
    [1.45, 1.2, 1.25, 0.95, 1.4, 0.45],
    [1.15, 0.9, 0.55, 0.75, 1.1, 0.3],
    [0.85, 0.8, 0.15, 0.55, 0.85, 0.2],
    [0.5, 0.6, 0.85, 0.65, 0.95, 0.15],
    [0.65, 0.45, -0.1, 0.45, 0.65, 0.1],
    [0.25, 0.55, 0.55, 0.35, 0.75, 0.05],
    [0.3, 0.2, -0.55, 0.25, 0.45, 0.05],
    [-0.15, 0.35, 0.95, 0.75, 1.05, 0.1],
    [-0.1, -0.15, -0.55, -0.15, -0.2, -0.1],
    [-0.45, 0.1, -0.55, -0.15, -0.35, -0.2],
    [-0.85, -0.6, -0.55, -0.45, -0.5, -0.3],
    [-1.2, -0.9, -0.55, -0.85, -0.8, -0.45],
    [0.4, -1.1, -0.55, -0.2, -0.4, -0.25],
    [-0.65, 0.4, -0.15, -0.3, -0.55, -0.35],
    [0.05, -0.3, -0.55, -0.35, -0.45, -0.3],
    [-0.35, -0.4, 0.1, -0.2, -0.3, -0.25],
  ];
  const y = [1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0];

  const m = X.length;
  const d = X[0].length;
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const lr = 0.25;
  const lambda = 0.12;

  for (let epoch = 0; epoch < 650; epoch++) {
    const gradW = new Array<number>(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < m; i++) {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * X[i][j];
      const err = sigmoid(z) - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * X[i][j];
    }
    b -= lr * (gradB / m);
    for (let j = 0; j < d; j++) {
      w[j] -= lr * (gradW[j] / m + lambda * w[j]);
    }
  }
  return { weights: w, bias: b };
})();

function parseCgpa4(raw: string | null | undefined, fallback: number): number {
  if (!notBlank(raw)) return fallback;
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match) return fallback;
  const val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0) return fallback;
  if (val <= 4.0) return clamp(val, 2.0, 4.0);
  if (val <= 5.0) return clamp((val / 5.0) * 4.0, 2.0, 4.0);
  if (val <= 10.0) return clamp((val / 10.0) * 4.0, 2.0, 4.0);
  if (val <= 100.0) return clamp((val / 100.0) * 4.0, 2.0, 4.0);
  return fallback;
}

function parseIelts9(raw: string | null | undefined, fallback: number): number {
  if (!notBlank(raw)) return fallback;
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match) return fallback;
  const val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0) return fallback;
  if (val <= 9.0) return clamp(val, 4.5, 9.0);
  if (val <= 120.0) return clamp(4.5 + (val / 120.0) * 4.5, 4.5, 9.0);
  return fallback;
}

function countStructuredEntries(raw: string | null | undefined): number {
  if (!notBlank(raw)) return 0;
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "none" || lower === "n/a" || lower === "nil" || lower === "-") {
    return 0;
  }
  const segments = trimmed.split(/[\r\n;|]+/);
  let count = 0;
  for (const seg of segments) {
    if (seg.trim().length >= 8) count++;
  }
  if (count === 0 && trimmed.length >= 12) count = 1;
  return Math.min(12, count);
}

function evaluateDegreeFit(
  educationHistory: string | null | undefined,
  targetLevel: string,
  pubs: number
): number {
  const edu = (educationHistory ?? "").toLowerCase();
  const lvl = targetLevel.toLowerCase();
  const wantsPhd =
    lvl.includes("phd") || lvl.includes("doctoral") || lvl.includes("dphil");
  const hasMasters =
    edu.includes("msc") ||
    edu.includes("master") ||
    edu.includes("m.sc") ||
    edu.includes("mphil");
  const hasBachelors =
    edu.includes("bsc") ||
    edu.includes("bachelor") ||
    edu.includes("b.sc") ||
    edu.includes("undergrad");

  if (wantsPhd) {
    if (hasMasters && pubs >= 1) return 0.9;
    if (hasMasters || pubs >= 2) return 0.75;
    if (hasBachelors) return 0.52;
    return 0.48;
  }
  if (hasBachelors || hasMasters) return 0.82;
  return 0.6;
}

function readinessBand(pct: number): string {
  if (pct >= 78) return "Strong Fit";
  if (pct >= 60) return "Competitive";
  if (pct >= 42) return "Developing Fit";
  return "Stretch Target";
}

interface ReadinessTarget {
  targetType: "PROGRAM" | "SCHOLARSHIP";
  targetId: number;
  title: string;
  degreeLevel: string;
  selectivityPenalty: number;
  vector: Float32Array;
}

interface ScholarReadinessFeatures {
  cgpa4: number;
  ielts9: number;
  publicationsCount: number;
  projectsCount: number;
  vectorCosine: number;
  degreeFit: number;
  sparseProfile: boolean;
}

function scoreReadinessFeatures(
  f: ScholarReadinessFeatures,
  target: ReadinessTarget
): { probabilityPercent: number; attributions: FeatureAttributionDto[] } {
  const x = [
    (f.cgpa4 - 3.45) / 0.32,
    (f.ielts9 - 6.85) / 0.75,
    Math.log1p(f.publicationsCount) - 0.55,
    Math.log1p(f.projectsCount) - 0.85,
    (f.vectorCosine - 0.36) / 0.22,
    f.degreeFit - 0.55 - target.selectivityPenalty,
  ];

  let z = LOGISTIC_MODEL.bias;
  for (let j = 0; j < LOGISTIC_MODEL.weights.length; j++) {
    z += LOGISTIC_MODEL.weights[j] * x[j];
  }
  const pct = clamp(Math.round(sigmoid(z) * 100), 5, 97);

  const slopeScale = 22.0;
  const labels = [
    "Academic CGPA",
    "English Proficiency (IELTS)",
    "Peer-Reviewed Publications",
    "Research & Project Portfolio",
    "256d Vector Topic Alignment",
    "Degree-Level & Selectivity Fit",
  ];
  const summaries = [
    `${f.cgpa4.toFixed(2)} / 4.00`,
    `Band ${f.ielts9.toFixed(1)} / 9.0`,
    `${f.publicationsCount} ${f.publicationsCount === 1 ? "publication" : "publications"}`,
    `${f.projectsCount} ${f.projectsCount === 1 ? "research project" : "research projects"}`,
    `Cosine ${f.vectorCosine.toFixed(2)}`,
    f.degreeFit >= 0.65
      ? `Aligned with ${target.degreeLevel}`
      : "Competitive selectivity tier",
  ];

  const attributions: FeatureAttributionDto[] = labels.map((feature, j) => {
    const pts = round1(LOGISTIC_MODEL.weights[j] * x[j] * slopeScale);
    return {
      feature,
      valueSummary: summaries[j],
      contributionPoints: pts,
      positive: pts >= 0,
    };
  });

  attributions.sort(
    (a, b) => Math.abs(b.contributionPoints) - Math.abs(a.contributionPoints)
  );
  return { probabilityPercent: pct, attributions };
}

export function handleAdmissionReadiness(
  db: StaticDatabase,
  payload: AdmissionReadinessRequest,
  currentUserId: number | null,
  isPro: boolean
): AdmissionReadinessDto {
  const normType = (payload.targetType ?? "").toUpperCase();
  let target: ReadinessTarget;

  if (normType === "PROGRAM") {
    const p: ProgramDto | undefined = db.programs.find((pr) => pr.id === payload.targetId);
    if (!p) {
      throw new Error("Programme not found");
    }
    const uni =
      p.university?.id != null
        ? db.universities.find((u) => u.id === p.university!.id)
        : undefined;
    let selectivity = 0.05;
    if (uni?.ranking != null) {
      if (uni.ranking <= 20) selectivity = 0.28;
      else if (uni.ranking <= 60) selectivity = 0.16;
      else if (uni.ranking <= 150) selectivity = 0.08;
    }
    const level = notBlank(p.type) ? p.type.trim() : "Postgraduate";
    const lvlLower = level.toLowerCase();
    if (lvlLower.includes("phd") || lvlLower.includes("dphil") || lvlLower.includes("doctoral")) {
      selectivity += 0.1;
    }
    const text = joinNonBlank(
      " ",
      p.name,
      p.type,
      p.department,
      p.university?.name,
      p.university?.country,
      p.description,
      p.tuition
    );
    target = {
      targetType: "PROGRAM",
      targetId: p.id,
      title: p.name,
      degreeLevel: level,
      selectivityPenalty: selectivity,
      vector: getCachedEntityVector("PROGRAM", p.id, p.name, text),
    };
  } else if (normType === "SCHOLARSHIP") {
    const s: ScholarshipDto | undefined = db.scholarships.find(
      (sc) => sc.id === payload.targetId
    );
    if (!s) {
      throw new Error("Scholarship not found");
    }
    const titleLower = s.title.toLowerCase();
    let selectivity = 0.18;
    if (
      titleLower.includes("rhodes") ||
      titleLower.includes("gates") ||
      titleLower.includes("fulbright") ||
      titleLower.includes("chevening") ||
      titleLower.includes("daad") ||
      titleLower.includes("erasmus") ||
      titleLower.includes("esop") ||
      titleLower.includes("mext")
    ) {
      selectivity = 0.3;
    }
    const level = notBlank(s.level) ? s.level.trim() : "Graduate Fellowship";
    const text = joinNonBlank(
      " ",
      s.title,
      s.funder,
      s.level,
      s.region,
      s.description,
      s.eligibility,
      "scholarship fellowship stipend funding"
    );
    target = {
      targetType: "SCHOLARSHIP",
      targetId: s.id,
      title: s.title,
      degreeLevel: level,
      selectivityPenalty: selectivity,
      vector: getCachedEntityVector("SCHOLARSHIP", s.id, s.title, text),
    };
  } else {
    throw new Error("targetType must be PROGRAM or SCHOLARSHIP");
  }

  // Extract scholar features (defaults: CGPA 3.65, IELTS 7.0 if missing)
  const lp = currentUserId != null ? db.learnerProfiles[currentUserId] : undefined;
  const fp = currentUserId != null ? db.facultyProfiles[currentUserId] : undefined;
  const sp = currentUserId != null ? db.scholarlyProfiles[currentUserId] : undefined;

  let baselineFeatures: ScholarReadinessFeatures;
  if (!lp && !fp && !sp) {
    baselineFeatures = {
      cgpa4: 3.65,
      ielts9: 7.0,
      publicationsCount: 0,
      projectsCount: 1,
      vectorCosine: 0.36,
      degreeFit: 0.58,
      sparseProfile: true,
    };
  } else {
    const cgpa4 = parseCgpa4(lp?.cgpa, 3.65);
    const ielts9 = parseIelts9(lp?.ieltsScore, 7.0);
    const publicationsCount = Math.max(
      countStructuredEntries(lp?.publications),
      countStructuredEntries(fp?.publications)
    );
    const projectsCount = lp
      ? countStructuredEntries(lp.projects)
      : Math.max(
          1,
          db.researchProjects.filter((rp) => rp.createdBy?.id === currentUserId).length
        );
    const profileText = joinNonBlank(
      " ",
      lp?.educationHistory,
      lp?.bio,
      lp?.projects,
      lp?.publications,
      lp?.hobbies,
      fp?.expertise,
      fp?.researchInterests,
      fp?.bio,
      sp?.department,
      sp?.bio
    );
    const sparseProfile = !notBlank(profileText);
    const vectorCosine = sparseProfile
      ? 0.36
      : Math.max(0.08, unitDotProductCosine(embed256(profileText), target.vector));
    const degreeFit = evaluateDegreeFit(
      lp?.educationHistory ?? sp?.academicTitle,
      target.degreeLevel,
      publicationsCount
    );
    baselineFeatures = {
      cgpa4,
      ielts9,
      publicationsCount,
      projectsCount,
      vectorCosine,
      degreeFit,
      sparseProfile,
    };
  }

  const baseline = scoreReadinessFeatures(baselineFeatures, target);

  const hasWhatIfInput =
    (payload.hypotheticalCgpa != null && Number.isFinite(payload.hypotheticalCgpa)) ||
    (payload.hypotheticalIelts != null && Number.isFinite(payload.hypotheticalIelts)) ||
    (payload.extraPublications != null && Number.isFinite(payload.extraPublications) && payload.extraPublications > 0) ||
    (payload.extraProjects != null && Number.isFinite(payload.extraProjects) && payload.extraProjects > 0);

  let finalPercent = baseline.probabilityPercent;
  let deltaPercent = 0;
  let whatIfApplied = false;
  const whatIfLockedForFree = !isPro;
  let activeAttributions = baseline.attributions;
  let activeFeatures = baselineFeatures;

  if (hasWhatIfInput && isPro) {
    const hypCgpa =
      payload.hypotheticalCgpa != null && Number.isFinite(payload.hypotheticalCgpa)
        ? clamp(payload.hypotheticalCgpa, 2.0, 4.0)
        : baselineFeatures.cgpa4;
    const hypIelts =
      payload.hypotheticalIelts != null && Number.isFinite(payload.hypotheticalIelts)
        ? clamp(payload.hypotheticalIelts, 4.5, 9.0)
        : baselineFeatures.ielts9;
    const hypPubs =
      baselineFeatures.publicationsCount +
      (payload.extraPublications != null && Number.isFinite(payload.extraPublications)
        ? Math.max(0, Math.floor(payload.extraPublications))
        : 0);
    const hypProjects =
      baselineFeatures.projectsCount +
      (payload.extraProjects != null && Number.isFinite(payload.extraProjects)
        ? Math.max(0, Math.floor(payload.extraProjects))
        : 0);

    activeFeatures = {
      ...baselineFeatures,
      cgpa4: hypCgpa,
      ielts9: hypIelts,
      publicationsCount: hypPubs,
      projectsCount: hypProjects,
    };
    const simulated = scoreReadinessFeatures(activeFeatures, target);
    finalPercent = simulated.probabilityPercent;
    deltaPercent = finalPercent - baseline.probabilityPercent;
    whatIfApplied = true;
    activeAttributions = simulated.attributions;
  }

  // Actionable gap synthesis
  const actionableGaps: string[] = [];
  if (currentUserId == null) {
    actionableGaps.push(
      "Sign in and complete your Scholar Profile (CGPA, IELTS, research projects, and publications) to replace cohort defaults with personalized scoring."
    );
  } else if (activeFeatures.sparseProfile) {
    actionableGaps.push(
      "Add your research interests, thesis/capstone projects, and coursework in Profile Settings to boost 256d semantic vector alignment."
    );
  }
  if (hasWhatIfInput && whatIfLockedForFree) {
    actionableGaps.push(
      "Upgrade to Researcher Pro on #/pricing to unlock the interactive What-If Readiness Simulator (CGPA, IELTS, publication, and project sensitivity)."
    );
  }
  if (activeFeatures.cgpa4 < 3.6) {
    actionableGaps.push(
      `Highlight top major-specific coursework grades or quantitative class rank to offset overall CGPA (${activeFeatures.cgpa4.toFixed(2)}/4.00).`
    );
  }
  if (activeFeatures.ielts9 < 7.0) {
    actionableGaps.push(
      `Target IELTS 7.0-7.5+ (currently ${activeFeatures.ielts9.toFixed(1)}) with no sub-band below 6.5 for competitive ${target.degreeLevel} screening.`
    );
  }
  if (activeFeatures.publicationsCount === 0) {
    actionableGaps.push(
      "Add at least 1 workshop paper, preprint, or peer-reviewed manuscript to strengthen empirical research evidence."
    );
  }
  if (activeFeatures.vectorCosine < 0.42) {
    actionableGaps.push(
      `Tailor your Statement of Purpose and project descriptions toward the methodological keywords of ${target.title}.`
    );
  }
  if (actionableGaps.length === 0) {
    actionableGaps.push(
      "Strong quantitative and topical alignment; focus on early faculty outreach and securing detailed research reference letters."
    );
  }

  return {
    targetType: target.targetType,
    targetId: target.targetId,
    targetTitle: target.title,
    probabilityPercent: finalPercent,
    baselinePercent: baseline.probabilityPercent,
    deltaPercent,
    readinessBand: readinessBand(finalPercent),
    modelLabel: ADMISSION_MODEL_LABEL,
    vectorCosine: round3(activeFeatures.vectorCosine),
    whatIfApplied,
    whatIfLockedForFree,
    featureAttributions: activeAttributions,
    actionableGaps: actionableGaps.slice(0, 4),
  };
}

// ─── 10. Handler #7: Multinomial Naive Bayes Academic Text Classifier ─────────

const NB_LAPLACE_ALPHA = 0.5;

const NB_STOP_TOKENS = new Set<string>([
  "a", "an", "the", "and", "or", "but", "of", "in", "on", "to", "for", "with",
  "by", "at", "from", "is", "are", "was", "were", "be", "been", "that", "this",
  "these", "those", "as", "it", "its", "into", "about", "how", "what", "why",
  "when", "where", "which", "who", "can", "should", "would", "could", "our",
  "we", "my", "i", "you", "your", "their", "have", "has", "had", "using",
  "based", "paper", "study", "research", "analysis", "question", "help",
  "looking", "advice", "any",
]);

interface NbDisciplineSpec {
  readonly discipline: string;
  readonly defaultTag: string;
  readonly fallbackTags: readonly string[];
  readonly docs: readonly string[];
}

const NB_TRAINING_CORPUS: readonly NbDisciplineSpec[] = [
  {
    discipline: "Computer Science & AI",
    defaultTag: "machine-learning",
    fallbackTags: ["deep-learning", "nlp", "systems"],
    docs: [
      "deep learning neural network transformer attention large language model llm pretraining fine tuning pytorch diffusion generative ai",
      "natural language processing nlp retrieval augmented generation rag machine translation bangla multilingual sentiment tokenization semantics",
      "computer vision image segmentation object detection multimodal representation learning reinforcement learning graph neural networks",
      "cybersecurity cryptography zero knowledge proof differential privacy distributed systems cloud kubernetes compiler formal verification software engineering",
    ],
  },
  {
    discipline: "Climate & Environmental Science",
    defaultTag: "climate-science",
    fallbackTags: ["remote-sensing", "sustainability", "ecology"],
    docs: [
      "climate change atmospheric modeling carbon emissions greenhouse gas mitigation adaptation global warming meteorology",
      "remote sensing satellite imagery earth observation geospatial gis deforestation land cover drought cyclone forecasting",
      "renewable energy solar photovoltaic wind microgrid decarbonization battery energy storage sustainability transition",
      "ecology biodiversity conservation marine microplastic forestry sustainable agriculture crop resilience food security wetland",
    ],
  },
  {
    discipline: "Biomedical & Public Health",
    defaultTag: "biomedical-health",
    fallbackTags: ["genomics", "epidemiology", "clinical"],
    docs: [
      "genomics crispr gene editing single cell rna sequencing proteomics protein folding bioinformatics mutation molecular biology",
      "clinical oncology cancer biomarker pathology radiology medical imaging diagnostics drug discovery therapeutics pharmacology",
      "epidemiology public health infectious disease vaccine immunology dengue malaria cholera maternal nutrition biostatistics surveillance",
      "neuroscience brain neuroimaging fmri eeg cognitive neurodegenerative clinical trial ehr patient triage healthcare",
    ],
  },
  {
    discipline: "Electrical & Robotics Engineering",
    defaultTag: "robotics-engineering",
    fallbackTags: ["embedded-iot", "control-systems", "vlsi"],
    docs: [
      "robotics autonomous drone uav visual inertial slam motion planning trajectory kinematics legged manipulation navigation",
      "control theory mechatronics actuator feedback loop lidar radar sensor fusion autonomous vehicle navigation",
      "embedded systems microcontroller fpga vlsi asic semiconductor circuit hardware low power tinyml edge computing",
      "power electronics photovoltaic inverter smart grid wireless sensor iot signal processing antenna rf communications",
    ],
  },
  {
    discipline: "Materials & Physical Sciences",
    defaultTag: "materials-physics",
    fallbackTags: ["quantum", "nanotechnology", "chemistry"],
    docs: [
      "quantum computing qubit entanglement superconducting photonics laser optics plasmonics condensed matter topological physics",
      "materials science nanotechnology nanomaterials graphene perovskite polymer catalysis electrochemistry thin film composite",
      "chemical engineering thermodynamics membrane synthesis organic chemistry spectroscopy battery electrolyte catalyst",
      "astrophysics cosmology particle physics semiconductor crystal structure metallurgy mechanical stress fracture",
    ],
  },
  {
    discipline: "Economics & Public Policy",
    defaultTag: "economics-policy",
    fallbackTags: ["econometrics", "governance", "development"],
    docs: [
      "econometrics causal inference randomized controlled trial development economics poverty microfinance inequality household survey",
      "macroeconomics monetary fiscal trade labor industrial organization quantitative finance fintech portfolio risk valuation",
      "public policy constitutional international law human rights governance regulation ai ethics accountability fairness justice",
      "operations research supply chain logistics game theory mechanism design auction diplomacy migration social policy",
    ],
  },
  {
    discipline: "Water & Civil Engineering",
    defaultTag: "water-hydrology",
    fallbackTags: ["filtration", "structural", "coastal"],
    docs: [
      "hydrology flood forecasting monsoon river basin watershed delta brahmaputra ganges hydraulic bathymetry drainage",
      "groundwater arsenic contamination water filtration biosand purification membrane adsorption desalination drinking water quality",
      "civil engineering structural seismic earthquake retrofit concrete geotechnical bridge foundation pavement construction",
      "coastal resilience salinity intrusion embankment irrigation urban infrastructure transportation transit smart city architecture",
    ],
  },
  {
    discipline: "Data Science & Statistics",
    defaultTag: "data-statistics",
    fallbackTags: ["bayesian", "causal-inference", "analytics"],
    docs: [
      "statistics bayesian inference probabilistic modeling markov chain monte carlo nonparametric uncertainty quantification posterior",
      "causal inference instrumental variables difference in differences propensity score regression panel data hypothesis testing p value",
      "time series forecasting anomaly detection dimensionality reduction clustering classification ablation cross validation estimator variance",
      "data engineering sql database query optimization streaming analytics knowledge graph vector indexing recommender systems visualization",
    ],
  },
];

function extractNbFeatures(raw: string): string[] {
  const norm = normalizeText(raw);
  if (!norm) return [];
  const stems: string[] = [];
  for (const tok of norm.split(" ")) {
    if (tok.length < 2 || NB_STOP_TOKENS.has(tok)) continue;
    stems.push(lightStem(tok));
  }
  const features: string[] = [...stems];
  for (let i = 0; i < stems.length - 1; i++) {
    features.push(`${stems[i]}_${stems[i + 1]}`);
  }
  return features;
}

const NB_MODEL = (function trainMultinomialNaiveBayes() {
  const disciplines: string[] = [];
  const defaultTagByDiscipline = new Map<string, string>();
  const fallbackTagsByDiscipline = new Map<string, readonly string[]>();
  const termCountsByClass = new Map<string, Map<string, number>>();
  const totalWeightByClass = new Map<string, number>();
  const logPriorByClass = new Map<string, number>();
  const vocabulary = new Set<string>();

  const totalDocs = NB_TRAINING_CORPUS.reduce((sum, s) => sum + s.docs.length, 0);

  for (const spec of NB_TRAINING_CORPUS) {
    const c = spec.discipline;
    disciplines.push(c);
    defaultTagByDiscipline.set(c, spec.defaultTag);
    fallbackTagsByDiscipline.set(c, spec.fallbackTags);
    logPriorByClass.set(c, Math.log(spec.docs.length / totalDocs));

    const counts = new Map<string, number>();
    let sum = 0;
    for (const doc of spec.docs) {
      const feats = extractNbFeatures(doc);
      for (const feat of feats) {
        const w = feat.includes("_") ? 1.6 : 1.0;
        counts.set(feat, (counts.get(feat) ?? 0) + w);
        sum += w;
        vocabulary.add(feat);
      }
    }
    termCountsByClass.set(c, counts);
    totalWeightByClass.set(c, sum);
  }

  return {
    disciplines,
    defaultTagByDiscipline,
    fallbackTagsByDiscipline,
    termCountsByClass,
    totalWeightByClass,
    logPriorByClass,
    vocabulary,
  };
})();

function containsAnyPhrase(haystack: string, needles: readonly string[]): boolean {
  for (const n of needles) {
    if (haystack.includes(n)) return true;
  }
  return false;
}

/**
 * Maps scholarly intent cues to InsightNest Forums.tsx's 6 canonical structured categories:
 * Methodology, Admissions, Scholarships, Research, Publishing, Open Science.
 */
function inferForumCategory(rawText: string): string {
  const norm = ` ${normalizeText(rawText)} `;
  if (
    containsAnyPhrase(norm, [
      " scholarship ", " scholarships ", " stipend ", " fellowship ", " fellowships ",
      " fully funded ", " daad ", " chevening ", " fulbright ", " tuition waiver ", " bursary ",
    ])
  ) {
    return "Scholarships";
  }
  if (
    containsAnyPhrase(norm, [
      " admission ", " admissions ", " sop ", " statement of purpose ", " cgpa ",
      " ielts ", " toefl ", " gre ", " applicant ", " acceptance ",
    ])
  ) {
    return "Admissions";
  }
  if (
    containsAnyPhrase(norm, [
      " reviewer ", " rebuttal ", " manuscript ", " journal ", " camera ready ",
      " peer review ", " venue ", " apc ", " submission ", " conference ",
    ])
  ) {
    return "Publishing";
  }
  if (
    containsAnyPhrase(norm, [
      " open science ", " reproducibility ", " open source ", " dataset release ",
      " replication ", " zenodo ", " license ", " micro grant ", " milestone ", " preregistration ",
    ])
  ) {
    return "Open Science";
  }
  if (
    containsAnyPhrase(norm, [
      " ablation ", " p value ", " causal ", " estimator ", " baseline ",
      " variance ", " protocol ", " methodology ", " convergence ", " benchmark ", " validation ",
    ])
  ) {
    return "Methodology";
  }
  return "Research";
}

function buildNbSuggestedTags(rawText: string, primaryDiscipline: string): string[] {
  const norm = normalizeText(rawText);
  const classTerms = NB_MODEL.termCountsByClass.get(primaryDiscipline);
  const freq = new Map<string, number>();

  for (const tok of norm.split(" ")) {
    if (tok.length < 3 || tok.length > 24 || NB_STOP_TOKENS.has(tok)) continue;
    const st = lightStem(tok);
    const boost = classTerms?.has(st) ? 3 : 1;
    freq.set(tok, (freq.get(tok) ?? 0) + boost);
  }

  const tags: string[] = [];
  const seen = new Set<string>();
  const addTag = (t: string) => {
    const clean = t.trim().toLowerCase();
    if (!clean || seen.has(clean) || tags.length >= 5) return;
    seen.add(clean);
    tags.push(clean);
  };

  const defTag = NB_MODEL.defaultTagByDiscipline.get(primaryDiscipline);
  if (defTag) addTag(defTag);

  const rankedTokens = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
  for (const [tok] of rankedTokens) {
    addTag(tok);
    if (tags.length >= 5) break;
  }

  if (tags.length < 3) {
    const fallbacks = NB_MODEL.fallbackTagsByDiscipline.get(primaryDiscipline) ?? [];
    for (const fb of fallbacks) {
      addTag(fb);
      if (tags.length >= 3) break;
    }
  }

  return tags;
}

export function handleClassifyText(payload: {
  title?: string;
  text: string;
}): TextClassificationDto {
  const title = (payload.title ?? "").trim();
  const body = (payload.text ?? "").trim();
  const combined = title ? `${title} ${title} ${body}` : body;

  const docFeatures = extractNbFeatures(combined);
  const docTf = new Map<string, number>();
  for (const f of docFeatures) {
    docTf.set(f, (docTf.get(f) ?? 0) + 1);
  }

  const nClasses = NB_MODEL.disciplines.length;
  const vocabSize = Math.max(1, NB_MODEL.vocabulary.size);
  const logPosteriors = new Float64Array(nClasses);
  let maxLog = -Infinity;

  for (let i = 0; i < nClasses; i++) {
    const c = NB_MODEL.disciplines[i];
    const classCounts = NB_MODEL.termCountsByClass.get(c)!;
    const denom = (NB_MODEL.totalWeightByClass.get(c) ?? 0) + NB_LAPLACE_ALPHA * vocabSize;
    let logProb = NB_MODEL.logPriorByClass.get(c) ?? 0;

    docTf.forEach((tf, term) => {
      if (NB_MODEL.vocabulary.has(term)) {
        const countInClass = classCounts.get(term) ?? 0;
        logProb += tf * Math.log((countInClass + NB_LAPLACE_ALPHA) / denom);
      }
    });

    logPosteriors[i] = logProb;
    if (logProb > maxLog) maxLog = logProb;
  }

  // Exact log-sum-exp normalization
  const probs = new Float64Array(nClasses);
  let sumExp = 0;
  for (let i = 0; i < nClasses; i++) {
    probs[i] = Math.exp(logPosteriors[i] - maxLog);
    sumExp += probs[i];
  }

  const ranked = NB_MODEL.disciplines
    .map((discipline, idx) => ({
      discipline,
      prob: sumExp > 0 ? probs[idx] / sumExp : 1 / nClasses,
    }))
    .sort((a, b) => b.prob - a.prob || a.discipline.localeCompare(b.discipline));

  // Round probabilities cleanly so distribution sums strictly to 100
  const rounded = ranked.map((r) => Math.round(r.prob * 100));
  let diff = 100 - rounded.reduce((s, v) => s + v, 0);
  if (diff !== 0 && rounded.length > 0) {
    if (rounded[0] + diff >= 1 && rounded[0] + diff <= 99) {
      rounded[0] += diff;
    } else {
      for (let i = 0; i < rounded.length && diff !== 0; i++) {
        const step = diff > 0 ? 1 : -1;
        if (rounded[i] + step >= 0 && rounded[i] + step <= 99) {
          rounded[i] += step;
          diff -= step;
        }
      }
    }
  }

  const distribution: DisciplineProbabilityDto[] = ranked.map((r, idx) => ({
    discipline: r.discipline,
    probabilityPercent: rounded[idx],
  }));

  const primaryDiscipline = ranked[0].discipline;
  const confidencePercent = clamp(rounded[0], 15, 99);
  const fullText = `${title} ${body}`.trim();

  return {
    primaryDiscipline,
    confidencePercent,
    suggestedCategory: inferForumCategory(fullText),
    suggestedTags: buildNbSuggestedTags(fullText, primaryDiscipline),
    modelLabel: NB_MODEL_LABEL,
    distribution,
  };
}

// ─── 11. Handler #8: Hybrid Academic Venue Matcher ────────────────────────────

function computeVenuePrior(v: AcademicVenueDto): number {
  let prior = 0.5;
  const tier = (v.quartileOrTier ?? "").toUpperCase();
  if (tier === "A*" || tier === "Q1") prior += 0.25;
  if (v.openAccess && (v.apcUsd == null || v.apcUsd === 0)) prior += 0.1;
  if (notBlank(v.nextDeadline)) prior += 0.08;
  return Math.min(1.0, prior);
}

function buildVenueWhyItFits(
  v: AcademicVenueDto,
  matchedKeywords: string[],
  cos: number
): string {
  const kwPart =
    matchedKeywords.length === 0
      ? `broad semantic scope alignment with ${v.field || "your discipline"} (256d cos ${cos.toFixed(2)})`
      : `strong topic and keyword alignment on ${matchedKeywords.slice(0, 4).join(", ")}`;
  const typeText =
    v.venueType === "CONFERENCE" ? "peer-reviewed conference" : "archival journal";
  const tierText = notBlank(v.quartileOrTier) ? `${v.quartileOrTier} ` : "";
  return `${v.shortName} is a ${tierText}${typeText} in ${v.field || "interdisciplinary research"} showing ${kwPart}.`;
}

function buildVenueScopeAdvice(v: AcademicVenueDto): string {
  const notes: string[] = [];
  if (v.acceptanceRatePct != null) {
    if (v.acceptanceRatePct <= 15) {
      notes.push(
        `Highly selective (${v.acceptanceRatePct}% acceptance): lead with strong comparative baselines and clear novelty.`
      );
    } else if (v.acceptanceRatePct <= 30) {
      notes.push(
        `Selective (${v.acceptanceRatePct}% acceptance): emphasize rigorous methodology and reproducibility.`
      );
    } else {
      notes.push(
        `Accessible acceptance rate (~${v.acceptanceRatePct}%): prioritize sound experimental design and transparent reporting.`
      );
    }
  }
  if (v.avgReviewWeeks != null) {
    notes.push(`Typical first decision in ~${v.avgReviewWeeks} weeks.`);
  }
  if (v.openAccess) {
    if (v.apcUsd == null || v.apcUsd === 0) {
      notes.push("Diamond Open Access ($0 APC).");
    } else {
      notes.push(
        `Open Access (APC $${v.apcUsd.toLocaleString("en-US")}; check institutional agreements or waivers).`
      );
    }
  } else if (v.apcUsd != null && v.apcUsd > 0) {
    notes.push(
      `Free subscription track available (optional OA APC $${v.apcUsd.toLocaleString("en-US")}).`
    );
  }
  if (notBlank(v.nextDeadline)) {
    notes.push(`Upcoming CFP deadline: ${v.nextDeadline}.`);
  }
  return notes.join(" ");
}

export function handleMatchVenues(
  db: StaticDatabase,
  payload: VenueMatchRequest
): VenueMatchResponseDto {
  const title = (payload.title ?? "").trim();
  const abstractText = (payload.abstractText ?? "").trim();
  const keywordsRaw = (payload.keywords ?? "").trim();
  const limit =
    payload.limit != null && Number.isFinite(payload.limit)
      ? clamp(Math.floor(payload.limit), 1, 32)
      : 8;

  const candidates = db.academicVenues.filter((v) => {
    if (payload.venueType && v.venueType !== payload.venueType) return false;
    if (payload.openAccessOnly && !v.openAccess) return false;
    if (
      payload.maxApcUsd != null &&
      Number.isFinite(payload.maxApcUsd) &&
      v.apcUsd != null &&
      v.apcUsd > payload.maxApcUsd
    ) {
      return false;
    }
    return true;
  });

  const explicitKeywords = toStringList(keywordsRaw);
  const autoKeywords = extractTopKeywords(`${title} ${abstractText}`, 10);
  const extractedKeywords = dedupeLimit([...explicitKeywords, ...autoKeywords], 10);

  if (candidates.length === 0) {
    return {
      engine: VENUE_MATCH_ENGINE_LABEL,
      extractedKeywords,
      totalCandidatesEvaluated: 0,
      matches: [],
    };
  }

  const combinedQuery = joinNonBlank(" ", title, title, abstractText, keywordsRaw);
  const queryVec = embed256(combinedQuery || extractedKeywords.join(" "));

  const docs: IndexedDocument[] = [];
  const venueByKey = new Map<string, AcademicVenueDto>();
  const vecByKey = new Map<string, Float32Array>();

  for (const v of candidates) {
    const key = `VENUE:${v.id}`;
    venueByKey.set(key, v);

    const secondary: string[] = [];
    if (notBlank(v.shortName)) secondary.push(v.shortName.trim());
    if (notBlank(v.field)) secondary.push(v.field.trim());
    if (notBlank(v.publisher)) secondary.push(v.publisher.trim());
    secondary.push(...toStringList(v.subfields));

    const explicitKw = dedupeLimit(
      [...toStringList(v.keywords), ...toStringList(v.subfields)],
      18
    );
    const body = joinNonBlank(" ", v.aimsAndScope, v.field, v.subfields);

    docs.push({
      docKey: key,
      title: v.name,
      secondaryNames: secondary,
      explicitKeywords: explicitKw,
      bodyText: body,
      priorQuality: computeVenuePrior(v),
    });

    const searchable = joinNonBlank(
      " ",
      v.name,
      secondary.join(" "),
      explicitKw.join(" "),
      body
    );
    vecByKey.set(key, getCachedEntityVector("VENUE", v.id, v.name, searchable));
  }

  const lexRanked = rankLexical(combinedQuery, explicitKeywords, docs, true);
  const lexRankByKey = new Map<string, number>();
  const lexByKey = new Map<string, LexicalMatch>();
  for (let i = 0; i < lexRanked.length; i++) {
    lexRankByKey.set(lexRanked[i].docKey, i + 1);
    lexByKey.set(lexRanked[i].docKey, lexRanked[i]);
  }

  const vecScored = docs.map((d) => ({
    docKey: d.docKey,
    cos: unitDotProductCosine(queryVec, vecByKey.get(d.docKey)!),
  }));
  vecScored.sort((a, b) => b.cos - a.cos || a.docKey.localeCompare(b.docKey));
  const vecRankByKey = new Map<string, number>();
  const cosByKey = new Map<string, number>();
  for (let i = 0; i < vecScored.length; i++) {
    vecRankByKey.set(vecScored[i].docKey, i + 1);
    cosByKey.set(vecScored[i].docKey, vecScored[i].cos);
  }

  const fusedVenues = docs.map((d) => {
    const lex = lexByKey.get(d.docKey)!;
    const cos = cosByKey.get(d.docKey) ?? 0;
    const lexRank = lexRankByKey.get(d.docKey) ?? docs.length;
    const vecRank = vecRankByKey.get(d.docKey) ?? docs.length;
    const rrf = 1.0 / (RRF_K + lexRank) + 1.0 / (RRF_K + vecRank);
    const vecPct = calibrateSimilarityPercent(cos, 35);
    const fitScore = clamp(Math.round(0.55 * lex.score + 0.45 * vecPct), 35, 98);
    return {
      docKey: d.docKey,
      ordering: rrf + 0.002 * fitScore + 0.0005 * cos,
      fitScore,
      cos,
      lex,
    };
  });

  fusedVenues.sort(
    (a, b) =>
      b.ordering - a.ordering ||
      b.fitScore - a.fitScore ||
      a.docKey.localeCompare(b.docKey)
  );

  const matches: VenueMatchResultDto[] = fusedVenues.slice(0, limit).map((item) => {
    const venue = venueByKey.get(item.docKey)!;
    const vec = vecByKey.get(item.docKey)!;
    const matchedKeywords =
      item.lex.matchedKeywords.length > 0
        ? item.lex.matchedKeywords
        : sharedConceptLabels(queryVec, vec, 3);
    return {
      fitScore: item.fitScore,
      matchedKeywords,
      whyItFits: buildVenueWhyItFits(venue, matchedKeywords, item.cos),
      scopeAdvice: buildVenueScopeAdvice(venue),
      venue,
    };
  });

  return {
    engine: VENUE_MATCH_ENGINE_LABEL,
    extractedKeywords,
    totalCandidatesEvaluated: candidates.length,
    matches,
  };
}
