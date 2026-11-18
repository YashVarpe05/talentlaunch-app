import { NextResponse } from "next/server";
import { getInDemandSkillsFromFeed } from "@/lib/job-demand";
import { withApiContract } from "@/lib/api-contract";
import { runLearningCatalogSync } from "@/lib/learning-catalog/sync";
import { safeEqual } from "@/lib/signatures";

export const runtime = "nodejs";
export const maxDuration = 60;

async function scheduledHandler(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runLearningCatalogSync({ inDemandSkills: await getInDemandSkillsFromFeed() }));
}

export const GET = withApiContract(scheduledHandler, { csrfProtection: false });
export const POST = withApiContract(scheduledHandler, { csrfProtection: false });
