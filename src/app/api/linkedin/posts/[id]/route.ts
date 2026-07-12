import { NextResponse } from "next/server";

import { readApiJson, withApiContract } from "@/lib/api-contract";
import { updateLinkedInContentPost } from "@/lib/linkedin-publishing";
import { requireFeature } from "@/lib/users";

async function PATCHHandler(req: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;
  const userId = gate.user.id;
  const { id } = await context.params;
  const body = await readApiJson(req, 8_192);
  const action = body.action === "publish" ? "publish" : body.action === "cancel" ? "cancel" : "update";
  const result = await updateLinkedInContentPost({ userId, postId: id, action, content: typeof body.content === "string" ? body.content : undefined });
  return result.ok ? NextResponse.json(result) : NextResponse.json({ error: result.error }, { status: 400 });
}

export const PATCH = withApiContract(PATCHHandler);
