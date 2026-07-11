import {
  apiData,
  decodeApiOffsetCursor,
  encodeApiOffsetCursor,
  parseApiPagination,
  readApiJson,
  withApiContract,
} from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { createApplication, listApplicationsPage } from "@/lib/applications";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { getAuthUserId } from "@/lib/server-auth";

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

  const application = await createApplication(userId, { company, roleTitle, jdText });
  if (!application) return NextResponse.json({ error: "Couldn't save the application." }, { status: 503 });
  return NextResponse.json({ application }, { status: 201 });
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
