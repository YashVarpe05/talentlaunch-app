import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { runDueReminders } from "@/lib/admin-payment-operations";
import { safeEqual } from "@/lib/signatures";
import { deliverApplicationFollowUpNotifications } from "@/lib/applications";
import { publishDueLinkedInPosts } from "@/lib/linkedin-publishing";
import { purgeExpiredLinkedInUploads } from "@/lib/linkedin-upload-storage";
import { runAccountDeletionFinalizer } from "@/lib/account-deletion";

export const runtime = "nodejs";
export const maxDuration = 300;

async function scheduledHandler(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  if (!safeEqual(authorization, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [
    subscriptions,
    applicationNotifications,
    linkedinPosts,
    linkedinUploadCleanup,
    accountDeletionFinalizer,
  ] = await Promise.all([
    runDueReminders("scheduled_job"),
    deliverApplicationFollowUpNotifications(),
    publishDueLinkedInPosts(),
    purgeExpiredLinkedInUploads().catch((error) => {
      apiLogError(request, "linkedin.staged_upload_scheduled_cleanup_failed", error);
      return { scannedObjects: 0, removedObjects: 0, truncated: false, unavailable: true };
    }),
    runAccountDeletionFinalizer().catch((error) => {
      apiLogError(request, "account_delete.scheduled_finalizer_failed", error);
      return { scanned: 0, completed: 0, deferred: 0, failed: 0, expiredMarkersRemoved: 0, unavailable: true };
    }),
  ]);
  return NextResponse.json({
    ...subscriptions,
    applicationNotifications,
    linkedinPosts,
    linkedinUploadCleanup,
    accountDeletionFinalizer,
  });
}

export const GET = withApiContract(scheduledHandler, { csrfProtection: false });
export const POST = withApiContract(scheduledHandler, { csrfProtection: false });
