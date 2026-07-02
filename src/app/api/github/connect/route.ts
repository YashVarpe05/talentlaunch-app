import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { authorizeUrl, githubConfigured, makeState } from "@/lib/github";

export const runtime = "nodejs";

// Step 1 of OAuth: redirect the user to GitHub's authorize page.
export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!githubConfigured) {
    return NextResponse.redirect(new URL("/dashboard/github?dev=1", req.url));
  }

  const state = makeState();
  const redirectUri = new URL("/api/github/callback", req.url).toString();
  const res = NextResponse.redirect(authorizeUrl(state, redirectUri));
  res.cookies.set("gh_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return res;
}
