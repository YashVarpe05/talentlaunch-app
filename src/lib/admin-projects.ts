import "server-only";
import { randomUUID } from "crypto";
import type { Category } from "./ai";
import { CATEGORIES, parseCategory } from "./ai";
import { getSupabaseAdmin } from "./supabase/admin";
import {
  filesToJson,
  parseProjectFilesJson,
  type ProjectFile,
} from "./project-files";
import { PROJECT_TEMPLATES, type ProjectTemplate } from "./projects";

export type ProjectVisibility = "public" | "assigned";

type ProjectAssignment = {
  id: string;
  template_id: string;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  assigned_by: string | null;
  note: string | null;
  created_at: string;
};

type ProjectPushStat = {
  assignedCount: number;
  unlockCount: number;
  paidUnlocks: number;
  uniquePushUsers: number;
  totalPushes: number;
  latestPushAt: string | null;
  recentRepos: { repoName: string; repoUrl: string; createdAt: string }[];
};

type StoredTemplate = {
  id: string;
  owner_user_id: string;
  owner_email: string | null;
  owner_name: string | null;
  name: string;
  title: string;
  description: string;
  category: Category;
  skills: string[];
  tags: string[];
  files: ProjectFile[];
  visibility: ProjectVisibility;
  requires_unlock: boolean;
  price_amount: number | null;
  price_currency: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type AdminProjectTemplate = StoredTemplate & {
  assignments: ProjectAssignment[];
  stats: ProjectPushStat;
};

export type AssignableUser = {
  id: string;
  email: string | null;
  name: string | null;
  current_plan: string;
};

export type AdminProjectFilters = {
  q?: string;
  category?: string;
  visibility?: string;
  creator?: string;
  tag?: string;
};

export type AdminProjectDashboard = {
  templates: AdminProjectTemplate[];
  creators: { id: string; label: string }[];
  tags: string[];
  summary: {
    totalProjects: number;
    publicProjects: number;
    assignedOnlyProjects: number;
    assignedUsers: number;
    unlocks: number;
    uniquePushUsers: number;
    totalPushes: number;
  };
};

type StoredAssignment = Omit<ProjectAssignment, "user_email" | "user_name">;

type DevStore = {
  templates: StoredTemplate[];
  assignments: StoredAssignment[];
};

const globalForAdminProjects = globalThis as typeof globalThis & {
  __talentLaunchAdminProjects?: DevStore;
};

const devStore: DevStore =
  globalForAdminProjects.__talentLaunchAdminProjects ?? {
    templates: [],
    assignments: [],
  };
globalForAdminProjects.__talentLaunchAdminProjects = devStore;

const ADMIN_PREFIX = "admin:";
const EMPTY_STATS: ProjectPushStat = {
  assignedCount: 0,
  unlockCount: 0,
  paidUnlocks: 0,
  uniquePushUsers: 0,
  totalPushes: 0,
  latestPushAt: null,
  recentRepos: [],
};

const TEMPLATE_COLUMNS =
  "id, owner_user_id, name, title, description, category, skills, tags, files, visibility, requires_unlock, price_amount, price_currency, is_active, created_at, updated_at";

function prefixedId(id: string): string {
  return `${ADMIN_PREFIX}${id}`;
}

function unprefixId(id: string): string | null {
  return id.startsWith(ADMIN_PREFIX) ? id.slice(ADMIN_PREFIX.length) : null;
}

function normalizeList(input: string | string[], limit: number): string[] {
  const raw = Array.isArray(input) ? input : input.split(",");
  return [...new Set(raw.map((value) => value.trim()).filter(Boolean))].slice(0, limit);
}

function normalizeRepoName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

function parseVisibility(input: unknown): ProjectVisibility {
  return input === "assigned" ? "assigned" : "public";
}

function rowToTemplate(row: Record<string, unknown>): StoredTemplate {
  return {
    id: String(row.id),
    owner_user_id: String(row.owner_user_id),
    owner_email: null,
    owner_name: null,
    name: String(row.name),
    title: String(row.title),
    description: String(row.description),
    category: parseCategory(row.category) ?? "web_dev",
    skills: Array.isArray(row.skills) ? (row.skills as string[]) : [],
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    files: Array.isArray(row.files) ? (row.files as ProjectFile[]) : [],
    visibility: parseVisibility(row.visibility),
    requires_unlock: row.requires_unlock !== false,
    price_amount: row.price_amount === null || row.price_amount === undefined ? null : Number(row.price_amount),
    price_currency: row.price_currency ? String(row.price_currency) : null,
    is_active: row.is_active !== false,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function attachOwnerInfo(
  templates: StoredTemplate[],
  users: { id: string; email: string | null; name: string | null }[],
): StoredTemplate[] {
  const userMap = new Map(users.map((user) => [user.id, user]));
  return templates.map((template) => {
    const owner = userMap.get(template.owner_user_id);
    return {
      ...template,
      owner_email: owner?.email ?? null,
      owner_name: owner?.name ?? null,
    };
  });
}

function toProjectTemplate(template: StoredTemplate, isAssigned: boolean): ProjectTemplate {
  return {
    id: prefixedId(template.id),
    adminTemplateId: template.id,
    templateRef: prefixedId(template.id),
    isAdminTemplate: true,
    isAssigned,
    visibility: template.visibility,
    tags: template.tags,
    requiresUnlock: template.requires_unlock,
    priceAmount: template.price_amount,
    priceCurrency: template.price_currency,
    category: template.category,
    name: template.name,
    title: template.title,
    description: template.description,
    skills: template.skills,
    files: template.files,
  };
}

function validateProjectInput(input: {
  name: string;
  title: string;
  description: string;
  category: string;
  skills: string;
  tags: string;
  visibility: string;
  requiresUnlock?: string;
  priceAmount?: string;
  priceCurrency?: string;
  filesJson: string;
}): { ok: true; value: Omit<StoredTemplate, "id" | "owner_user_id" | "owner_email" | "owner_name" | "is_active" | "created_at" | "updated_at"> } | { ok: false; error: string } {
  const category = parseCategory(input.category);
  if (!category) return { ok: false, error: "Choose a valid project track." };

  const name = normalizeRepoName(input.name);
  if (name.length < 3) return { ok: false, error: "Repo name must be at least 3 characters." };

  const title = input.title.trim();
  if (title.length < 3 || title.length > 120) {
    return { ok: false, error: "Title must be 3-120 characters." };
  }

  const description = input.description.trim();
  if (description.length < 20 || description.length > 500) {
    return { ok: false, error: "Description must be 20-500 characters." };
  }

  const skills = normalizeList(input.skills, 16);
  if (skills.length === 0) return { ok: false, error: "Add at least one skill." };

  let files: ProjectFile[];
  try {
    files = parseProjectFilesJson(input.filesJson).files;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Invalid files JSON." };
  }

  const rawPrice = input.priceAmount?.trim();
  const priceAmount = rawPrice ? Number(rawPrice) : null;
  if (priceAmount !== null && (!Number.isInteger(priceAmount) || priceAmount < 0 || priceAmount > 5_000_000)) {
    return { ok: false, error: "Price override must be a non-negative integer in paise." };
  }
  const rawCurrency = input.priceCurrency?.trim().toUpperCase() || "";
  if (rawCurrency && !/^[A-Z]{3}$/.test(rawCurrency)) {
    return { ok: false, error: "Price currency must be a 3-letter code." };
  }

  return {
    ok: true,
    value: {
      name,
      title,
      description,
      category,
      skills,
      tags: normalizeList(input.tags, 12),
      files,
      visibility: parseVisibility(input.visibility),
      requires_unlock: input.requiresUnlock !== "off",
      price_amount: priceAmount,
      price_currency: rawCurrency || null,
    },
  };
}

function matchesFilters(template: AdminProjectTemplate, filters: AdminProjectFilters): boolean {
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const haystack = [
      template.name,
      template.title,
      template.description,
      template.owner_email ?? "",
      template.owner_name ?? "",
      ...template.skills,
      ...template.tags,
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (filters.category && filters.category !== "all" && template.category !== filters.category) return false;
  if (filters.visibility && filters.visibility !== "all" && template.visibility !== filters.visibility) return false;
  if (filters.creator && filters.creator !== "all" && template.owner_user_id !== filters.creator) return false;
  if (filters.tag && filters.tag !== "all" && !template.tags.includes(filters.tag)) return false;
  return true;
}

export function emptyFilesJson(): string {
  return filesToJson([
    {
      path: "src/index.js",
      content: 'console.log("Hello from Talent Launch");\n',
    },
  ]);
}

export async function listAdminProjectDashboard(filters: AdminProjectFilters): Promise<AdminProjectDashboard> {
  const templates = await listAllStoredTemplates();
  const ownerIds = [...new Set(templates.map((template) => template.owner_user_id))];
  const owners = await listUsersById(ownerIds);
  const withOwners = attachOwnerInfo(templates, owners);
  const assignments = await listAssignmentsForTemplates(withOwners.map((template) => template.id));
  const stats = await listStatsForTemplates(withOwners.map((template) => template.id));

  const all = withOwners.map((template) => {
    const templateAssignments = assignments.filter((assignment) => assignment.template_id === template.id);
    return {
      ...template,
      assignments: templateAssignments,
      stats: {
        ...(stats.get(template.id) ?? EMPTY_STATS),
        assignedCount: templateAssignments.length,
      },
    };
  });
  const filtered = all.filter((template) => matchesFilters(template, filters));
  const creators = [...new Map(all.map((template) => [
    template.owner_user_id,
    {
      id: template.owner_user_id,
      label: template.owner_email ?? template.owner_name ?? template.owner_user_id,
    },
  ])).values()].sort((a, b) => a.label.localeCompare(b.label));
  const tags = [...new Set(all.flatMap((template) => template.tags))].sort((a, b) => a.localeCompare(b));

  return {
    templates: filtered,
    creators,
    tags,
    summary: {
    totalProjects: filtered.length,
      publicProjects: filtered.filter((template) => template.visibility === "public").length,
      assignedOnlyProjects: filtered.filter((template) => template.visibility === "assigned").length,
    assignedUsers: filtered.reduce((sum, template) => sum + template.stats.assignedCount, 0),
    unlocks: filtered.reduce((sum, template) => sum + template.stats.unlockCount, 0),
    uniquePushUsers: filtered.reduce((sum, template) => sum + template.stats.uniquePushUsers, 0),
      totalPushes: filtered.reduce((sum, template) => sum + template.stats.totalPushes, 0),
    },
  };
}

export async function listAssignableUsers(currentUserId: string): Promise<AssignableUser[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return [{ id: currentUserId, email: null, name: "Current dev user", current_plan: "full_package" }];
  }

  const { data, error } = await supabase
    .from("app_users")
    .select("id, email, name, current_plan")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error || !data) {
    if (error) console.error("[admin-projects] list users failed:", error.message);
    return [];
  }
  return data as AssignableUser[];
}

export async function createAdminProjectTemplate(
  ownerUserId: string,
  input: {
    name: string;
    title: string;
    description: string;
    category: string;
    skills: string;
    tags: string;
    visibility: string;
    requiresUnlock?: string;
    priceAmount?: string;
    priceCurrency?: string;
    filesJson: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const validated = validateProjectInput(input);
  if (!validated.ok) return validated;

  const now = new Date().toISOString();
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    devStore.templates.unshift({
      id: randomUUID(),
      owner_user_id: ownerUserId,
      owner_email: null,
      owner_name: null,
      ...validated.value,
      is_active: true,
      created_at: now,
      updated_at: now,
    });
    return { ok: true };
  }

  const { error } = await supabase.from("admin_project_templates").insert({
    owner_user_id: ownerUserId,
    ...validated.value,
  });

  if (error) {
    console.error("[admin-projects] create failed:", error.message);
    return { ok: false, error: "Couldn't create the project template. Run the latest Supabase schema first." };
  }
  return { ok: true };
}

export async function updateAdminProjectTemplate(
  templateId: string,
  input: {
    name: string;
    title: string;
    description: string;
    category: string;
    skills: string;
    tags: string;
    visibility: string;
    requiresUnlock?: string;
    priceAmount?: string;
    priceCurrency?: string;
    filesJson: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const validated = validateProjectInput(input);
  if (!validated.ok) return validated;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const idx = devStore.templates.findIndex((template) => template.id === templateId);
    if (idx === -1) return { ok: false, error: "Project template not found." };
    devStore.templates[idx] = {
      ...devStore.templates[idx],
      ...validated.value,
      updated_at: new Date().toISOString(),
    };
    return { ok: true };
  }

  const { data, error } = await supabase
    .from("admin_project_templates")
    .update({ ...validated.value, updated_at: new Date().toISOString() })
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[admin-projects] update failed:", error.message);
    return { ok: false, error: "Couldn't update the project template." };
  }
  if (!data) return { ok: false, error: "Project template not found." };
  return { ok: true };
}

export async function deleteAdminProjectTemplate(templateId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const idx = devStore.templates.findIndex((template) => template.id === templateId);
    if (idx === -1) return false;
    devStore.templates.splice(idx, 1);
    devStore.assignments = devStore.assignments.filter((assignment) => assignment.template_id !== templateId);
    return true;
  }

  const { data, error } = await supabase
    .from("admin_project_templates")
    .delete()
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error) console.error("[admin-projects] delete failed:", error.message);
  return !error && Boolean(data);
}

