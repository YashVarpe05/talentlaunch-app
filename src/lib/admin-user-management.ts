import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import type { AdminUser } from "./admin";
import { hasBootstrapAdminAccess } from "./admin";
import { getAiUserUsage, type AiUserUsageDetail } from "./admin-ai";
import { classifyPaymentStatus } from "./admin-payments";
import { recordAdminAudit } from "./admin-config";
import { saveBaseResume, validateLinkedInUrl } from "./base-resume";
import { normalizeLinkedInIntelligenceProjection } from "./linkedin-intelligence";
import { scanGithubPublicProfile } from "./github-public-scan";
import { MAX_UPLOAD_BYTES } from "./limits";
import type { Plan } from "./plans";
import { getSubscriptionPlan, recordSubscriptionEvent } from "./pricing";
import { buildRuleReport, normalizeTargetRole } from "./resume-checker";
import { saveCheckerReport } from "./resume-checker-history";
import { extractResumeDocument } from "./resume-document-extractors";
import { normalizeResumeDocument } from "./resume-parser";
import { resumeDocumentToMarkdown } from "./resume-foundation";
import {
  extractResumeProfileLinks,
  normalizeGithubUrl,
  normalizeLinkedInUrl,
  normalizeResumeProfileLinks,
} from "./resume-links";
import { signResumeUrls } from "./resume-storage";
import { DEFAULT_BUILDER_SETTINGS } from "./resume-templates";
import { validateResumeUpload } from "./resume-upload-security";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

const USER_ID_PATTERN = /^[a-zA-Z0-9_:\-|]{3,200}$/;
const ACCOUNT_STATUSES = ["active", "deactivated", "suspended", "banned"] as const;
const USER_ROLES = ["user", "moderator", "admin"] as const;
const SUBSCRIPTION_STATUSES = ["inactive", "active", "trial", "past_due", "suspended", "cancelled", "expired"] as const;
const EXPERIENCE_LEVELS = ["student", "entry", "mid", "senior", "lead"] as const;
const RESUME_STATUSES = ["missing", "current", "needs_update"] as const;
const FEATURE_KEYS = [
  "resume_optimize",
  "resume_export",
  "linkedin",
  "application_kit",
  "interview_prep",
  "github_readme",
  "cover_letter",
] as const;
const SOCIAL_KEYS = [
  "portfolio",
  "personalWebsite",
  "twitter",
  "devto",
  "hashnode",
  "medium",
  "youtube",
  "kaggle",
  "leetcode",
  "codeforces",
  "hackerrank",
  "codechef",
] as const;

export type MutationResult = { ok: true; message?: string } | { ok: false; error: string };

export async function isAdminUserManagementReady(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase
    .from("app_users")
    .select("id, account_status, role, feature_overrides")
    .limit(1);
  return !error;
}

export type ManagedUserProfile = {
  id: string;
  email: string | null;
  name: string | null;
  username: string | null;
  phone: string | null;
  profilePictureUrl: string | null;
  bio: string | null;
  dateOfBirth: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  timezone: string | null;
  accountStatus: string;
  role: string;
  isAdmin: boolean;
  currentPlan: string;
  planExpiresAt: string | null;
  subscriptionStatus: string;
  planStartedAt: string | null;
  planRenewalAt: string | null;
  currentRole: string | null;
  company: string | null;
  college: string | null;
  degree: string | null;
  graduationYear: number | null;
  skills: string[];
  experienceLevel: string | null;
  careerInterests: string[];
  resumeStatus: string;
  linkedinUrl: string | null;
  githubUrl: string | null;
  githubUsername: string | null;
  socialLinks: Record<string, string>;
  additionalSocialLinks: { label: string; url: string }[];
  featureOverrides: Record<string, boolean>;
  subscriptionMetadata: Record<string, unknown>;
  preferences: Record<string, unknown>;
  githubScan: Record<string, unknown> | null;
  linkedinScan: Record<string, unknown> | null;
  githubScannedAt: string | null;
  linkedinScannedAt: string | null;
  baseResumeVersion: number;
  createdAt: string;
  updatedAt: string | null;
};

export type ClerkUserIdentity = {
  available: boolean;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  email: string | null;
  emailVerified: boolean | null;
  phone: string | null;
  phoneVerified: boolean | null;
  imageUrl: string | null;
  banned: boolean;
  locked: boolean;
  passwordEnabled: boolean;
  twoFactorEnabled: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  lastSignInAt: string | null;
  lastActiveAt: string | null;
};

export type ClerkSessionView = {
  id: string;
  status: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  browser: string | null;
  device: string | null;
  ipAddress: string | null;
  location: string | null;
};

export type AdminUserDetail = {
  profile: ManagedUserProfile;
  identity: ClerkUserIdentity;
  sessions: ClerkSessionView[];
  totals: Record<string, number>;
  baseResumes: Record<string, unknown>[];
  checkerReports: Record<string, unknown>[];
  legacyResumes: Record<string, unknown>[];
  applications: Record<string, unknown>[];
  applicationIntelligence: Record<string, unknown>[];
  applicationEvents: Record<string, unknown>[];
  applicationFollowUps: Record<string, unknown>[];
  applicationAttachments: Record<string, unknown>[];
  jobDescriptions: Record<string, unknown>[];
  githubIntegration: Record<string, unknown> | null;
  linkedinAudits: Record<string, unknown>[];
  portfolioAnalyses: Record<string, unknown>[];
  portfolioRecommendations: Record<string, unknown>[];
  unifiedProfiles: Record<string, unknown>[];
  profileSyncSuggestions: Record<string, unknown>[];
  careerMemorySnapshots: Record<string, unknown>[];
  careerGoals: Record<string, unknown>[];
  careerLearning: Record<string, unknown>[];
  interviewSessions: Record<string, unknown>[];
  recruiterShareRequests: Record<string, unknown>[];
  candidateSharingGrants: Record<string, unknown>[];
  generatedProjects: Record<string, unknown>[];
  projectTemplates: Record<string, unknown>[];
  projectUnlocks: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  paymentSummary: AdminUserPaymentSummary;
  usageEvents: Record<string, unknown>[];
  aiUsage: AiUserUsageDetail;
  auditLogs: Record<string, unknown>[];
  dataSources: AdminUserDataSource[];
  availability: Record<string, boolean>;
  loadedAt: string;
};

export type AdminUserPaymentSummary = {
  totalPayments: number;
  successfulPayments: number;
  pendingPayments: number;
  failedPayments: number;
  cancelledPayments: number;
  refundedPayments: number;
  revenueByCurrency: Record<string, number>;
};

export type AdminUserDataSource = {
  id: string;
  label: string;
  status: "live" | "partial" | "unavailable";
  detail: string;
  issue: "schema_missing" | "schema_outdated" | "permission_denied" | "query_failed" | "provider_unavailable" | null;
  availableDatasets: number;
  totalDatasets: number;
  recordCount: number | null;
  latestRecordAt: string | null;
};

type QueryResult = {
  data: Record<string, unknown>[] | null;
  error: { code?: string; message?: string } | null;
  count?: number | null;
  compatibility?: boolean;
};

