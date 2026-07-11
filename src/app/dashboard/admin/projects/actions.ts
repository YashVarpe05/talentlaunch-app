"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { recordAdminAudit } from "@/lib/admin-config";
import {
  assignAdminProjectTemplate,
  createAdminProjectTemplate,
  deleteAdminProjectTemplate,
  duplicateAdminProjectTemplate,
  setAdminProjectTemplateActive,
  updateAdminProjectTemplate,
  unassignAdminProjectTemplate,
} from "@/lib/admin-projects";
import { importRepoFiles } from "@/lib/github-import";
import { getIntegration } from "@/lib/github-store";
import { suggestProjectMeta, type SuggestedProjectMeta } from "@/lib/ai";
import { filesToJson } from "@/lib/project-files";
import { withAiRequestContext } from "@/lib/llm";

const ADMIN_PROJECTS_PATH = "/dashboard/admin/projects";

function withMessage(
  type: "created" | "updated" | "assigned" | "deleted" | "unassigned" | "duplicated" | "projectStatus" | "error",
  value: string,
): never {
  const params = new URLSearchParams({ [type]: value });
  redirect(`${ADMIN_PROJECTS_PATH}?${params.toString()}`);
}

async function requireAdminId(): Promise<string> {
  const admin = await getCurrentAdmin();
  if (!admin) withMessage("error", "Admin access required.");
  return admin.id;
}

function checkboxValue(formData: FormData, name: string): string {
  return formData.getAll(name).map(String).includes("on") ? "on" : "off";
}

export type ImportRepoResult =
  | {
      ok: true;
      filesJson: string;
      fileCount: number;
      warnings: string[];
      meta: { owner: string; repo: string; description: string; htmlUrl: string };
      suggested: SuggestedProjectMeta | null;
    }
  | { ok: false; error: string };

/** Import a public GitHub repo into project-template files (+ AI-suggested
 *  metadata). Returns data for the upload panel to prefill — does not create. */
export async function importProjectFromUrlAction(url: string): Promise<ImportRepoResult> {
  const admin = await getCurrentAdmin();
  if (!admin) return { ok: false, error: "Admin access required." };
  if (!url.trim()) return { ok: false, error: "Paste a GitHub repo URL." };

  try {
    // Use the admin's own OAuth token when connected (higher rate limit).
    const integration = await getIntegration(admin.id).catch(() => null);
    const imported = await importRepoFiles(url, integration?.token);
    const suggested = await withAiRequestContext(admin.id, () =>
      suggestProjectMeta(imported.files),
    ).catch(() => null);
    await recordAdminAudit(admin.id, "project_template.imported", "project_template", null, {
      repo: `${imported.meta.owner}/${imported.meta.repo}`,
      files: imported.files.length,
    });
    return {
      ok: true,
      filesJson: filesToJson(imported.files),
      fileCount: imported.files.length,
      warnings: imported.warnings,
      meta: {
        owner: imported.meta.owner,
        repo: imported.meta.repo,
        description: imported.meta.description,
        htmlUrl: imported.meta.htmlUrl,
      },
      suggested,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not import that repo." };
  }
}

export async function createProjectAction(formData: FormData) {
  const adminId = await requireAdminId();
  const result = await createAdminProjectTemplate(adminId, {
    name: String(formData.get("name") ?? ""),
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    category: String(formData.get("category") ?? ""),
    skills: String(formData.get("skills") ?? ""),
    tags: String(formData.get("tags") ?? ""),
    visibility: String(formData.get("visibility") ?? "public"),
    requiresUnlock: checkboxValue(formData, "requiresUnlock"),
    priceAmount: String(formData.get("priceAmount") ?? ""),
    priceCurrency: String(formData.get("priceCurrency") ?? ""),
    filesJson: String(formData.get("filesJson") ?? ""),
  });

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (!result.ok) withMessage("error", result.error);
  await recordAdminAudit(adminId, "project_template.created", "project_template", null);
  withMessage("created", "Project template created.");
}

export async function updateProjectAction(formData: FormData) {
  const adminId = await requireAdminId();
  const templateId = String(formData.get("templateId") ?? "");
  const result = await updateAdminProjectTemplate(String(formData.get("templateId") ?? ""), {
    name: String(formData.get("name") ?? ""),
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    category: String(formData.get("category") ?? ""),
    skills: String(formData.get("skills") ?? ""),
    tags: String(formData.get("tags") ?? ""),
    visibility: String(formData.get("visibility") ?? "public"),
    requiresUnlock: checkboxValue(formData, "requiresUnlock"),
    priceAmount: String(formData.get("priceAmount") ?? ""),
    priceCurrency: String(formData.get("priceCurrency") ?? ""),
    filesJson: String(formData.get("filesJson") ?? ""),
  });

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (!result.ok) withMessage("error", result.error);
  await recordAdminAudit(adminId, "project_template.updated", "project_template", templateId);
  withMessage("updated", "Project template updated.");
}

export async function deleteProjectAction(formData: FormData) {
  const adminId = await requireAdminId();
  const templateId = String(formData.get("templateId") ?? "");
  const ok = await deleteAdminProjectTemplate(templateId, adminId);

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (ok) await recordAdminAudit(adminId, "project_template.deleted", "project_template", templateId);
  withMessage(ok ? "deleted" : "error", ok ? "Project template deleted." : "Project template not found.");
}

export async function duplicateProjectAction(formData: FormData) {
  const adminId = await requireAdminId();
  const templateId = String(formData.get("templateId") ?? "");
  const result = await duplicateAdminProjectTemplate(adminId, templateId);

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (!result.ok) withMessage("error", result.error);
  await recordAdminAudit(adminId, "project_template.duplicated", "project_template", templateId, {
    duplicatedTemplateId: result.id,
  });
  withMessage("duplicated", "Project template duplicated as a draft.");
}

export async function setProjectStatusAction(formData: FormData) {
  const adminId = await requireAdminId();
  const templateId = String(formData.get("templateId") ?? "");
  const isActive = String(formData.get("isActive") ?? "") === "true";
  const result = await setAdminProjectTemplateActive(templateId, isActive);

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (!result.ok) withMessage("error", result.error);
  await recordAdminAudit(
    adminId,
    isActive ? "project_template.published" : "project_template.drafted",
    "project_template",
    templateId,
  );
  withMessage("projectStatus", isActive ? "Project template published." : "Project template moved to draft.");
}

export async function assignProjectAction(formData: FormData) {
  const adminId = await requireAdminId();
  const result = await assignAdminProjectTemplate(
    adminId,
    String(formData.get("templateId") ?? ""),
    String(formData.get("target") || formData.get("userId") || ""),
    String(formData.get("note") ?? ""),
  );

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (!result.ok) withMessage("error", result.error);
  await recordAdminAudit(adminId, "project_template.assigned", "project_template", String(formData.get("templateId") ?? ""), {
    target: String(formData.get("target") || formData.get("userId") || ""),
  });
  withMessage("assigned", "Project assigned to user.");
}

export async function unassignProjectAction(formData: FormData) {
  const adminId = await requireAdminId();
  const assignmentId = String(formData.get("assignmentId") ?? "");
  const ok = await unassignAdminProjectTemplate(assignmentId);

  revalidatePath(ADMIN_PROJECTS_PATH);
  if (ok) await recordAdminAudit(adminId, "project_template.unassigned", "assignment", assignmentId);
  withMessage(ok ? "unassigned" : "error", ok ? "Assignment removed." : "Assignment not found.");
}