export async function assignAdminProjectTemplate(
  assignedByUserId: string,
  templateId: string,
  target: string,
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanedTarget = target.trim();
  if (!cleanedTarget) return { ok: false, error: "Choose a user or enter a user id/email." };
  if (cleanedTarget.length > 254) return { ok: false, error: "Target user is too long." };
  if (cleanedTarget.includes("@")) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedTarget)) {
      return { ok: false, error: "Enter a valid user email." };
    }
  } else if (!/^[a-zA-Z0-9_:\-|]{3,200}$/.test(cleanedTarget)) {
    return { ok: false, error: "Enter a valid user id." };
  }
  const cleanedNote = note.trim();
  if (cleanedNote.length > 500) return { ok: false, error: "Assignment note must be 500 characters or fewer." };

  const template = await getStoredTemplateById(templateId);
  if (!template) return { ok: false, error: "Project template not found." };

  const user = await findUserByIdOrEmail(cleanedTarget);
  if (!user) {
    return { ok: false, error: "User not found. Ask them to sign in once, then try again." };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const existing = devStore.assignments.find(
      (assignment) => assignment.template_id === templateId && assignment.user_id === user.id,
    );
    if (existing) {
      existing.note = cleanedNote || null;
      existing.assigned_by = assignedByUserId;
      return { ok: true };
    }
    devStore.assignments.push({
      id: randomUUID(),
      template_id: templateId,
      user_id: user.id,
      assigned_by: assignedByUserId,
      note: cleanedNote || null,
      created_at: new Date().toISOString(),
    });
    return { ok: true };
  }

  const { error } = await supabase.from("user_project_assignments").upsert(
    {
      template_id: templateId,
      user_id: user.id,
      assigned_by: assignedByUserId,
      note: cleanedNote || null,
    },
    { onConflict: "template_id,user_id" },
  );

  if (error) {
    console.error("[admin-projects] assign failed:", error.message);
    return { ok: false, error: "Couldn't assign the project." };
  }
  return { ok: true };
}