type QueryHealth = {
  data?: unknown;
  error?: { code?: string; message?: string } | null;
  count?: number | null;
  compatibility?: boolean;
};

export function buildAdminUserPaymentSummary(rows: Record<string, unknown>[]): AdminUserPaymentSummary {
  const summary: AdminUserPaymentSummary = {
    totalPayments: rows.length,
    successfulPayments: 0,
    pendingPayments: 0,
    failedPayments: 0,
    cancelledPayments: 0,
    refundedPayments: 0,
    revenueByCurrency: {},
  };

  for (const row of rows) {
    const lifecycle = classifyPaymentStatus(
      String(row.status ?? "created"),
      row.refund_id ? String(row.refund_id) : null,
      row.refunded_at ? String(row.refunded_at) : null,
    );
    if (lifecycle === "successful") {
      summary.successfulPayments += 1;
      const currency = String(row.currency ?? "INR").toUpperCase();
      summary.revenueByCurrency[currency] = (summary.revenueByCurrency[currency] ?? 0) + (Number(row.final_amount ?? row.amount ?? 0) || 0);
    } else if (lifecycle === "refunded") {
      summary.refundedPayments += 1;
    } else if (lifecycle === "failed") {
      summary.failedPayments += 1;
    } else if (lifecycle === "cancelled") {
      summary.cancelledPayments += 1;
    } else {
      summary.pendingPayments += 1;
    }
  }

  return summary;
}

async function loadUserPayments(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  userId: string,
) {
  const paymentRows: Record<string, unknown>[] = [];
  const pageSize = 1_000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("payments")
      .select("id, plan_id, item_type, item_id, amount, final_amount, tax_amount, discount_amount, currency, status, provider, razorpay_order_id, razorpay_payment_id, refund_id, refunded_at, metadata, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      if (!isMissingSchemaError(error)) console.error("[admin-user-management] payment detail failed:", error.message);
      return {
        rows: [],
        summary: buildAdminUserPaymentSummary([]),
        error,
      };
    }
    const page = (data ?? []) as Record<string, unknown>[];
    paymentRows.push(...page);
    if (page.length < pageSize) break;
  }
  return {
    rows: paymentRows.slice(0, 50),
    summary: buildAdminUserPaymentSummary(paymentRows),
    error: null,
  };
}

const SOURCE_TIMESTAMP_FIELDS = [
  "updated_at",
  "generated_at",
  "occurred_at",
  "audited_at",
  "completed_at",
  "created_at",
  "uploaded_at",
  "due_at",
  "decided_at",
  "granted_at",
  "last_active_at",
] as const;

function sourceRecordCount(result: QueryHealth): number {
  if (typeof result.count === "number") return result.count;
  if (Array.isArray(result.data)) return result.data.length;
  return result.data ? 1 : 0;
}

function sourceLatestRecordAt(results: QueryHealth[]): string | null {
  let latest: { iso: string; time: number } | null = null;
  for (const result of results) {
    const records = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
    for (const value of records) {
      if (!value || typeof value !== "object") continue;
      const record = value as Record<string, unknown>;
      for (const field of SOURCE_TIMESTAMP_FIELDS) {
        if (typeof record[field] !== "string") continue;
        const time = Date.parse(record[field]);
        if (Number.isFinite(time) && (!latest || time > latest.time)) {
          latest = { iso: new Date(time).toISOString(), time };
        }
      }
    }
  }
  return latest?.iso ?? null;
}

function sourceIssue(results: QueryHealth[]): AdminUserDataSource["issue"] {
  const errors = results.flatMap((result) => result.error ? [result.error] : []);
  if (errors.some((error) => error.code === "42501")) return "permission_denied";
  if (errors.some((error) => isMissingSchemaError(error))) return "schema_missing";
  if (errors.length) return "query_failed";
  if (results.some((result) => result.compatibility)) return "schema_outdated";
  return null;
}

export function buildAdminUserDataSource(
  id: string,
  label: string,
  results: QueryHealth[],
  liveDetail: string,
): AdminUserDataSource {
  const available = results.filter((result) => !result.error);
  const issue = sourceIssue(results);
  const status = available.length === 0
    ? "unavailable"
    : available.length < results.length || results.some((result) => result.compatibility)
      ? "partial"
      : "live";
  const recordCount = available.reduce((total, result) => total + sourceRecordCount(result), 0);
  const detail = status === "live"
    ? `${liveDetail} ${recordCount.toLocaleString()} record(s) available.`
    : status === "partial"
      ? issue === "schema_outdated"
        ? `${liveDetail} Compatibility schema is active; newer fields require the current migration.`
        : `${available.length} of ${results.length} datasets loaded with ${recordCount.toLocaleString()} available record(s). Missing values are not inferred.`
      : `No datasets loaded. Missing values are not presented as zero.`;
  return {
    id,
    label,
    status,
    detail,
    issue,
    availableDatasets: available.length,
    totalDatasets: results.length,
    recordCount,
    latestRecordAt: sourceLatestRecordAt(available),
  };
}

