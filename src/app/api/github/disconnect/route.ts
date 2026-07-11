import { withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { deleteIntegration } from "@/lib/github-store";

export const runtime = "nodejs";

// Auth-only on purpose: revoking access must always be possible, plan or not.
async function POSTHandler() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await deleteIntegration(userId);
  // Note for the user: also revoke at github.com → Settings → Applications.
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("gh_dev"); // clear the dev-mode simulated connection too
  return res;
}

export const POST = withApiContract(POSTHandler);
