import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { authorizeUrl, callbackUrl, isGithubConfigured, makeState } from "@/lib/github";
import { ensureAppUser } from "@/lib/users";

export const runtime = "nodejs";

// Step 1 of OAuth: redirect the user to GitHub's authorize page.
// Free: payment only gates project pushes.
export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));
  await ensureAppUser();

  // Dev mode (no OAuth keys): mark a simulated connection via cookie so the
  // whole flow — audit + simulated push — is exercisable with zero keys.
  if (!(await isGithubConfigured())) {
    const res = NextResponse.redirect(new URL("/dashboard/github?connected=1", req.url));
    res.cookies.set("gh_dev", "1", { httpOnly: true, sameSite: "lax", path: "/" });
    return res;
  }

  const state = makeState();
  const redirectUri = await callbackUrl(req.url);
  const res = NextResponse.redirect(await authorizeUrl(state, redirectUri));
  res.cookies.set("gh_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return res;
}