export async function unassignAdminProjectTemplate(assignmentId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const idx = devStore.assignments.findIndex((assignment) => assignment.id === assignmentId);
    if (idx === -1) return false;
    devStore.assignments.splice(idx, 1);
    return true;
  }

  const { data, error } = await supabase
    .from("user_project_assignments")
    .delete()
    .eq("id", assignmentId)
    .select("id")
    .maybeSingle();
  if (error) console.error("[admin-projects] unassign failed:", error.message);
  return !error && Boolean(data);
}

export async function listGithubProjectTemplates(userId: string): Promise<ProjectTemplate[]> {
  const adminTemplates = await listUserAdminTemplates(userId);
  return [
    ...PROJECT_TEMPLATES.map((template) => ({
      ...template,
      templateRef: template.id,
      isAdminTemplate: false,
      isAssigned: false,
    })),
    ...adminTemplates.map((entry) => toProjectTemplate(entry.template, entry.isAssigned)),
  ];
}

export async function getTemplateForUser(
  userId: string,
  templateId: string,
): Promise<ProjectTemplate | undefined> {
  const adminId = unprefixId(templateId);
  if (!adminId) {
    const template = PROJECT_TEMPLATES.find((item) => item.id === templateId);
    return template
      ? {
          ...template,
          templateRef: template.id,
          isAdminTemplate: false,
          isAssigned: false,
        }
      : undefined;
  }

  const access = await getAccessibleStoredTemplate(userId, adminId);
  return access ? toProjectTemplate(access.template, access.isAssigned) : undefined;
}

