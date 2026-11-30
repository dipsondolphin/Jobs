import { z } from "zod";

/* ────────────────────────────────────────────────────────────
 * Dexxa Jobs OS — shared domain contracts
 * Single source of truth for enums, request/response shapes
 * and event names. Services, gateway, web and SDK all import
 * from here so a contract can never drift.
 * ──────────────────────────────────────────────────────────── */

export const EmploymentType = z.enum([
  "full_time", "part_time", "contract", "temporary", "internship",
  "apprenticeship", "freelance", "volunteer", "graduate_programme",
]);
export type EmploymentType = z.infer<typeof EmploymentType>;

export const WorkArrangement = z.enum(["onsite", "hybrid", "remote"]);
export type WorkArrangement = z.infer<typeof WorkArrangement>;

export const ExperienceLevel = z.enum([
  "student", "entry", "junior", "mid", "senior", "lead", "principal", "executive",
]);
export type ExperienceLevel = z.infer<typeof ExperienceLevel>;

export const JobStatus = z.enum([
  "draft", "pending_approval", "approved", "scheduled", "published", "paused", "closed", "expired", "rejected",
]);
export type JobStatus = z.infer<typeof JobStatus>;

export const ApplicationStatus = z.enum([
  "draft", "submitted", "acknowledged", "screening", "shortlisted", "assessment",
  "interview", "offer", "hired", "rejected", "withdrawn", "talent_pool",
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatus>;

export const OrgType = z.enum([
  "individual", "microbusiness", "sme", "enterprise", "multinational",
  "recruitment_agency", "university", "government", "ngo", "training_institution",
]);
export type OrgType = z.infer<typeof OrgType>;

export const VerificationStatus = z.enum(["unverified", "pending", "verified", "rejected", "expired"]);
export type VerificationStatus = z.infer<typeof VerificationStatus>;

export const UserKind = z.enum(["candidate", "student", "employer", "recruiter", "university", "admin", "partner"]);
export type UserKind = z.infer<typeof UserKind>;

/* ── Money & locale ── */
export const Currency = z.string().regex(/^[A-Z]{3}$/, "ISO 4217 currency code required");
export const CountryCode = z.string().regex(/^[A-Z]{2}$/, "ISO 3166-1 alpha-2 code required");

export const Money = z.object({
  amount: z.number().int().nonnegative(),
  currency: Currency,
  period: z.enum(["hour", "day", "week", "month", "year"]).default("year"),
});
export type Money = z.infer<typeof Money>;

export const SalaryRange = z
  .object({
    min: z.number().int().nonnegative().max(1_000_000_000),
    max: z.number().int().nonnegative().max(1_000_000_000).optional(),
    currency: Currency,
    period: z.enum(["hour", "day", "week", "month", "year"]).default("year"),
  })
  .refine((v) => v.max === undefined || v.max >= v.min, {
    message: "Maximum salary must be greater than or equal to the minimum",
    path: ["max"],
  });
export type SalaryRange = z.infer<typeof SalaryRange>;

/* ── Pagination ── */
export const PageQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PageQuery = z.infer<typeof PageQuery>;

export const PageMeta = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
  total: z.number().int().nonnegative().optional(),
});

/* ── Auth ── */
export const Email = z.string().trim().toLowerCase().email().max(254);
export const Password = z.string().min(10, "Use at least 10 characters").max(200);

export const RegisterInput = z.object({
  email: Email,
  password: Password,
  fullName: z.string().trim().min(2).max(120),
  kind: UserKind.default("candidate"),
  country: CountryCode.default("NG"),
  locale: z.string().min(2).max(12).default("en"),
  referralCode: z.string().max(40).optional(),
  acceptedTerms: z.literal(true),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  captchaToken: z.string().max(200).optional(),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  captchaToken: z.string().max(200).optional(),
  email: Email,
  password: z.string().min(1).max(200),
  totp: z.string().regex(/^\d{6}$/).optional(),
  recoveryCode: z.string().min(6).max(20).optional(),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const TokenPair = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int(),
  tokenType: z.literal("Bearer"),
});

export const SessionUser = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  kind: UserKind,
  tenantId: z.string().nullable(),
  permissions: z.array(z.string()),
  roles: z.array(z.string()),
  emailVerified: z.boolean(),
  mfaEnabled: z.boolean(),
  locale: z.string(),
  country: z.string(),
});
export type SessionUser = z.infer<typeof SessionUser>;

/* ── Jobs ── */
export const JobLocationInput = z.object({
  country: CountryCode,
  region: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  isRemote: z.boolean().default(false),
  remoteScope: z.enum(["worldwide", "region", "country"]).optional(),
});

export const ScreeningQuestion = z.object({
  id: z.string().max(40),
  label: z.string().min(1).max(300),
  type: z.enum(["text", "boolean", "single_select", "number"]),
  required: z.boolean().default(false),
  options: z.array(z.string().max(120)).max(20).optional(),
});

