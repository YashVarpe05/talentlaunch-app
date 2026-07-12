import { NextResponse } from "next/server";

import { withApiContract } from "@/lib/api-contract";
import { linkedinAuthorizationUrl, linkedinCallbackUrl, makeLinkedInOAuthState } from "@/lib/linkedin-publishing";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function GETHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));
  const limited = await enforceFixedWindowLimit(userId, "linkedin_connect", 10, 60 * 60);
  if (limited) return limited;
  try {
    const state = makeLinkedInOAuthState();
    const callback = await linkedinCallbackUrl(req.url);
    const response = NextResponse.redirect(await linkedinAuthorizationUrl(state, callback));
    for (const [name, value] of [["li_oauth_state", state], ["li_oauth_user", userId]] as const) {
      response.cookies.set(name, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/api/linkedin/callback" });
    }
    return response;
  } catch {
    return NextResponse.redirect(new URL("/dashboard/linkedin?publishingError=LinkedIn+publishing+is+not+configured", req.url));
  }
}

export const GET = withApiContract(GETHandler);