async function loadUserInterviewSessions(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  userId: string,
): Promise<QueryResult> {
  const current = await supabase
    .from("resume_interview_sessions")
    .select("id, checker_report_id, application_id, resume_version_id, resume_variant_id, profile_version_id, memory_snapshot_id, target_role, company, interview_type, difficulty, status, resume_snapshot, report_snapshot, questions, answers, context_snapshot, plan, readiness, metrics, final_report, source_fingerprint, metadata, completed_at, created_at, updated_at", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (!current.error || !isMissingSchemaError(current.error)) return current as QueryResult;

  const compatibility = await supabase
    .from("resume_interview_sessions")
    .select("id, checker_report_id, target_role, status, resume_snapshot, report_snapshot, questions, answers, final_report, metadata, completed_at, created_at, updated_at", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  return { ...(compatibility as QueryResult), compatibility: !compatibility.error };
}

async function loadUserAuditLogs(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  userId: string,
): Promise<QueryResult> {
  const current = await supabase
    .from("admin_audit_logs")
    .select("id, admin_user_id, affected_user_id, action, module, target_type, target_id, reason, previous_value, new_value, ip_address, browser, device, session_id, request_id, success, severity, method, feature, metadata, created_at", { count: "exact" })
    .eq("affected_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (!current.error || !isMissingSchemaError(current.error)) return current as QueryResult;

  const compatibility = await supabase
    .from("admin_audit_logs")
    .select("id, admin_user_id, action, target_type, target_id, metadata, created_at", { count: "exact" })
    .eq("target_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  return { ...(compatibility as QueryResult), compatibility: !compatibility.error };
}

function textValue(value: unknown, max: number): string | null {
  const result = String(value ?? "").replace(/\s+/g, " ").trim();
  return result ? result.slice(0, max) : null;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function stringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

function booleanRecord(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
  );
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function additionalLinks(value: unknown): { label: string; url: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = objectRecord(item);
    return typeof row.label === "string" && typeof row.url === "string"
      ? [{ label: row.label, url: row.url }]
      : [];
  });
}

function isoFromTimestamp(value: number | null | undefined): string | null {
  return typeof value === "number" && Number.isFinite(value) ? new Date(value).toISOString() : null;
}

function normalizeProfile(row: Record<string, unknown>): ManagedUserProfile {
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    name: row.name ? String(row.name) : null,
    username: row.username ? String(row.username) : null,
    phone: row.phone ? String(row.phone) : null,
    profilePictureUrl: row.profile_picture_url ? String(row.profile_picture_url) : null,
    bio: row.bio ? String(row.bio) : null,
    dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : null,
    country: row.country ? String(row.country) : null,
    state: row.state ? String(row.state) : null,
    city: row.city ? String(row.city) : null,
    timezone: row.timezone ? String(row.timezone) : null,
    accountStatus: String(row.account_status ?? "active"),
    role: String(row.role ?? (row.is_admin === true ? "admin" : "user")),
    isAdmin: row.is_admin === true,
    currentPlan: String(row.current_plan ?? "free"),
    planExpiresAt: row.plan_expires_at ? String(row.plan_expires_at) : null,
    subscriptionStatus: String(row.subscription_status ?? (row.current_plan === "free" ? "inactive" : "active")),
    planStartedAt: row.plan_started_at ? String(row.plan_started_at) : null,
    planRenewalAt: row.plan_renewal_at ? String(row.plan_renewal_at) : null,
    currentRole: row.current_role ? String(row.current_role) : null,
    company: row.company ? String(row.company) : null,
    college: row.college ? String(row.college) : null,
    degree: row.degree ? String(row.degree) : null,
    graduationYear: row.graduation_year == null ? null : Number(row.graduation_year),
    skills: stringArray(row.skills),
    experienceLevel: row.experience_level ? String(row.experience_level) : null,
    careerInterests: stringArray(row.career_interests),
    resumeStatus: String(row.resume_status ?? "missing"),
    linkedinUrl: row.linkedin_url ? String(row.linkedin_url) : null,
    githubUrl: row.github_url ? String(row.github_url) : null,
    githubUsername: row.github_username ? String(row.github_username) : null,
    socialLinks: stringRecord(row.social_links),
    additionalSocialLinks: additionalLinks(row.additional_social_links),
    featureOverrides: booleanRecord(row.feature_overrides),
    subscriptionMetadata: objectRecord(row.subscription_metadata),
    preferences: objectRecord(row.preferences),
    githubScan: row.github_scan ? objectRecord(row.github_scan) : null,
    linkedinScan: row.linkedin_scan ? objectRecord(row.linkedin_scan) : null,
    githubScannedAt: row.github_scanned_at ? String(row.github_scanned_at) : null,
    linkedinScannedAt: row.linkedin_scanned_at ? String(row.linkedin_scanned_at) : null,
    baseResumeVersion: Number(row.base_resume_version ?? 0),
    createdAt: String(row.created_at),
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

async function loadClerkUser(userId: string): Promise<{ identity: ClerkUserIdentity; sessions: ClerkSessionView[] }> {
  const unavailable: ClerkUserIdentity = {
    available: false,
    firstName: null,
    lastName: null,
    username: null,
    email: null,
    emailVerified: null,
    phone: null,
    phoneVerified: null,
    imageUrl: null,
    banned: false,
    locked: false,
    passwordEnabled: false,
    twoFactorEnabled: false,
    createdAt: null,
    updatedAt: null,
    lastSignInAt: null,
    lastActiveAt: null,
  };
  try {
    const client = await clerkClient();
    const [user, sessionPage] = await Promise.all([
      client.users.getUser(userId),
      client.sessions.getSessionList({ userId, limit: 25 }),
    ]);
    const email = user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId) ?? user.emailAddresses[0];
    const phone = user.phoneNumbers.find((entry) => entry.id === user.primaryPhoneNumberId) ?? user.phoneNumbers[0];
    return {
      identity: {
        available: true,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: email?.emailAddress ?? null,
        emailVerified: email ? email.verification?.status === "verified" : null,
        phone: phone?.phoneNumber ?? null,
        phoneVerified: phone ? phone.verification?.status === "verified" : null,
        imageUrl: user.imageUrl || null,
        banned: user.banned,
        locked: user.locked,
        passwordEnabled: user.passwordEnabled,
        twoFactorEnabled: user.twoFactorEnabled,
        createdAt: isoFromTimestamp(user.createdAt),
        updatedAt: isoFromTimestamp(user.updatedAt),
        lastSignInAt: isoFromTimestamp(user.lastSignInAt),
        lastActiveAt: isoFromTimestamp(user.lastActiveAt),
      },
      sessions: sessionPage.data.map((session) => {
        const activity = session.latestActivity;
        return {
          id: session.id,
          status: session.status,
          createdAt: new Date(session.createdAt).toISOString(),
          lastActiveAt: new Date(session.lastActiveAt).toISOString(),
          expiresAt: new Date(session.expireAt).toISOString(),
          browser: activity?.browserName
            ? `${activity.browserName}${activity.browserVersion ? ` ${activity.browserVersion}` : ""}`
            : null,
          device: activity?.deviceType ?? null,
          ipAddress: activity?.ipAddress ?? null,
          location: [activity?.city, activity?.country].filter(Boolean).join(", ") || null,
        };
      }),
    };
  } catch (error) {
    console.error("[admin-user-management] Clerk detail failed:", error);
    return { identity: unavailable, sessions: [] };
  }
}

function rows(result: QueryResult): Record<string, unknown>[] {
  if (result.error && !isMissingSchemaError(result.error)) {
    console.error("[admin-user-management] detail query failed:", result.error.message);
  }
  return result.data ?? [];
}

export async function getAdminUserDetail(
  userId: string,
): Promise<{ detail: AdminUserDetail | null; error: string | null }> {
  if (!USER_ID_PATTERN.test(userId)) return { detail: null, error: "Invalid user id." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { detail: null, error: "Supabase is not configured." };

  const profileResult = await supabase.from("app_users").select("*").eq("id", userId).maybeSingle();
  if (profileResult.error || !profileResult.data) {
    return {
      detail: null,
      error: isMissingSchemaError(profileResult.error)
        ? "Apply the admin user management migration, then reload this page."
        : "User was not found in the Talent Launch database.",
    };
  }

  const [clerk, base, checker, legacy, applications, applicationIntelligence, applicationEvents, applicationFollowUps, applicationAttachments, jds, github, linkedin, portfolioAnalyses, portfolioRecommendations, unifiedProfiles, profileSuggestions, careerMemorySnapshots, careerGoals, careerLearning, interviewSessions, recruiterShareRequests, candidateSharingGrants, projects, templates, unlocks, paymentData, usage, aiUsage, audits] =
    await Promise.all([
      loadClerkUser(userId),
      supabase.from("base_resumes").select("id, version, original_name, file_path, file_mime, file_size, parsed_data, report, overall_score, target_role, links, github_scan, linkedin_scan, is_current, uploaded_at, updated_at", { count: "exact" }).eq("user_id", userId).order("version", { ascending: false }).limit(50),
      supabase.from("resume_checker_reports").select("id, original_name, report, overall_score, report_pdf_path, metadata, created_at, updated_at", { count: "exact" }).eq("user_id", userId).order("updated_at", { ascending: false }).limit(50),
      supabase.from("resumes").select("id, jd_id, original_name, storage_path, optimized_path, parsed_data, ats_score, match_breakdown, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("applications").select("id, company, role_title, department, location, employment_type, salary_min, salary_max, salary_currency, salary_period, recruiter_name, recruiter_email, recruiter_phone, recruiter_url, jd_text, status, stage_key, priority, application_date, application_source, deadline, offer_expires_at, notes, kit, interview_prep, intelligence, intelligence_version, match_score, ats_score, metadata, resume_version_id, portfolio_analysis_id, created_at, updated_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("application_intelligence_snapshots").select("id, application_id, version_number, overall_score, resume_score, confidence_score, intelligence_json, generated_at", { count: "exact" }).eq("user_id", userId).order("generated_at", { ascending: false }).limit(50),
      supabase.from("application_events").select("id, application_id, event_type, title, summary, occurred_at, metadata, created_at", { count: "exact" }).eq("user_id", userId).order("occurred_at", { ascending: false }).limit(100),
      supabase.from("application_follow_ups").select("id, application_id, kind, title, reason, due_at, status, completed_at, notified_at, created_at", { count: "exact" }).eq("user_id", userId).order("due_at", { ascending: false }).limit(100),
      supabase.from("application_attachments").select("id, application_id, original_name, mime_type, byte_size, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("job_descriptions").select("id, company, title, category, raw_text, parsed_data, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("github_integrations").select("id, github_username, profile_score, repo_count, audit_gaps, audited_at, created_at").eq("user_id", userId).maybeSingle(),
      supabase.from("linkedin_audits").select("id, jd_id, storage_path, score, checklist, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("portfolio_analyses").select("id, version_number, portfolio_url, overall_score, performance_score, seo_score, accessibility_score, project_quality_score, lighthouse_status, analysis_json, generated_at", { count: "exact" }).eq("user_id", userId).order("generated_at", { ascending: false }).limit(30),
      supabase.from("portfolio_recommendations").select("id, analysis_id, category, priority, status, recommendation_json, decision_reason, decided_at, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
      supabase.from("unified_career_profile_versions").select("id, version_number, resume_id, resume_version_id, completeness_score, conflict_count, suggestion_count, profile_json, generated_at", { count: "exact" }).eq("user_id", userId).order("version_number", { ascending: false }).limit(30),
      supabase.from("profile_sync_suggestions").select("id, profile_version_id, suggestion_key, target_source, operation, status, suggestion_json, decision_reason, decided_at, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
      supabase.from("career_memory_snapshots").select("id, version_number, graph_health, career_growth, memory_json, generated_at", { count: "exact" }).eq("user_id", userId).order("version_number", { ascending: false }).limit(30),
      supabase.from("career_goal_versions").select("id, goal_id, version_number, goal_json, is_current, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
      supabase.from("career_learning_versions").select("id, learning_id, version_number, learning_json, is_current, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
      loadUserInterviewSessions(supabase, userId),
      supabase.from("recruiter_share_requests").select("id, workspace_id, job_id, requested_scopes, message, status, decided_at, expires_at, created_at", { count: "exact" }).eq("candidate_user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("candidate_sharing_grants").select("id, workspace_id, request_id, scopes, status, consent_version, granted_at, revoked_at, expires_at, updated_at", { count: "exact" }).eq("candidate_user_id", userId).order("updated_at", { ascending: false }).limit(50),
      supabase.from("generated_projects").select("id, template_ref, admin_template_id, repo_name, repo_url, category, skills, pushed_files, commit_sha, mock, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("admin_project_templates").select("id, name, title, category, tags, visibility, is_active, created_at, updated_at", { count: "exact" }).eq("owner_user_id", userId).order("created_at", { ascending: false }).limit(50),
      supabase.from("project_unlocks").select("id, template_ref, admin_template_id, payment_id, amount, currency, source, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      loadUserPayments(supabase, userId),
      supabase.from("usage_events").select("id, feature, created_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
      getAiUserUsage(userId, "30d"),
      loadUserAuditLogs(supabase, userId),
    ]);

  const rawBaseRows = rows(base as QueryResult);
  const rawLegacyRows = rows(legacy as QueryResult);
  const signedUrls = await signResumeUrls([
    ...rawBaseRows.map((row) => row.file_path),
    ...rawLegacyRows.flatMap((row) => [row.storage_path, row.optimized_path]),
  ].filter((path): path is string => typeof path === "string" && Boolean(path)));
  const baseRows = rawBaseRows.map((row) => ({
      ...row,
      file_url: typeof row.file_path === "string" ? signedUrls.get(row.file_path) ?? null : null,
    }));
  const legacyRows = rawLegacyRows.map((row) => ({
      ...row,
      original_url: typeof row.storage_path === "string" ? signedUrls.get(row.storage_path) ?? null : null,
      optimized_url: typeof row.optimized_path === "string" ? signedUrls.get(row.optimized_path) ?? null : null,
    }));
  const loadedAt = new Date().toISOString();
  const identityLatest = sourceLatestRecordAt([{
    data: [
      { updated_at: clerk.identity.updatedAt, last_active_at: clerk.identity.lastActiveAt },
      ...clerk.sessions.map((session) => ({ created_at: session.createdAt, last_active_at: session.lastActiveAt })),
    ],
  }]);
  const aiLatest = sourceLatestRecordAt([{ data: aiUsage.recentRequests.map((request) => ({ created_at: request.createdAt })) }]);

  return {
    error: null,
    detail: {
      profile: normalizeProfile(profileResult.data as Record<string, unknown>),
      identity: clerk.identity,
      sessions: clerk.sessions,
      totals: {
        baseResumes: base.count ?? baseRows.length,
        checkerReports: checker.count ?? checker.data?.length ?? 0,
        resumes: legacy.count ?? legacyRows.length,
        applications: applications.count ?? applications.data?.length ?? 0,
        applicationIntelligence: applicationIntelligence.count ?? applicationIntelligence.data?.length ?? 0,
        applicationEvents: applicationEvents.count ?? applicationEvents.data?.length ?? 0,
        applicationFollowUps: applicationFollowUps.count ?? applicationFollowUps.data?.length ?? 0,
        applicationAttachments: applicationAttachments.count ?? applicationAttachments.data?.length ?? 0,
        jobDescriptions: jds.count ?? jds.data?.length ?? 0,
        linkedinAudits: linkedin.count ?? linkedin.data?.length ?? 0,
        portfolioAnalyses: portfolioAnalyses.count ?? portfolioAnalyses.data?.length ?? 0,
        portfolioRecommendations: portfolioRecommendations.count ?? portfolioRecommendations.data?.length ?? 0,
        unifiedProfiles: unifiedProfiles.count ?? unifiedProfiles.data?.length ?? 0,
        profileSyncSuggestions: profileSuggestions.count ?? profileSuggestions.data?.length ?? 0,
        careerMemorySnapshots: careerMemorySnapshots.count ?? careerMemorySnapshots.data?.length ?? 0,
        careerGoals: careerGoals.count ?? careerGoals.data?.length ?? 0,
        careerLearning: careerLearning.count ?? careerLearning.data?.length ?? 0,
        interviewSessions: interviewSessions.count ?? interviewSessions.data?.length ?? 0,
        recruiterShareRequests: recruiterShareRequests.count ?? recruiterShareRequests.data?.length ?? 0,
        candidateSharingGrants: candidateSharingGrants.count ?? candidateSharingGrants.data?.length ?? 0,
        generatedProjects: projects.count ?? projects.data?.length ?? 0,
        projectTemplates: templates.count ?? templates.data?.length ?? 0,
        projectUnlocks: unlocks.count ?? unlocks.data?.length ?? 0,
        payments: paymentData.summary.totalPayments,
        usageEvents: usage.count ?? usage.data?.length ?? 0,
        auditLogs: audits.count ?? audits.data?.length ?? 0,
      },
      baseResumes: baseRows,
      checkerReports: rows(checker as QueryResult),
      legacyResumes: legacyRows,
      applications: rows(applications as QueryResult),
      applicationIntelligence: rows(applicationIntelligence as QueryResult),
      applicationEvents: rows(applicationEvents as QueryResult),
      applicationFollowUps: rows(applicationFollowUps as QueryResult),
      applicationAttachments: rows(applicationAttachments as QueryResult),
      jobDescriptions: rows(jds as QueryResult),
      githubIntegration: github.data ? (github.data as Record<string, unknown>) : null,
      linkedinAudits: rows(linkedin as QueryResult),
      portfolioAnalyses: rows(portfolioAnalyses as QueryResult),
      portfolioRecommendations: rows(portfolioRecommendations as QueryResult),
      unifiedProfiles: rows(unifiedProfiles as QueryResult),
      profileSyncSuggestions: rows(profileSuggestions as QueryResult),
      careerMemorySnapshots: rows(careerMemorySnapshots as QueryResult),
      careerGoals: rows(careerGoals as QueryResult),
      careerLearning: rows(careerLearning as QueryResult),
      interviewSessions: rows(interviewSessions as QueryResult),
      recruiterShareRequests: rows(recruiterShareRequests as QueryResult),
      candidateSharingGrants: rows(candidateSharingGrants as QueryResult),
      generatedProjects: rows(projects as QueryResult),
      projectTemplates: rows(templates as QueryResult),
      projectUnlocks: rows(unlocks as QueryResult),
      payments: paymentData.rows,
      paymentSummary: paymentData.summary,
      usageEvents: rows(usage as QueryResult),
      aiUsage,
      auditLogs: rows(audits as QueryResult),
      dataSources: [
        {
          id: "identity",
          label: "Clerk identity",
          status: clerk.identity.available ? "live" : "unavailable",
          detail: clerk.identity.available ? "Identity and recent sessions loaded from Clerk." : "Clerk identity or session data is unavailable.",
          issue: clerk.identity.available ? null : "provider_unavailable",
          availableDatasets: clerk.identity.available ? 1 : 0,
          totalDatasets: 1,
          recordCount: null,
          latestRecordAt: identityLatest,
        },
        buildAdminUserDataSource("resume", "Resume records", [base, checker, legacy], "Base Resume, reports, and legacy records loaded."),
        buildAdminUserDataSource("applications", "Application records", [applications, applicationIntelligence, applicationEvents, applicationFollowUps, applicationAttachments, jds], "Applications, evidence, events, and job descriptions loaded."),
        buildAdminUserDataSource("career", "Career evidence", [github, linkedin, portfolioAnalyses, portfolioRecommendations, unifiedProfiles, profileSuggestions, careerMemorySnapshots, careerGoals, careerLearning], "Connected evidence and Career OS records loaded."),
        buildAdminUserDataSource("interviews", "Interview records", [interviewSessions], "Interview sessions loaded."),
        buildAdminUserDataSource("billing", "Billing records", [{ data: paymentData.rows, count: paymentData.summary.totalPayments, error: paymentData.error }], "Lifetime payment totals loaded from the complete user ledger."),
        {
          id: "ai",
          label: "AI usage",
          status: aiUsage.ready ? "live" : "unavailable",
          detail: aiUsage.ready ? "Thirty-day request, token, cost, and latency metrics loaded." : (aiUsage.error ?? "AI usage is unavailable."),
          issue: aiUsage.ready ? null : "provider_unavailable",
          availableDatasets: aiUsage.ready ? 1 : 0,
          totalDatasets: 1,
          recordCount: aiUsage.ready ? aiUsage.metrics.requests : null,
          latestRecordAt: aiLatest,
        },
        buildAdminUserDataSource("audit", "Admin audit", [audits], "Immutable admin actions targeting this user loaded."),
      ],
      availability: {
        clerk: clerk.identity.available,
        baseResumes: !base.error,
        checkerReports: !checker.error,
        resumes: !legacy.error,
        applications: !applications.error,
        applicationIntelligence: !applicationIntelligence.error,
        applicationEvents: !applicationEvents.error,
        applicationFollowUps: !applicationFollowUps.error,
        applicationAttachments: !applicationAttachments.error,
        jobDescriptions: !jds.error,
        githubIntegration: !github.error,
        linkedinAudits: !linkedin.error,
        portfolioAnalyses: !portfolioAnalyses.error,
        portfolioRecommendations: !portfolioRecommendations.error,
        unifiedProfiles: !unifiedProfiles.error,
        profileSyncSuggestions: !profileSuggestions.error,
        careerMemorySnapshots: !careerMemorySnapshots.error,
        careerGoals: !careerGoals.error,
        careerLearning: !careerLearning.error,
        interviewSessions: !interviewSessions.error,
        recruiterShareRequests: !recruiterShareRequests.error,
        candidateSharingGrants: !candidateSharingGrants.error,
        generatedProjects: !projects.error,
        projectTemplates: !templates.error,
        projectUnlocks: !unlocks.error,
        payments: !paymentData.error,
        usageEvents: !usage.error,
        aiUsage: aiUsage.ready,
        auditLogs: !audits.error,
      },
      loadedAt,
    },
  };
}

export function buildFieldChanges(
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, { previous: unknown; next: unknown }> {
  return Object.fromEntries(
    Object.entries(patch)
      .filter(([key, value]) => JSON.stringify(before[key] ?? null) !== JSON.stringify(value ?? null))
      .map(([key, value]) => [key, { previous: before[key] ?? null, next: value ?? null }]),
  );
}

async function updateAppUser(
  admin: AdminUser,
  targetUserId: string,
  action: string,
  patch: Record<string, unknown>,
  auditMetadata: Record<string, unknown> = {},
): Promise<MutationResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: before, error: readError } = await supabase.from("app_users").select("*").eq("id", targetUserId).maybeSingle();
  if (readError || !before) return { ok: false, error: "Could not load the target user." };
  const changes = buildFieldChanges(before as Record<string, unknown>, patch);
  if (Object.keys(changes).length === 0) return { ok: true, message: "No changes were needed." };
  const { data, error } = await supabase
    .from("app_users")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", targetUserId)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("[admin-user-management] user update failed:", error?.message);
    return { ok: false, error: "Could not save the user. Apply the latest migration and retry." };
  }
  await recordAdminAudit(admin.id, action, "user", targetUserId, { changes, ...auditMetadata });
  return { ok: true };
}

function validUserId(userId: string): MutationResult | null {
  return USER_ID_PATTERN.test(userId) ? null : { ok: false, error: "Target user id is not valid." };
}

function commaList(value: string, maxItems = 50): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value.split(/[,\n]/).map((entry) => entry.trim()).filter(Boolean)) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item.slice(0, 80));
    }
    if (result.length >= maxItems) break;
  }
  return result;
}

function httpUrl(value: string, label: string): { value: string | null; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!["http:", "https:"].includes(parsed.protocol)) return { value: null, error: `${label} must use HTTP or HTTPS.` };
    return { value: parsed.toString().replace(/\/$/, "").slice(0, 500) };
  } catch {
    return { value: null, error: `${label} must be a valid URL.` };
  }
}

function optionalDate(value: string, label: string): { value: string | null; error?: string } {
  if (!value.trim()) return { value: null };
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { value: null, error: `${label} must be a valid date.` }
    : { value: date.toISOString() };
}

export async function updateAdminUserBasic(
  admin: AdminUser,
  targetUserId: string,
  input: Record<string, string>,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const firstName = textValue(input.firstName, 80) ?? "";
  const lastName = textValue(input.lastName, 80) ?? "";
  const username = textValue(input.username, 64);
  if (username && !/^[a-zA-Z0-9_-]{3,64}$/.test(username)) {
    return { ok: false, error: "Username must be 3-64 letters, numbers, underscores, or dashes." };
  }
  const avatar = httpUrl(input.profilePictureUrl ?? "", "Profile picture URL");
  if (avatar.error) return { ok: false, error: avatar.error };
  const dateOfBirth = input.dateOfBirth?.trim() || null;
  if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    return { ok: false, error: "Date of birth must be a valid date." };
  }
  const timezone = textValue(input.timezone, 80);
  if (timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
    } catch {
      return { ok: false, error: "Time zone must be a valid IANA time zone, for example Asia/Kolkata." };
    }
  }

  try {
    const client = await clerkClient();
    const before = await client.users.getUser(targetUserId);
    await client.users.updateUser(targetUserId, {
      firstName,
      lastName,
      ...(username ? { username } : {}),
    });
    await recordAdminAudit(admin.id, "user.identity.updated", "user", targetUserId, {
      changes: {
        firstName: { previous: before.firstName, next: firstName || null },
        lastName: { previous: before.lastName, next: lastName || null },
        ...(username ? { username: { previous: before.username, next: username } } : {}),
      },
    });
  } catch (error) {
    console.error("[admin-user-management] Clerk identity update failed:", error);
    return { ok: false, error: "Clerk could not update the identity fields. Check the username setting and API key." };
  }

  return updateAppUser(admin, targetUserId, "user.profile.updated", {
    name: [firstName, lastName].filter(Boolean).join(" ") || null,
    username,
    phone: textValue(input.phone, 40),
    profile_picture_url: avatar.value,
    bio: textValue(input.bio, 1000),
    date_of_birth: dateOfBirth,
    country: textValue(input.country, 80),
    state: textValue(input.state, 80),
    city: textValue(input.city, 80),
    timezone,
  });
}

export async function updateAdminUserProfessional(
  admin: AdminUser,
  targetUserId: string,
  input: Record<string, string>,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const graduationYear = input.graduationYear?.trim() ? Number(input.graduationYear) : null;
  if (graduationYear != null && (!Number.isInteger(graduationYear) || graduationYear < 1950 || graduationYear > 2200)) {
    return { ok: false, error: "Graduation year must be between 1950 and 2200." };
  }
  const experienceLevel = input.experienceLevel || null;
  if (experienceLevel && !EXPERIENCE_LEVELS.includes(experienceLevel as (typeof EXPERIENCE_LEVELS)[number])) {
    return { ok: false, error: "Experience level is not valid." };
  }
  const resumeStatus = input.resumeStatus || "missing";
  if (!RESUME_STATUSES.includes(resumeStatus as (typeof RESUME_STATUSES)[number])) {
    return { ok: false, error: "Resume status is not valid." };
  }
  return updateAppUser(admin, targetUserId, "user.professional.updated", {
    current_role: textValue(input.currentRole, 160),
    company: textValue(input.company, 160),
    college: textValue(input.college, 200),
    degree: textValue(input.degree, 200),
    graduation_year: graduationYear,
    skills: commaList(input.skills ?? ""),
    experience_level: experienceLevel,
    career_interests: commaList(input.careerInterests ?? ""),
    resume_status: resumeStatus,
  });
}

function parseAdditionalSocialLinks(value: string): { rows?: { label: string; url: string }[]; error?: string } {
  const result: { label: string; url: string }[] = [];
  for (const line of value.split("\n").map((entry) => entry.trim()).filter(Boolean)) {
    const [rawLabel, ...urlParts] = line.split("|");
    const label = textValue(rawLabel, 60);
    const url = httpUrl(urlParts.join("|").trim(), label ?? "Additional link");
    if (!label || !urlParts.length || url.error || !url.value) {
      return { error: "Additional links must use: Label | https://example.com" };
    }
    result.push({ label, url: url.value });
    if (result.length >= 20) break;
  }
  return { rows: result };
}

export async function updateAdminUserLinks(
  admin: AdminUser,
  targetUserId: string,
  input: Record<string, string>,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const linkedin = input.linkedinUrl?.trim() ? normalizeLinkedInUrl(input.linkedinUrl) : null;
  const github = input.githubUrl?.trim() ? normalizeGithubUrl(input.githubUrl) : null;
  if (input.linkedinUrl?.trim() && !linkedin) return { ok: false, error: "LinkedIn URL must be a public linkedin.com/in/... profile." };
  if (input.githubUrl?.trim() && !github) return { ok: false, error: "GitHub URL must be a github.com/username profile." };

  const socialLinks: Record<string, string> = {};
  for (const key of SOCIAL_KEYS) {
    const normalized = httpUrl(input[key] ?? "", key);
    if (normalized.error) return { ok: false, error: normalized.error };
    if (normalized.value) socialLinks[key] = normalized.value;
  }
  const extra = parseAdditionalSocialLinks(input.additionalSocialLinks ?? "");
  if (extra.error) return { ok: false, error: extra.error };
  const normalizedLinks = normalizeResumeProfileLinks({ linkedin, github });
  const result = await updateAppUser(admin, targetUserId, "user.links.updated", {
    linkedin_url: normalizedLinks.linkedin?.url ?? null,
    github_url: normalizedLinks.github?.url ?? null,
    github_username: normalizedLinks.github?.username ?? null,
    social_links: socialLinks,
    additional_social_links: extra.rows ?? [],
    github_scan: null,
    github_scanned_at: null,
    linkedin_scan: null,
    linkedin_scanned_at: null,
  });
  if (!result.ok) return result;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase
      .from("base_resumes")
      .update({ links: normalizedLinks, github_scan: null, linkedin_scan: null, updated_at: new Date().toISOString() })
      .eq("user_id", targetUserId)
      .eq("is_current", true);
  }
  return result;
}

export async function updateAdminUserAccess(
  admin: AdminUser,
  targetUserId: string,
  input: Record<string, string>,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const role = input.role;
  if (!USER_ROLES.includes(role as (typeof USER_ROLES)[number])) return { ok: false, error: "Role is not valid." };
  if (admin.id === targetUserId && role !== "admin" && !hasBootstrapAdminAccess(admin)) {
    return { ok: false, error: "You cannot remove your own admin role unless bootstrap env still grants access." };
  }
  const featureOverrides: Record<string, boolean> = {};
  for (const feature of FEATURE_KEYS) {
    if (input[feature] === "enabled") featureOverrides[feature] = true;
    if (input[feature] === "disabled") featureOverrides[feature] = false;
  }
  return updateAppUser(admin, targetUserId, "user.access.updated", {
    role,
    is_admin: role === "admin",
    feature_overrides: featureOverrides,
  });
}

export async function updateAdminUserSubscription(
  admin: AdminUser,
  targetUserId: string,
  input: Record<string, string>,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const plan = input.plan as Plan;
  const configuredPlan = await getSubscriptionPlan(plan);
  if (!configuredPlan || configuredPlan.status === "archived") return { ok: false, error: "Plan is not valid." };
  const status = input.subscriptionStatus;
  if (!SUBSCRIPTION_STATUSES.includes(status as (typeof SUBSCRIPTION_STATUSES)[number])) {
    return { ok: false, error: "Subscription status is not valid." };
  }
  const started = optionalDate(input.planStartedAt ?? "", "Start date");
  const expires = optionalDate(input.planExpiresAt ?? "", "Expiry date");
  const renewal = optionalDate(input.planRenewalAt ?? "", "Renewal date");
  const dateError = started.error ?? expires.error ?? renewal.error;
  if (dateError) return { ok: false, error: dateError };
  const supabase = getSupabaseAdmin();
  const { data: currentUser } = supabase
    ? await supabase.from("app_users").select("current_plan, subscription_status, subscription_metadata").eq("id", targetUserId).maybeSingle()
    : { data: null };
  const previousPlan = String(currentUser?.current_plan ?? "free");
  const result = await updateAppUser(admin, targetUserId, "user.subscription.updated", {
    current_plan: plan,
    subscription_status: status,
    plan_started_at: started.value,
    plan_expires_at: expires.value,
    plan_renewal_at: renewal.value,
    subscription_metadata: {
      ...(currentUser?.subscription_metadata && typeof currentUser.subscription_metadata === "object" ? currentUser.subscription_metadata : {}),
      coupon: textValue(input.coupon, 80),
      referral: textValue(input.referral, 160),
      note: textValue(input.billingNote, 500),
      autoRenew: input.autoRenew === "true",
      nextBillingAmount: Math.max(0, Number(input.nextBillingAmount) || 0),
      complimentary: input.complimentary === "true",
    },
  }, { reason: textValue(input.reason, 500), module: "subscriptions" });
  const previousStatus = String(currentUser?.subscription_status ?? "inactive");
  if (result.ok && (previousPlan !== plan || previousStatus !== status)) {
    const oldPlan = await getSubscriptionPlan(previousPlan);
    const eventType = status === "cancelled"
      ? "cancel"
      : status === "expired"
        ? "expired"
        : status === "suspended"
          ? "suspended"
        : status === "trial"
          ? "trial_started"
          : status === "active" && ["inactive", "cancelled", "expired", "suspended"].includes(previousStatus)
            ? "reactivate"
          : previousPlan === plan
            ? "renewed"
            : plan === "free"
              ? "cancel"
              : configuredPlan.displayOrder >= (oldPlan?.displayOrder ?? 0)
                ? "upgrade"
                : "downgrade";
    await recordSubscriptionEvent({
      userId: targetUserId,
      fromPlanId: previousPlan,
      toPlanId: plan,
      eventType,
      source: "admin",
      metadata: { adminUserId: admin.id },
    });
  }
  return result;
}

async function revokeAllSessions(userId: string): Promise<number> {
  const client = await clerkClient();
  const sessions = await client.sessions.getSessionList({ userId, limit: 500 });
  const active = sessions.data.filter((session) => session.status === "active");
  await Promise.all(active.map((session) => client.sessions.revokeSession(session.id)));
  return active.length;
}

export async function runAdminAccountAction(
  admin: AdminUser,
  targetUserId: string,
  action: string,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  if (admin.id === targetUserId && ["deactivate", "suspend", "ban"].includes(action)) {
    return { ok: false, error: "You cannot deactivate, suspend, or ban your own account." };
  }
  if (!["activate", "deactivate", "suspend", "restore", "ban", "unban", "revoke_sessions"].includes(action)) {
    return { ok: false, error: "Unknown account action." };
  }
  try {
    const client = await clerkClient();
    let status: (typeof ACCOUNT_STATUSES)[number] | null = null;
    let sessionsRevoked = 0;
    if (action === "activate" || action === "restore") {
      const user = await client.users.getUser(targetUserId);
      if (user.banned) await client.users.unbanUser(targetUserId);
      if (user.locked) await client.users.unlockUser(targetUserId);
      status = "active";
    } else if (action === "deactivate") {
      sessionsRevoked = await revokeAllSessions(targetUserId);
      status = "deactivated";
    } else if (action === "suspend") {
      await client.users.lockUser(targetUserId);
      status = "suspended";
    } else if (action === "ban") {
      await client.users.banUser(targetUserId);
      status = "banned";
    } else if (action === "unban") {
      await client.users.unbanUser(targetUserId);
      status = "active";
    } else {
      sessionsRevoked = await revokeAllSessions(targetUserId);
    }
    if (status) {
      const result = await updateAppUser(admin, targetUserId, `user.account.${action}`, { account_status: status });
      if (!result.ok) return result;
    } else {
      await recordAdminAudit(admin.id, "user.sessions.revoked", "user", targetUserId, { sessionsRevoked });
    }
    return { ok: true, message: sessionsRevoked ? `${sessionsRevoked} active session(s) revoked.` : undefined };
  } catch (error) {
    console.error("[admin-user-management] account action failed:", error);
    return { ok: false, error: "Clerk could not complete that account action." };
  }
}

export async function uploadAdminUserResume(
  admin: AdminUser,
  targetUserId: string,
  file: File,
  targetRoleInput: string,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a PDF or DOCX resume." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "Resume file is too large (max 5 MB)." };
  const targetRole = normalizeTargetRole(targetRoleInput) ?? "General professional role";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const upload = validateResumeUpload({ originalName: file.name, declaredMime: file.type }, bytes);
    const extractedDocument = await extractResumeDocument(bytes, upload.kind);
    const resumeText = extractedDocument.text;
    if (resumeText.replace(/\s/g, "").length < 50) return { ok: false, error: "The resume is empty or image-based." };
    const links = extractResumeProfileLinks(resumeText);
    const parserResult = normalizeResumeDocument(extractedDocument, { originalName: file.name, source: "upload" });
    const resumeDocument = parserResult.document;
    const githubScan = await scanGithubPublicProfile({
      githubUrl: links.github?.url,
      username: links.github?.username,
      resumeText,
      document: resumeDocument,
    }).catch(() => null);
    const report = buildRuleReport({
      resumeText,
      document: resumeDocument,
      targetRole,
      file: { filename: file.name, sizeBytes: file.size, mime: file.type },
    });
    const baseResume = await saveBaseResume({
      userId: targetUserId,
      originalName: file.name,
      fileBytes: bytes,
      fileMime: file.type,
      fileSize: file.size,
      resumeText,
      report,
      targetRole,
      links,
      githubScan,
      extractedDocument,
    });
    if (!baseResume) return { ok: false, error: "Could not save the resume. Apply the base resume migration first." };
    await saveCheckerReport({
      userId: targetUserId,
      originalName: file.name,
      resumeText,
      builderMarkdown: resumeDocumentToMarkdown(resumeDocument),
      resumeDocument,
      report,
      builderSettings: DEFAULT_BUILDER_SETTINGS,
      targetRole,
      links,
      githubScan,
      baseResume,
    });
    await updateAppUser(admin, targetUserId, "user.resume.uploaded", { resume_status: "current" });
    await recordAdminAudit(admin.id, "user.resume.version_created", "user", targetUserId, {
      resumeId: baseResume.id,
      version: baseResume.version,
      originalName: file.name,
      score: report.overallScore,
    });
    return { ok: true, message: `Resume version ${baseResume.version} created.` };
  } catch (error) {
    console.error("[admin-user-management] resume upload failed:", error);
    return { ok: false, error: "Could not parse or save that resume." };
  }
}

export async function removeAdminUserResume(
  admin: AdminUser,
  targetUserId: string,
  resumeId: string,
): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: resume, error: readError } = await supabase
    .from("base_resumes")
    .select("*")
    .eq("id", resumeId)
    .eq("user_id", targetUserId)
    .maybeSingle();
  if (readError || !resume) return { ok: false, error: "Resume version was not found." };

  if (resume.resume_version_id) {
    const { data: tombstoned, error: tombstoneError } = await supabase.rpc("tombstone_resume_version", {
      p_user_id: targetUserId,
      p_actor_id: admin.id,
      p_version_id: resume.resume_version_id,
      p_request_id: null,
    }).single();
    if (tombstoneError || !tombstoned) {
      console.error("[admin-user-management] resume tombstone failed:", tombstoneError?.message ?? "no result");
      return { ok: false, error: "Could not remove the resume version safely." };
    }
    const tombstoneResult = tombstoned as { object_path?: string | null; source_file_id?: string | null };
    if (tombstoneResult.object_path) {
      const { error: storageError } = await supabase.storage.from("resumes").remove([String(tombstoneResult.object_path)]);
      if (!storageError && tombstoneResult.source_file_id) {
        await supabase
          .from("resume_files")
          .update({ security_status: "deleted", deleted_at: new Date().toISOString() })
          .eq("id", tombstoneResult.source_file_id)
          .eq("user_id", targetUserId);
      } else if (storageError) {
        console.error("[admin-user-management] tombstoned resume file cleanup failed:", storageError.message);
      }
    }
    await recordAdminAudit(admin.id, "user.resume.version_removed", "user", targetUserId, {
      resumeId,
      version: Number(resume.version),
      foundationVersionId: resume.resume_version_id,
    });
    return { ok: true };
  }

  const { error } = await supabase.from("base_resumes").delete().eq("id", resumeId).eq("user_id", targetUserId);
  if (error) return { ok: false, error: "Could not remove the resume version." };
  if (resume.file_path) await supabase.storage.from("resumes").remove([String(resume.file_path)]);

  const { data: latest } = await supabase
    .from("base_resumes")
    .select("id, version")
    .eq("user_id", targetUserId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (resume.is_current && latest) {
    await supabase.from("base_resumes").update({ is_current: true }).eq("id", latest.id);
  }
  await updateAppUser(admin, targetUserId, "user.resume.removed", {
    base_resume_version: Number(latest?.version ?? 0),
    resume_status: latest ? "current" : "missing",
  });
  await recordAdminAudit(admin.id, "user.resume.version_removed", "user", targetUserId, {
    resumeId,
    version: Number(resume.version),
  });
  return { ok: true };
}

export async function rescanAdminUserGithub(admin: AdminUser, targetUserId: string): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const [{ data: user }, { data: current }] = await Promise.all([
    supabase.from("app_users").select("github_url, github_username").eq("id", targetUserId).maybeSingle(),
    supabase.from("base_resumes").select("id, resume_text, links").eq("user_id", targetUserId).eq("is_current", true).maybeSingle(),
  ]);
  if (!user?.github_url && !user?.github_username) return { ok: false, error: "Add a GitHub profile URL first." };
  try {
    const scan = await scanGithubPublicProfile({
      githubUrl: user.github_url ? String(user.github_url) : null,
      username: user.github_username ? String(user.github_username) : null,
      resumeText: String(current?.resume_text ?? ""),
    });
    if (!scan) return { ok: false, error: "GitHub profile could not be scanned." };
    const now = new Date().toISOString();
    await supabase.from("app_users").update({ github_scan: scan, github_scanned_at: now, updated_at: now }).eq("id", targetUserId);
    if (current?.id) await supabase.from("base_resumes").update({ github_scan: scan, updated_at: now }).eq("id", current.id);
    await recordAdminAudit(admin.id, "user.github.scanned", "user", targetUserId, {
      username: user.github_username,
      repoCount: scan.repoCount,
    });
    return { ok: true };
  } catch (error) {
    console.error("[admin-user-management] GitHub scan failed:", error);
    return { ok: false, error: "GitHub scan failed. Check the URL or API rate limit." };
  }
}

