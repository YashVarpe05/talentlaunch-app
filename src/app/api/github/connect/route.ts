import { withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import {
  authorizeUrl,
  callbackUrl,
  isGithubConfigured,
  isGithubDevModeAllowed,
  makePkceVerifier,
  makeState,
  pkceChallenge,
} from "@/lib/github";
import { ensureAppUser } from "@/lib/users";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

// Step 1 of OAuth: redirect the user to GitHub's authorize page.
// Free: payment only gates project pushes.
async function GETHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));
  const limited = await enforceFixedWindowLimit(userId, "github_connect", 20, 60 * 60);
  if (limited) return limited;
  await ensureAppUser();

  // Dev mode (no OAuth keys): mark a simulated connection via cookie so the
  // whole flow — audit + simulated push — is exercisable with zero keys.
  if (!(await isGithubConfigured())) {
    if (!isGithubDevModeAllowed()) {
      return NextResponse.redirect(new URL("/dashboard/github?error=GitHub+OAuth+is+not+configured", req.url));
    }
    const res = NextResponse.redirect(new URL("/dashboard/github?connected=1", req.url));
    res.cookies.set("gh_dev", "1", { httpOnly: true, sameSite: "lax", path: "/" });
    return res;
  }

  const state = makeState();
  const verifier = makePkceVerifier();
  const redirectUri = await callbackUrl(req.url);
  const res = NextResponse.redirect(await authorizeUrl(state, redirectUri, pkceChallenge(verifier)));
  res.cookies.set("gh_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/github/callback",
  });
  res.cookies.set("gh_oauth_verifier", verifier, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/github/callback",
  });
  res.cookies.set("gh_oauth_user", userId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/api/github/callback",
  });
  return res;
}

export const GET = withApiContract(GETHandler);
