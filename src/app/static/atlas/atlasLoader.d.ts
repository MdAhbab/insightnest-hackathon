import type {
  FacultyProfileDto,
  ProgramDto,
  ResearchProjectDto,
  ScholarlyProfileDto,
  ScholarshipDto,
  UniversityDto,
} from "../../api/endpoints";
import type { AcademicVenueDto } from "../../api/publishingApi";
import type {
  StoredFacultyMaterial,
  StoredFundingCampaign,
  StoredUser,
} from "../types";

export interface RawAtlasPayload {
  universities: UniversityDto[];
  programs: ProgramDto[];
  scholarships: ScholarshipDto[];
  atlasFacultyUsers: StoredUser[];
  atlasFacultyProfiles: Record<string, FacultyProfileDto>;
  atlasScholarlyProfiles: Record<string, ScholarlyProfileDto>;
  researchProjects: ResearchProjectDto[];
  facultyMaterials: StoredFacultyMaterial[];
  academicVenues: AcademicVenueDto[];
  fundingCampaigns: StoredFundingCampaign[];
}

declare const rawAtlasData: RawAtlasPayload;

export default rawAtlasData;
