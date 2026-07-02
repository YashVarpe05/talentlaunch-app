import { auth } from "@clerk/nextjs/server";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";
import { markdownToDocx } from "@/lib/resume-docx";

export const runtime = "nodejs";

const json = (data: unknown, status: number) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

// POST { markdown, filename? }  → .docx download   (?format=md → raw markdown)
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return json({ error: "Unauthorized" }, 401);

  const user = await ensureAppUser();
  if (!planAllows(user?.current_plan ?? "free", "resume_optimize")) {
    return json({ error: "Exporting needs a paid plan." }, 403);
  }

  const { markdown, filename } = await req.json().catch(() => ({}));
  if (typeof markdown !== "string" || !markdown.trim()) {
    return json({ error: "markdown required" }, 400);
  }
  const base = String(filename || "optimized-resume").replace(/[^\w.-]+/g, "_");
  const format = new URL(req.url).searchParams.get("format");

  if (format === "md") {
    return new Response(markdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.md"`,
      },
    });
  }

  const buffer = await markdownToDocx(markdown);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${base}.docx"`,
    },
  });
}
