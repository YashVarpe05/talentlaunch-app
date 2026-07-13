import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { confirmApplicationResumeSubmission, listApplicationEvents, recordApplicationEvent } from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";
import { NextResponse } from "next/server";

const TYPES = ["application_viewed", "assessment", "interview_scheduled", "interview_completed", "offer_received", "offer_updated", "accepted", "rejected", "follow_up", "note", "document_requested"];
export const runtime = "nodejs";

async function GETHandler(_request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params; if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  return NextResponse.json({ events: await listApplicationEvents(userId, id) });
}

async function POSTHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params; if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  const body = await readApiJson(request, 12_000);
  const type = String(body.type ?? ""); const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  const summary = typeof body.summary === "string" ? body.summary.trim().slice(0, 4_000) : null;
  if (type === "resume_submitted") {
    const exportEventId = typeof body.exportEventId === "string" ? body.exportEventId : "";
    if (!isApiUuid(exportEventId)) return NextResponse.json({ error: "A valid Resume export is required." }, { status: 422 });
    const event = await confirmApplicationResumeSubmission(userId, id, exportEventId);
    return event ? NextResponse.json({ event }, { status: 201 }) : NextResponse.json({ error: "The owned Resume export could not be confirmed." }, { status: 404 });
  }
  if (!TYPES.includes(type) || title.length < 2 || title.length > 160) return NextResponse.json({ error: "A valid event type and title are required." }, { status: 422 });
  const occurredAt = typeof body.occurredAt === "string" && Number.isFinite(Date.parse(body.occurredAt)) ? new Date(body.occurredAt).toISOString() : null;
  const event = await recordApplicationEvent(userId, id, { type, title, summary, occurredAt, metadata: body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata as Record<string, unknown> : {} });
  return event ? NextResponse.json({ event }, { status: 201 }) : NextResponse.json({ error: "Application event could not be saved." }, { status: 404 });
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
