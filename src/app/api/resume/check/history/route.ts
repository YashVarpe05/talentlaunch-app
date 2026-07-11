import {
  apiData,
  decodeApiOffsetCursor,
  encodeApiOffsetCursor,
  parseApiPagination,
  withApiContract,
} from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { listCheckerReports } from "@/lib/resume-checker-history";
import { getCheckerPersistenceStatus } from "@/lib/resume-checker-persistence";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const persistence = await getCheckerPersistenceStatus();
  const { limit, cursor } = parseApiPagination(request, { limit: 6, maxLimit: 20 });
  const offset = decodeApiOffsetCursor(cursor);
  const rows = persistence.available ? await listCheckerReports(userId, limit + 1, offset) : [];
  const hasMore = rows.length > limit;
  const reports = rows.slice(0, limit);
  return apiData(request, {
    reports,
    historyAvailable: persistence.available,
    historyWarning: persistence.warning,
  }, 200, {
    pagination: { limit, nextCursor: hasMore ? encodeApiOffsetCursor(offset + limit) : null, hasMore },
  });
}

export const GET = withApiContract(GETHandler);
