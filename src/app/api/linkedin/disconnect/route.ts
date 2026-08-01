import { NextResponse } from "next/server";

import { withApiContract } from "@/lib/api-contract";
import { disconnectLinkedInPublishing } from "@/lib/linkedin-publishing";
import { getAuthUserId } from "@/lib/server-auth";

async function POSTHandler() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const disconnected = await disconnectLinkedInPublishing(userId);
  return disconnected
    ? NextResponse.json({ disconnected: true })
    : NextResponse.json({ error: "LinkedIn could not be disconnected." }, { status: 503 });
}

export const POST = withApiContract(POSTHandler);
