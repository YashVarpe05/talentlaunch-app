import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { createHash } from "node:crypto";

import { deleteLinkedInUploadsForUser } from "./linkedin-upload-storage";
import {
  finalizeResumeStorageAfterIdentityDeletion,
  prepareResumeStorageForAccountDeletion,
} from "./resume-storage";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export const ACCOUNT_DELETION_TOMBSTONE_DAYS = 30;
export const ACCOUNT_DELETION_POST_IDENTITY_QUIESCENCE_MS = 15 * 60 * 1_000;
const FINALIZER_BATCH_SIZE = 25;

export type AccountDeletionTombstoneStatus =
  | "cleanup_pending"
  | "identity_pending"
  | "identity_deleted";

export type AccountDeletionReservationStatus =
  | AccountDeletionTombstoneStatus
  | "completed";

export type AccountDeletionFinalizerResult = {
  scanned: number;
  completed: number;
  deferred: number;
  failed: number;
  expiredMarkersRemoved: number;
};

type TombstoneRow = {
  user_id: string;
  status: AccountDeletionTombstoneStatus;
  identity_deleted_at: string | null;
};

export class AccountDeletionStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountDeletionStateError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new AccountDeletionStateError("Account deletion storage is unavailable.");
  return supabase;
}

function validUserId(userId: string): string {
  if (
    typeof userId !== "string"
    || userId.length < 1
    || userId.length > 256
    || userId !== userId.trim()
    || /[\u0000-\u001f\u007f]/.test(userId)
  ) {
    throw new AccountDeletionStateError("The account deletion identity is invalid.");
  }
  return userId;
}

export function accountDeletionIdentityHash(userId: string): string {
  return createHash("sha256").update(validUserId(userId), "utf8").digest("hex");
}

export function accountDeletionPostIdentityQuiescenceElapsed(
  identityDeletedAt: string | null,
  now = Date.now(),
): boolean {
  if (!identityDeletedAt || !Number.isFinite(now)) return false;
  const deletedAt = Date.parse(identityDeletedAt);
  return (
    Number.isFinite(deletedAt)
    && now - deletedAt >= ACCOUNT_DELETION_POST_IDENTITY_QUIESCENCE_MS
  );
}

function tombstoneExpiry(): string {
  return new Date(
    Date.now() + ACCOUNT_DELETION_TOMBSTONE_DAYS * 24 * 60 * 60 * 1_000,
  ).toISOString();
}

function isReservationStatus(value: unknown): value is AccountDeletionReservationStatus {
  return (
    value === "cleanup_pending"
    || value === "identity_pending"
    || value === "identity_deleted"
    || value === "completed"
  );
}

export async function reserveAccountDeletion(
  userId: string,
): Promise<AccountDeletionReservationStatus> {
  const { data, error } = await client().rpc("reserve_account_deletion", {
    p_user_id: validUserId(userId),
  });
  if (error || !isReservationStatus(data)) {
    throw new AccountDeletionStateError(
      "The account could not be atomically reserved for deletion.",
    );
  }
  return data;
}

export async function hasAccountDeletionTombstone(userId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const normalizedUserId = validUserId(userId);
  const pending = await supabase
    .from("account_deletion_tombstones")
    .select("user_id")
    .eq("user_id", normalizedUserId)
    .maybeSingle();
  if (pending.error) {
    if (isMissingSchemaError(pending.error)) return false;
    throw new AccountDeletionStateError("Account deletion state could not be verified.");
  }
  if (pending.data) return true;

  const completed = await supabase
    .from("completed_account_deletion_markers")
    .select("identity_hash")
    .eq("identity_hash", accountDeletionIdentityHash(normalizedUserId))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (completed.error) {
    if (isMissingSchemaError(completed.error)) return false;
    throw new AccountDeletionStateError("Completed account deletion state could not be verified.");
  }
  return Boolean(completed.data);
}

