import { NextResponse } from "next/server";
import { authorizeUrl, callbackUrl, githubConfigured, makeState } from "@/lib/github";
import { requireFeature } from "@/lib/users";

export const runtime = "nodejs";

// Step 1 of OAuth: redirect the user to GitHub's authorize page.
// Gated: connecting GitHub is part of the Full Package feature.
export async function GET(req: Request) {
  const gate = await requireFeature("github");
  if (gate.response) return gate.response;

  // Dev mode (no OAuth keys): mark a simulated connection via cookie so the
  // whole flow — audit + simulated push — is exercisable with zero keys.
  if (!githubConfigured) {
    const res = NextResponse.redirect(new URL("/dashboard/github?connected=1", req.url));
    res.cookies.set("gh_dev", "1", { httpOnly: true, sameSite: "lax", path: "/" });
    return res;
  }

  const state = makeState();
  const res = NextResponse.redirect(authorizeUrl(state, callbackUrl(req.url)));
  res.cookies.set("gh_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return res;
}
