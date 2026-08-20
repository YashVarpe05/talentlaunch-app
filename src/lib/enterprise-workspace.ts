import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ORGANIZATION_TYPES, WORKSPACE_TYPES, type EnterpriseAnalytics, type EnterpriseStudent, type EnterpriseWorkspaceState, type OrganizationType, type WorkspaceType } from "./enterprise-contract";
import { RECRUITER_PERMISSIONS, RECRUITER_ROLES, type RecruiterPermission, type RecruiterRole } from "./recruiter-contract";
import { getRecruiterWorkspaceState, requireRecruiterWorkspacePermission } from "./recruiter-workspace";
import { normalizeGithubPublicScan } from "./github-public-scan";
import { normalizeObservedLinkedInIntelligenceProjection } from "./linkedin-source-policy";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import { sanitizeTelemetry } from "./telemetry-privacy";

export const ENTERPRISE_MIGRATION = "supabase/migrations/20260712050000_enterprise_workspaces.sql";
type RecordValue = Record<string, unknown>;

export { ORGANIZATION_TYPES, WORKSPACE_TYPES } from "./enterprise-contract";
export type { EnterpriseAnalytics, EnterpriseStudent, EnterpriseWorkspaceState } from "./enterprise-contract";

export class EnterpriseWorkspaceError extends Error {
  constructor(public readonly code: "MIGRATION_REQUIRED" | "WORKSPACE_REQUIRED" | "PERMISSION_DENIED" | "NOT_FOUND" | "VALIDATION_FAILED" | "DEPENDENCY_UNAVAILABLE", message: string, public readonly status: number) { super(message); this.name = "EnterpriseWorkspaceError"; }
}

const EMPTY_ANALYTICS: EnterpriseAnalytics = { students: 0, activeMembers: 0, resumeCompletion: 0, averageResumeScore: 0, averageAtsScore: 0, githubConnected: 0, linkedinConnected: 0, portfolioComplete: 0, interviewReady: 0, placementReady: 0, applications: 0, interviews: 0, offers: 0, hires: 0, openJobs: 0, offerRate: 0, branchAnalytics: [], batchAnalytics: [], skillDistribution: [], funnel: [] };

function empty(migration: string | null): EnterpriseWorkspaceState {
  return { ready: migration == null, migration, organization: null, workspace: null, currentRole: null, permissions: [], departments: [], branches: [], teams: [], customRoles: [], members: [], invitations: [], pendingInvitations: [], drives: [], announcements: [], apiKeys: [], backups: [], audit: [], students: [], analytics: EMPTY_ANALYTICS, insights: [] };
}

