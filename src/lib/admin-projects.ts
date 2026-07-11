import "server-only";
import { randomUUID } from "crypto";
import type { Category } from "./ai";
import { CATEGORIES, parseCategory } from "./ai";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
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

export type AdminProjectTemplate = StoredTemplate & {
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
  status?: string;
  creator?: string;
  tag?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
};

export type AdminProjectDashboard = {
  templates: AdminProjectTemplate[];
  creators: { id: string; label: string }[];
  tags: string[];
  categories: { id: string; label: string; count: number }[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  summary: {
    totalProjects: number;
    filteredProjects: number;
    publishedProjects: number;
    draftProjects: number;
    totalTemplates: number;
    totalCategories: number;
    totalTags: number;
    totalTracks: number;
    publicProjects: number;
    assignedOnlyProjects: number;
    assignedUsers: number;
    unlocks: number;
    uniquePushUsers: number;
    totalPushes: number;
    totalFiles: number;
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
const PAGE_READ_SIZE = 1000;
const TEMPLATE_ID_CHUNK_SIZE = 100;

function prefixedId(id: string): string {
  return `${ADMIN_PREFIX}${id}`;
}

function unprefixId(id: string): string | null {
  return id.startsWith(ADMIN_PREFIX) ? id.slice(ADMIN_PREFIX.length) : null;
}

function normalizeList(input: string | string[], limit: number): string[] {
  const raw = Array.isArray(input) ? input : input.split(",");
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const value of raw) {
    const cleaned = value.trim().replace(/\s+/g, " ");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(cleaned);
    if (normalized.length >= limit) break;
  }
  return normalized;
}

function normalizeTags(input: string | string[], limit: number): string[] {
  const raw = Array.isArray(input) ? input : input.split(",");
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const value of raw) {
    const tag = value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= limit) break;
  }
  return tags;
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

function parsePositiveInteger(input: unknown, fallback: number, min: number, max: number): number {
  const value = Number(input);
  if (!Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }
  return chunks;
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
      tags: normalizeTags(input.tags, 12),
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
  if (filters.status === "published" && !template.is_active) return false;
  if (filters.status === "draft" && template.is_active) return false;
  if (filters.creator && filters.creator !== "all" && template.owner_user_id !== filters.creator) return false;
  if (filters.tag && filters.tag !== "all" && !template.tags.includes(filters.tag)) return false;
  return true;
}

function sortTemplates(templates: AdminProjectTemplate[], sort: string | undefined): AdminProjectTemplate[] {
  return [...templates].sort((a, b) => {
    switch (sort) {
      case "oldest":
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      case "title":
        return a.title.localeCompare(b.title);
      case "updated":
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      case "pushes":
        return b.stats.totalPushes - a.stats.totalPushes || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case "unlocks":
        return b.stats.unlockCount - a.stats.unlockCount || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case "newest":
      default:
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
  });
}

function summarizeTemplates(templates: AdminProjectTemplate[], filteredCount: number) {
  const categories = new Set(templates.map((template) => template.category));
  const tags = new Set(templates.flatMap((template) => template.tags));
  return {
    totalProjects: templates.length,
    filteredProjects: filteredCount,
    publishedProjects: templates.filter((template) => template.is_active).length,
    draftProjects: templates.filter((template) => !template.is_active).length,
    totalTemplates: templates.length,
    totalCategories: categories.size,
    totalTags: tags.size,
    totalTracks: categories.size,
    publicProjects: templates.filter((template) => template.visibility === "public").length,
    assignedOnlyProjects: templates.filter((template) => template.visibility === "assigned").length,
    assignedUsers: templates.reduce((sum, template) => sum + template.stats.assignedCount, 0),
    unlocks: templates.reduce((sum, template) => sum + template.stats.unlockCount, 0),
    uniquePushUsers: templates.reduce((sum, template) => sum + template.stats.uniquePushUsers, 0),
    totalPushes: templates.reduce((sum, template) => sum + template.stats.totalPushes, 0),
    totalFiles: templates.reduce((sum, template) => sum + template.files.length, 0),
  };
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
  const sorted = sortTemplates(filtered, filters.sort);
  const pageSize = parsePositiveInteger(filters.pageSize, 10, 5, 50);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(parsePositiveInteger(filters.page, 1, 1, 10_000), totalPages);
  const pagedTemplates = sorted.slice((page - 1) * pageSize, page * pageSize);
  const creators = [...new Map(all.map((template) => [
    template.owner_user_id,
    {
      id: template.owner_user_id,
      label: template.owner_email ?? template.owner_name ?? template.owner_user_id,
    },
  ])).values()].sort((a, b) => a.label.localeCompare(b.label));
  const tags = [...new Set(all.flatMap((template) => template.tags))].sort((a, b) => a.localeCompare(b));
  const categories = CATEGORY_OPTIONS.map((category) => ({
    ...category,
    count: all.filter((template) => template.category === category.id).length,
  }));

  return {
    templates: pagedTemplates,
    creators,
    tags,
    categories,
    pagination: {
      page,
      pageSize,
      totalItems: filtered.length,
      totalPages,
    },
    summary: summarizeTemplates(all, filtered.length),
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
): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const validated = validateProjectInput(input);
  if (!validated.ok) return validated;

  const now = new Date().toISOString();
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const id = randomUUID();
    devStore.templates.unshift({
      id,
      owner_user_id: ownerUserId,
      owner_email: null,
      owner_name: null,
      ...validated.value,
      is_active: true,
      created_at: now,
      updated_at: now,
    });
    return { ok: true, id };
  }

  const { data, error } = await supabase
    .from("admin_project_templates")
    .insert({
      owner_user_id: ownerUserId,
      ...validated.value,
    })
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[admin-projects] create failed:", error.message);
    return { ok: false, error: "Couldn't create the project template. Run the latest Supabase schema first." };
  }
  return { ok: true, id: data?.id ? String(data.id) : null };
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

  const update = { ...validated.value, updated_at: new Date().toISOString() };
  let result = await supabase
    .from("admin_project_templates")
    .update(update)
    .eq("id", templateId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (result.error && isMissingSchemaError(result.error)) {
    result = await supabase
      .from("admin_project_templates")
      .update(update)
      .eq("id", templateId)
      .select("id")
      .maybeSingle();
  }
  const { data, error } = result;
  if (error) {
    console.error("[admin-projects] update failed:", error.message);
    return { ok: false, error: "Couldn't update the project template." };
  }
  if (!data) return { ok: false, error: "Project template not found." };
  return { ok: true };
}

export async function deleteAdminProjectTemplate(templateId: string, deletedBy?: string | null): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const idx = devStore.templates.findIndex((template) => template.id === templateId);
    if (idx === -1) return false;
    devStore.templates.splice(idx, 1);
    devStore.assignments = devStore.assignments.filter((assignment) => assignment.template_id !== templateId);
    return true;
  }

  const now = new Date().toISOString();
  const softDelete = await supabase
    .from("admin_project_templates")
    .update({ is_active: false, deleted_at: now, deleted_by: deletedBy ?? null, updated_at: now })
    .eq("id", templateId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (!softDelete.error) return Boolean(softDelete.data);
  if (!isMissingSchemaError(softDelete.error)) {
    console.error("[admin-projects] soft delete failed:", softDelete.error.message);
    return false;
  }

  const legacyDelete = await supabase
    .from("admin_project_templates")
    .delete()
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (legacyDelete.error) console.error("[admin-projects] legacy delete failed:", legacyDelete.error.message);
  return !legacyDelete.error && Boolean(legacyDelete.data);
}

