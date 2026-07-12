import "server-only";

import { randomUUID } from "node:crypto";
import { listApplications } from "./applications";
import { listResumeVariants } from "./resume-builder-repository";
import { getLatestCareerMemorySnapshot } from "./career-memory-repository";
import {
  CANDIDATE_SHARE_SCOPES,
  parseCandidateShareScopes,
  recruiterRoleAllows,
  RECRUITER_PERMISSIONS,
  RECRUITER_CANDIDATE_STAGES,
  RECRUITER_ROLES,
  type CandidateShareScopes,
  type RecruiterCandidateStage,
  type RecruiterPermission,
  type RecruiterRole,
} from "./recruiter-contract";
import {
  buildRecruiterCandidateMatch,
  extractRecruiterJobRequirements,
  type RecruiterCandidateMatch,
  type RecruiterJobInput,
} from "./recruiter-intelligence";
import {
  refineRecruiterCandidateInsights,
  refineRecruiterJobRequirements,
} from "./recruiter-intelligence-ai";
import { getLatestProfileVersion } from "./profile-sync-repository";
import type { UnifiedCareerProfile } from "./profile-sync";
import { getOwnedResumeFile, getResumeVersion } from "./resume-repository";
import { signResumeUrl } from "./resume-storage";
import { listResumeInterviewSessions } from "./resume-interview";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export type RecruiterMember = {
  id: string;
  userId: string;
  name: string | null;
  email: string | null;
  role: RecruiterRole;
  status: string;
};
export type RecruiterJob = {
  id: string;
  workspaceId: string;
  departmentId: string | null;
  hiringManagerMemberId: string | null;
  title: string;
  department: string | null;
  employmentType: string | null;
  location: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  skills: string[];
  responsibilities: string[];
  benefits: string[];
  interviewProcess: string[];
  description: string;
  generatedRequirements: Record<string, unknown>;
  status: "draft" | "open" | "paused" | "closed" | "archived";
  createdAt: string;
  updatedAt: string;
};
export type RecruiterCandidateSummary = {
  id: string;
  jobId: string;
  jobTitle: string;
  candidateUserId: string;
  name: string;
  stage: RecruiterCandidateStage;
  source: string;
  tags: string[];
  matchScore: number | null;
  matchConfidence: number | null;
  matchedAt: string | null;
  addedAt: string;
};
export type RecruiterWorkspaceAnalytics = {
  openRoles: number;
  candidates: number;
  consentPending: number;
  shortlisted: number;
  interviews: number;
  offers: number;
  hires: number;
  timeToHireDays: number | null;
  interviewPassRate: number;
  offerAcceptanceRate: number;
  pipelineConversion: number;
  topSources: Array<{ label: string; count: number }>;
  skillDemand: Array<{ label: string; count: number }>;
  recruiterProductivity: Array<{ label: string; count: number }>;
};
export type RecruiterWorkspaceState = {
  ready: boolean;
  organization: { id: string; name: string; slug: string } | null;
  workspace: { id: string; name: string } | null;
  availableWorkspaces: Array<{
    id: string;
    name: string;
    organizationName: string;
    role: RecruiterRole;
  }>;
  currentMember: RecruiterMember | null;
  permissions: RecruiterPermission[];
  departments: Array<{ id: string; name: string }>;
  members: RecruiterMember[];
  jobs: RecruiterJob[];
  candidates: RecruiterCandidateSummary[];
  analytics: RecruiterWorkspaceAnalytics;
  migration: string | null;
};
export type CandidateSharingState = {
  requests: Array<{
    id: string;
    workspaceName: string;
    organizationName: string;
    jobTitle: string;
    requestedScopes: CandidateShareScopes;
    message: string | null;
    expiresAt: string;
    createdAt: string;
  }>;
  grants: Array<{
    id: string;
    workspaceName: string;
    organizationName: string;
    scopes: CandidateShareScopes;
    status: string;
    grantedAt: string;
    revokedAt: string | null;
  }>;
};
export type RecruiterCandidateDetail = RecruiterCandidateSummary & {
  consent: {
    scopes: CandidateShareScopes;
    grantedAt: string;
    expiresAt: string | null;
  };
  identity: { name: string; headline: string | null; location: string | null };
  shared: {
    resume: unknown | null;
    resumeVariants: Array<{
      id: string;
      name: string;
      targetRole: string | null;
      company: string | null;
      status: string;
      updatedAt: string;
    }>;
    github: unknown | null;
    portfolio: unknown | null;
    linkedin: unknown | null;
    interviews: unknown[];
    applications: unknown[];
    timeline: unknown[];
    verifiedSkills: Array<{
      name: string;
      confidence: number;
      sources: string[];
    }>;
    verifiedProjects: Array<{
      name: string;
      technologies: string[];
      sources: string[];
    }>;
  };
  match: RecruiterCandidateMatch | null;
  comments: Array<{
    id: string;
    author: string;
    body: string;
    createdAt: string;
  }>;
  reviews: Array<{
    id: string;
    interviewer: string;
    stage: string;
    type: string;
    score: number;
    feedback: string;
    recommendation: string;
    createdAt: string;
  }>;
  decisions: Array<{
    id: string;
    actor: string;
    action: string;
    reason: string | null;
    createdAt: string;
  }>;
};

export class RecruiterWorkspaceError extends Error {
  constructor(
    public readonly code:
      | "MIGRATION_REQUIRED"
      | "WORKSPACE_REQUIRED"
      | "PERMISSION_DENIED"
      | "NOT_FOUND"
      | "VALIDATION_FAILED"
      | "CONSENT_REQUIRED"
      | "DEPENDENCY_UNAVAILABLE",
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "RecruiterWorkspaceError";
  }
}

const ALL_PERMISSIONS: RecruiterPermission[] = [...RECRUITER_PERMISSIONS];
const EMPTY_ANALYTICS: RecruiterWorkspaceAnalytics = {
  openRoles: 0,
  candidates: 0,
  consentPending: 0,
  shortlisted: 0,
  interviews: 0,
  offers: 0,
  hires: 0,
  timeToHireDays: null,
  interviewPassRate: 0,
  offerAcceptanceRate: 0,
  pipelineConversion: 0,
  topSources: [],
  skillDemand: [],
  recruiterProductivity: [],
};

