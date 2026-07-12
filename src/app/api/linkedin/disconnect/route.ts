import { NextResponse } from "next/server";

import { withApiContract } from "@/lib/api-contract";
import { disconnectLinkedInPublishing } from "@/lib/linkedin-publishing";
import { getAuthUserId } from "@/lib/server-auth";

async function POSTHandler() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ disconnected: await disconnectLinkedInPublishing(userId) });
}

export const POST = withApiContract(POSTHandler);
