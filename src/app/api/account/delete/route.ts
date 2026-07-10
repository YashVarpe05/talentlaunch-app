import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { deleteResumeFilesForUser } from "@/lib/resume-storage";
import { getAuthUserId } from "@/lib/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/** Permanently delete the signed-in user's private files, product data, and Clerk identity. */
export async function DELETE() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!(await deleteResumeFilesForUser(userId))) {
    return NextResponse.json(
      { error: "Private files could not be removed. Nothing else was deleted; please try again." },
      { status: 503 },
    );
  }

  if (supabase) {
    const { error } = await supabase.from("app_users").delete().eq("id", userId);
    if (error) {
      console.error("[account/delete] database cleanup failed:", error.message);
      return NextResponse.json(
        { error: "Failed to delete account data. Please try again." },
        { status: 500 },
      );
    }
  }

  try {
    const client = await clerkClient();
    await client.users.deleteUser(userId);
  } catch (error) {
    console.error("[account/delete] Clerk deletion failed:", error);
    return NextResponse.json(
      { error: "Your product data was deleted, but sign-in removal must be retried." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