async function listAllStoredTemplates(): Promise<StoredTemplate[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [...devStore.templates];

  const { data, error } = await supabase
    .from("admin_project_templates")
    .select(TEMPLATE_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error || !data) {
    if (error) console.error("[admin-projects] list templates failed:", error.message);
    return [];
  }
  return data.map((row) => rowToTemplate(row as Record<string, unknown>));
}

async function getStoredTemplateById(templateId: string): Promise<StoredTemplate | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return devStore.templates.find((template) => template.id === templateId) ?? null;

  const { data } = await supabase
    .from("admin_project_templates")
    .select(TEMPLATE_COLUMNS)
    .eq("id", templateId)
    .maybeSingle();
  return data ? rowToTemplate(data as Record<string, unknown>) : null;
}

async function getAccessibleStoredTemplate(
  userId: string,
  templateId: string,
): Promise<{ template: StoredTemplate; isAssigned: boolean } | null> {
  const template = await getStoredTemplateById(templateId);
  if (!template?.is_active) return null;
  const isAssigned = await userHasAssignment(userId, templateId);
  if (template.visibility === "public" || isAssigned) return { template, isAssigned };
  return null;
}

async function listUserAdminTemplates(userId: string): Promise<{ template: StoredTemplate; isAssigned: boolean }[]> {
  const templates = (await listAllStoredTemplates()).filter((template) => template.is_active);
  const assignedIds = await listAssignedTemplateIds(userId);
  return templates
    .filter((template) => template.visibility === "public" || assignedIds.has(template.id))
    .map((template) => ({ template, isAssigned: assignedIds.has(template.id) }));
}

