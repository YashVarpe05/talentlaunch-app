import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUserId } from "@/lib/server-auth";
import { callbackUrl, exchangeCode, getUser } from "@/lib/github";
import { saveIntegration } from "@/lib/github-store";
import { ensureAppUser } from "@/lib/users";
import { safeEqual } from "@/lib/signatures";

export const runtime = "nodejs";

// Step 2 of OAuth: GitHub redirects back with ?code&state.
// Browser-facing — failures redirect with ?error= (consumed by github-flow).
async function GETHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));

  const clearOAuthCookies = (response: NextResponse) => {
    for (const name of ["gh_oauth_state", "gh_oauth_verifier", "gh_oauth_user"]) {
      response.cookies.set(name, "", { expires: new Date(0), path: "/api/github/callback" });
    }
    return response;
  };
  const fail = (reason: string) => clearOAuthCookies(
    NextResponse.redirect(new URL(`/dashboard/github?error=${encodeURIComponent(reason)}`, req.url)),
  );

  await ensureAppUser();

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const cookieState = cookieStore.get("gh_oauth_state")?.value;
  const verifier = cookieStore.get("gh_oauth_verifier")?.value;
  const oauthUser = cookieStore.get("gh_oauth_user")?.value;

  const validState = Boolean(state && cookieState && safeEqual(state, cookieState));
  const validUser = Boolean(oauthUser && safeEqual(userId, oauthUser));
  if (!code || code.length > 512 || !verifier || !validState || !validUser) {
    return fail("Sign-in with GitHub didn't complete (state mismatch) — please try again.");
  }

  try {
    const token = await exchangeCode(code, await callbackUrl(req.url), verifier);
    const ghUser = await getUser(token);
    const saved = await saveIntegration(userId, ghUser.login, token);
    if (!saved) return fail("Connected to GitHub but couldn't save it — check Supabase configuration.");
  } catch (e) {
    apiLogError(req, "github.callback_failed", e);
    return fail("GitHub authorization failed — please try again.");
  }

  return clearOAuthCookies(NextResponse.redirect(new URL("/dashboard/github?connected=1", req.url)));
}

export const GET = withApiContract(GETHandler);
