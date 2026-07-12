import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { updateApplicationCompany } from "@/lib/applications";
import { getAuthUserId } from "@/lib/server-auth";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

async function PATCHHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId(); if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params; if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid company ID." }, { status: 400 });
  const body = await readApiJson(request, 12_000);
  const text = (key: string, max: number) => body[key] === null ? null : typeof body[key] === "string" ? body[key].replace(/\s+/g, " ").trim().slice(0, max) || null : undefined;
  const websiteUrl = text("websiteUrl", 500);
  if (websiteUrl) { try { const url = new URL(websiteUrl); if (url.protocol !== "https:" || url.username || url.password) throw new Error(); } catch { return NextResponse.json({ error: "Company website must be a public HTTPS URL." }, { status: 422 }); } }
  const company = await updateApplicationCompany(userId, id, { industry: text("industry", 120), size: text("size", 80), websiteUrl, recruiterNotes: text("recruiterNotes", 8_000) });
  return company ? NextResponse.json({ company }) : NextResponse.json({ error: "Company profile not found." }, { status: 404 });
}

export const PATCH = withApiContract(PATCHHandler);