async function listAssignedTemplateIds(userId: string): Promise<Set<string>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return new Set(
      devStore.assignments
        .filter((assignment) => assignment.user_id === userId)
        .map((assignment) => assignment.template_id),
    );
  }
  const { data } = await supabase
    .from("user_project_assignments")
    .select("template_id")
    .eq("user_id", userId);
  return new Set((data ?? []).map((row) => String(row.template_id)));
}

async function userHasAssignment(userId: string, templateId: string): Promise<boolean> {
  const assignedIds = await listAssignedTemplateIds(userId);
  return assignedIds.has(templateId);
}

async function listAssignmentsForTemplates(templateIds: string[]): Promise<ProjectAssignment[]> {
  if (templateIds.length === 0) return [];

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return devStore.assignments
      .filter((assignment) => templateIds.includes(assignment.template_id))
      .map((assignment) => ({ ...assignment, user_email: null, user_name: null }));
  }

  const { data: assignments, error } = await supabase
    .from("user_project_assignments")
    .select("id, template_id, user_id, assigned_by, note, created_at")
    .in("template_id", templateIds)
    .order("created_at", { ascending: false });
  if (error || !assignments) {
    if (error) console.error("[admin-projects] list assignments failed:", error.message);
    return [];
  }

  const userIds = [...new Set(assignments.map((row) => String(row.user_id)))];
  const users = await listUsersById(userIds);
  const userMap = new Map(users.map((user) => [String(user.id), user]));

  return assignments.map((row) => {
    const user = userMap.get(String(row.user_id));
    return {
      id: String(row.id),
      template_id: String(row.template_id),
      user_id: String(row.user_id),
      user_email: user?.email ?? null,
      user_name: user?.name ?? null,
      assigned_by: row.assigned_by ? String(row.assigned_by) : null,
      note: row.note ? String(row.note) : null,
      created_at: String(row.created_at),
    };
  });
}

