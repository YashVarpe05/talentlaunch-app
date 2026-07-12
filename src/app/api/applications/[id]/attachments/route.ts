import { isApiUuid, withApiContract } from "@/lib/api-contract";
import { listApplicationAttachments, saveApplicationAttachment } from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";
import { validateResumeUpload, ResumeUploadError } from "@/lib/resume-upload-security";
import { removeResumeFiles, storeResumeFile } from "@/lib/resume-storage";
import { NextResponse } from "next/server";
import { MAX_UPLOAD_BYTES } from "@/lib/limits";

export const runtime = "nodejs";
export const maxDuration = 30;

async function GETHandler(_request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params; if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  return NextResponse.json({ attachments: await listApplicationAttachments(userId, id) });
}

async function POSTHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params; if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  try {
    const form = await request.formData(); const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF or DOCX document." }, { status: 422 });
    if (file.size < 1 || file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "Application documents must be 5 MB or smaller." }, { status: file.size > MAX_UPLOAD_BYTES ? 413 : 422 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = validateResumeUpload({ originalName: file.name, declaredMime: file.type }, bytes);
    const path = await storeResumeFile(userId, `application-${validated.safeName}`, bytes, validated.detectedMime);
    if (!path) return NextResponse.json({ error: "Private file storage is unavailable." }, { status: 503 });
    const attachment = await saveApplicationAttachment(userId, id, { objectPath: path, originalName: validated.originalName, mimeType: validated.detectedMime, byteSize: validated.byteSize, sha256: validated.sha256 });
    if (!attachment) { await removeResumeFiles([path]); return NextResponse.json({ error: "Application attachment could not be saved." }, { status: 503 }); }
    return NextResponse.json({ attachment }, { status: 201 });
  } catch (error) {
    if (error instanceof ResumeUploadError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.code === "UPLOAD_TOO_LARGE" ? 413 : 422 });
    return NextResponse.json({ error: "Application attachment could not be processed." }, { status: 422 });
  }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