export async function getRecruiterWorkspaceState(
  userId: string,
  requestedWorkspaceId: string | null = null,
): Promise<RecruiterWorkspaceState> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return emptyState("Supabase is not configured.");
  const memberships = await supabase
    .from("recruiter_members")
    .select("id, workspace_id, user_id, role, status")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at");
  if (memberships.error) {
    if (isMissingSchemaError(memberships.error))
      return emptyState(
        "supabase/migrations/20260712010000_recruiter_workspace.sql",
      );
    throw dependency();
  }
  if (!memberships.data?.length) return { ...emptyState(null), ready: true };
  const membership =
    memberships.data.find(
      (item) => String(item.workspace_id) === requestedWorkspaceId,
    ) ?? memberships.data[0];
  const workspaceId = String(membership.workspace_id);
  const workspaceIds = memberships.data.map((item) =>
    String(item.workspace_id),
  );
  const [
    workspace,
    workspaceOptions,
    departments,
    memberRows,
    jobs,
    candidates,
    pending,
    reviews,
    decisions,
  ] = await Promise.all([
    supabase
      .from("recruiter_workspaces")
      .select(
        "id, name, organization_id, recruiter_organizations(id, name, slug)",
      )
      .eq("id", workspaceId)
      .single(),
    supabase
      .from("recruiter_workspaces")
      .select("id, name, recruiter_organizations(name)")
      .in("id", workspaceIds),
    supabase
      .from("recruiter_departments")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .order("name"),
    supabase
      .from("recruiter_members")
      .select("id, user_id, role, status")
      .eq("workspace_id", workspaceId)
      .neq("status", "removed")
      .order("created_at"),
    supabase
      .from("recruiter_jobs")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("recruiter_candidates")
      .select(
        "id, job_id, candidate_user_id, stage, source, tags, match_score, match_confidence, matched_at, added_at",
      )
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .limit(5_000),
    supabase
      .from("recruiter_share_requests")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("status", "pending"),
    supabase
      .from("recruiter_interview_reviews")
      .select("recommendation")
      .eq("workspace_id", workspaceId)
      .limit(10_000),
    supabase
      .from("recruiter_decision_logs")
      .select("actor_user_id, action, created_at, candidate_id")
      .eq("workspace_id", workspaceId)
      .order("created_at")
      .limit(10_000),
  ]);
  const failure =
    workspace.error ??
    workspaceOptions.error ??
    departments.error ??
    memberRows.error ??
    jobs.error ??
    candidates.error ??
    pending.error ??
    reviews.error ??
    decisions.error;
  if (failure || !workspace.data) throw dependency();
  const organization = relation(workspace.data.recruiter_organizations);
  const users = await userMap(
    [
      ...new Set([
        ...(memberRows.data ?? []).map((row) => String(row.user_id)),
        ...(candidates.data ?? []).map((row) => String(row.candidate_user_id)),
      ]),
    ],
    supabase,
  );
  const departmentMap = new Map(
    (departments.data ?? []).map((row) => [String(row.id), String(row.name)]),
  );
  const mappedJobs = (jobs.data ?? []).map((row) =>
    jobFromRow(row, departmentMap),
  );
  const jobMap = new Map(mappedJobs.map((job) => [job.id, job]));
  const members = (memberRows.data ?? []).map((row) =>
    memberFromRow(row, users),
  );
  const role = membership.role as RecruiterRole;
  const workspaceOptionMap = new Map(
    (workspaceOptions.data ?? []).map((row) => [String(row.id), row]),
  );
  const mappedCandidates = (candidates.data ?? []).map((row) =>
    candidateFromRow(row, jobMap, users),
  );
  return {
    ready: true,
    organization: organization
      ? {
          id: String(organization.id),
          name: String(organization.name),
          slug: String(organization.slug),
        }
      : null,
    workspace: { id: workspaceId, name: String(workspace.data.name) },
    availableWorkspaces: memberships.data.map((item) => {
      const row = workspaceOptionMap.get(String(item.workspace_id));
      return {
        id: String(item.workspace_id),
        name: row ? String(row.name) : "Workspace",
        organizationName: String(
          relation(row?.recruiter_organizations)?.name ?? "Organization",
        ),
        role: item.role as RecruiterRole,
      };
    }),
    currentMember:
      members.find((member) => member.userId === userId) ??
      memberFromRow(membership, users),
    permissions: await permissionsForRole(role, workspaceId, String(membership.id)),
    departments: (departments.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
    members,
    jobs: mappedJobs,
    candidates: mappedCandidates,
    analytics: analytics(
      mappedJobs,
      mappedCandidates,
      pending.count ?? 0,
      reviews.data ?? [],
      decisions.data ?? [],
      users,
    ),
    migration: null,
  };
}

export async function createRecruiterWorkspace(
  userId: string,
  input: { organizationName: unknown; workspaceName: unknown },
): Promise<RecruiterWorkspaceState> {
  const organizationName = clean(input.organizationName, 160);
  const workspaceName = clean(input.workspaceName, 160);
  if (!organizationName || !workspaceName)
    throw validation("Organization and workspace names are required.");
  const supabase = requiredClient();
  const slug = `${slugify(organizationName).slice(0, 48)}-${randomUUID().slice(0, 8)}`;
  const { data, error } = await supabase.rpc("create_recruiter_workspace", {
    p_user_id: userId,
    p_organization_name: organizationName,
    p_slug: slug,
    p_workspace_name: workspaceName,
  });
  if (error) throw isMissingSchemaError(error) ? migration() : dependency();
  return getRecruiterWorkspaceState(
    userId,
    data?.[0]?.workspace_id ? String(data[0].workspace_id) : null,
  );
}

export async function createRecruiterJob(
  userId: string,
  input: Record<string, unknown>,
): Promise<RecruiterWorkspaceState> {
  const access = await membershipForUser(
    userId,
    clean(input.workspaceId, 36),
    "jobs:write",
  );
  const title = clean(input.title, 160);
  const description = cleanMultiline(input.description, 50_000);
  if (!title || !description || description.length < 40)
    throw validation(
      "Job title and a description of at least 40 characters are required.",
    );
  const providedSkills = strings(input.skills, 100);
  const baseRequirements = extractRecruiterJobRequirements(
    description,
    providedSkills,
  );
  const requirements = await refineRecruiterJobRequirements(userId, {
    title,
    description,
    skills: baseRequirements.skills,
    responsibilities: baseRequirements.responsibilities,
  });
  const departmentName = clean(input.department, 100);
  const supabase = requiredClient();
  let departmentId: string | null = null;
  if (departmentName) {
    const value = await supabase
      .from("recruiter_departments")
      .upsert(
        { workspace_id: access.workspaceId, name: departmentName },
        { onConflict: "workspace_id,name" },
      )
      .select("id")
      .single();
    if (value.error) throw dependency();
    departmentId = String(value.data.id);
  }
  const salaryMin = optionalInt(input.salaryMin, 0, 1_000_000_000);
  const salaryMax = optionalInt(input.salaryMax, 0, 1_000_000_000);
  if (salaryMin != null && salaryMax != null && salaryMax < salaryMin)
    throw validation(
      "Maximum salary must be greater than or equal to minimum salary.",
    );
  const managerValue = clean(input.hiringManagerMemberId, 36);
  if (managerValue && !isUuid(managerValue))
    throw validation("Hiring manager is invalid.");
  if (managerValue) {
    const manager = await supabase
      .from("recruiter_members")
      .select("id")
      .eq("id", managerValue)
      .eq("workspace_id", access.workspaceId)
      .eq("status", "active")
      .in("role", ["owner", "workspace_admin", "hiring_manager"])
      .maybeSingle();
    if (manager.error || !manager.data)
      throw validation("Choose an active hiring manager from this workspace.");
  }
  const row = {
    workspace_id: access.workspaceId,
    department_id: departmentId,
    created_by: userId,
    hiring_manager_member_id: managerValue,
    title,
    employment_type: clean(input.employmentType, 80),
    location: clean(input.location, 160),
    salary_min: salaryMin,
    salary_max: salaryMax,
    salary_currency: currency(input.salaryCurrency),
    experience_min: optionalInt(input.experienceMin, 0, 50),
    experience_max: optionalInt(input.experienceMax, 0, 50),
    skills: requirements.skills,
    responsibilities: requirements.responsibilities,
    benefits: strings(input.benefits, 100),
    interview_process: strings(input.interviewProcess, 30),
    description,
    generated_requirements: {
      ...requirements,
      experienceYears: baseRequirements.experienceYears,
    },
    status: input.status === "open" ? "open" : "draft",
    opened_at: input.status === "open" ? new Date().toISOString() : null,
  };
  const { data, error } = await supabase
    .from("recruiter_jobs")
    .insert(row)
    .select("id")
    .single();
  if (error || !data) throw dependency();
  await decision(access.workspaceId, userId, null, "job.created", null, {
    jobId: data.id,
    title,
    status: row.status,
  });
  return getRecruiterWorkspaceState(userId, access.workspaceId);
}