export async function markAccountDeletionState(
  userId: string,
  status: Exclude<AccountDeletionTombstoneStatus, "cleanup_pending">,
): Promise<void> {
  const now = new Date().toISOString();
  const values: Record<string, string> = {
    status,
    updated_at: now,
    expires_at: tombstoneExpiry(),
  };
  if (status === "identity_deleted") values.identity_deleted_at = now;
  const allowedPrevious = status === "identity_pending"
    ? ["cleanup_pending", "identity_pending"]
    : ["identity_pending", "identity_deleted"];
  const { data, error } = await client()
    .from("account_deletion_tombstones")
    .update(values)
    .eq("user_id", validUserId(userId))
    .in("status", allowedPrevious)
    .select("user_id");
  if (error || data?.length !== 1) {
    throw new AccountDeletionStateError(`Account deletion could not advance to ${status}.`);
  }
}

export async function deleteClerkIdentityIfPresent(userId: string): Promise<void> {
  try {
    const clerk = await clerkClient();
    await clerk.users.deleteUser(validUserId(userId));
  } catch (error) {
    const status = error && typeof error === "object"
      ? Number((error as Record<string, unknown>).status)
      : 0;
    if (status === 404) return;
    throw error;
  }
}

export async function prepareAccountDeletionPrivateStorage(
  userId: string,
): Promise<void> {
  if (!(await deleteLinkedInUploadsForUser(validUserId(userId)))) {
    throw new AccountDeletionStateError("Temporary LinkedIn evidence cleanup is incomplete.");
  }
  if (!(await prepareResumeStorageForAccountDeletion(userId))) {
    throw new AccountDeletionStateError("Private resume file cleanup is incomplete.");
  }
}

export async function finalizeAccountDeletionProductData(
  userId: string,
): Promise<boolean> {
  const normalizedUserId = validUserId(userId);

  // Repeat private-storage cleanup after identity removal. Outstanding signed
  // resume upload targets remain sealed until their conservative token window
  // expires; the raw tombstone and session rows stay durable until then.
  if (!(await deleteLinkedInUploadsForUser(normalizedUserId))) {
    throw new AccountDeletionStateError("Post-identity LinkedIn cleanup is incomplete.");
  }
  if (!(await finalizeResumeStorageAfterIdentityDeletion(normalizedUserId))) {
    return false;
  }

  const { data, error } = await client().rpc("finalize_account_deletion", {
    p_user_id: normalizedUserId,
  });
  if (!error && data === false) return false;
  if (error || data !== true) {
    throw new AccountDeletionStateError("Product-data deletion could not be finalized atomically.");
  }
  return true;
}

export async function runAccountDeletionFinalizer(): Promise<AccountDeletionFinalizerResult> {
  const supabase = client();
  const { data, error } = await supabase
    .from("account_deletion_tombstones")
    .select("user_id, status, identity_deleted_at")
    .order("updated_at", { ascending: true })
    .limit(FINALIZER_BATCH_SIZE);
  if (error) {
    throw new AccountDeletionStateError("Pending account deletions could not be listed.");
  }

  const rows = (data ?? []) as TombstoneRow[];
  let completed = 0;
  let deferred = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      let status = row.status;
      let identityDeletedAt = row.identity_deleted_at;
      if (status === "cleanup_pending") {
        await prepareAccountDeletionPrivateStorage(row.user_id);
        await markAccountDeletionState(row.user_id, "identity_pending");
        status = "identity_pending";
      }
      if (status === "identity_pending") {
        await deleteClerkIdentityIfPresent(row.user_id);
        await markAccountDeletionState(row.user_id, "identity_deleted");
        status = "identity_deleted";
        identityDeletedAt = new Date().toISOString();
      }
      if (status === "identity_deleted") {
        if (!accountDeletionPostIdentityQuiescenceElapsed(identityDeletedAt)) {
          deferred += 1;
        } else if (await finalizeAccountDeletionProductData(row.user_id)) completed += 1;
        else deferred += 1;
      }
    } catch {
      failed += 1;
    }
  }

  const { data: expiredRows, error: expiryError } = await supabase
    .from("completed_account_deletion_markers")
    .delete()
    .lte("expires_at", new Date().toISOString())
    .select("identity_hash");
  if (expiryError) {
    throw new AccountDeletionStateError("Expired account deletion markers could not be removed.");
  }

  return {
    scanned: rows.length,
    completed,
    deferred,
    failed,
    expiredMarkersRemoved: expiredRows?.length ?? 0,
  };
}
