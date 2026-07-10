import { NextResponse } from "next/server";
import {
  deleteApplication,
  isApplicationStatus,
  updateApplication,
  type ApplicationStatus,
} from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);

  const patch: { status?: ApplicationStatus; notes?: string | null } = {};
  if (body?.status !== undefined) {
    if (!isApplicationStatus(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    patch.status = body.status;
  }
  if (body?.notes !== undefined) {
    patch.notes = body.notes === null ? null : String(body.notes).slice(0, 4000);
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const application = await updateApplication(userId, id, patch);
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  return NextResponse.json({ application });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const ok = await deleteApplication(userId, id);
  if (!ok) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}
