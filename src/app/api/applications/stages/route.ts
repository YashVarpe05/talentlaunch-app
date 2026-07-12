import { readApiJson, withApiContract } from "@/lib/api-contract";
import { createApplicationStage, listApplicationStages } from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

async function GETHandler() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ stages: await listApplicationStages(userId) });
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await readApiJson(request, 2_048);
  const label = typeof body.label === "string" ? body.label.replace(/\s+/g, " ").trim() : "";
  const category = ["active", "won", "lost", "archived"].includes(String(body.category)) ? String(body.category) as "active" | "won" | "lost" | "archived" : "active";
  if (label.length < 2 || label.length > 60) return NextResponse.json({ error: "Stage label must contain 2 to 60 characters." }, { status: 422 });
  const stage = await createApplicationStage(userId, { label, category });
  return stage ? NextResponse.json({ stage }, { status: 201 }) : NextResponse.json({ error: "Stage could not be created." }, { status: 503 });
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
