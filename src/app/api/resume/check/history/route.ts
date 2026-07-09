import { NextResponse } from "next/server";
import { listCheckerReports } from "@/lib/resume-checker-history";
import { getCheckerPersistenceStatus } from "@/lib/resume-checker-persistence";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const persistence = await getCheckerPersistenceStatus();
  const reports = persistence.available ? await listCheckerReports(userId) : [];
  return NextResponse.json({
    reports,
    historyAvailable: persistence.available,
    historyWarning: persistence.warning,
  });
}