export const CreateJobInputBase = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(40).max(20000),
  summary: z.string().trim().max(300).optional(),
  employmentType: EmploymentType,
  arrangement: WorkArrangement,
  experienceLevel: ExperienceLevel.default("mid"),
  industry: z.string().max(80).optional(),
  occupation: z.string().max(120).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  locations: z.array(JobLocationInput).min(1).max(10),
  salary: SalaryRange.optional(),
  salaryVisible: z.boolean().default(true),
  visaSponsorship: z.boolean().default(false),
  relocationSupport: z.boolean().default(false),
  benefits: z.array(z.string().max(80)).max(40).default([]),
  requirements: z.array(z.string().max(400)).max(40).default([]),
  responsibilities: z.array(z.string().max(400)).max(40).default([]),
  preferredQualifications: z.array(z.string().max(400)).max(40).default([]),
  screeningQuestions: z.array(ScreeningQuestion).max(20).default([]),
  closesAt: z.string().datetime().optional(),
  visibility: z.enum(["public", "private", "invite_only"]).default("public"),
  applicationMode: z.enum(["internal", "external", "email", "quick_apply"]).default("quick_apply"),
  externalApplyUrl: z.string().url().max(500).optional(),
  isGraduateFriendly: z.boolean().default(false),
  accessibilityFriendly: z.boolean().default(false),
});
export const CreateJobInput = CreateJobInputBase.refine(
  (v) => v.applicationMode !== "external" || !!v.externalApplyUrl,
  { message: "externalApplyUrl is required for external applications", path: ["externalApplyUrl"] },
);
export type CreateJobInput = z.infer<typeof CreateJobInput>;

export const JobSearchQuery = z.object({
  q: z.string().trim().max(200).optional(),
  country: CountryCode.optional(),
  city: z.string().max(120).optional(),
  remote: z.enum(["true", "false"]).optional(),
  employmentType: z.string().max(120).optional(),
  experienceLevel: z.string().max(120).optional(),
  minSalary: z.coerce.number().int().nonnegative().optional(),
  currency: Currency.optional(),
  salaryPeriod: z.enum(["hour", "day", "week", "month", "year"]).optional(),
  visaSponsorship: z.enum(["true"]).optional(),
  graduateFriendly: z.enum(["true"]).optional(),
  postedWithinHours: z.coerce.number().int().min(1).max(8760).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  sort: z.enum(["relevance", "recent", "salary"]).default("relevance"),
});
export type JobSearchQuery = z.infer<typeof JobSearchQuery>;

/* ── Applications ── */
export const CreateApplicationInput = z.object({
  jobId: z.string().min(3),
  resumeDocumentId: z.string().optional(),
  coverLetter: z.string().max(8000).optional(),
  answers: z.array(z.object({
    questionId: z.string(),
    value: z.union([z.string(), z.number(), z.boolean()]),
  })).max(20).default([]),
  consent: z.literal(true),
  source: z.string().max(120).optional(),
});
export type CreateApplicationInput = z.infer<typeof CreateApplicationInput>;

/* ── Events (transactional outbox) ── */
export const EVENT_TYPES = [
  "user.registered",
  "user.verified",
  "candidate.profile.completed",
  "candidate.credential.verified",
  "student.career_passport.created",
  "university.student.registered",
  "university.cohort.graduated",
  "referral.invitation.created",
  "referral.conversion.completed",
  "employer.registered",
  "employer.verified",
  "job.created",
  "job.approved",
  "job.published",
  "job.updated",
  "job.expired",
  "job.closed",
  "application.submitted",
  "application.shortlisted",
  "application.rejected",
  "interview.scheduled",
  "assessment.completed",
  "offer.created",
  "offer.accepted",
  "employee.onboarding.requested",
  "subscription.activated",
  "payment.completed",
  "payment.failed",
  "feed.import.completed",
  "integration.failed",
  "security.incident.detected",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EventEnvelope = z.object({
  id: z.string(),
  type: z.string(),
  version: z.number().int().positive(),
  producer: z.string(),
  occurredAt: z.string(),
  tenantId: z.string().nullable(),
  aggregateType: z.string(),
  aggregateId: z.string(),
  traceId: z.string().nullable(),
  payload: z.record(z.unknown()),
});

export interface JobCard {
  id: string;
  title: string;
  companyName: string;
  companyLogoUrl: string | null;
  companyVerified: boolean;
  employmentType: EmploymentType;
  arrangement: WorkArrangement;
  experienceLevel: ExperienceLevel;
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
  featured: boolean;
}

export interface JobDetail extends JobCard {
  description: string;
  summary: string | null;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  locations: Array<{ country: string; region: string | null; city: string | null; isRemote: boolean }>;
  screeningQuestions: Array<{ id: string; label: string; type: string; required: boolean; options?: string[] }>;
  applicationMode: string;
  status: JobStatus;
  organisationId: string;
  slug: string;
  viewCount: number;
  applicationCount: number;
}

export interface FacetBucket { value: string; count: number }
export interface SearchFacets {
  employmentType: FacetBucket[];
  arrangement: FacetBucket[];
  experienceLevel: FacetBucket[];
  country: FacetBucket[];
  industry: FacetBucket[];
}

export interface ApiErrorBody {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  errors?: Array<{ path: string; message: string }>;
  requestId?: string;
}
