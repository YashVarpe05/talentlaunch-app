import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { deleteIntegration } from "@/lib/github-store";

export const runtime = "nodejs";

export async function POST() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await deleteIntegration(userId);
  // Note for the user: also revoke at github.com → Settings → Applications.
  return NextResponse.json({ ok: true });
}
