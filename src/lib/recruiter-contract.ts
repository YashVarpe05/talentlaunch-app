export const RECRUITER_ROLES = ["owner", "workspace_admin", "manager", "recruiter", "hiring_manager", "placement_officer", "faculty", "interviewer", "student", "viewer", "custom"] as const;
export type RecruiterRole = (typeof RECRUITER_ROLES)[number];

export const RECRUITER_PERMISSIONS = [
  "workspace:manage", "members:manage", "jobs:read", "jobs:write", "candidates:read",
  "candidates:invite", "candidates:move", "matches:run", "comments:write", "reviews:write",
  "decisions:write", "analytics:read",
  "departments:manage", "teams:manage", "students:read", "students:manage",
  "drives:read", "drives:manage", "announcements:read", "announcements:write",
  "settings:manage", "exports:read", "backups:manage", "audit:read",
] as const;
export type RecruiterPermission = (typeof RECRUITER_PERMISSIONS)[number];

export const CANDIDATE_SHARE_SCOPES = ["resume", "github", "portfolio", "linkedin", "interviews", "applications"] as const;
export type CandidateShareScope = (typeof CANDIDATE_SHARE_SCOPES)[number];
export type CandidateShareScopes = Record<CandidateShareScope, boolean>;

export const RECRUITER_JOB_STATUSES = ["draft", "open", "paused", "closed", "archived"] as const;
export type RecruiterJobStatus = (typeof RECRUITER_JOB_STATUSES)[number];

export const RECRUITER_CANDIDATE_STAGES = ["consent_requested", "reviewing", "shortlisted", "interview", "offer", "hired", "rejected", "withdrawn"] as const;
export type RecruiterCandidateStage = (typeof RECRUITER_CANDIDATE_STAGES)[number];

const ROLE_PERMISSIONS: Record<RecruiterRole, readonly RecruiterPermission[]> = {
  owner: RECRUITER_PERMISSIONS,
  workspace_admin: RECRUITER_PERMISSIONS,
  manager: RECRUITER_PERMISSIONS.filter((permission) => permission !== "backups:manage"),
  recruiter: ["jobs:read", "jobs:write", "candidates:read", "candidates:invite", "candidates:move", "matches:run", "comments:write", "analytics:read"],
  hiring_manager: ["jobs:read", "candidates:read", "candidates:move", "comments:write", "reviews:write", "decisions:write", "analytics:read"],
  placement_officer: ["jobs:read", "candidates:read", "analytics:read", "departments:manage", "teams:manage", "students:read", "students:manage", "drives:read", "drives:manage", "announcements:read", "announcements:write", "exports:read", "audit:read"],
  faculty: ["jobs:read", "analytics:read", "students:read", "drives:read", "announcements:read", "comments:write"],
  interviewer: ["jobs:read", "candidates:read", "comments:write", "reviews:write"],
  student: ["jobs:read", "drives:read", "announcements:read"],
  viewer: ["jobs:read", "candidates:read", "analytics:read", "drives:read", "announcements:read"],
  custom: [],
};

export function recruiterRoleAllows(role: RecruiterRole, permission: RecruiterPermission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function emptyCandidateShareScopes(): CandidateShareScopes {
  return { resume: false, github: false, portfolio: false, linkedin: false, interviews: false, applications: false };
}

export function parseCandidateShareScopes(value: unknown): CandidateShareScopes {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return Object.fromEntries(CANDIDATE_SHARE_SCOPES.map((scope) => [scope, source[scope] === true])) as CandidateShareScopes;
}
