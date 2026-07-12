import { NextResponse } from "next/server";

import { readApiJson, withApiContract } from "@/lib/api-contract";
import { createLinkedInContentPost, isLinkedInPublishingConnected, listLinkedInContentPosts, publishLinkedInContentPost } from "@/lib/linkedin-publishing";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { requireFeature } from "@/lib/users";

async function GETHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;
  const userId = gate.user.id;
  const [connected, posts] = await Promise.all([isLinkedInPublishingConnected(userId), listLinkedInContentPosts(userId)]);
  return NextResponse.json({ connected, posts });
}

async function POSTHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;
  const userId = gate.user.id;
  const limited = await enforceFixedWindowLimit(userId, "linkedin_content", 30, 60 * 60);
  if (limited) return limited;
  const body = await readApiJson(req, 16_384);
  const mode = body.mode === "publish" ? "publish" : body.mode === "schedule" ? "schedule" : "draft";
  if (mode !== "draft" && !await isLinkedInPublishingConnected(userId)) return NextResponse.json({ error: "Connect LinkedIn publishing first." }, { status: 409 });
  const result = await createLinkedInContentPost({
    userId,
    content: typeof body.content === "string" ? body.content : "",
    evidence: Array.isArray(body.evidence) ? body.evidence.map(String) : [],
    scheduledAt: mode === "schedule" && typeof body.scheduledAt === "string" ? body.scheduledAt : null,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  if (mode === "publish") {
    const published = await publishLinkedInContentPost(userId, result.post.id);
    return published.ok ? NextResponse.json(published) : NextResponse.json({ error: published.error, post: result.post }, { status: 502 });
  }
  return NextResponse.json(result, { status: 201 });
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
