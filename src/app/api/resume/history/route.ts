import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { signResumeUrl } from "@/lib/resume-storage";

export const runtime = "nodejs";

type Row = {
  id: string;
  original_name: string | null;
  storage_path: string | null;
  optimized_path: string | null;
  ats_score: number | null;
  match_breakdown: { after_score?: number } | null;
  created_at: string;
  job_descriptions: { title: string | null; category: string | null } | null;
};

// GET → the signed-in user's last 20 resume checks: JD, before/after score,
// and time-limited download links for the original upload + optimized export.
export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ items: [] });

  const { data, error } = await supabase
    .from("resumes")
    .select(
      "id, original_name, storage_path, optimized_path, ats_score, match_breakdown, created_at, job_descriptions ( title, category )",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    console.error("[resume/history] query failed:", error.message);
    return NextResponse.json({ error: "Could not load history." }, { status: 502 });
  }

  const rows = (data ?? []) as unknown as Row[];
  const items = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      title: r.job_descriptions?.title || "Untitled role",
      category: r.job_descriptions?.category ?? null,
      originalName: r.original_name,
      beforeScore: r.ats_score,
      afterScore: r.match_breakdown?.after_score ?? null,
      createdAt: r.created_at,
      originalUrl: r.storage_path ? await signResumeUrl(r.storage_path) : null,
      optimizedUrl: r.optimized_path ? await signResumeUrl(r.optimized_path) : null,
    })),
  );

  return NextResponse.json({ items });
}
