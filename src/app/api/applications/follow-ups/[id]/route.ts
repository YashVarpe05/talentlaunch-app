import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { updateApplicationFollowUp } from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

async function PATCHHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params; if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid follow-up ID." }, { status: 400 });
  const body = await readApiJson(request, 1_024); const status = body.status;
  if (status !== "completed" && status !== "dismissed") return NextResponse.json({ error: "Status must be completed or dismissed." }, { status: 422 });
  return await updateApplicationFollowUp(userId, id, status) ? NextResponse.json({ status }) : NextResponse.json({ error: "Follow-up not found." }, { status: 404 });
}

export const PATCH = withApiContract(PATCHHandler);