export async function getEnterpriseWorkspaceState(userId: string, requestedWorkspaceId: string | null = null): Promise<EnterpriseWorkspaceState> {
  const supabase = client();
  if (!supabase) return empty(ENTERPRISE_MIGRATION);
  const base = await getRecruiterWorkspaceState(userId, requestedWorkspaceId);
  const pendingInvitations = await invitationsForUser(userId).catch(() => []);
  if (!base.ready) return { ...empty(ENTERPRISE_MIGRATION), pendingInvitations };
  if (!base.workspace || !base.organization || !base.currentMember) return { ...empty(null), pendingInvitations };
  const workspaceId = base.workspace.id;
  const canManage = base.permissions.includes("members:manage");
  const canReadStudents = base.permissions.includes("students:read") || base.permissions.includes("analytics:read");
  const [workspace, organization, branches, teams, teamMembers, roles, members, invitations, drives, participants, announcements, keys, backups, audits] = await Promise.all([
    supabase.from("recruiter_workspaces").select("id, name, workspace_type, settings, feature_flags, security_policies").eq("id", workspaceId).single(),
    supabase.from("recruiter_organizations").select("id, name, slug, organization_type, logo_url, custom_domain, plan").eq("id", base.organization.id).single(),
    supabase.from("enterprise_branches").select("id, department_id, name, code").eq("workspace_id", workspaceId).order("name"),
    supabase.from("enterprise_teams").select("id, department_id, branch_id, name, description").eq("workspace_id", workspaceId).order("name"),
    supabase.from("enterprise_team_members").select("team_id").eq("workspace_id", workspaceId).limit(10_000),
    supabase.from("enterprise_custom_roles").select("id, name, permissions").eq("workspace_id", workspaceId).order("name"),
    supabase.from("recruiter_members").select("id, user_id, role, status, department_id, branch_id, graduation_year, cohort").eq("workspace_id", workspaceId).neq("status", "removed").order("created_at").limit(10_000),
    canManage ? supabase.from("enterprise_invitations").select("id, email, role, status, expires_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(500) : Promise.resolve({ data: [], error: null }),
    supabase.from("enterprise_placement_drives").select("id, company_name, title, status, registration_deadline, starts_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(500),
    supabase.from("enterprise_drive_participants").select("drive_id, status").eq("workspace_id", workspaceId).limit(20_000),
    supabase.from("enterprise_announcements").select("id, title, body, priority, published_at, expires_at").eq("workspace_id", workspaceId).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order("published_at", { ascending: false }).limit(100),
    base.permissions.includes("settings:manage") ? supabase.from("enterprise_api_keys").select("id, label, key_prefix, status, last_used_at, expires_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    base.permissions.includes("backups:manage") ? supabase.from("enterprise_backups").select("id, label, created_at, restored_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(100) : Promise.resolve({ data: [], error: null }),
    base.permissions.includes("audit:read") ? supabase.from("enterprise_audit_logs").select("id, actor_user_id, action, resource_type, resource_id, created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(200) : Promise.resolve({ data: [], error: null }),
  ]);
  const failure = workspace.error ?? organization.error ?? branches.error ?? teams.error ?? teamMembers.error ?? roles.error ?? members.error ?? invitations.error ?? drives.error ?? participants.error ?? announcements.error ?? keys.error ?? backups.error ?? audits.error;
  if (failure || !workspace.data || !organization.data) {
    if (isMissingSchemaError(failure)) return { ...empty(ENTERPRISE_MIGRATION), pendingInvitations };
    throw dependency();
  }
  const workspaceRow = workspace.data;
  const organizationRow = organization.data;
  const memberRows = members.data ?? [];
  const userIds = memberRows.map((row) => String(row.user_id));
  const profiles = await loadByUserIds(supabase, "app_users", "id, name, email", "id", userIds);
  const profileMap = new Map(profiles.map((row) => [String(row.id), row]));
  const mappedMembers = memberRows.map((row) => ({ id: String(row.id), userId: String(row.user_id), name: String(profileMap.get(String(row.user_id))?.name ?? "Member"), email: profileMap.get(String(row.user_id))?.email ? String(profileMap.get(String(row.user_id))?.email) : null, role: row.role as RecruiterRole, status: String(row.status), departmentId: row.department_id ? String(row.department_id) : null, branchId: row.branch_id ? String(row.branch_id) : null, graduationYear: row.graduation_year == null ? null : Number(row.graduation_year), cohort: row.cohort ? String(row.cohort) : null }));
  const students = canReadStudents ? await loadStudents(mappedMembers.filter((member) => member.role === "student" && member.status === "active"), base.departments, branches.data ?? []) : [];
  const analytics = buildAnalytics(students, mappedMembers, base.jobs, drives.data ?? [], participants.data ?? []);
  const teamCounts = countBy((teamMembers.data ?? []).map((row) => String(row.team_id)));
  const driveCounts = countBy((participants.data ?? []).map((row) => String(row.drive_id)));
  const placedCounts = countBy((participants.data ?? []).filter((row) => row.status === "placed").map((row) => String(row.drive_id)));
  const actorIds = (audits.data ?? []).map((row) => String(row.actor_user_id ?? "")).filter(Boolean);
  const actors = await loadByUserIds(supabase, "app_users", "id, name", "id", actorIds);
  const actorMap = new Map(actors.map((row) => [String(row.id), String(row.name ?? "Member")]));
  return {
    ready: true, migration: null,
    organization: { id: String(organizationRow.id), name: String(organizationRow.name), slug: String(organizationRow.slug), type: organizationRow.organization_type as OrganizationType, logoUrl: organizationRow.logo_url ? String(organizationRow.logo_url) : null, customDomain: organizationRow.custom_domain ? String(organizationRow.custom_domain) : null, plan: String(organizationRow.plan) },
    workspace: { id: workspaceId, name: String(workspaceRow.name), type: workspaceRow.workspace_type as WorkspaceType, settings: object(workspaceRow.settings), featureFlags: object(workspaceRow.feature_flags), securityPolicies: object(workspaceRow.security_policies) },
    currentRole: base.currentMember.role, permissions: base.permissions,
    departments: base.departments,
    branches: (branches.data ?? []).map((row) => ({ id: String(row.id), departmentId: row.department_id ? String(row.department_id) : null, name: String(row.name), code: row.code ? String(row.code) : null })),
    teams: (teams.data ?? []).map((row) => ({ id: String(row.id), departmentId: row.department_id ? String(row.department_id) : null, branchId: row.branch_id ? String(row.branch_id) : null, name: String(row.name), description: row.description ? String(row.description) : null, members: teamCounts.get(String(row.id)) ?? 0 })),
    customRoles: (roles.data ?? []).map((row) => ({ id: String(row.id), name: String(row.name), permissions: permissions(row.permissions) })),
    members: mappedMembers,
    invitations: (invitations.data ?? []).map((row) => ({ id: String(row.id), email: String(row.email), role: row.role as RecruiterRole, status: String(row.status), expiresAt: String(row.expires_at) })),
    pendingInvitations,
    drives: (drives.data ?? []).map((row) => ({ id: String(row.id), companyName: String(row.company_name), title: String(row.title), status: String(row.status), registrationDeadline: row.registration_deadline ? String(row.registration_deadline) : null, startsAt: row.starts_at ? String(row.starts_at) : null, participants: driveCounts.get(String(row.id)) ?? 0, placed: placedCounts.get(String(row.id)) ?? 0 })),
    announcements: (announcements.data ?? []).map((row) => ({ id: String(row.id), title: String(row.title), body: String(row.body), priority: String(row.priority), publishedAt: String(row.published_at), expiresAt: row.expires_at ? String(row.expires_at) : null })),
    apiKeys: (keys.data ?? []).map((row) => ({ id: String(row.id), label: String(row.label), prefix: String(row.key_prefix), status: String(row.status), lastUsedAt: row.last_used_at ? String(row.last_used_at) : null, expiresAt: row.expires_at ? String(row.expires_at) : null })),
    backups: (backups.data ?? []).map((row) => ({ id: String(row.id), label: String(row.label), createdAt: String(row.created_at), restoredAt: row.restored_at ? String(row.restored_at) : null })),
    audit: (audits.data ?? []).map((row) => ({ id: String(row.id), action: String(row.action), resourceType: String(row.resource_type), resourceId: row.resource_id ? String(row.resource_id) : null, actorName: actorMap.get(String(row.actor_user_id)) ?? "System", createdAt: String(row.created_at) })),
    students, analytics, insights: buildInsights(analytics),
  };
}

export async function createEnterpriseWorkspace(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const organizationName = clean(input.organizationName, 160);
  const workspaceName = clean(input.workspaceName, 160);
  const organizationType = ORGANIZATION_TYPES.includes(input.organizationType as OrganizationType) ? input.organizationType as OrganizationType : null;
  const workspaceType = WORKSPACE_TYPES.includes(input.workspaceType as WorkspaceType) ? input.workspaceType as WorkspaceType : null;
  if (!organizationName || !workspaceName || !organizationType || !workspaceType) throw validation("Organization name, workspace name, and valid workspace types are required.");
  const supabase = requiredClient();
  const slug = `${slugify(organizationName).slice(0, 48)}-${randomUUID().slice(0, 8)}`;
  const { data, error } = await supabase.rpc("create_enterprise_workspace", { p_user_id: userId, p_organization_name: organizationName, p_slug: slug, p_workspace_name: workspaceName, p_organization_type: organizationType, p_workspace_type: workspaceType });
  if (error) throw isMissingSchemaError(error) ? migration() : dependency();
  return getEnterpriseWorkspaceState(userId, data?.[0]?.workspace_id ? String(data[0].workspace_id) : null);
}

export async function createEnterpriseStructure(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const workspaceId = uuid(input.workspaceId);
  const kind = String(input.kind ?? "");
  const permission: RecruiterPermission = kind === "team" ? "teams:manage" : kind === "custom_role" ? "members:manage" : "departments:manage";
  const access = await requireRecruiterWorkspacePermission(userId, workspaceId, permission);
  const name = clean(input.name, 120);
  if (!name) throw validation("A name is required.");
  const supabase = requiredClient();
  let table: string;
  let row: RecordValue;
  if (kind === "department") { table = "recruiter_departments"; row = { workspace_id: access.workspaceId, name }; }
  else if (kind === "branch") { table = "enterprise_branches"; row = { workspace_id: access.workspaceId, department_id: await relatedId(access.workspaceId, "recruiter_departments", input.departmentId), name, code: code(input.code) }; }
  else if (kind === "team") { table = "enterprise_teams"; row = { workspace_id: access.workspaceId, department_id: await relatedId(access.workspaceId, "recruiter_departments", input.departmentId), branch_id: await relatedId(access.workspaceId, "enterprise_branches", input.branchId), name, description: clean(input.description, 1000), created_by: userId }; }
  else if (kind === "custom_role") { table = "enterprise_custom_roles"; row = { workspace_id: access.workspaceId, name, permissions: permissions(input.permissions), created_by: userId }; }
  else throw validation("Structure type is invalid.");
  const { data, error } = await supabase.from(table).insert(row).select("id").single();
  if (error) throw error.code === "23505" ? validation("That name already exists in this workspace.") : dependency();
  await audit(access.workspaceId, userId, `${kind}.created`, kind, String(data.id), null, row);
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function updateEnterpriseTeamMember(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(input.workspaceId), "teams:manage");
  const teamId = await relatedId(access.workspaceId, "enterprise_teams", input.teamId, true);
  const memberId = await relatedId(access.workspaceId, "recruiter_members", input.memberId, true);
  const remove = input.remove === true;
  const supabase = requiredClient();
  const mutation = remove
    ? supabase.from("enterprise_team_members").delete().eq("workspace_id", access.workspaceId).eq("team_id", teamId).eq("member_id", memberId)
    : supabase.from("enterprise_team_members").upsert({ workspace_id: access.workspaceId, team_id: teamId, member_id: memberId }, { onConflict: "team_id,member_id" });
  const { error } = await mutation;
  if (error) throw dependency();
  await audit(access.workspaceId, userId, remove ? "team.member_removed" : "team.member_added", "team", teamId, null, { memberId });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function inviteEnterpriseMember(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const workspaceId = uuid(input.workspaceId);
  const email = emailAddress(input.email);
  const role = RECRUITER_ROLES.includes(input.role as RecruiterRole) && !["owner"].includes(String(input.role)) ? input.role as RecruiterRole : null;
  if (!email || !role) throw validation("A valid email and assignable role are required.");
  const access = await requireRecruiterWorkspacePermission(userId, workspaceId, role === "student" ? "students:manage" : "members:manage");
  const supabase = requiredClient();
  const customRoleId = role === "custom" ? await relatedId(access.workspaceId, "enterprise_custom_roles", input.customRoleId, true) : null;
  const departmentId = await relatedId(access.workspaceId, "recruiter_departments", input.departmentId);
  const branchId = await relatedId(access.workspaceId, "enterprise_branches", input.branchId);
  const row = { workspace_id: access.workspaceId, email, role, custom_role_id: customRoleId, department_id: departmentId, branch_id: branchId, enrollment_id: clean(input.enrollmentId, 100), graduation_year: optionalInteger(input.graduationYear, 1950, 2200), cohort: clean(input.cohort, 100), invited_by: userId, status: "pending", expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(), updated_at: new Date().toISOString() };
  const existingInvitation = await supabase.from("enterprise_invitations").select("id").eq("workspace_id", access.workspaceId).ilike("email", email).eq("status", "pending").maybeSingle();
  const mutation = existingInvitation.data
    ? supabase.from("enterprise_invitations").update(row).eq("id", existingInvitation.data.id).eq("workspace_id", access.workspaceId).select("id").single()
    : supabase.from("enterprise_invitations").insert(row).select("id").single();
  const { data, error } = await mutation;
  if (error) throw dependency();
  const matched = await supabase.from("app_users").select("id").ilike("email", email).maybeSingle();
  if (matched.data?.id) await supabase.from("user_notifications").insert({ user_id: matched.data.id, title: "Workspace invitation", body: "You were invited to join an organization workspace in TalentLaunch.", type: "enterprise_invitation", metadata: { invitationId: data.id, workspaceId: access.workspaceId, role } });
  await audit(access.workspaceId, userId, "invitation.created", "invitation", String(data.id), null, { email, role, accountMatched: Boolean(matched.data?.id) });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function acceptEnterpriseInvitation(userId: string, invitationId: unknown): Promise<EnterpriseWorkspaceState> {
  const id = uuid(invitationId);
  const { data, error } = await requiredClient().rpc("accept_enterprise_invitation", { p_user_id: userId, p_invitation_id: id });
  if (error) throw isMissingSchemaError(error) ? migration() : validation("This invitation is unavailable, expired, or belongs to another email address.");
  const member = await requiredClient().from("recruiter_members").select("workspace_id").eq("id", data).maybeSingle();
  return getEnterpriseWorkspaceState(userId, member.data?.workspace_id ? String(member.data.workspace_id) : null);
}

export async function updateEnterpriseMember(userId: string, memberIdValue: unknown, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const memberId = uuid(memberIdValue);
  const supabase = requiredClient();
  const target = await supabase.from("recruiter_members").select("id, workspace_id, user_id, role, status, department_id, branch_id, custom_role_id, graduation_year, cohort").eq("id", memberId).maybeSingle();
  if (target.error || !target.data) throw notFound("Member not found.");
  const access = await requireRecruiterWorkspacePermission(userId, String(target.data.workspace_id), target.data.role === "student" ? "students:manage" : "members:manage");
  if (target.data.role === "owner") throw validation("The workspace owner cannot be modified here.");
  const role = RECRUITER_ROLES.includes(input.role as RecruiterRole) && input.role !== "owner" ? input.role as RecruiterRole : target.data.role as RecruiterRole;
  const status = ["active", "suspended", "removed"].includes(String(input.status)) ? String(input.status) : String(target.data.status);
  const supplied = (key: string) => Object.prototype.hasOwnProperty.call(input, key);
  const departmentId = supplied("departmentId") ? await relatedId(access.workspaceId, "recruiter_departments", input.departmentId) : target.data.department_id;
  const branchId = supplied("branchId") ? await relatedId(access.workspaceId, "enterprise_branches", input.branchId) : target.data.branch_id;
  const customRoleId = role !== "custom" ? null : supplied("customRoleId") ? await relatedId(access.workspaceId, "enterprise_custom_roles", input.customRoleId, true) : target.data.custom_role_id;
  const update = {
    role,
    status,
    department_id: departmentId,
    branch_id: branchId,
    custom_role_id: customRoleId,
    graduation_year: supplied("graduationYear") ? optionalInteger(input.graduationYear, 1950, 2200) : target.data.graduation_year,
    cohort: supplied("cohort") ? clean(input.cohort, 100) : target.data.cohort,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("recruiter_members").update(update).eq("id", memberId).eq("workspace_id", access.workspaceId);
  if (error) throw dependency();
  await audit(access.workspaceId, userId, "member.updated", "member", memberId, { role: target.data.role, status: target.data.status }, { role, status });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function createPlacementDrive(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(input.workspaceId), "drives:manage");
  const companyName = clean(input.companyName, 160); const title = clean(input.title, 200);
  if (!companyName || !title) throw validation("Company and drive title are required.");
  const row = { workspace_id: access.workspaceId, department_id: await relatedId(access.workspaceId, "recruiter_departments", input.departmentId), company_name: companyName, title, description: cleanMultiline(input.description, 10_000), location: clean(input.location, 200), eligibility: object(sanitizeTelemetry(input.eligibility)), status: ["draft", "announced", "registration"].includes(String(input.status)) ? input.status : "draft", registration_deadline: date(input.registrationDeadline), starts_at: date(input.startsAt), ends_at: date(input.endsAt), created_by: userId };
  const { data, error } = await requiredClient().from("enterprise_placement_drives").insert(row).select("id").single();
  if (error) throw dependency();
  await audit(access.workspaceId, userId, "drive.created", "placement_drive", String(data.id), null, { companyName, title, status: row.status });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function updateDriveParticipant(userId: string, driveIdValue: unknown, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const driveId = uuid(driveIdValue); const memberId = uuid(input.memberId);
  const supabase = requiredClient();
  const drive = await supabase.from("enterprise_placement_drives").select("workspace_id").eq("id", driveId).maybeSingle();
  if (drive.error || !drive.data) throw notFound("Placement drive not found.");
  const access = await requireRecruiterWorkspacePermission(userId, String(drive.data.workspace_id), "drives:manage");
  const member = await supabase.from("recruiter_members").select("id").eq("id", memberId).eq("workspace_id", access.workspaceId).eq("role", "student").eq("status", "active").maybeSingle();
  if (!member.data) throw validation("Choose an active student from this workspace.");
  const statuses = ["eligible", "invited", "registered", "assessment", "interview", "offer", "placed", "rejected", "withdrawn"];
  const status = statuses.includes(String(input.status)) ? String(input.status) : null;
  if (!status) throw validation("Participant status is invalid.");
  const { error } = await supabase.from("enterprise_drive_participants").upsert({ workspace_id: access.workspaceId, drive_id: driveId, member_id: memberId, status, notes: clean(input.notes, 2000), updated_at: new Date().toISOString() }, { onConflict: "drive_id,member_id" });
  if (error) throw dependency();
  await audit(access.workspaceId, userId, "drive.participant_updated", "placement_drive", driveId, null, { memberId, status });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function publishEnterpriseAnnouncement(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(input.workspaceId), "announcements:write");
  const title = clean(input.title, 200); const body = cleanMultiline(input.body, 8_000);
  if (!title || !body) throw validation("Announcement title and message are required.");
  const audience = object(sanitizeTelemetry(input.audience));
  const priority = ["normal", "important", "urgent"].includes(String(input.priority)) ? String(input.priority) : "normal";
  const supabase = requiredClient();
  const { data, error } = await supabase.from("enterprise_announcements").insert({ workspace_id: access.workspaceId, title, body, audience, priority, expires_at: date(input.expiresAt), created_by: userId }).select("id").single();
  if (error) throw dependency();
  let members = supabase.from("recruiter_members").select("user_id").eq("workspace_id", access.workspaceId).eq("status", "active");
  if (typeof audience.role === "string") members = members.eq("role", audience.role);
  if (typeof audience.departmentId === "string") members = members.eq("department_id", audience.departmentId);
  if (typeof audience.branchId === "string") members = members.eq("branch_id", audience.branchId);
  const recipients = await members.limit(10_000);
  if ((recipients.data ?? []).length) await supabase.from("user_notifications").insert((recipients.data ?? []).map((row) => ({ user_id: row.user_id, title, body: body.slice(0, 500), type: "workspace_announcement", metadata: { workspaceId: access.workspaceId, announcementId: data.id, priority } })));
  await audit(access.workspaceId, userId, "announcement.published", "announcement", String(data.id), null, { title, priority, recipients: recipients.data?.length ?? 0 });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function saveEnterpriseSettings(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(input.workspaceId), "settings:manage");
  const logoUrl = optionalHttpsUrl(input.logoUrl); const customDomain = optionalDomain(input.customDomain);
  const settings = boundedObject(input.settings, 32_768); const featureFlags = booleanRecord(input.featureFlags); const securityPolicies = boundedObject(input.securityPolicies, 32_768);
  const supabase = requiredClient();
  const workspace = await supabase.from("recruiter_workspaces").select("organization_id, settings, feature_flags, security_policies").eq("id", access.workspaceId).maybeSingle();
  if (!workspace.data) throw notFound("Workspace not found.");
  const [workspaceUpdate, orgUpdate] = await Promise.all([
    supabase.from("recruiter_workspaces").update({ settings, feature_flags: featureFlags, security_policies: securityPolicies, updated_at: new Date().toISOString() }).eq("id", access.workspaceId),
    supabase.from("recruiter_organizations").update({ logo_url: logoUrl, custom_domain: customDomain, updated_at: new Date().toISOString() }).eq("id", workspace.data.organization_id),
  ]);
  if (workspaceUpdate.error || orgUpdate.error) throw dependency();
  await audit(access.workspaceId, userId, "workspace.settings_updated", "workspace", access.workspaceId, { settings: workspace.data.settings, featureFlags: workspace.data.feature_flags, securityPolicies: workspace.data.security_policies }, { settings, featureFlags, securityPolicies, logoUrl, customDomain });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function createEnterpriseApiKey(userId: string, input: RecordValue): Promise<{ state: EnterpriseWorkspaceState; secret: string }> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(input.workspaceId), "settings:manage");
  const label = clean(input.label, 100); if (!label) throw validation("API key label is required.");
  const secret = `tlw_${randomBytes(32).toString("base64url")}`; const prefix = secret.slice(0, 12); const keyHash = createHash("sha256").update(secret).digest("hex");
  const allowed = permissions(input.permissions);
  const { data, error } = await requiredClient().from("enterprise_api_keys").insert({ workspace_id: access.workspaceId, label, key_prefix: prefix, key_hash: keyHash, permissions: allowed, expires_at: date(input.expiresAt), created_by: userId }).select("id").single();
  if (error) throw dependency();
  await audit(access.workspaceId, userId, "api_key.created", "api_key", String(data.id), null, { label, prefix, permissions: allowed });
  return { state: await getEnterpriseWorkspaceState(userId, access.workspaceId), secret };
}

export async function revokeEnterpriseApiKey(userId: string, keyIdValue: unknown): Promise<EnterpriseWorkspaceState> {
  const keyId = uuid(keyIdValue); const supabase = requiredClient();
  const key = await supabase.from("enterprise_api_keys").select("workspace_id, status").eq("id", keyId).maybeSingle();
  if (!key.data) throw notFound("API key not found.");
  const access = await requireRecruiterWorkspacePermission(userId, String(key.data.workspace_id), "settings:manage");
  await supabase.from("enterprise_api_keys").update({ status: "revoked", revoked_at: new Date().toISOString() }).eq("id", keyId).eq("workspace_id", access.workspaceId);
  await audit(access.workspaceId, userId, "api_key.revoked", "api_key", keyId, { status: key.data.status }, { status: "revoked" });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function authenticateEnterpriseApiKey(secret: string): Promise<{ workspaceId: string; permissions: RecruiterPermission[] } | null> {
  if (!/^tlw_[A-Za-z0-9_-]{40,50}$/.test(secret)) return null;
  const hash = createHash("sha256").update(secret).digest("hex"); const supabase = requiredClient();
  const key = await supabase.from("enterprise_api_keys").select("id, workspace_id, permissions, status, expires_at").eq("key_hash", hash).eq("status", "active").maybeSingle();
  if (!key.data || (key.data.expires_at && Date.parse(String(key.data.expires_at)) <= Date.now())) return null;
  await supabase.from("enterprise_api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.data.id);
  return { workspaceId: String(key.data.workspace_id), permissions: permissions(key.data.permissions) };
}

export async function exportEnterpriseWorkspace(userId: string, workspaceIdValue: unknown): Promise<RecordValue> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(workspaceIdValue), "exports:read");
  return workspaceSnapshot(access.workspaceId);
}

export async function createEnterpriseBackup(userId: string, input: RecordValue): Promise<EnterpriseWorkspaceState> {
  const access = await requireRecruiterWorkspacePermission(userId, uuid(input.workspaceId), "backups:manage");
  const label = clean(input.label, 160) ?? `Backup ${new Date().toISOString().slice(0, 10)}`;
  const { data, error } = await requiredClient().from("enterprise_backups").insert({ workspace_id: access.workspaceId, label, snapshot: await workspaceSnapshot(access.workspaceId), created_by: userId }).select("id").single();
  if (error) throw dependency();
  await audit(access.workspaceId, userId, "backup.created", "backup", String(data.id), null, { label });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

export async function restoreEnterpriseBackup(userId: string, backupIdValue: unknown): Promise<EnterpriseWorkspaceState> {
  const backupId = uuid(backupIdValue); const supabase = requiredClient();
  const backup = await supabase.from("enterprise_backups").select("workspace_id, snapshot, restored_at").eq("id", backupId).maybeSingle();
  if (!backup.data) throw notFound("Backup not found.");
  const access = await requireRecruiterWorkspacePermission(userId, String(backup.data.workspace_id), "backups:manage");
  const snapshot = object(backup.data.snapshot); const workspace = object(snapshot.workspace); const organization = object(snapshot.organization);
  const current = await supabase.from("recruiter_workspaces").select("organization_id, settings, feature_flags, security_policies").eq("id", access.workspaceId).maybeSingle();
  if (!current.data) throw notFound("Workspace not found.");
  const [workspaceResult, orgResult] = await Promise.all([
    supabase.from("recruiter_workspaces").update({ settings: object(workspace.settings), feature_flags: booleanRecord(workspace.featureFlags), security_policies: object(workspace.securityPolicies), updated_at: new Date().toISOString() }).eq("id", access.workspaceId),
    supabase.from("recruiter_organizations").update({ logo_url: optionalHttpsUrl(organization.logoUrl), custom_domain: optionalDomain(organization.customDomain), updated_at: new Date().toISOString() }).eq("id", current.data.organization_id),
  ]);
  if (workspaceResult.error || orgResult.error) throw dependency();
  await supabase.from("enterprise_backups").update({ restored_at: new Date().toISOString(), restored_by: userId }).eq("id", backupId).eq("workspace_id", access.workspaceId);
  await audit(access.workspaceId, userId, "backup.restored", "backup", backupId, { restoredAt: backup.data.restored_at }, { restoredAt: new Date().toISOString() });
  return getEnterpriseWorkspaceState(userId, access.workspaceId);
}

async function workspaceSnapshot(workspaceId: string): Promise<RecordValue> {
  const supabase = requiredClient();
  const [workspace, organization, departments, branches, teams, roles, drives, announcements] = await Promise.all([
    supabase.from("recruiter_workspaces").select("id, organization_id, name, workspace_type, settings, feature_flags, security_policies").eq("id", workspaceId).single(),
    supabase.from("recruiter_workspaces").select("recruiter_organizations(id, name, slug, organization_type, logo_url, custom_domain, plan)").eq("id", workspaceId).single(),
    supabase.from("recruiter_departments").select("id, name").eq("workspace_id", workspaceId),
    supabase.from("enterprise_branches").select("id, department_id, name, code").eq("workspace_id", workspaceId),
    supabase.from("enterprise_teams").select("id, department_id, branch_id, name, description").eq("workspace_id", workspaceId),
    supabase.from("enterprise_custom_roles").select("id, name, permissions").eq("workspace_id", workspaceId),
    supabase.from("enterprise_placement_drives").select("id, department_id, company_name, title, description, location, eligibility, status, registration_deadline, starts_at, ends_at").eq("workspace_id", workspaceId),
    supabase.from("enterprise_announcements").select("id, title, body, audience, priority, published_at, expires_at").eq("workspace_id", workspaceId),
  ]);
  const error = workspace.error ?? organization.error ?? departments.error ?? branches.error ?? teams.error ?? roles.error ?? drives.error ?? announcements.error;
  if (error || !workspace.data || !organization.data) throw dependency();
  const workspaceRow = workspace.data; const organizationRow = organization.data;
  return { schemaVersion: "1.0", exportedAt: new Date().toISOString(), workspace: { id: workspaceId, name: workspaceRow.name, type: workspaceRow.workspace_type, settings: workspaceRow.settings, featureFlags: workspaceRow.feature_flags, securityPolicies: workspaceRow.security_policies }, organization: relation(organizationRow.recruiter_organizations), departments: departments.data ?? [], branches: branches.data ?? [], teams: teams.data ?? [], customRoles: roles.data ?? [], drives: drives.data ?? [], announcements: announcements.data ?? [] };
}

async function loadStudents(members: EnterpriseWorkspaceState["members"], departments: Array<{ id: string; name: string }>, branches: RecordValue[]): Promise<EnterpriseStudent[]> {
  const supabase = requiredClient(); const ids = members.map((member) => member.userId);
  const [profiles, resumes, portfolios, interviews, applications] = await Promise.all([
    loadByUserIds(supabase, "app_users", "id, name, email, skills, github_scan, linkedin_scan", "id", ids),
    loadByUserIds(supabase, "base_resumes", "user_id, overall_score, report, uploaded_at", "user_id", ids, [{ op: "eq", column: "is_current", value: true }]),
    loadByUserIds(supabase, "portfolio_analyses", "user_id, overall_score, created_at", "user_id", ids),
    loadByUserIds(supabase, "resume_interview_sessions", "user_id, status, final_report, created_at", "user_id", ids),
    loadByUserIds(supabase, "applications", "user_id, status, stage_key, match_score, ats_score, created_at", "user_id", ids, [{ op: "is", column: "deleted_at", value: null }]),
  ]);
  const latestResume = latestBy(resumes, "user_id", "uploaded_at"); const latestPortfolio = latestBy(portfolios, "user_id", "created_at"); const latestInterview = latestBy(interviews, "user_id", "created_at");
  const profileMap = new Map(profiles.map((row) => [String(row.id), row])); const departmentMap = new Map(departments.map((item) => [item.id, item.name])); const branchMap = new Map(branches.map((item) => [String(item.id), String(item.name)]));
  const apps = groupBy(applications, (row) => String(row.user_id));
  return members.map((member) => {
    const profile = profileMap.get(member.userId) ?? {}; const resume = latestResume.get(member.userId); const portfolio = latestPortfolio.get(member.userId); const interview = latestInterview.get(member.userId); const userApps = apps.get(member.userId) ?? [];
    const resumeScore = numeric(resume?.overall_score); const githubScore = githubHealth(profile.github_scan); const linkedinScore = normalizeObservedLinkedInIntelligenceProjection(profile.linkedin_scan)?.overallScore ?? null; const portfolioScore = numeric(portfolio?.overall_score); const interviewScore = nestedScore(interview?.final_report, ["readinessScore", "score", "overallScore"]);
    const scores = [resumeScore, githubScore, linkedinScore, portfolioScore, interviewScore].filter((value): value is number => value !== null); const readinessScore = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : 0;
    const stages = userApps.map((item) => String(item.stage_key ?? item.status));
    return { memberId: member.id, userId: member.userId, name: String(profile.name ?? member.name), email: profile.email ? String(profile.email) : member.email, department: member.departmentId ? departmentMap.get(member.departmentId) ?? null : null, branch: member.branchId ? branchMap.get(member.branchId) ?? null : null, graduationYear: member.graduationYear, cohort: member.cohort, resumeScore, githubScore, linkedinScore, portfolioScore, interviewScore, readinessScore, applications: userApps.length, interviews: stages.filter((stage) => /interview|assessment/.test(stage)).length, offers: stages.filter((stage) => /offer|accepted/.test(stage)).length, placed: stages.some((stage) => /accepted|hired/.test(stage)), skills: strings(profile.skills, 100) };
  }).sort((left, right) => right.readinessScore - left.readinessScore || left.name.localeCompare(right.name));
}

export function buildAnalytics(students: EnterpriseStudent[], members: EnterpriseWorkspaceState["members"], jobs: Array<{ status: string }>, drives: RecordValue[], participants: RecordValue[]): EnterpriseAnalytics {
  const averageOf = (values: Array<number | null>) => { const present = values.filter((value): value is number => value !== null); return present.length ? Math.round(present.reduce((sum, value) => sum + value, 0) / present.length) : 0; };
  const applications = students.reduce((sum, item) => sum + item.applications, 0); const interviews = students.reduce((sum, item) => sum + item.interviews, 0); const offers = students.reduce((sum, item) => sum + item.offers, 0); const hires = students.filter((item) => item.placed).length;
  const grouped = (key: (student: EnterpriseStudent) => string) => [...groupBy(students, key)].map(([label, rows]) => ({ label, students: rows.length, readiness: averageOf(rows.map((row) => row.readinessScore)) })).sort((a, b) => b.students - a.students || a.label.localeCompare(b.label));
  const skills = countBy(students.flatMap((student) => student.skills.map((skill) => skill.trim()).filter(Boolean).map((skill) => skill.toLowerCase())));
  const participantStages = countBy(participants.map((row) => String(row.status)));
  return { students: students.length, activeMembers: members.filter((member) => member.status === "active").length, resumeCompletion: percentage(students.filter((student) => student.resumeScore !== null).length, students.length), averageResumeScore: averageOf(students.map((student) => student.resumeScore)), averageAtsScore: averageOf(students.map((student) => student.resumeScore)), githubConnected: percentage(students.filter((student) => student.githubScore !== null).length, students.length), linkedinConnected: percentage(students.filter((student) => student.linkedinScore !== null).length, students.length), portfolioComplete: percentage(students.filter((student) => student.portfolioScore !== null).length, students.length), interviewReady: percentage(students.filter((student) => (student.interviewScore ?? 0) >= 70).length, students.length), placementReady: percentage(students.filter((student) => student.readinessScore >= 70).length, students.length), applications, interviews, offers, hires, openJobs: jobs.filter((job) => job.status === "open").length, offerRate: percentage(offers, Math.max(1, interviews)), branchAnalytics: grouped((student) => student.branch ?? "Unassigned"), batchAnalytics: grouped((student) => String(student.graduationYear ?? student.cohort ?? "Unassigned")), skillDistribution: [...skills].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([label, count]) => ({ label, count })), funnel: ["eligible", "registered", "assessment", "interview", "offer", "placed"].map((label) => ({ label, count: participantStages.get(label) ?? (label === "registered" ? drives.length : 0) })) };
}

export function buildInsights(analytics: EnterpriseAnalytics): EnterpriseWorkspaceState["insights"] {
  const items: EnterpriseWorkspaceState["insights"] = [];
  const add = (id: string, severity: "high" | "medium" | "low", title: string, why: string, evidence: string, recommendation: string) => items.push({ id, severity, title, why, evidence, recommendation });
  if (analytics.resumeCompletion < 80) add("resume_completion", "high", "Resume completion needs attention", "Students without a current resume cannot be evaluated consistently for placement opportunities.", `${analytics.resumeCompletion}% of students have a current resume.`, "Schedule a resume completion campaign and review progress by branch.");
  if (analytics.placementReady < 60) add("placement_readiness", "high", "Placement readiness is below target", "Low readiness combines gaps across resumes, public proof, portfolios, and interview preparation.", `${analytics.placementReady}% of students currently meet the 70-point readiness threshold.`, "Prioritize the lowest-scoring readiness source for each branch before the next drive.");
  if (analytics.githubConnected < 60) add("github", "medium", "Technical evidence coverage is limited", "Public project evidence helps validate technical skills during screening.", `${analytics.githubConnected}% of students have GitHub evidence.`, "Run a project publishing and README quality workshop using existing GitHub Intelligence reports.");
  if (analytics.interviewReady < 60) add("interview", "medium", "Interview practice coverage is limited", "Students with no recent interview evidence have less predictable readiness for active drives.", `${analytics.interviewReady}% of students have an interview readiness score of 70 or higher.`, "Assign role-specific interview simulations to students registered for upcoming drives.");
  if (analytics.offers > 0 && analytics.offerRate < 25) add("offer_rate", "medium", "Interview-to-offer conversion is low", "A low offer rate can signal role-fit, evidence, or interview-performance gaps.", `${analytics.offerRate}% interview-to-offer conversion.`, "Compare rejected candidates by role, branch, and readiness dimension before changing training priorities.");
  if (!items.length) add("healthy", "low", "Readiness indicators are healthy", "No high-risk aggregate threshold was triggered.", `${analytics.placementReady}% placement-ready with ${analytics.resumeCompletion}% resume completion.`, "Continue weekly monitoring and focus coaching on individual evidence gaps.");
  return items;
}

async function invitationsForUser(userId: string): Promise<EnterpriseWorkspaceState["pendingInvitations"]> {
  const supabase = requiredClient(); const user = await supabase.from("app_users").select("email, email_verified").eq("id", userId).maybeSingle();
  if (!user.data?.email || user.data.email_verified !== true) return [];
  const rows = await supabase.from("enterprise_invitations").select("id, workspace_id, role, expires_at").ilike("email", String(user.data.email)).eq("status", "pending").gt("expires_at", new Date().toISOString());
  if (rows.error) { if (isMissingSchemaError(rows.error)) return []; throw dependency(); }
  const workspaceIds = (rows.data ?? []).map((row) => String(row.workspace_id));
  const workspaces = workspaceIds.length ? await supabase.from("recruiter_workspaces").select("id, name, recruiter_organizations(name)").in("id", workspaceIds) : { data: [] };
  const map = new Map((workspaces.data ?? []).map((row) => [String(row.id), { name: String(row.name), organization: String(relation(row.recruiter_organizations).name ?? "Organization") }]));
  return (rows.data ?? []).map((row) => ({ id: String(row.id), organizationName: map.get(String(row.workspace_id))?.organization ?? "Organization", workspaceName: map.get(String(row.workspace_id))?.name ?? "Workspace", role: row.role as RecruiterRole, expiresAt: String(row.expires_at) }));
}

async function audit(workspaceId: string, actorUserId: string, action: string, resourceType: string, resourceId: string | null, previousValue: unknown, newValue: unknown): Promise<void> {
  const { error } = await requiredClient().from("enterprise_audit_logs").insert({ workspace_id: workspaceId, actor_user_id: actorUserId, action, resource_type: resourceType, resource_id: resourceId, previous_value: sanitizeTelemetry(previousValue), new_value: sanitizeTelemetry(newValue), metadata: {} });
  if (error) throw dependency();
}

async function relatedId(workspaceId: string, table: string, value: unknown, required = false): Promise<string | null> {
  const id = typeof value === "string" && value ? uuid(value) : null;
  if (!id) { if (required) throw validation("A workspace-owned selection is required."); return null; }
  const row = await requiredClient().from(table).select("id").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  if (!row.data) throw validation("The selected resource does not belong to this workspace.");
  return id;
}

type QueryFilter = { op: "eq" | "is"; column: string; value: unknown };
async function loadByUserIds(supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>, table: string, select: string, column: string, ids: string[], filters: QueryFilter[] = []): Promise<RecordValue[]> {
  if (!ids.length) return [];
  const chunks = Array.from({ length: Math.ceil(ids.length / 200) }, (_, index) => ids.slice(index * 200, index * 200 + 200));
  const results = await Promise.all(chunks.map(async (chunk) => {
    let query = supabase.from(table).select(select).in(column, chunk).limit(10_000);
    for (const filter of filters) query = filter.op === "eq" ? query.eq(filter.column, filter.value) : query.is(filter.column, filter.value);
    return query;
  }));
  const error = results.find((result) => result.error)?.error; if (error) { if (isMissingSchemaError(error)) return []; throw dependency(); }
  return results.flatMap((result) => result.data ?? []) as unknown as RecordValue[];
}

function latestBy(rows: RecordValue[], key: string, dateKey: string): Map<string, RecordValue> { const map = new Map<string, RecordValue>(); for (const row of rows) { const id = String(row[key]); const current = map.get(id); if (!current || String(row[dateKey]) > String(current[dateKey])) map.set(id, row); } return map; }
function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> { const map = new Map<string, T[]>(); for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]); return map; }
function countBy(values: string[]): Map<string, number> { const map = new Map<string, number>(); for (const value of values) map.set(value, (map.get(value) ?? 0) + 1); return map; }
function percentage(value: number, total: number): number { return total ? Math.round(value / total * 100) : 0; }
function githubHealth(value: unknown): number | null { const scan = normalizeGithubPublicScan(value); if (!scan) return null; return Math.min(100, 35 + Math.min(35, scan.repoCount * 3) + Math.min(30, scan.contributionStats.pushesLast90Days * 2)); }
function nestedScore(value: unknown, keys: string[]): number | null { const row = object(value); for (const key of keys) { const score = numeric(row[key]); if (score !== null) return score; } const nested = object(row.intelligence); for (const key of keys) { const score = numeric(nested[key]); if (score !== null) return score; } return null; }
function numeric(value: unknown): number | null { const number = Number(value); return Number.isFinite(number) && number >= 0 && number <= 100 ? Math.round(number) : null; }
function permissions(value: unknown): RecruiterPermission[] { const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : []; return RECRUITER_PERMISSIONS.filter((permission) => list.includes(permission)); }
function strings(value: unknown, limit: number): string[] { const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\n,]/) : []; return [...new Set(list.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))].slice(0, limit); }
function object(value: unknown): RecordValue { return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {}; }
function boundedObject(value: unknown, maxBytes: number): RecordValue { const result = object(value); if (Buffer.byteLength(JSON.stringify(result)) > maxBytes) throw validation("Configuration is too large."); return result; }
function relation(value: unknown): RecordValue { const row = Array.isArray(value) ? value[0] : value; return object(row); }
function booleanRecord(value: unknown): RecordValue { return Object.fromEntries(Object.entries(object(value)).slice(0, 100).map(([key, item]) => [key.slice(0, 80), item === true])); }
function clean(value: unknown, max: number): string | null { return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) || null : null; }
function cleanMultiline(value: unknown, max: number): string | null { return typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, max) || null : null; }
function optionalInteger(value: unknown, min: number, max: number): number | null { if (value == null || value === "") return null; const number = Number(value); if (!Number.isInteger(number) || number < min || number > max) throw validation(`Value must be between ${min} and ${max}.`); return number; }
function date(value: unknown): string | null { if (!value) return null; const parsed = new Date(String(value)); if (!Number.isFinite(parsed.getTime())) throw validation("Date is invalid."); return parsed.toISOString(); }
function emailAddress(value: unknown): string | null { const email = clean(value, 254)?.toLowerCase() ?? ""; return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/.test(email) ? email : null; }
function code(value: unknown): string | null { const result = clean(value, 24)?.toUpperCase() ?? ""; return result ? /^[A-Z0-9_-]{2,24}$/.test(result) ? result : (() => { throw validation("Branch code is invalid."); })() : null; }
function optionalHttpsUrl(value: unknown): string | null { const result = clean(value, 1000); if (!result) return null; try { const url = new URL(result); if (url.protocol !== "https:") throw new Error(); return url.toString(); } catch { throw validation("Logo URL must use HTTPS."); } }
function optionalDomain(value: unknown): string | null { const result = clean(value, 253)?.toLowerCase(); if (!result) return null; return /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(result) ? result : (() => { throw validation("Custom domain is invalid."); })(); }
function uuid(value: unknown): string { const result = String(value ?? ""); if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result)) throw validation("Resource ID is invalid."); return result; }
function slugify(value: string): string { return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workspace"; }
function client() { return getSupabaseAdmin(); }
function requiredClient() { const supabase = client(); if (!supabase) throw dependency(); return supabase; }
function migration() { return new EnterpriseWorkspaceError("MIGRATION_REQUIRED", `Apply ${ENTERPRISE_MIGRATION}.`, 503); }
function dependency() { return new EnterpriseWorkspaceError("DEPENDENCY_UNAVAILABLE", "Enterprise Workspace is temporarily unavailable.", 503); }
function validation(message: string) { return new EnterpriseWorkspaceError("VALIDATION_FAILED", message, 422); }
function notFound(message: string) { return new EnterpriseWorkspaceError("NOT_FOUND", message, 404); }
