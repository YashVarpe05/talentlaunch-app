import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { apiLogError, withApiContract } from "@/lib/api-contract";
import { exchangeLinkedInCode, linkedinCallbackUrl, saveLinkedInPublishingIntegration } from "@/lib/linkedin-publishing";
import { getAuthUserId } from "@/lib/server-auth";
import { safeEqual } from "@/lib/signatures";

export const runtime = "nodejs";

async function GETHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.redirect(new URL("/sign-in", req.url));
  const cookieStore = await cookies();
  const state = new URL(req.url).searchParams.get("state");
  const code = new URL(req.url).searchParams.get("code");
  const cookieState = cookieStore.get("li_oauth_state")?.value;
  const cookieUser = cookieStore.get("li_oauth_user")?.value;
  const clear = (response: NextResponse) => {
    for (const name of ["li_oauth_state", "li_oauth_user"]) response.cookies.set(name, "", { expires: new Date(0), path: "/api/linkedin/callback" });
    return response;
  };
  const fail = (message: string) => clear(NextResponse.redirect(new URL(`/dashboard/linkedin?publishingError=${encodeURIComponent(message)}`, req.url)));
  if (!code || code.length > 512 || !state || !cookieState || !cookieUser || !safeEqual(state, cookieState) || !safeEqual(userId, cookieUser)) return fail("LinkedIn authorization did not complete safely. Try again.");
  try {
    const integration = await exchangeLinkedInCode(code, await linkedinCallbackUrl(req.url));
    if (!await saveLinkedInPublishingIntegration(userId, integration)) return fail("LinkedIn connected, but the secure token could not be saved.");
    return clear(NextResponse.redirect(new URL("/dashboard/linkedin?publishingConnected=1", req.url)));
  } catch (error) {
    apiLogError(req, "linkedin.publishing_callback_failed", error);
    return fail("LinkedIn publishing authorization failed. Try again.");
  }
}

export const GET = withApiContract(GETHandler);
