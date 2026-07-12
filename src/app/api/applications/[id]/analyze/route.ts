import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { analyzeApplication, ApplicationIntelligenceError } from "@/lib/application-intelligence-service";
import { getAuthUserId } from "@/lib/server-auth";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

async function POSTHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  const body = await readApiJson(request, 1_024);
  try {
    const intelligence = await analyzeApplication(userId, id, body.force === true);
    return NextResponse.json({ intelligence });
  } catch (error) {
    if (error instanceof ApplicationIntelligenceError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: "Application analysis is temporarily unavailable." }, { status: 503 });
  }
}

export const POST = withApiContract(POSTHandler);
