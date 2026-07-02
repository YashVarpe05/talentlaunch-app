import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { exchangeCode, getUser } from "@/lib/github";
import { saveIntegration } from "@/lib/github-store";

export const runtime = "nodejs";

// Step 2 of OAuth: GitHub redirects back with ?code&state.
export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)gh_oauth_state=([^;]+)/)?.[1];

  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/dashboard/github?error=${encodeURIComponent(reason)}`, req.url));

  if (!code || !state || !cookieState || state !== cookieState) {
    return fail("OAuth state mismatch — please try connecting again.");
  }

  try {
    const redirectUri = new URL("/api/github/callback", req.url).toString();
    const token = await exchangeCode(code, redirectUri);
    const user = await getUser(token);
    const saved = await saveIntegration(userId, user.login, token);
    if (!saved) return fail("Couldn't save the connection — is Supabase configured?");
  } catch {
    return fail("GitHub authorization failed — please try again.");
  }

  const res = NextResponse.redirect(new URL("/dashboard/github?connected=1", req.url));
  res.cookies.delete("gh_oauth_state");
  return res;
}
