import { withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { runDueReminders } from "@/lib/admin-payment-operations";
import { safeEqual } from "@/lib/signatures";
import { deliverApplicationFollowUpNotifications } from "@/lib/applications";
import { publishDueLinkedInPosts } from "@/lib/linkedin-publishing";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  if (!safeEqual(authorization, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [subscriptions, applicationNotifications, linkedinPosts] = await Promise.all([runDueReminders("scheduled_job"), deliverApplicationFollowUpNotifications(), publishDueLinkedInPosts()]);
  return NextResponse.json({ ...subscriptions, applicationNotifications, linkedinPosts });
}

export const POST = withApiContract(POSTHandler, { csrfProtection: false });