async function listUsersById(userIds: string[]): Promise<{ id: string; email: string | null; name: string | null }[]> {
  if (userIds.length === 0) return [];
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase.from("app_users").select("id, email, name").in("id", userIds);
  if (error || !data) {
    if (error) console.error("[admin-projects] list users by id failed:", error.message);
    return [];
  }
  return data.map((row) => ({
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    name: row.name ? String(row.name) : null,
  }));
}

async function listStatsForTemplates(templateIds: string[]): Promise<Map<string, ProjectPushStat>> {
  const stats = new Map<string, ProjectPushStat>(
    templateIds.map((id) => [id, { ...EMPTY_STATS, recentRepos: [] }]),
  );
  if (templateIds.length === 0) return stats;

  const supabase = getSupabaseAdmin();
  if (!supabase) return stats;

  const { data, error } = await supabase
    .from("generated_projects")
    .select("user_id, repo_name, repo_url, created_at, admin_template_id")
    .in("admin_template_id", templateIds)
    .order("created_at", { ascending: false })
    .limit(1000);

  if (error || !data) {
    if (error) console.error("[admin-projects] list push stats failed:", error.message);
    return stats;
  }

  const usersByTemplate = new Map<string, Set<string>>();
  for (const row of data) {
    const templateId = row.admin_template_id ? String(row.admin_template_id) : "";
    if (!stats.has(templateId)) continue;
    const stat = stats.get(templateId)!;
    stat.totalPushes += 1;
    stat.latestPushAt ??= String(row.created_at);
    if (stat.recentRepos.length < 3 && row.repo_url) {
      stat.recentRepos.push({
        repoName: row.repo_name ? String(row.repo_name) : "GitHub repo",
        repoUrl: String(row.repo_url),
        createdAt: String(row.created_at),
      });
    }
    const userSet = usersByTemplate.get(templateId) ?? new Set<string>();
    userSet.add(String(row.user_id));
    usersByTemplate.set(templateId, userSet);
  }

  for (const [templateId, users] of usersByTemplate) {
    const stat = stats.get(templateId);
    if (stat) stat.uniquePushUsers = users.size;
  }

  const { data: unlocks, error: unlockError } = await supabase
    .from("project_unlocks")
    .select("admin_template_id, amount")
    .in("admin_template_id", templateIds)
    .limit(5000);
  if (unlockError) {
    console.error("[admin-projects] list unlock stats failed:", unlockError.message);
    return stats;
  }
  for (const row of unlocks ?? []) {
    const templateId = row.admin_template_id ? String(row.admin_template_id) : "";
    const stat = stats.get(templateId);
    if (!stat) continue;
    stat.unlockCount += 1;
    if (Number(row.amount ?? 0) > 0) stat.paidUnlocks += 1;
  }
  return stats;
}

async function findUserByIdOrEmail(target: string): Promise<{ id: string } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { id: target };

  const query = supabase.from("app_users").select("id").limit(1);
  const { data, error } = target.includes("@")
    ? await query.ilike("email", target)
    : await query.eq("id", target);

  if (error || !data?.[0]) return null;
  return { id: String(data[0].id) };
}

export function categoryLabel(category: Category): string {
  return {
    dsa: "DSA / Core",
    web_dev: "Web Dev",
    ai_ml: "AI / ML",
  }[category];
}

export function visibilityLabel(visibility: ProjectVisibility): string {
  return visibility === "public" ? "Public library" : "Assigned only";
}

export const CATEGORY_OPTIONS = CATEGORIES.map((category) => ({
  id: category,
  label: categoryLabel(category),
}));
