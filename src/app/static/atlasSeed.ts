import rawAtlasData from "./atlas/atlasLoader";
import type { AtlasSeedBundle } from "./types";

function deepClone<T>(value: T): T {
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : (JSON.parse(JSON.stringify(value)) as T);
}

function toNumericRecord<T>(record: Record<string, T>): Record<number, T> {
  const out: Record<number, T> = {};
  for (const [key, value] of Object.entries(record)) {
    const id = Number(key);
    if (Number.isFinite(id)) {
      out[id] = deepClone(value);
    }
  }
  return out;
}

/**
 * Returns a fresh, mutable deep clone of InsightNest's pre-normalized Global Academic Atlas
 * (universities, degree programs, scholarships, atlas faculty users & scholarly profiles,
 * research projects, copyright-safe DOI prerequisite materials, curated academic venues,
 * and disclosure-scored research funding campaigns).
 */
export function buildAtlasSeed(): AtlasSeedBundle {
  return {
    universities: deepClone(rawAtlasData.universities),
    programs: deepClone(rawAtlasData.programs),
    scholarships: deepClone(rawAtlasData.scholarships),
    atlasFacultyUsers: deepClone(rawAtlasData.atlasFacultyUsers),
    atlasFacultyProfiles: toNumericRecord(rawAtlasData.atlasFacultyProfiles),
    atlasScholarlyProfiles: toNumericRecord(rawAtlasData.atlasScholarlyProfiles),
    researchProjects: deepClone(rawAtlasData.researchProjects),
    facultyMaterials: deepClone(rawAtlasData.facultyMaterials),
    academicVenues: deepClone(rawAtlasData.academicVenues),
    fundingCampaigns: deepClone(rawAtlasData.fundingCampaigns),
  };
}
