import heroLab from "../../assets/hero-lab.webp";
import heroCourtyard from "../../assets/hero-courtyard.webp";
import heroSupervision from "../../assets/hero-supervision.webp";
import heroFieldwork from "../../assets/hero-fieldwork.webp";
import editorialArchive from "../../assets/editorial-archive.webp";
import editorialGrantLab from "../../assets/editorial-grant-lab.webp";
import editorialPublishingDesk from "../../assets/editorial-publishing-desk.webp";
import editorialRoboticsLab from "../../assets/editorial-robotics-lab.webp";
import editorialBiomedLab from "../../assets/editorial-biomed-lab.webp";
import editorialColloquium from "../../assets/editorial-colloquium.webp";

export const EDITORIAL_GALLERY = {
  archive: editorialArchive,
  grantLab: editorialGrantLab,
  publishingDesk: editorialPublishingDesk,
  roboticsLab: editorialRoboticsLab,
  biomedLab: editorialBiomedLab,
  colloquium: editorialColloquium,
  courtyard: heroCourtyard,
  supervision: heroSupervision,
  fieldwork: heroFieldwork,
  collaborativeLab: heroLab,
} as const;

const CAMPUS_POOL = [heroCourtyard, editorialArchive, editorialColloquium, heroSupervision] as const;
const LAB_POOL = [
  editorialRoboticsLab,
  editorialBiomedLab,
  editorialGrantLab,
  heroLab,
  heroFieldwork,
] as const;

function stableHash(seed: string | number | null | undefined): number {
  const s = String(seed ?? "0");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function sanitizeExternalHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export function resolveCampusEditorialImage(
  imageUrl?: string | null,
  seed?: string | number | null
): string {
  const valid = sanitizeExternalHttpUrl(imageUrl);
  if (valid && !valid.includes("thumb.wikimedia.org")) {
    return valid;
  }
  return CAMPUS_POOL[stableHash(seed) % CAMPUS_POOL.length];
}

export function resolveDisciplineEditorialImage(
  fieldOrTitle?: string | null,
  seed?: string | number | null,
  explicitUrl?: string | null
): string {
  const valid = sanitizeExternalHttpUrl(explicitUrl);
  if (valid && !valid.includes("thumb.wikimedia.org")) {
    return valid;
  }
  const text = (fieldOrTitle ?? "").toLowerCase();
  if (
    text.includes("bio") ||
    text.includes("med") ||
    text.includes("genom") ||
    text.includes("health") ||
    text.includes("chem") ||
    text.includes("neuro")
  ) {
    return editorialBiomedLab;
  }
  if (
    text.includes("climate") ||
    text.includes("hydro") ||
    text.includes("water") ||
    text.includes("agri") ||
    text.includes("earth") ||
    text.includes("environ") ||
    text.includes("arsenic")
  ) {
    return heroFieldwork;
  }
  if (
    text.includes("robot") ||
    text.includes("autonom") ||
    text.includes("embed") ||
    text.includes("hardware") ||
    text.includes("control")
  ) {
    return editorialRoboticsLab;
  }
  if (
    text.includes("optic") ||
    text.includes("quantum") ||
    text.includes("physic") ||
    text.includes("photon") ||
    text.includes("energy") ||
    text.includes("material")
  ) {
    return editorialGrantLab;
  }
  if (
    text.includes("econ") ||
    text.includes("policy") ||
    text.includes("law") ||
    text.includes("humanit") ||
    text.includes("social") ||
    text.includes("history")
  ) {
    return editorialArchive;
  }
  if (
    text.includes("seminar") ||
    text.includes("colloquium") ||
    text.includes("webinar") ||
    text.includes("teaching")
  ) {
    return editorialColloquium;
  }
  return LAB_POOL[stableHash(seed ?? fieldOrTitle) % LAB_POOL.length];
}

export function fallbackCampusImageBySeed(seed?: string | number | null): string {
  return CAMPUS_POOL[stableHash(seed) % CAMPUS_POOL.length];
}

export function fallbackLabImageBySeed(seed?: string | number | null): string {
  return LAB_POOL[stableHash(seed) % LAB_POOL.length];
}
