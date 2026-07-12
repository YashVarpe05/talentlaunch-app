import type { RecruiterPermission, RecruiterRole } from "./recruiter-contract";

export const ORGANIZATION_TYPES = ["company", "university", "placement_cell", "bootcamp", "training_institute", "hiring_partner", "internal_hr"] as const;
export const WORKSPACE_TYPES = ["enterprise", "university", "placement", "hiring", "training"] as const;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];
export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];

export type EnterpriseStudent = {
  memberId: string; userId: string; name: string; email: string | null; department: string | null; branch: string | null;
  graduationYear: number | null; cohort: string | null; resumeScore: number | null; githubScore: number | null;
  linkedinScore: number | null; portfolioScore: number | null; interviewScore: number | null; readinessScore: number;
  applications: number; interviews: number; offers: number; placed: boolean; skills: string[];
};

export type EnterpriseAnalytics = {
  students: number; activeMembers: number; resumeCompletion: number; averageResumeScore: number; averageAtsScore: number;
  githubConnected: number; linkedinConnected: number; portfolioComplete: number; interviewReady: number; placementReady: number;
  applications: number; interviews: number; offers: number; hires: number; openJobs: number; offerRate: number;
  branchAnalytics: Array<{ label: string; students: number; readiness: number }>;
  batchAnalytics: Array<{ label: string; students: number; readiness: number }>;
  skillDistribution: Array<{ label: string; count: number }>;
  funnel: Array<{ label: string; count: number }>;
};

export type EnterpriseWorkspaceState = {
  ready: boolean; migration: string | null;
  organization: { id: string; name: string; slug: string; type: OrganizationType; logoUrl: string | null; customDomain: string | null; plan: string } | null;
  workspace: { id: string; name: string; type: WorkspaceType; settings: Record<string, unknown>; featureFlags: Record<string, unknown>; securityPolicies: Record<string, unknown> } | null;
  currentRole: RecruiterRole | null; permissions: RecruiterPermission[];
  departments: Array<{ id: string; name: string }>;
  branches: Array<{ id: string; departmentId: string | null; name: string; code: string | null }>;
  teams: Array<{ id: string; departmentId: string | null; branchId: string | null; name: string; description: string | null; members: number }>;
  customRoles: Array<{ id: string; name: string; permissions: RecruiterPermission[] }>;
  members: Array<{ id: string; userId: string; name: string; email: string | null; role: RecruiterRole; status: string; departmentId: string | null; branchId: string | null; graduationYear: number | null; cohort: string | null }>;
  invitations: Array<{ id: string; email: string; role: RecruiterRole; status: string; expiresAt: string }>;
  pendingInvitations: Array<{ id: string; organizationName: string; workspaceName: string; role: RecruiterRole; expiresAt: string }>;
  drives: Array<{ id: string; companyName: string; title: string; status: string; registrationDeadline: string | null; startsAt: string | null; participants: number; placed: number }>;
  announcements: Array<{ id: string; title: string; body: string; priority: string; publishedAt: string; expiresAt: string | null }>;
  apiKeys: Array<{ id: string; label: string; prefix: string; status: string; lastUsedAt: string | null; expiresAt: string | null }>;
  backups: Array<{ id: string; label: string; createdAt: string; restoredAt: string | null }>;
  audit: Array<{ id: string; action: string; resourceType: string; resourceId: string | null; actorName: string; createdAt: string }>;
  students: EnterpriseStudent[]; analytics: EnterpriseAnalytics;
  insights: Array<{ id: string; severity: "high" | "medium" | "low"; title: string; why: string; evidence: string; recommendation: string }>;
};
