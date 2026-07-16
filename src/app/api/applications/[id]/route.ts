import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { after } from "next/server";
import {
  deleteApplication,
  getApplication,
  isApplicationStatus,
  moveApplicationToStage,
  updateApplication,
  type Application,
} from "@/lib/applications";
import { analyzeApplication } from "@/lib/application-intelligence-service";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { buildJobProfile, confirmJobProfile, readJobProfileConfirmation } from "@/lib/job-profile";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function PATCHHandler(req: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  const body = await readApiJson(req, 110_000);

  if (body?.stageKey !== undefined) {
    if (typeof body.stageKey !== "string" || !/^[a-z0-9][a-z0-9_-]{1,49}$/.test(body.stageKey)) return NextResponse.json({ error: "Invalid application stage." }, { status: 422 });
    const application = await moveApplicationToStage(userId, id, body.stageKey);
    if (!application) return NextResponse.json({ error: "Application or stage not found." }, { status: 404 });
    after(async () => { await analyzeApplication(userId, id, true).catch(() => undefined); await refreshCareerMemoryInBackground(userId); });
    return NextResponse.json({ application });
  }

  const patch: Partial<Pick<Application, "status" | "notes" | "company" | "role_title" | "jd_text" | "department" | "location" | "employment_type" | "salary_min" | "salary_max" | "salary_currency" | "salary_period" | "recruiter_name" | "recruiter_email" | "recruiter_phone" | "recruiter_url" | "application_date" | "application_source" | "priority" | "deadline" | "offer_expires_at" | "metadata">> = {};
  if (body?.status !== undefined) {
    if (!isApplicationStatus(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    patch.status = body.status;
  }
  if (body?.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== "string") {
      return NextResponse.json({ error: "notes must be a string or null." }, { status: 400 });
    }
    if (typeof body.notes === "string" && body.notes.length > 4_000) {
      return NextResponse.json({ error: "notes cannot exceed 4,000 characters." }, { status: 422 });
    }
    patch.notes = body.notes;
  }
  const textFields = [
    ["company", "company", 200], ["roleTitle", "role_title", 200], ["department", "department", 120], ["location", "location", 160], ["employmentType", "employment_type", 80],
    ["recruiterName", "recruiter_name", 160], ["recruiterPhone", "recruiter_phone", 40], ["recruiterUrl", "recruiter_url", 500], ["applicationSource", "application_source", 2_048],
  ] as const;
  for (const [source, target, max] of textFields) if (body[source] !== undefined) {
    if (body[source] !== null && typeof body[source] !== "string") return NextResponse.json({ error: `${source} must be a string or null.` }, { status: 422 });
    const value = typeof body[source] === "string" ? body[source].replace(/\s+/g, " ").trim() : "";
    if (value.length > max || ((source === "company" || source === "roleTitle") && !value)) return NextResponse.json({ error: `${source} is invalid.` }, { status: 422 });
    (patch as Record<string, unknown>)[target] = value || null;
  }
  if (patch.recruiter_url) { try { const url = new URL(patch.recruiter_url); if (url.protocol !== "https:" || url.username || url.password) throw new Error(); } catch { return NextResponse.json({ error: "Recruiter URL must be a public HTTPS URL." }, { status: 422 }); } }
  if (body.jdText !== undefined) {
    if (typeof body.jdText !== "string" || body.jdText.trim().length < 30 || body.jdText.length > 100_000) return NextResponse.json({ error: "Job description must contain 30 to 100,000 characters." }, { status: 422 });
    patch.jd_text = body.jdText.trim();
  }
  if (body.recruiterEmail !== undefined) {
    const email = typeof body.recruiterEmail === "string" ? body.recruiterEmail.trim().toLowerCase() : "";
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Recruiter email is invalid." }, { status: 422 });
    patch.recruiter_email = email || null;
  }
  for (const field of ["salaryMin", "salaryMax"] as const) if (body[field] !== undefined) {
    const value = body[field] === null || body[field] === "" ? null : Number(body[field]);
    if (value != null && (!Number.isSafeInteger(value) || value < 0)) return NextResponse.json({ error: `${field} must be a non-negative integer.` }, { status: 422 });
    patch[field === "salaryMin" ? "salary_min" : "salary_max"] = value;
  }
  if (patch.salary_min != null && patch.salary_max != null && patch.salary_max < patch.salary_min) return NextResponse.json({ error: "Salary maximum cannot be lower than salary minimum." }, { status: 422 });
  if (body.salaryCurrency !== undefined) {
    const currency = typeof body.salaryCurrency === "string" ? body.salaryCurrency.trim().toUpperCase() : "";
    if (currency && !/^[A-Z]{3}$/.test(currency)) return NextResponse.json({ error: "Salary currency must be a three-letter code." }, { status: 422 });
    patch.salary_currency = currency || null;
  }
  if (body.salaryPeriod !== undefined) {
    const period = body.salaryPeriod;
    if (period !== null && !["hour", "month", "year"].includes(String(period))) return NextResponse.json({ error: "Salary period is invalid." }, { status: 422 });
    patch.salary_period = period as Application["salary_period"];
  }
  if (body.priority !== undefined) {
    if (!["low", "normal", "high", "urgent"].includes(String(body.priority))) return NextResponse.json({ error: "Priority is invalid." }, { status: 422 });
    patch.priority = body.priority as Application["priority"];
  }
  for (const [source, target, dateOnly] of [["applicationDate", "application_date", true], ["deadline", "deadline", false], ["offerExpiresAt", "offer_expires_at", false]] as const) if (body[source] !== undefined) {
    const value = body[source] === null || body[source] === "" ? null : typeof body[source] === "string" && Number.isFinite(Date.parse(body[source])) ? new Date(body[source]).toISOString() : undefined;
    if (value === undefined) return NextResponse.json({ error: `${source} is invalid.` }, { status: 422 });
    (patch as Record<string, unknown>)[target] = value && dateOnly ? value.slice(0, 10) : value;
  }
  if (body.confirmJobProfile === true) {
    const current = await getApplication(userId, id);
    if (!current) return NextResponse.json({ error: "Application not found." }, { status: 404 });
    const company = patch.company ?? current.company;
    const roleTitle = patch.role_title ?? current.role_title;
    const jobDescription = patch.jd_text ?? current.jd_text;
    const location = patch.location !== undefined ? patch.location : current.location;
    const employmentType = patch.employment_type !== undefined ? patch.employment_type : current.employment_type;
    const applicationSource = patch.application_source !== undefined ? patch.application_source : current.application_source;
    const previousSource = readJobProfileConfirmation(current.metadata)?.profile.source;
    const source = previousSource ?? {
      kind: applicationSource?.startsWith("https://") ? "url" as const : applicationSource?.toLowerCase().endsWith(".pdf") ? "pdf" as const : applicationSource?.toLowerCase().endsWith(".docx") ? "docx" as const : "text" as const,
      label: applicationSource || "Saved job description",
      url: applicationSource?.startsWith("https://") ? applicationSource : null,
    };
    patch.metadata = {
      ...current.metadata,
      jobProfile: confirmJobProfile(buildJobProfile({
        jobDescription,
        source,
        hints: { company, roleTitle, location, employmentType },
      })),
    };
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const application = await updateApplication(userId, id, patch);
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  if (["company", "role_title", "jd_text", "department", "location", "employment_type"].some((key) => key in patch)) after(async () => { await analyzeApplication(userId, id, true).catch(() => undefined); await refreshCareerMemoryInBackground(userId); });
  else after(() => refreshCareerMemoryInBackground(userId));
  return NextResponse.json({ application });
}

async function DELETEHandler(_req: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  const ok = await deleteApplication(userId, id);
  if (!ok) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  after(() => refreshCareerMemoryInBackground(userId));
  return new NextResponse(null, { status: 204 });
}

export const PATCH = withApiContract(PATCHHandler);
export const DELETE = withApiContract(DELETEHandler);
