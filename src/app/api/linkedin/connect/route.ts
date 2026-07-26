import { NextResponse } from "next/server";

import { withApiContract } from "@/lib/api-contract";
import {
  getLinkedInConnectionCapabilities,
  linkedinAuthorizationUrl,
  linkedinCallbackUrl,
  makeLinkedInOAuthState,
  parseLinkedInOAuthIntent,
} from "@/lib/linkedin-publishing";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { requireFeature } from "@/lib/users";

export const runtime = "nodejs";

async function GETHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;
  const userId = gate.user.id;
  const intent = parseLinkedInOAuthIntent(new URL(req.url).searchParams.get("intent")) ?? "identity";
  const capabilities = await getLinkedInConnectionCapabilities(userId);
  if (intent === "identity" && capabilities.publishing) {
    return NextResponse.redirect(new URL("/dashboard/linkedin?linkedinConnected=publishing", req.url));
  }
  const limited = await enforceFixedWindowLimit(userId, "linkedin_connect", 10, 60 * 60);
  if (limited) return limited;
  try {
    const state = makeLinkedInOAuthState();
    const callback = await linkedinCallbackUrl(req.url);
    const response = NextResponse.redirect(await linkedinAuthorizationUrl(state, callback, intent));
    for (const [name, value] of [
      ["li_oauth_state", state],
      ["li_oauth_user", userId],
      ["li_oauth_intent", intent],
    ] as const) {
      response.cookies.set(name, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/linkedin/callback" });
    }
    return response;
  } catch {
    const message = intent === "identity"
      ? "LinkedIn identity is not configured"
      : "LinkedIn publishing is not configured";
    return NextResponse.redirect(new URL(`/dashboard/linkedin?linkedinError=${encodeURIComponent(message)}`, req.url));
  }
}

export const GET = withApiContract(GETHandler);