export async function updateRecruiterJobStatus(
  userId: string,
  jobId: string,
  statusValue: unknown,
): Promise<RecruiterWorkspaceState> {
  const status = ["draft", "open", "paused", "closed", "archived"].includes(
    String(statusValue),
  )
    ? (String(statusValue) as RecruiterJob["status"])
    : null;
  if (!status) throw validation("Job status is invalid.");
  const supabase = requiredClient();
  const job = await supabase
    .from("recruiter_jobs")
    .select("id, workspace_id, status")
    .eq("id", jobId)
    .maybeSingle();
  if (job.error || !job.data) throw notFound("Job not found.");
  const access = await membershipForUser(
    userId,
    String(job.data.workspace_id),
    "jobs:write",
  );
  const now = new Date().toISOString();
  const changes = {
    status,
    updated_at: now,
    opened_at: status === "open" ? now : undefined,
    closed_at: ["closed", "archived"].includes(status) ? now : null,
  };
  const { error } = await supabase
    .from("recruiter_jobs")
    .update(changes)
    .eq("id", jobId)
    .eq("workspace_id", access.workspaceId);
  if (error) throw dependency();
  await decision(
    access.workspaceId,
    userId,
    null,
    "job.status_changed",
    { status: job.data.status },
    { jobId, status },
  );
  return getRecruiterWorkspaceState(userId, access.workspaceId);
}

export async function requestCandidateConsent(
  userId: string,
  input: Record<string, unknown>,
): Promise<{ recorded: true }> {
  const jobId = clean(input.jobId, 36);
  const email = candidateEmail(input.email);
  const requestedScopes = parseCandidateShareScopes(input.scopes);
  if (!jobId || !email || !Object.values(requestedScopes).some(Boolean))
    throw validation(
      "Job, candidate email, and at least one sharing scope are required.",
    );
  const supabase = requiredClient();
  const job = await supabase
    .from("recruiter_jobs")
    .select("id, workspace_id, title")
    .eq("id", jobId)
    .maybeSingle();
  if (job.error || !job.data) throw notFound("Job not found.");
  const access = await membershipForUser(
    userId,
    String(job.data.workspace_id),
    "candidates:invite",
  );
  const user = await supabase
    .from("app_users")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (!user.error && user.data?.id) {
    const candidateUserId = String(user.data.id);
    const existingGrant = await supabase
      .from("candidate_sharing_grants")
      .select("id, scopes")
      .eq("workspace_id", access.workspaceId)
      .eq("candidate_user_id", candidateUserId)
      .eq("status", "active")
      .maybeSingle();
    if (
      existingGrant.data &&
      scopesContain(
        parseCandidateShareScopes(existingGrant.data.scopes),
        requestedScopes,
      )
    ) {
      await supabase.from("recruiter_candidates").upsert(
        {
          workspace_id: access.workspaceId,
          job_id: jobId,
          candidate_user_id: candidateUserId,
          grant_id: existingGrant.data.id,
          stage: "reviewing",
        },
        { onConflict: "job_id,candidate_user_id" },
      );
    } else {
      const request = await supabase
        .from("recruiter_share_requests")
        .insert({
          workspace_id: access.workspaceId,
          job_id: jobId,
          candidate_user_id: candidateUserId,
          requested_by: userId,
          requested_scopes: requestedScopes,
          message: clean(input.message, 1000),
        })
        .select("id")
        .single();
      if (request.error && request.error.code !== "23505") throw dependency();
      if (!request.error)
        await supabase.from("user_notifications").insert({
          user_id: candidateUserId,
          title: "Recruiter sharing request",
          body: `A recruiter requested access to selected career evidence for ${String(job.data.title)}. Review the request before anything is shared.`,
          type: "recruiter_consent",
          metadata: {
            requestId: request.data.id,
            jobId,
            workspaceId: access.workspaceId,
          },
        });
    }
  }
  await accessAudit(
    access.workspaceId,
    userId,
    null,
    "consent.requested",
    "job",
    jobId,
    requestedScopes,
    { candidateMatched: Boolean(user.data?.id) },
  );
  return { recorded: true };
}