export async function setAdminProjectTemplateActive(
  templateId: string,
  isActive: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const idx = devStore.templates.findIndex((template) => template.id === templateId);
    if (idx === -1) return { ok: false, error: "Project template not found." };
    devStore.templates[idx] = {
      ...devStore.templates[idx],
      is_active: isActive,
      updated_at: new Date().toISOString(),
    };
    return { ok: true };
  }

  const update = { is_active: isActive, updated_at: new Date().toISOString() };
  let result = await supabase
    .from("admin_project_templates")
    .update(update)
    .eq("id", templateId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (result.error && isMissingSchemaError(result.error)) {
    result = await supabase
      .from("admin_project_templates")
      .update(update)
      .eq("id", templateId)
      .select("id")
      .maybeSingle();
  }
  const { data, error } = result;
  if (error) {
    console.error("[admin-projects] active toggle failed:", error.message);
    return { ok: false, error: "Couldn't update the project status." };
  }
  if (!data) return { ok: false, error: "Project template not found." };
  return { ok: true };
}

export async function duplicateAdminProjectTemplate(
  ownerUserId: string,
  templateId: string,
): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const source = await getStoredTemplateById(templateId);
  if (!source) return { ok: false, error: "Project template not found." };
  const now = new Date().toISOString();
  const copyTitle = `${source.title} Copy`.slice(0, 120);
  const copyName = normalizeRepoName(`${source.name}-copy-${Date.now().toString(36)}`);

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const id = randomUUID();
    devStore.templates.unshift({
      ...source,
      id,
      owner_user_id: ownerUserId,
      owner_email: null,
      owner_name: null,
      name: copyName,
      title: copyTitle,
      is_active: false,
      created_at: now,
      updated_at: now,
    });
    return { ok: true, id };
  }

  const { data, error } = await supabase
    .from("admin_project_templates")
    .insert({
      owner_user_id: ownerUserId,
      name: copyName,
      title: copyTitle,
      description: source.description,
      category: source.category,
      skills: source.skills,
      tags: source.tags,
      files: source.files,
      visibility: source.visibility,
      requires_unlock: source.requires_unlock,
      price_amount: source.price_amount,
      price_currency: source.price_currency,
      is_active: false,
    })
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[admin-projects] duplicate failed:", error.message);
    return { ok: false, error: "Couldn't duplicate the project template." };
  }
  return { ok: true, id: data?.id ? String(data.id) : null };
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

  const templates: StoredTemplate[] = [];
  for (let from = 0; ; from += PAGE_READ_SIZE) {
    let result = await supabase
      .from("admin_project_templates")
      .select(TEMPLATE_COLUMNS)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE_READ_SIZE - 1);

    if (result.error && isMissingSchemaError(result.error)) {
      result = await supabase
        .from("admin_project_templates")
        .select(TEMPLATE_COLUMNS)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_READ_SIZE - 1);
    }
    const { data, error } = result;

    if (error || !data) {
      if (error) console.error("[admin-projects] list templates failed:", error.message);
      return templates;
    }
    templates.push(...data.map((row) => rowToTemplate(row as Record<string, unknown>)));
    if (data.length < PAGE_READ_SIZE) break;
  }
  return templates;
}

