import { NextResponse } from "next/server";
import { withApiContract } from "@/lib/api-contract";
import { JobFeedUnavailableError, syncJobSources } from "@/lib/job-ingestion";
import { safeEqual } from "@/lib/signatures";

export const runtime = "nodejs";
export const maxDuration = 300;

async function scheduledHandler(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await syncJobSources({ trigger: "cron", budgetMs: 240_000 }));
  } catch (error) {
    if (error instanceof JobFeedUnavailableError) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
}

export const GET = withApiContract(scheduledHandler, { csrfProtection: false });
export const POST = withApiContract(scheduledHandler, { csrfProtection: false });
