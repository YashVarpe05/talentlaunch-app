"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { recordAdminAudit } from "@/lib/admin-config";
import { isApiUuid } from "@/lib/api-contract";
import { addVerifiedJobSource, setJobSourceEnabled, syncJobSources } from "@/lib/job-ingestion";
import { isJobSourceKind, isValidBoardToken } from "@/lib/job-sources/types";

const JOB_SOURCES_PATH = "/dashboard/admin/job-sources";

function done(params: Record<string, string>): never {
  revalidatePath(JOB_SOURCES_PATH);
  redirect(`${JOB_SOURCES_PATH}?${new URLSearchParams(params)}`);
}

function failureMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message.slice(0, 300) : fallback;
}

export async function addJobSourceAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) done({ error: "Admin access required" });
  const kind = String(formData.get("kind") ?? "");
  const boardToken = String(formData.get("boardToken") ?? "").trim();
  const companyName = String(formData.get("companyName") ?? "").replace(/\s+/g, " ").trim();
  if (!isJobSourceKind(kind) || kind === "adzuna") done({ error: "Choose Greenhouse, Lever or Ashby." });
  if (!isValidBoardToken(boardToken)) done({ error: "Board tokens use letters, numbers, dots, dashes and underscores only." });
  if (!companyName || companyName.length > 160) done({ error: "Company name is required." });
  let message: Record<string, string>;
  try {
    const result = await addVerifiedJobSource({ kind, boardToken, companyName, addedBy: admin.id });
    await recordAdminAudit(admin.id, "job_source.added", "job_source", `${kind}:${boardToken}`, { companyName, indiaRoles: result.indiaRoles });
    message = { updated: `${companyName} added with ${result.indiaRoles} India-open roles. It joins the next sync.` };
  } catch (error) {
    message = { error: failureMessage(error, "The job source could not be added.") };
  }
  done(message);
}

export async function toggleJobSourceAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) done({ error: "Admin access required" });
  const sourceId = String(formData.get("sourceId") ?? "");
  const enabled = formData.get("enabled") === "true";
  if (!isApiUuid(sourceId)) done({ error: "Unknown job source." });
  let message: Record<string, string>;
  try {
    await setJobSourceEnabled(sourceId, enabled);
    await recordAdminAudit(admin.id, enabled ? "job_source.enabled" : "job_source.disabled", "job_source", sourceId);
    message = { updated: enabled ? "Job source enabled." : "Job source paused. Its open roles stay until the next sync closes them." };
  } catch (error) {
    message = { error: failureMessage(error, "The job source could not be updated.") };
  }
  done(message);
}

export async function syncJobSourcesAction() {
  const admin = await getCurrentAdmin();
  if (!admin) done({ error: "Admin access required" });
  let message: Record<string, string>;
  try {
    const summary = await syncJobSources({ trigger: "admin", budgetMs: 45_000 });
    await recordAdminAudit(admin.id, "job_feed.synced", "job_feed", summary.runId, {
      sourcesAttempted: summary.sourcesAttempted, sourcesSucceeded: summary.sourcesSucceeded, postingsUpserted: summary.postingsUpserted,
    });
    const remaining = summary.skippedForBudget ? ` ${summary.skippedForBudget} source(s) wait for the next run.` : "";
    message = { updated: `Synced ${summary.sourcesSucceeded}/${summary.sourcesAttempted} sources: ${summary.postingsUpserted} roles refreshed, ${summary.postingsClosed} closed.${remaining}` };
  } catch (error) {
    message = { error: failureMessage(error, "The job feed sync failed.") };
  }
  done(message);
}