async function getStoredTemplateById(templateId: string): Promise<StoredTemplate | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return devStore.templates.find((template) => template.id === templateId) ?? null;

  let result = await supabase
    .from("admin_project_templates")
    .select(TEMPLATE_COLUMNS)
    .eq("id", templateId)
    .is("deleted_at", null)
    .maybeSingle();
  if (result.error && isMissingSchemaError(result.error)) {
    result = await supabase
      .from("admin_project_templates")
      .select(TEMPLATE_COLUMNS)
      .eq("id", templateId)
      .maybeSingle();
  }
  const { data } = result;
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

  const assignments: Record<string, unknown>[] = [];
  for (const chunk of chunkArray(templateIds, TEMPLATE_ID_CHUNK_SIZE)) {
    for (let from = 0; ; from += PAGE_READ_SIZE) {
      const { data, error } = await supabase
        .from("user_project_assignments")
        .select("id, template_id, user_id, assigned_by, note, created_at")
        .in("template_id", chunk)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_READ_SIZE - 1);
      if (error || !data) {
        if (error) console.error("[admin-projects] list assignments failed:", error.message);
        break;
      }
      assignments.push(...(data as Record<string, unknown>[]));
      if (data.length < PAGE_READ_SIZE) break;
    }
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

  const generatedRows: Record<string, unknown>[] = [];
  for (const chunk of chunkArray(templateIds, TEMPLATE_ID_CHUNK_SIZE)) {
    for (let from = 0; ; from += PAGE_READ_SIZE) {
      const { data, error } = await supabase
        .from("generated_projects")
        .select("user_id, repo_name, repo_url, created_at, admin_template_id")
        .in("admin_template_id", chunk)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_READ_SIZE - 1);
      if (error || !data) {
        if (error) console.error("[admin-projects] list push stats failed:", error.message);
        break;
      }
      generatedRows.push(...(data as Record<string, unknown>[]));
      if (data.length < PAGE_READ_SIZE) break;
    }
  }

  const usersByTemplate = new Map<string, Set<string>>();
  for (const row of generatedRows) {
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

  const unlockRows: Record<string, unknown>[] = [];
  for (const chunk of chunkArray(templateIds, TEMPLATE_ID_CHUNK_SIZE)) {
    for (let from = 0; ; from += PAGE_READ_SIZE) {
      const { data, error } = await supabase
        .from("project_unlocks")
        .select("admin_template_id, amount")
        .in("admin_template_id", chunk)
        .range(from, from + PAGE_READ_SIZE - 1);
      if (error || !data) {
        if (error) console.error("[admin-projects] list unlock stats failed:", error.message);
        break;
      }
      unlockRows.push(...(data as Record<string, unknown>[]));
      if (data.length < PAGE_READ_SIZE) break;
    }
  }
  for (const row of unlockRows) {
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

function detectDependencies(files: ProjectFile[]): Record<string, string> {
  const packageFile = files.find((file) => file.path.toLowerCase().endsWith("package.json"));
  if (!packageFile) return {};
  try {
    const parsed = JSON.parse(packageFile.content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return {
      ...(parsed.dependencies ?? {}),
      ...(parsed.devDependencies ?? {}),
    };
  } catch {
    return {};
  }
}

function detectInstallationSteps(files: ProjectFile[]): string[] {
  const paths = new Set(files.map((file) => file.path.toLowerCase()));
  if (paths.has("package.json")) return ["npm install", "npm run dev"];
  if (paths.has("requirements.txt") || paths.has("pyproject.toml")) return ["python -m venv .venv", "pip install -r requirements.txt"];
  return ["Review the source files", "Run the project with the matching runtime"];
}

export function buildProjectExportJson(template: AdminProjectTemplate) {
  const uploadedReadme = template.files.find((file) => file.path.toLowerCase() === "readme.md")?.content ?? null;
  return {
    schemaVersion: 1,
    id: template.id,
    projectName: template.name,
    title: template.title,
    description: template.description,
    author: {
      userId: template.owner_user_id,
      name: template.owner_name,
      email: template.owner_email,
    },
    version: 1,
    category: template.category,
    track: categoryLabel(template.category),
    tags: template.tags,
    difficulty: "intermediate",
    technologies: template.skills,
    repositoryUrl: null,
    demoUrl: null,
    readme: uploadedReadme,
    assets: [],
    images: [],
    thumbnail: null,
    screenshots: [],
    license: null,
    fileStructure: template.files.map((file) => file.path),
    dependencies: detectDependencies(template.files),
    installationSteps: detectInstallationSteps(template.files),
    metadata: {
      visibility: template.visibility,
      requiresUnlock: template.requires_unlock,
      priceAmount: template.price_amount,
      priceCurrency: template.price_currency,
      isActive: template.is_active,
      createdAt: template.created_at,
      updatedAt: template.updated_at,
      fileCount: template.files.length,
      stats: template.stats,
    },
    files: template.files,
  };
}

export const CATEGORY_OPTIONS = CATEGORIES.map((category) => ({
  id: category,
  label: categoryLabel(category),
}));
