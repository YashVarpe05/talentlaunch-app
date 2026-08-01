import "server-only";

import { NextResponse } from "next/server";

import {
  deleteClerkIdentityIfPresent,
  finalizeAccountDeletionProductData,
  markAccountDeletionState,
  prepareAccountDeletionPrivateStorage,
  reserveAccountDeletion,
  type AccountDeletionReservationStatus,
} from "@/lib/account-deletion";
import { apiLogError, withApiContract } from "@/lib/api-contract";
import { getIdentityUserId } from "@/lib/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Permanently delete the signed-in user's private files, product data, and Clerk identity. */
async function DELETEHandler(request: Request) {
  const userId = await getIdentityUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (request.headers.get("x-confirm-account-deletion") !== "DELETE") {
    return NextResponse.json(
      { error: "Account deletion must be explicitly confirmed." },
      { status: 400 },
    );
  }
  if (!getSupabaseAdmin()) {
    return NextResponse.json(
      {
        error:
          "Private account storage is temporarily unavailable. Nothing was deleted; please try again.",
      },
      { status: 503 },
    );
  }

  let deletionState: AccountDeletionReservationStatus;
  try {
    // The RPC deactivates the app account and creates the durable raw
    // tombstone in one transaction. Upload reservations serialize on the same
    // app-user row, so no private target can appear outside the cleanup set.
    deletionState = await reserveAccountDeletion(userId);
  } catch (error) {
    apiLogError(request, "account_delete.atomic_reservation_failed", error);
    return NextResponse.json(
      {
        error:
          "Account deletion could not be confirmed. If it was reserved, the scheduled finalizer will continue it safely; please try again.",
      },
      { status: 503 },
    );
  }

  if (deletionState === "completed") {
    return NextResponse.json({ ok: true });
  }

  if (deletionState === "cleanup_pending") {
    try {
      await prepareAccountDeletionPrivateStorage(userId);
      await markAccountDeletionState(userId, "identity_pending");
      deletionState = "identity_pending";
    } catch (error) {
      apiLogError(request, "account_delete.private_storage_cleanup_failed", error);
      return NextResponse.json(
        { error: "Private-file cleanup is queued for the scheduled retry." },
        { status: 503 },
      );
    }
  }

  if (deletionState === "identity_pending") {
    try {
      await deleteClerkIdentityIfPresent(userId);
      await markAccountDeletionState(userId, "identity_deleted");
      deletionState = "identity_deleted";
    } catch (error) {
      apiLogError(request, "account_delete.identity_delete_failed", error);
      return NextResponse.json(
        { error: "Your private files were protected, but sign-in removal is queued for retry." },
        { status: 502 },
      );
    }
  }

  if (deletionState === "identity_deleted") {
    try {
      const completed = await finalizeAccountDeletionProductData(userId);
      if (!completed) {
        return NextResponse.json(
          {
            ok: true,
            pending: true,
            message:
              "Sign-in was removed. A final private-storage sweep and product-data cleanup will complete after the safety window.",
          },
          { status: 202 },
        );
      }
    } catch (error) {
      apiLogError(request, "account_delete.database_cleanup_failed", error);
      return NextResponse.json(
        {
          error:
            "Sign-in was removed. The post-identity private-storage sweep and product-data cleanup are queued for retry.",
        },
        { status: 503 },
      );
    }
  }

  return NextResponse.json({ ok: true });
}

export const DELETE = withApiContract(DELETEHandler);
