export interface JobCardData {
  id: string;
  title: string;
  companyName: string;
  companyLogoUrl: string | null;
  companyVerified: boolean;
  employmentType: string;
  arrangement: string;
  experienceLevel: string;
  city: string | null;
  country: string;
  isRemote: boolean;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryPeriod: string | null;
  postedAt: string;
  closesAt: string | null;
  isGraduateFriendly: boolean;
  visaSponsorship: boolean;
  skills: string[];
  featured?: boolean;
}

export interface JobDetailData extends JobCardData {
  description: string;
  summary: string | null;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  locations: Array<{ country: string; region: string | null; city: string | null; isRemote: boolean }>;
  screeningQuestions: Array<{ id: string; label: string; type: string; required: boolean; options?: string[] }>;
  applicationMode: string;
  externalApplyUrl?: string | null;
  accessibilityFriendly: boolean;
  relocationSupport: boolean;
  salaryVisible: boolean;
  status: string;
  organisationId: string;
  slug: string;
  viewCount: number;
  applicationCount: number;
}

export interface FacetBucket { value: string; count: number }

export interface SearchResponse {
  jobs: JobCardData[];
  facets: {
    employmentType: FacetBucket[];
    arrangement: FacetBucket[];
    experienceLevel: FacetBucket[];
    country: FacetBucket[];
    industry: FacetBucket[];
  };
  total: number;
  nextCursor: string | null;
}

export interface Organisation {
  id: string;
  name: string;
  slug: string;
  type: string;
  industry: string | null;
  size_band: string | null;
  country: string;
  city: string | null;
  logo_url: string | null;
  description: string | null;
  mission?: string | null;
  culture?: string | null;
  website?: string | null;
  benefits?: string[];
  verification_status: string;
  open_jobs: number;
  rating_avg: string | null;
  review_count: number;
}

export interface Institution {
  id: string;
  name: string;
  slug: string;
  country: string;
  region: string | null;
  city: string | null;
  type: string;
  logo_url: string | null;
  verification_status: string;
  founded_year: number | null;
  programme_count: number;
}
