import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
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

async function PATCHHandler(req: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  const body = await readApiJson(req, 8_192);

  const patch: { status?: ApplicationStatus; notes?: string | null } = {};
  if (body?.status !== undefined) {
    if (!isApplicationStatus(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    patch.status = body.status;
  }
  if (body?.notes !== undefined) {
    if (body.notes !== null && typeof body.notes !== "string") {
      return NextResponse.json({ error: "notes must be a string or null." }, { status: 400 });
    }
    if (typeof body.notes === "string" && body.notes.length > 4_000) {
      return NextResponse.json({ error: "notes cannot exceed 4,000 characters." }, { status: 422 });
    }
    patch.notes = body.notes;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const application = await updateApplication(userId, id, patch);
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  return NextResponse.json({ application });
}

async function DELETEHandler(_req: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  const ok = await deleteApplication(userId, id);
  if (!ok) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}

export const PATCH = withApiContract(PATCHHandler);
export const DELETE = withApiContract(DELETEHandler);