export async function inviteRecruiterMember(
  userId: string,
  input: Record<string, unknown>,
): Promise<RecruiterWorkspaceState> {
  const access = await membershipForUser(
    userId,
    clean(input.workspaceId, 36),
    "members:manage",
  );
  const email = candidateEmail(input.email);
  const role =
    RECRUITER_ROLES.includes(input.role as RecruiterRole) &&
    input.role !== "owner"
      ? (input.role as RecruiterRole)
      : null;
  if (!email || !role)
    throw validation("A valid member email and role are required.");
  const supabase = requiredClient();
  const user = await supabase
    .from("app_users")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (user.data?.id) {
    const existing = await supabase
      .from("recruiter_members")
      .select("role")
      .eq("workspace_id", access.workspaceId)
      .eq("user_id", user.data.id)
      .maybeSingle();
    if (existing.data?.role === "owner")
      throw validation("The workspace owner role cannot be changed.");
    await supabase.from("recruiter_members").upsert(
      {
        workspace_id: access.workspaceId,
        user_id: user.data.id,
        role,
        status: "active",
        invited_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,user_id" },
    );
    await supabase.from("user_notifications").insert({
      user_id: user.data.id,
      title: "Recruiter workspace access",
      body: "You were added to a Talent Launch recruiter workspace.",
      type: "recruiter_workspace",
      metadata: { workspaceId: access.workspaceId, role },
    });
  }
  await decision(access.workspaceId, userId, null, "member.invited", null, {
    role,
    accountMatched: Boolean(user.data?.id),
  });
  return getRecruiterWorkspaceState(userId, access.workspaceId);
}

export async function listCandidateSharing(
  userId: string,
): Promise<CandidateSharingState> {
  const supabase = requiredClient();
  const [requests, grants] = await Promise.all([
    supabase
      .from("recruiter_share_requests")
      .select(
        "id, workspace_id, job_id, requested_scopes, message, expires_at, created_at",
      )
      .eq("candidate_user_id", userId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    supabase
      .from("candidate_sharing_grants")
      .select("id, workspace_id, scopes, status, granted_at, revoked_at")
      .eq("candidate_user_id", userId)
      .order("updated_at", { ascending: false }),
  ]);
  const error = requests.error ?? grants.error;
  if (error) throw isMissingSchemaError(error) ? migration() : dependency();
  const workspaceIds = [
    ...new Set([
      ...(requests.data ?? []).map((row) => String(row.workspace_id)),
      ...(grants.data ?? []).map((row) => String(row.workspace_id)),
    ]),
  ];
  const jobIds = (requests.data ?? []).map((row) => String(row.job_id));
  const [workspaces, jobs] = await Promise.all([
    workspaceIds.length
      ? supabase
          .from("recruiter_workspaces")
          .select("id, name, organization_id, recruiter_organizations(name)")
          .in("id", workspaceIds)
      : Promise.resolve({ data: [], error: null }),
    jobIds.length
      ? supabase.from("recruiter_jobs").select("id, title").in("id", jobIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const workspaceMap = new Map(
    (workspaces.data ?? []).map((row) => [
      String(row.id),
      {
        name: String(row.name),
        organization: String(
          relation(row.recruiter_organizations)?.name ?? "Organization",
        ),
      },
    ]),
  );
  const jobMap = new Map(
    (jobs.data ?? []).map((row) => [String(row.id), String(row.title)]),
  );
  return {
    requests: (requests.data ?? []).map((row) => ({
      id: String(row.id),
      workspaceName:
        workspaceMap.get(String(row.workspace_id))?.name ?? "Workspace",
      organizationName:
        workspaceMap.get(String(row.workspace_id))?.organization ??
        "Organization",
      jobTitle: jobMap.get(String(row.job_id)) ?? "Role",
      requestedScopes: parseCandidateShareScopes(row.requested_scopes),
      message: row.message ? String(row.message) : null,
      expiresAt: String(row.expires_at),
      createdAt: String(row.created_at),
    })),
    grants: (grants.data ?? []).map((row) => ({
      id: String(row.id),
      workspaceName:
        workspaceMap.get(String(row.workspace_id))?.name ?? "Workspace",
      organizationName:
        workspaceMap.get(String(row.workspace_id))?.organization ??
        "Organization",
      scopes: parseCandidateShareScopes(row.scopes),
      status: String(row.status),
      grantedAt: String(row.granted_at),
      revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    })),
  };
}

export async function reviewCandidateSharing(
  userId: string,
  input: Record<string, unknown>,
): Promise<CandidateSharingState> {
  const requestId = clean(input.requestId, 36);
  const decisionValue =
    input.decision === "accepted" || input.decision === "declined"
      ? input.decision
      : null;
  const scopes = parseCandidateShareScopes(input.scopes);
  if (
    !requestId ||
    !decisionValue ||
    (decisionValue === "accepted" && !Object.values(scopes).some(Boolean))
  )
    throw validation(
      "A valid request, decision, and at least one approved scope are required.",
    );
  const { error } = await requiredClient().rpc(
    "review_recruiter_share_request",
    {
      p_candidate_user_id: userId,
      p_request_id: requestId,
      p_decision: decisionValue,
      p_scopes: scopes,
    },
  );
  if (error)
    throw isMissingSchemaError(error)
      ? migration()
      : validation("This sharing request can no longer be reviewed.");
  return listCandidateSharing(userId);
}

export async function revokeCandidateSharing(
  userId: string,
  grantId: string,
): Promise<CandidateSharingState> {
  const { data, error } = await requiredClient().rpc(
    "revoke_candidate_sharing",
    { p_candidate_user_id: userId, p_grant_id: grantId },
  );
  if (error) throw isMissingSchemaError(error) ? migration() : dependency();
  if (data !== true) throw notFound("Sharing grant not found.");
  return listCandidateSharing(userId);
}

export async function getRecruiterCandidateDetail(
  userId: string,
  candidateId: string,
): Promise<RecruiterCandidateDetail> {
  const context = await candidateContext(
    userId,
    candidateId,
    "candidates:read",
  );
  const {
    candidate,
    job,
    grant,
    profile,
    version,
    applications,
    interviews,
    memory,
  } = context;
  const supabase = requiredClient();
  const scopes = parseCandidateShareScopes(grant.scopes);
  const [comments, reviews, decisions, people, variants] = await Promise.all([
    supabase
      .from("recruiter_comments")
      .select("id, author_user_id, body, created_at")
      .eq("candidate_id", candidateId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("recruiter_interview_reviews")
      .select(
        "id, interviewer_user_id, stage, review_type, score, feedback, recommendation, created_at",
      )
      .eq("candidate_id", candidateId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("recruiter_decision_logs")
      .select("id, actor_user_id, action, reason, created_at")
      .eq("candidate_id", candidateId)
      .order("created_at", { ascending: false })
      .limit(100),
    userMap([candidate.candidate_user_id], supabase),
    scopes.resume
      ? listResumeVariants(candidate.candidate_user_id).catch(() => [])
      : Promise.resolve([]),
  ]);
  const actorIds = [
    ...new Set([
      ...(comments.data ?? []).map((row) => String(row.author_user_id)),
      ...(reviews.data ?? []).map((row) => String(row.interviewer_user_id)),
      ...(decisions.data ?? []).map((row) => String(row.actor_user_id)),
    ]),
  ];
  const actors = await userMap(actorIds, supabase);
  const name = people.get(candidate.candidate_user_id)?.name ?? "Candidate";
  await accessAudit(
    context.access.workspaceId,
    userId,
    candidate.candidate_user_id,
    "candidate.viewed",
    "candidate",
    candidateId,
    scopes,
    {},
  );
  const sharedSkills = profile.skills
    .filter((skill) =>
      skill.sources.some((source) => scopeForProfileSource(scopes, source)),
    )
    .map((skill) => ({
      name: skill.name,
      confidence: skill.confidence,
      sources: skill.sources.filter((source) =>
        scopeForProfileSource(scopes, source),
      ),
    }));
  const sharedProjects = profile.projects
    .filter((project) =>
      project.evidence.some((evidence) =>
        scopeForProfileSource(scopes, evidence.source),
      ),
    )
    .map((project) => ({
      name: project.name,
      technologies: project.technologies.filter((technology) =>
        sharedSkills.some((skill) => includesLoose(skill.name, technology)),
      ),
      sources: [
        ...new Set(
          project.evidence
            .filter((evidence) =>
              scopeForProfileSource(scopes, evidence.source),
            )
            .map((evidence) => evidence.source),
        ),
      ],
    }));
  const summary = candidateFromRow(
    candidate,
    new Map([[job.id, jobFromRecord(job)]]),
    people,
  );
  return {
    ...summary,
    consent: {
      scopes,
      grantedAt: String(grant.granted_at),
      expiresAt: grant.expires_at ? String(grant.expires_at) : null,
    },
    identity: {
      name,
      headline: scopes.resume ? profile.identity.headline : null,
      location: scopes.resume ? profile.identity.location : null,
    },
    shared: {
      resume: scopes.resume
        ? resumeProjection(version.document, version.sourceFile)
        : null,
      resumeVariants: variants.map((item) => ({
        id: item.id,
        name: item.name,
        targetRole: item.targetRole,
        company: item.company,
        status: item.status,
        updatedAt: item.updatedAt,
      })),
      github: scopes.github ? sourceProjection(profile, "github") : null,
      portfolio: scopes.portfolio
        ? {
            url: profile.portfolio.url,
            score: profile.portfolio.overallScore,
            verifiedProjects: profile.portfolio.verifiedProjects,
            projects: sharedProjects.filter((item) =>
              item.sources.includes("portfolio"),
            ),
          }
        : null,
      linkedin: scopes.linkedin ? sourceProjection(profile, "linkedin") : null,
      interviews: scopes.interviews
        ? interviews
            .filter((item) => item.status === "completed")
            .map((item) => ({
              id: item.id,
              type: item.interviewType,
              role: item.targetRole,
              readinessScore: item.finalReport?.readinessScore ?? null,
              verdict: item.finalReport?.verdict ?? null,
              completedAt: item.completedAt,
            }))
        : [],
      applications: scopes.applications
        ? applications.map((item) => ({
            id: item.id,
            company: item.company,
            role: item.role_title,
            stage: item.stage_key,
            appliedAt: item.application_date ?? item.created_at,
          }))
        : [],
      timeline: memory
        ? memory.memory_json.timeline
            .filter((item) => timelineAllowed(scopes, item.source))
            .slice(0, 100)
        : [],
      verifiedSkills: sharedSkills.filter((item) => item.confidence >= 70),
      verifiedProjects: sharedProjects,
    },
    match: candidate.match_snapshot as RecruiterCandidateMatch | null,
    comments: (comments.data ?? []).map((row) => ({
      id: String(row.id),
      author: actors.get(String(row.author_user_id))?.name ?? "Team member",
      body: String(row.body),
      createdAt: String(row.created_at),
    })),
    reviews: (reviews.data ?? []).map((row) => ({
      id: String(row.id),
      interviewer:
        actors.get(String(row.interviewer_user_id))?.name ?? "Interviewer",
      stage: String(row.stage),
      type: String(row.review_type),
      score: Number(row.score),
      feedback: String(row.feedback),
      recommendation: String(row.recommendation),
      createdAt: String(row.created_at),
    })),
    decisions: (decisions.data ?? []).map((row) => ({
      id: String(row.id),
      actor: actors.get(String(row.actor_user_id))?.name ?? "Team member",
      action: String(row.action),
      reason: row.reason ? String(row.reason) : null,
      createdAt: String(row.created_at),
    })),
  };
}

export async function runRecruiterCandidateMatch(
  userId: string,
  candidateId: string,
): Promise<RecruiterCandidateDetail> {
  const context = await candidateContext(userId, candidateId, "matches:run");
  const scopes = parseCandidateShareScopes(context.grant.scopes);
  const latestInterview = context.interviews
    .filter((item) => item.status === "completed" && item.finalReport)
    .sort((a, b) =>
      (b.completedAt ?? b.createdAt).localeCompare(
        a.completedAt ?? a.createdAt,
      ),
    )[0];
  const jobInput: RecruiterJobInput = {
    id: context.job.id,
    title: context.job.title,
    company: "Recruiter workspace",
    description: context.job.description,
    skills: strings(context.job.skills, 100),
    experienceMin:
      context.job.experience_min == null
        ? null
        : Number(context.job.experience_min),
  };
  let match = buildRecruiterCandidateMatch({
    job: jobInput,
    document: context.version.document,
    resumeText: context.version.documentText,
    profile: context.profile,
    profileVersionId: context.profileRow.id,
    scopes,
    interviewReadiness: scopes.interviews
      ? (latestInterview?.finalReport?.readinessScore ?? null)
      : null,
    applicationRoles: scopes.applications
      ? context.applications.map((item) => item.role_title)
      : [],
  });
  match = await refineRecruiterCandidateInsights(
    userId,
    { title: context.job.title, description: context.job.description },
    match,
  );
  const { error } = await requiredClient()
    .from("recruiter_candidates")
    .update({
      match_snapshot: match,
      match_score: match.overallScore,
      match_confidence: match.confidence,
      matched_at: match.generatedAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", candidateId)
    .eq("workspace_id", context.access.workspaceId);
  if (error) throw dependency();
  await accessAudit(
    context.access.workspaceId,
    userId,
    context.candidate.candidate_user_id,
    "candidate.match_generated",
    "candidate",
    candidateId,
    scopes,
    { score: match.overallScore, confidence: match.confidence },
  );
  return getRecruiterCandidateDetail(userId, candidateId);
}

export async function getRecruiterCandidateResumeDownload(
  userId: string,
  candidateId: string,
): Promise<{ signedUrl: string; expiresIn: number; filename: string | null }> {
  const context = await candidateContext(
    userId,
    candidateId,
    "candidates:read",
  );
  const scopes = parseCandidateShareScopes(context.grant.scopes);
  if (!scopes.resume)
    throw new RecruiterWorkspaceError(
      "CONSENT_REQUIRED",
      "The candidate has not shared their Resume file.",
      403,
    );
  const fileId = context.version.sourceFile?.id;
  if (!fileId) throw notFound("The candidate Resume file is unavailable.");
  const file = await getOwnedResumeFile(
    context.candidate.candidate_user_id,
    fileId,
  );
  if (!file) throw notFound("The candidate Resume file is unavailable.");
  const signedUrl = await signResumeUrl(
    file.objectPath,
    300,
    file.originalName ?? "resume",
  );
  if (!signedUrl) throw dependency();
  await accessAudit(
    context.access.workspaceId,
    userId,
    context.candidate.candidate_user_id,
    "candidate.resume_downloaded",
    "resume_file",
    fileId,
    scopes,
    { expiresIn: 300 },
  );
  return { signedUrl, expiresIn: 300, filename: file.originalName };
}

export async function moveRecruiterCandidate(
  userId: string,
  candidateId: string,
  stageValue: unknown,
  reasonValue?: unknown,
): Promise<RecruiterWorkspaceState> {
  const context = await candidateContext(
    userId,
    candidateId,
    "candidates:move",
  );
  const stage = RECRUITER_CANDIDATE_STAGES.includes(
    stageValue as RecruiterCandidateStage,
  )
    ? (stageValue as RecruiterCandidateStage)
    : null;
  if (!stage || stage === "consent_requested")
    throw validation("Candidate stage is invalid.");
  const reason = clean(reasonValue, 2000);
  const supabase = requiredClient();
  const { error } = await supabase
    .from("recruiter_candidates")
    .update({ stage, updated_at: new Date().toISOString() })
    .eq("id", candidateId)
    .eq("workspace_id", context.access.workspaceId);
  if (error) throw dependency();
  await decision(
    context.access.workspaceId,
    userId,
    candidateId,
    "candidate.stage_changed",
    { stage: context.candidate.stage },
    { stage },
    reason,
  );
  return getRecruiterWorkspaceState(userId, context.access.workspaceId);
}

export async function addRecruiterComment(
  userId: string,
  candidateId: string,
  bodyValue: unknown,
): Promise<RecruiterCandidateDetail> {
  const context = await candidateContext(userId, candidateId, "comments:write");
  const body = cleanMultiline(bodyValue, 4000);
  if (!body) throw validation("Comment is required.");
  const mentions = [
    ...new Set(
      [...body.matchAll(/@([A-Za-z0-9._-]{2,60})/g)].map((match) => match[1]),
    ),
  ].slice(0, 20);
  const supabase = requiredClient();
  const { error } = await supabase.from("recruiter_comments").insert({
    workspace_id: context.access.workspaceId,
    candidate_id: candidateId,
    author_user_id: userId,
    body,
    mentions,
  });
  if (error) throw dependency();
  if (mentions.length) {
    const people = await supabase
      .from("app_users")
      .select("id")
      .in("username", mentions);
    const ids = (people.data ?? [])
      .map((item) => String(item.id))
      .filter((id) => id !== userId);
    if (ids.length) {
      const members = await supabase
        .from("recruiter_members")
        .select("user_id")
        .eq("workspace_id", context.access.workspaceId)
        .eq("status", "active")
        .in("user_id", ids);
      const memberIds = (members.data ?? []).map((item) =>
        String(item.user_id),
      );
      if (memberIds.length)
        await supabase.from("user_notifications").insert(
          memberIds.map((id) => ({
            user_id: id,
            title: "Hiring team mention",
            body: "You were mentioned in a candidate comment.",
            type: "recruiter_mention",
            metadata: { workspaceId: context.access.workspaceId, candidateId },
          })),
        );
    }
  }
  await decision(
    context.access.workspaceId,
    userId,
    candidateId,
    "comment.added",
    null,
    { mentions: mentions.length },
  );
  return getRecruiterCandidateDetail(userId, candidateId);
}

export async function updateRecruiterCandidateTags(
  userId: string,
  candidateId: string,
  value: unknown,
): Promise<RecruiterCandidateDetail> {
  const context = await candidateContext(
    userId,
    candidateId,
    "candidates:move",
  );
  const tags = strings(value, 50);
  const previous = strings(context.candidate.tags, 50);
  const { error } = await requiredClient()
    .from("recruiter_candidates")
    .update({ tags, updated_at: new Date().toISOString() })
    .eq("id", candidateId)
    .eq("workspace_id", context.access.workspaceId);
  if (error) throw dependency();
  await decision(
    context.access.workspaceId,
    userId,
    candidateId,
    "candidate.tags_changed",
    { tags: previous },
    { tags },
  );
  return getRecruiterCandidateDetail(userId, candidateId);
}

export async function addRecruiterReview(
  userId: string,
  candidateId: string,
  input: Record<string, unknown>,
): Promise<RecruiterCandidateDetail> {
  const context = await candidateContext(userId, candidateId, "reviews:write");
  const stage = clean(input.stage, 100);
  const type = [
    "technical",
    "behavioral",
    "managerial",
    "hr",
    "portfolio",
    "general",
  ].includes(String(input.type))
    ? String(input.type)
    : null;
  const scoreValue = optionalInt(input.score, 0, 100);
  const feedback = cleanMultiline(input.feedback, 8000);
  const recommendation = [
    "strong_yes",
    "yes",
    "mixed",
    "no",
    "strong_no",
    "no_decision",
  ].includes(String(input.recommendation))
    ? String(input.recommendation)
    : null;
  if (!stage || !type || scoreValue == null || !feedback || !recommendation)
    throw validation("Complete the interview scorecard before saving.");
  const { error } = await requiredClient()
    .from("recruiter_interview_reviews")
    .insert({
      workspace_id: context.access.workspaceId,
      candidate_id: candidateId,
      interviewer_user_id: userId,
      stage,
      review_type: type,
      score: scoreValue,
      feedback,
      recommendation,
      scorecard: parseScorecard(input.scorecard),
    });
  if (error) throw dependency();
  await decision(
    context.access.workspaceId,
    userId,
    candidateId,
    "interview.reviewed",
    null,
    { stage, type, score: scoreValue, recommendation },
  );
  return getRecruiterCandidateDetail(userId, candidateId);
}

export type RecruiterWorkspaceAccess = { workspaceId: string; memberId: string; role: RecruiterRole; permissions: RecruiterPermission[] };
export async function requireRecruiterWorkspacePermission(userId: string, workspaceId: string | null, permission: RecruiterPermission): Promise<RecruiterWorkspaceAccess> {
  return membershipForUser(userId, workspaceId, permission);
}

async function membershipForUser(
  userId: string,
  requestedWorkspaceId: string | null,
  permission: RecruiterPermission,
): Promise<RecruiterWorkspaceAccess> {
  const supabase = requiredClient();
  let query = supabase
    .from("recruiter_members")
    .select("id, workspace_id, role, custom_role_id")
    .eq("user_id", userId)
    .eq("status", "active");
  if (requestedWorkspaceId)
    query = query.eq("workspace_id", requestedWorkspaceId);
  let { data, error } = await query
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error && isMissingSchemaError(error)) {
    let legacy = supabase.from("recruiter_members").select("id, workspace_id, role").eq("user_id", userId).eq("status", "active");
    if (requestedWorkspaceId) legacy = legacy.eq("workspace_id", requestedWorkspaceId);
    const result = await legacy.order("created_at").limit(1).maybeSingle();
    data = result.data as typeof data;
    error = result.error;
  }
  if (error) throw isMissingSchemaError(error) ? migration() : dependency();
  if (!data)
    throw new RecruiterWorkspaceError(
      "WORKSPACE_REQUIRED",
      "Create or join a recruiter workspace first.",
      404,
    );
  const role = data.role as RecruiterRole;
  const permissions = await permissionsForRole(role, String(data.workspace_id), String(data.id), data.custom_role_id ? String(data.custom_role_id) : null);
  if (!permissions.includes(permission))
    throw new RecruiterWorkspaceError(
      "PERMISSION_DENIED",
      "Your recruiter role does not allow this action.",
      403,
    );
  return {
    workspaceId: String(data.workspace_id),
    memberId: String(data.id),
    role,
    permissions,
  };
}

async function permissionsForRole(role: RecruiterRole, workspaceId: string, memberId: string, customRoleId: string | null = null): Promise<RecruiterPermission[]> {
  if (role !== "custom") return ALL_PERMISSIONS.filter((permission) => recruiterRoleAllows(role, permission));
  const supabase = requiredClient();
  let roleId = customRoleId;
  if (!roleId) {
    const member = await supabase.from("recruiter_members").select("custom_role_id").eq("id", memberId).eq("workspace_id", workspaceId).maybeSingle();
    roleId = member.data?.custom_role_id ? String(member.data.custom_role_id) : null;
  }
  if (!roleId) return [];
  const custom = await supabase.from("enterprise_custom_roles").select("permissions").eq("id", roleId).eq("workspace_id", workspaceId).maybeSingle();
  if (custom.error || !custom.data) return [];
  const values = Array.isArray(custom.data.permissions) ? custom.data.permissions : [];
  return ALL_PERMISSIONS.filter((permission) => values.includes(permission));
}

async function candidateContext(
  userId: string,
  candidateId: string,
  permission: RecruiterPermission,
) {
  const supabase = requiredClient();
  const candidateResult = await supabase
    .from("recruiter_candidates")
    .select("*")
    .eq("id", candidateId)
    .maybeSingle();
  if (candidateResult.error || !candidateResult.data)
    throw notFound("Candidate not found.");
  const candidate = candidateResult.data as Record<string, unknown>;
  const access = await membershipForUser(
    userId,
    String(candidate.workspace_id),
    permission,
  );
  const grantResult = await supabase
    .from("candidate_sharing_grants")
    .select("*")
    .eq("id", candidate.grant_id)
    .eq("candidate_user_id", candidate.candidate_user_id)
    .eq("workspace_id", access.workspaceId)
    .eq("status", "active")
    .maybeSingle();
  if (
    grantResult.error ||
    !grantResult.data ||
    (grantResult.data.expires_at &&
      Date.parse(String(grantResult.data.expires_at)) <= Date.now())
  )
    throw new RecruiterWorkspaceError(
      "CONSENT_REQUIRED",
      "Candidate sharing consent is no longer active.",
      403,
    );
  const jobResult = await supabase
    .from("recruiter_jobs")
    .select("*")
    .eq("id", candidate.job_id)
    .eq("workspace_id", access.workspaceId)
    .maybeSingle();
  if (jobResult.error || !jobResult.data) throw notFound("Job not found.");
  const profileRow = await getLatestProfileVersion(
    String(candidate.candidate_user_id),
  ).catch(() => null);
  if (!profileRow)
    throw new RecruiterWorkspaceError(
      "DEPENDENCY_UNAVAILABLE",
      "The candidate has not generated a Unified Career Profile.",
      409,
    );
  const version = await getResumeVersion(
    String(candidate.candidate_user_id),
    profileRow.profile_json.baseResume.versionId,
  );
  if (!version) throw dependency();
  const [applications, interviews, memory] = await Promise.all([
    listApplications(String(candidate.candidate_user_id)),
    listResumeInterviewSessions(String(candidate.candidate_user_id), 100),
    getLatestCareerMemorySnapshot(String(candidate.candidate_user_id)).catch(
      () => null,
    ),
  ]);
  return {
    access,
    candidate: candidate as Record<string, unknown> & {
      candidate_user_id: string;
      stage: string;
      match_snapshot: unknown;
    },
    job: jobResult.data as Record<string, unknown> & {
      id: string;
      title: string;
      description: string;
      skills: unknown;
      experience_min: unknown;
    },
    grant: grantResult.data,
    profile: profileRow.profile_json,
    profileRow,
    version,
    applications,
    interviews,
    memory,
  };
}

function emptyState(migrationPath: string | null): RecruiterWorkspaceState {
  return {
    ready: migrationPath == null,
    organization: null,
    workspace: null,
    availableWorkspaces: [],
    currentMember: null,
    permissions: [],
    departments: [],
    members: [],
    jobs: [],
    candidates: [],
    analytics: EMPTY_ANALYTICS,
    migration: migrationPath,
  };
}
function requiredClient() {
  const value = getSupabaseAdmin();
  if (!value) throw dependency();
  return value;
}
function migration() {
  return new RecruiterWorkspaceError(
    "MIGRATION_REQUIRED",
    "Apply the Recruiter Workspace migration.",
    503,
  );
}
function dependency() {
  return new RecruiterWorkspaceError(
    "DEPENDENCY_UNAVAILABLE",
    "Recruiter Workspace is temporarily unavailable.",
    503,
  );
}
function validation(message: string) {
  return new RecruiterWorkspaceError("VALIDATION_FAILED", message, 422);
}
function notFound(message: string) {
  return new RecruiterWorkspaceError("NOT_FOUND", message, 404);
}
function clean(value: unknown, max: number): string | null {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max) || null
    : null;
}
function cleanMultiline(value: unknown, max: number): string | null {
  return typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        .replace(/\n{4,}/g, "\n\n\n")
        .trim()
        .slice(0, max) || null
    : null;
}
function strings(value: unknown, limit: number): string[] {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,\n]/)
      : [];
  return [
    ...new Set(
      values
        .filter((item): item is string => typeof item === "string")
        .map((item) => clean(item, 240))
        .filter((item): item is string => Boolean(item)),
    ),
  ].slice(0, limit);
}
function optionalInt(value: unknown, min: number, max: number): number | null {
  if (value === "" || value == null) return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max)
    throw validation(`Numeric value must be between ${min} and ${max}.`);
  return number;
}
function currency(value: unknown): string | null {
  const result = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(result) ? result : null;
}
function candidateEmail(value: unknown): string | null {
  const result = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/.test(result)
    ? result
    : null;
}
function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "workspace"
  );
}
function relation(value: unknown): Record<string, unknown> | null {
  const row = Array.isArray(value) ? value[0] : value;
  return row && typeof row === "object"
    ? (row as Record<string, unknown>)
    : null;
}
async function userMap(
  ids: string[],
  supabase = requiredClient(),
): Promise<Map<string, { name: string | null; email: string | null }>> {
  if (!ids.length) return new Map();
  const { data } = await supabase
    .from("app_users")
    .select("id, name, email")
    .in("id", ids);
  return new Map(
    (data ?? []).map((row) => [
      String(row.id),
      {
        name: row.name ? String(row.name) : null,
        email: row.email ? String(row.email) : null,
      },
    ]),
  );
}
function memberFromRow(
  row: Record<string, unknown>,
  users: Map<string, { name: string | null; email: string | null }>,
): RecruiterMember {
  const userId = String(row.user_id);
  const user = users.get(userId);
  return {
    id: String(row.id),
    userId,
    name: user?.name ?? null,
    email: user?.email ?? null,
    role: row.role as RecruiterRole,
    status: String(row.status),
  };
}
function jobFromRow(
  row: Record<string, unknown>,
  departments: Map<string, string>,
): RecruiterJob {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    departmentId: row.department_id ? String(row.department_id) : null,
    hiringManagerMemberId: row.hiring_manager_member_id
      ? String(row.hiring_manager_member_id)
      : null,
    title: String(row.title),
    department: row.department_id
      ? (departments.get(String(row.department_id)) ?? null)
      : null,
    employmentType: row.employment_type ? String(row.employment_type) : null,
    location: row.location ? String(row.location) : null,
    salaryMin: row.salary_min == null ? null : Number(row.salary_min),
    salaryMax: row.salary_max == null ? null : Number(row.salary_max),
    salaryCurrency: row.salary_currency ? String(row.salary_currency) : null,
    experienceMin:
      row.experience_min == null ? null : Number(row.experience_min),
    experienceMax:
      row.experience_max == null ? null : Number(row.experience_max),
    skills: strings(row.skills, 100),
    responsibilities: strings(row.responsibilities, 100),
    benefits: strings(row.benefits, 100),
    interviewProcess: strings(row.interview_process, 30),
    description: String(row.description),
    generatedRequirements:
      row.generated_requirements &&
      typeof row.generated_requirements === "object"
        ? (row.generated_requirements as Record<string, unknown>)
        : {},
    status: row.status as RecruiterJob["status"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
function jobFromRecord(
  row: Record<string, unknown> & {
    id: string;
    title: string;
    description: string;
  },
): RecruiterJob {
  return jobFromRow(row, new Map());
}
function candidateFromRow(
  row: Record<string, unknown>,
  jobs: Map<string, RecruiterJob>,
  users: Map<string, { name: string | null; email: string | null }>,
): RecruiterCandidateSummary {
  const candidateUserId = String(row.candidate_user_id);
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    jobTitle: jobs.get(String(row.job_id))?.title ?? "Role",
    candidateUserId,
    name: users.get(candidateUserId)?.name ?? "Candidate",
    stage: row.stage as RecruiterCandidateStage,
    source: String(row.source),
    tags: strings(row.tags, 50),
    matchScore: row.match_score == null ? null : Number(row.match_score),
    matchConfidence:
      row.match_confidence == null ? null : Number(row.match_confidence),
    matchedAt: row.matched_at ? String(row.matched_at) : null,
    addedAt: String(row.added_at),
  };
}
function analytics(
  jobs: RecruiterJob[],
  candidates: RecruiterCandidateSummary[],
  consentPending: number,
  reviews: Array<Record<string, unknown>>,
  decisions: Array<Record<string, unknown>>,
  users: Map<string, { name: string | null; email: string | null }>,
): RecruiterWorkspaceAnalytics {
  const interviews = candidates.filter((item) =>
    ["interview", "offer", "hired"].includes(item.stage),
  ).length;
  const offers = candidates.filter((item) =>
    ["offer", "hired"].includes(item.stage),
  ).length;
  const hires = candidates.filter((item) => item.stage === "hired").length;
  const reviewPass = reviews.filter((item) =>
    ["strong_yes", "yes"].includes(String(item.recommendation)),
  ).length;
  const hiredDays = candidates
    .filter((item) => item.stage === "hired")
    .map((item) =>
      Math.max(
        0,
        Math.round((Date.now() - Date.parse(item.addedAt)) / 86_400_000),
      ),
    );
  const productivity = new Map<string, number>();
  for (const item of decisions)
    productivity.set(
      String(item.actor_user_id),
      (productivity.get(String(item.actor_user_id)) ?? 0) + 1,
    );
  return {
    openRoles: jobs.filter((item) => item.status === "open").length,
    candidates: candidates.length,
    consentPending,
    shortlisted: candidates.filter((item) => item.stage === "shortlisted")
      .length,
    interviews,
    offers,
    hires,
    timeToHireDays: hiredDays.length
      ? Math.round(
          hiredDays.reduce((sum, item) => sum + item, 0) / hiredDays.length,
        )
      : null,
    interviewPassRate: reviews.length
      ? Math.round((reviewPass / reviews.length) * 100)
      : 0,
    offerAcceptanceRate: offers ? Math.round((hires / offers) * 100) : 0,
    pipelineConversion: candidates.length
      ? Math.round((hires / candidates.length) * 100)
      : 0,
    topSources: counts(candidates.map((item) => item.source)),
    skillDemand: counts(
      jobs
        .filter((item) => item.status === "open")
        .flatMap((item) => item.skills),
    ),
    recruiterProductivity: [...productivity]
      .map(([id, count]) => ({
        label: users.get(id)?.name ?? "Team member",
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
  };
}
function counts(values: string[]): Array<{ label: string; count: number }> {
  const map = new Map<string, { label: string; count: number }>();
  for (const value of values) {
    const key = value.toLowerCase().trim();
    if (!key) continue;
    const item = map.get(key) ?? { label: value.trim(), count: 0 };
    item.count++;
    map.set(key, item);
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 8);
}
function scopesContain(
  current: CandidateShareScopes,
  requested: CandidateShareScopes,
): boolean {
  return CANDIDATE_SHARE_SCOPES.every(
    (scope) => !requested[scope] || current[scope],
  );
}
function scopeForProfileSource(
  scopes: CandidateShareScopes,
  source: string,
): boolean {
  return source === "resume"
    ? scopes.resume
    : source === "github"
      ? scopes.github
      : source === "portfolio" || source === "project_library"
        ? scopes.portfolio
        : source === "linkedin"
          ? scopes.linkedin
          : source === "applications"
            ? scopes.applications
            : false;
}
function timelineAllowed(
  scopes: CandidateShareScopes,
  source: string,
): boolean {
  return source === "resume"
    ? scopes.resume
    : source === "github"
      ? scopes.github
      : source === "linkedin"
        ? scopes.linkedin
        : source === "portfolio" || source === "project_library"
          ? scopes.portfolio
          : source === "applications"
            ? scopes.applications
            : source === "interviews"
              ? scopes.interviews
              : false;
}
function resumeProjection(
  document: Awaited<ReturnType<typeof getResumeVersion>> extends infer R
    ? R extends { document: infer D }
      ? D
      : never
    : never,
  sourceFile: unknown,
) {
  return {
    summary: document.summary,
    skills: document.skills,
    experience: document.experience,
    projects: document.projects,
    education: document.education,
    certifications: document.certifications,
    sourceFile,
  };
}
function sourceProjection(
  profile: UnifiedCareerProfile,
  source: "github" | "linkedin",
) {
  const skills = profile.skills.filter((skill) =>
    skill.sources.includes(source),
  );
  return {
    links: profile.links.filter((link) => link.source === source),
    skills: skills.map((skill) => ({
      name: skill.name,
      confidence: skill.confidence,
      status: skill.status,
    })),
    projects: profile.projects
      .filter((project) =>
        project.evidence.some((evidence) => evidence.source === source),
      )
      .map((project) => ({
        name: project.name,
        technologies: project.technologies.filter((technology) =>
          skills.some((skill) => includesLoose(skill.name, technology)),
        ),
        status: project.status,
      })),
    updatedAt: profile.sourceFreshness[source] ?? null,
  };
}
function includesLoose(left: string, right: string): boolean {
  const a = left
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim();
  const b = right
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim();
  return Boolean(a && b && (a.includes(b) || b.includes(a)));
}
function parseScorecard(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => Number.isFinite(Number(item)))
      .slice(0, 20)
      .map(([key, item]) => [
        key.slice(0, 80),
        Math.max(0, Math.min(100, Math.round(Number(item)))),
      ]),
  );
}
async function decision(
  workspaceId: string,
  actorUserId: string,
  candidateId: string | null,
  action: string,
  previousValue: unknown,
  newValue: unknown,
  reason: string | null = null,
) {
  await requiredClient().from("recruiter_decision_logs").insert({
    workspace_id: workspaceId,
    candidate_id: candidateId,
    actor_user_id: actorUserId,
    action,
    previous_value: previousValue,
    new_value: newValue,
    reason,
  });
}
async function accessAudit(
  workspaceId: string,
  actorUserId: string,
  candidateUserId: string | null,
  action: string,
  resourceType: string,
  resourceId: string | null,
  scopes: CandidateShareScopes,
  metadata: Record<string, unknown>,
) {
  await requiredClient().from("recruiter_access_audit").insert({
    workspace_id: workspaceId,
    candidate_user_id: candidateUserId,
    actor_user_id: actorUserId,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    scopes,
    metadata,
  });
}
