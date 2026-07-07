import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { callbackUrl, exchangeCode, getUser } from "@/lib/github";
import { saveIntegration } from "@/lib/github-store";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";

export const runtime = "nodejs";

// Step 2 of OAuth: GitHub redirects back with ?code&state.
// Browser-facing — failures redirect with ?error= (consumed by github-flow).
export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));

  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/dashboard/github?error=${encodeURIComponent(reason)}`, req.url));

  const user = await ensureAppUser();
  if (!planAllows(user?.current_plan ?? "free", "github")) {
    return fail("GitHub auto-setup needs the Full Package plan.");
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = (await cookies()).get("gh_oauth_state")?.value;

  if (!code || !state || !cookieState || state !== cookieState) {
    return fail("Sign-in with GitHub didn't complete (state mismatch) — please try again.");
  }

  try {
    const token = await exchangeCode(code, callbackUrl(req.url));
    const ghUser = await getUser(token);
    const saved = await saveIntegration(userId, ghUser.login, token);
    if (!saved) return fail("Connected to GitHub but couldn't save it — check Supabase configuration.");
  } catch (e) {
    console.error("[github] callback failed:", e);
    return fail("GitHub authorization failed — please try again.");
  }

  const res = NextResponse.redirect(new URL("/dashboard/github?connected=1", req.url));
  res.cookies.delete("gh_oauth_state");
  return res;
}
