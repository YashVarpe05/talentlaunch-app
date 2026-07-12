import { isApiUuid, withApiContract } from "@/lib/api-contract";
import { deleteApplicationAttachment, getApplicationAttachment } from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";
import { removeResumeFiles, signResumeUrl } from "@/lib/resume-storage";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; attachmentId: string }> };

async function POSTHandler(_request: Request, context: Context) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, attachmentId } = await context.params; if (!isApiUuid(id) || !isApiUuid(attachmentId)) return NextResponse.json({ error: "Invalid attachment ID." }, { status: 400 });
  const attachment = await getApplicationAttachment(userId, id, attachmentId); if (!attachment) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  const signedUrl = await signResumeUrl(attachment.objectPath, 300, attachment.originalName); return signedUrl ? NextResponse.json({ signedUrl, expiresIn: 300 }) : NextResponse.json({ error: "Download link could not be created." }, { status: 503 });
}

async function DELETEHandler(_request: Request, context: Context) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, attachmentId } = await context.params; if (!isApiUuid(id) || !isApiUuid(attachmentId)) return NextResponse.json({ error: "Invalid attachment ID." }, { status: 400 });
  const path = await deleteApplicationAttachment(userId, id, attachmentId); if (!path) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  await removeResumeFiles([path]); return new NextResponse(null, { status: 204 });
}

export const POST = withApiContract(POSTHandler);
export const DELETE = withApiContract(DELETEHandler);
