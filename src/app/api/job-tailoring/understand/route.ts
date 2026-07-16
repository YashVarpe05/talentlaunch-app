import { ApiError, apiData, apiLogError, withApiContract } from "@/lib/api-contract";
import { extractDocumentText } from "@/lib/extract";
import { fetchPublicJobDescription } from "@/lib/job-description-source";
import { buildJobProfile, type JobProfileSourceKind } from "@/lib/job-profile";
import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "@/lib/limits";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 30;

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to understand a job description.");
  const limited = await enforceFixedWindowLimit(userId, "job_understand", 20, 600);
  if (limited) return limited;

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 512 * 1024) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The job-description request is too large.");
  }
  const form = await request.formData().catch(() => null);
  if (!form) throw new ApiError(400, "VALIDATION_FAILED", "Expected a multipart job-description request.");

  const requestedKind = String(form.get("sourceKind") ?? "text");
  if (!isSourceKind(requestedKind)) throw new ApiError(422, "VALIDATION_FAILED", "Choose text, PDF, DOCX, or URL input.");
  const companyHint = clean(form.get("company"), 200);
  const roleHint = clean(form.get("roleTitle"), 200);
  const locationHint = clean(form.get("location"), 200);
  const employmentTypeHint = clean(form.get("employmentType"), 80);
  let sourceKind: JobProfileSourceKind = requestedKind;
  let sourceLabel = "Pasted job description";
  let sourceUrl: string | null = null;
  let text = "";
  let sourceHints: { company?: string | null; roleTitle?: string | null; location?: string | null; employmentType?: string | null } = {};

  try {
    if (requestedKind === "url") {
      const rawUrl = String(form.get("sourceUrl") ?? "").trim();
      if (rawUrl.length > 2_048) throw new Error("The job URL is too long.");
      const page = await fetchPublicJobDescription(rawUrl);
      text = page.text;
      sourceUrl = page.url;
      sourceLabel = new URL(page.url).hostname;
      sourceHints = page.hints;
    } else if (requestedKind === "pdf" || requestedKind === "docx") {
      const file = form.get("file");
      if (!(file instanceof File)) throw new Error("Attach a PDF or DOCX job description.");
      if (file.size > MAX_UPLOAD_BYTES) throw new Error("The job-description file must be 5 MB or smaller.");
      text = await extractDocumentText(file);
      sourceLabel = file.name.slice(0, 200);
      sourceKind = file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "docx";
    } else {
      text = String(form.get("jobDescription") ?? "").trim();
    }
  } catch (error) {
    apiLogError(request, "job_tailoring.source_failed", error);
    throw new ApiError(422, "JOB_SOURCE_UNREADABLE", error instanceof Error ? error.message : "The job description could not be read.");
  }

  if (text.length < 80) throw new ApiError(422, "JOB_DESCRIPTION_TOO_SHORT", "Add a fuller job description before continuing.");
  if (text.length > MAX_TEXT_CHARS) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The extracted job description is too large.");
  const profile = buildJobProfile({
    jobDescription: text,
    source: { kind: sourceKind, label: sourceLabel, url: sourceUrl },
    hints: {
      company: companyHint ?? sourceHints.company,
      roleTitle: roleHint ?? sourceHints.roleTitle,
      location: locationHint ?? sourceHints.location,
      employmentType: employmentTypeHint ?? sourceHints.employmentType,
    },
  });
  return apiData(request, { jobDescription: text, jobProfile: profile });
}

function clean(value: FormDataEntryValue | null, max: number): string | null {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) || null : null;
}

function isSourceKind(value: string): value is JobProfileSourceKind {
  return value === "text" || value === "pdf" || value === "docx" || value === "url";
}

export const POST = withApiContract(POSTHandler);
