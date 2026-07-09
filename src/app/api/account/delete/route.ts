import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * DELETE /api/account/delete
 *
 * Permanently deletes the authenticated user's data from Supabase.
 * Most tables CASCADE from app_users, so deleting the app_users row
 * wipes resumes, JDs, payments, applications, github integrations, etc.
 *
 * Does NOT delete the Clerk account itself — Clerk's UserButton already
 * has a "Delete account" option if needed, or the user can do it from
 * Clerk's hosted profile page.
 */
export async function DELETE() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    // No database configured — nothing to delete.
    return NextResponse.json({ ok: true });
  }

  // Delete the app_users row. Foreign keys with ON DELETE CASCADE will
  // clean up resumes, job_descriptions, linkedin_audits, github_integrations,
  // generated_projects, payments, applications, usage_events, etc.
  const { error } = await supabase
    .from("app_users")
    .delete()
    .eq("id", userId);

  if (error) {
    console.error("[account/delete] failed:", error.message);
    return NextResponse.json(
      { error: "Failed to delete account. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