export async function rescanAdminUserLinkedIn(admin: AdminUser, targetUserId: string): Promise<MutationResult> {
  const invalid = validUserId(targetUserId);
  if (invalid) return invalid;
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: user } = await supabase.from("app_users").select("linkedin_url, linkedin_scan").eq("id", targetUserId).maybeSingle();
  if (!user?.linkedin_url) return { ok: false, error: "Add a LinkedIn profile URL first." };
  const scan = await validateLinkedInUrl(String(user.linkedin_url));
  if (!scan) return { ok: false, error: "LinkedIn URL is not valid." };
  const intelligence = normalizeLinkedInIntelligenceProjection(user.linkedin_scan);
  const nextScan = intelligence ? { ...intelligence, profileUrl: scan.url } : scan;
  const now = new Date().toISOString();
  await supabase.from("app_users").update({ linkedin_scan: nextScan, linkedin_scanned_at: now, updated_at: now }).eq("id", targetUserId);
  await supabase.from("base_resumes").update({ linkedin_scan: nextScan, updated_at: now }).eq("user_id", targetUserId).eq("is_current", true);
  await recordAdminAudit(admin.id, "user.linkedin.checked", "user", targetUserId, {
    url: scan.url,
    status: scan.status,
  });
  return { ok: true, message: "LinkedIn URL validation refreshed. Profile content is not scraped." };
}

export const ADMIN_USER_OPTIONS = {
  accountStatuses: ACCOUNT_STATUSES,
  roles: USER_ROLES,
  subscriptionStatuses: SUBSCRIPTION_STATUSES,
  experienceLevels: EXPERIENCE_LEVELS,
  resumeStatuses: RESUME_STATUSES,
  featureKeys: FEATURE_KEYS,
  socialKeys: SOCIAL_KEYS,
} as const;
