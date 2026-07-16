import {
  apiData,
  decodeApiOffsetCursor,
  encodeApiOffsetCursor,
  parseApiPagination,
  readApiJson,
  withApiContract,
} from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { after } from "next/server";
import { createApplication, listApplicationsPage } from "@/lib/applications";
import { analyzeApplication } from "@/lib/application-intelligence-service";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { buildJobProfile, confirmJobProfile, type JobProfileSourceKind } from "@/lib/job-profile";

export const runtime = "nodejs";

async function GETHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { limit, cursor } = parseApiPagination(req, { limit: 20, maxLimit: 100 });
  const offset = decodeApiOffsetCursor(cursor);
  const page = await listApplicationsPage(userId, { limit, offset });
  const nextCursor = page.hasMore ? encodeApiOffsetCursor(offset + limit) : null;
  return apiData(req, { applications: page.items }, 200, {
    pagination: { limit, nextCursor, hasMore: page.hasMore },
  });
}

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readApiJson(req, MAX_TEXT_CHARS + 4_096);
  if (typeof body.company !== "string" || typeof body.roleTitle !== "string" || typeof body.jdText !== "string") {
    return NextResponse.json({ error: "company, roleTitle, and jdText must be strings." }, { status: 400 });
  }
  const company = body.company.trim();
  const roleTitle = body.roleTitle.trim();
  const jdText = body.jdText.trim();

  if (!company || company.length > 200) {
    return NextResponse.json({ error: "Company is required." }, { status: 400 });
  }
  if (!roleTitle || roleTitle.length > 200) {
    return NextResponse.json({ error: "Role title is required." }, { status: 400 });
  }
  if (jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Job description too large." }, { status: 413 });
  }
  if (jdText.length < 30) {
    return NextResponse.json({ error: "Paste the job description (at least a few lines)." }, { status: 400 });
  }

  const optional = (key: string, max: number) => typeof body[key] === "string" ? String(body[key]).replace(/\s+/g, " ").trim().slice(0, max) || null : null;
  const priority = ["low", "normal", "high", "urgent"].includes(String(body.priority)) ? String(body.priority) as "low" | "normal" | "high" | "urgent" : "normal";
  const deadline = validDate(body.deadline);
  const applicationDate = validDate(body.applicationDate, true);
  const applicationSource = optional("applicationSource", 2_048);
  const metadata = body.confirmJobProfile === true
    ? { jobProfile: confirmJobProfile(buildJobProfile({
        jobDescription: jdText,
        source: jobProfileSource(body, applicationSource),
        hints: { company, roleTitle, location: optional("location", 160), employmentType: optional("employmentType", 80) },
      })) }
    : {};
  const application = await createApplication(userId, {
    company, roleTitle, jdText,
    department: optional("department", 120), location: optional("location", 160), employmentType: optional("employmentType", 80),
    applicationSource, priority, deadline, applicationDate, metadata,
  });
  if (!application) return NextResponse.json({ error: "Couldn't save the application." }, { status: 503 });
  after(async () => { await analyzeApplication(userId, application.id).catch(() => undefined); await refreshCareerMemoryInBackground(userId); });
  return NextResponse.json({ application }, { status: 201 });
}

function jobProfileSource(body: Record<string, unknown>, applicationSource: string | null) {
  const requested = typeof body.jobProfileSourceKind === "string" ? body.jobProfileSourceKind : "text";
  const kind: JobProfileSourceKind = ["text", "pdf", "docx", "url"].includes(requested) ? requested as JobProfileSourceKind : "text";
  const label = typeof body.jobProfileSourceLabel === "string" ? body.jobProfileSourceLabel.replace(/\s+/g, " ").trim().slice(0, 200) : applicationSource ?? "Saved job description";
  let url: string | null = null;
  if (kind === "url" && applicationSource) {
    try { const parsed = new URL(applicationSource); if (parsed.protocol === "https:" && !parsed.username && !parsed.password) url = parsed.toString(); } catch { /* URL was already read during preview; store no invalid URL */ }
  }
  return { kind, label: label || "Saved job description", url };
}

function validDate(value: unknown, dateOnly = false): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return dateOnly ? new Date(parsed).toISOString().slice(0, 10) : new Date(parsed).toISOString();
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
