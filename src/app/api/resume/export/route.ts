import { apiLogError, withApiContract } from "@/lib/api-contract";
import { after } from "next/server";
import { requireFeature } from "@/lib/users";
import { resumeDocumentToDocx } from "@/lib/resume-docx";
import { parsePdfTemplate, parseResumePdfOptions, resumeDocumentToPdf } from "@/lib/resume-pdf";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { enforceDailyLimit } from "@/lib/usage";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { removeResumeFiles, storeResumeFile } from "@/lib/resume-storage";
import { markdownToBlocks } from "@/lib/resume-blocks";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";
import { buildCanonicalResumeDocument, normalizeCanonicalResumeDocument, resumeDocumentToMarkdown } from "@/lib/resume-foundation";

export const runtime = "nodejs";

const json = (data: unknown, status: number) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

// POST { markdown, filename?, resumeId?, afterScore? } → .docx download
//   ?format=md → raw markdown
//   ?format=pdf&template=classic|modern → PDF (@react-pdf/renderer)
async function POSTHandler(req: Request) {
  const gate = await requireFeature("resume_export", req);
  if (gate.response) return gate.response;

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_TEXT_CHARS + 8_192);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const { filename, resumeId, afterScore, options } = body;
  let document;
  try {
    document = body.document
      ? normalizeCanonicalResumeDocument(body.document)
      : typeof body.markdown === "string" && body.markdown.trim()
        ? buildCanonicalResumeDocument(body.markdown, { originalName: typeof filename === "string" ? filename : null, source: "builder" }).document
        : null;
  } catch {
    return json({ error: "document must match the canonical Resume JSON schema" }, 400);
  }
  if (!document) return json({ error: "document or markdown required" }, 400);
  const markdown = typeof body.markdown === "string" && body.markdown.trim() ? body.markdown : resumeDocumentToMarkdown(document);
  if (markdown.length > MAX_TEXT_CHARS) {
    return json({ error: "Document too large to export." }, 413);
  }
  const params = new URL(req.url).searchParams;
  const format = params.get("format");
  if (format && !["docx", "pdf", "md", "json", "txt"].includes(format)) {
    return json({ error: "Unsupported export format." }, 400);
  }
  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "resume_export");
  if (limited) return limited;
  const base = String(filename || "optimized-resume").replace(/[^\w.-]+/g, "_").slice(0, 80) || "optimized-resume";

  if (format === "md") {
    return new Response(markdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.md"`,
      },
    });
  }
  const pdfOptions = parseResumePdfOptions(options);
  document = { ...document, presentation: pdfOptions };
  if (format === "json") {
    return new Response(JSON.stringify(document, null, 2), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.json"` },
    });
  }
  if (format === "txt") {
    const text = markdownToBlocks(markdown).map((block) => block.text.replace(/[*_`]/g, "")).join("\n");
    return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.txt"` } });
  }

  const isPdf = format === "pdf";
  const buffer = isPdf
    ? await resumeDocumentToPdf(document, {
        template: pdfOptions.template ?? parsePdfTemplate(params.get("template")),
        ...pdfOptions,
      })
    : await resumeDocumentToDocx(document, {
        ...pdfOptions,
        pdfTemplate: pdfOptions.template ?? parsePdfTemplate(params.get("template")),
      });
  const contentType = isPdf
    ? "application/pdf"
    : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const ext = isPdf ? "pdf" : "docx";

  if (typeof resumeId === "string" && isResumeUuid(resumeId)) {
    // after(): runs once the response is sent, and the runtime keeps the
    // function alive for it — a bare floating promise can be frozen mid-write
    // on serverless.
    const userId = gate.user.id;
    after(() => persistExport(req, resumeId, userId, `${base}.${ext}`, buffer, contentType, afterScore));
  }

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${base}.${ext}"`,
    },
  });
}

/** Stash the exported file + latest "after" score against the resume's
 *  history row. Fire-and-forget — never delays the download response. */
async function persistExport(
  request: Request,
  resumeId: string,
  userId: string,
  filename: string,
  buffer: Buffer,
  contentType: string,
  afterScore: unknown,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    const { data: existing, error: readError } = await supabase
      .from("resumes")
      .select("match_breakdown, optimized_path")
      .eq("id", resumeId)
      .eq("user_id", userId)
      .maybeSingle();
    if (readError || !existing) return;

    const path = await storeResumeFile(userId, filename, new Uint8Array(buffer), contentType);
    const update: Record<string, unknown> = {};
    if (path) update.optimized_path = path;
    if (typeof afterScore === "number" && Number.isFinite(afterScore)) {
      update.match_breakdown = { ...(existing.match_breakdown as object), after_score: Math.max(0, Math.min(100, afterScore)) };
    }
    if (Object.keys(update).length > 0) {
      const { error } = await supabase.from("resumes").update(update).eq("id", resumeId).eq("user_id", userId);
      if (error && path) await removeResumeFiles([path]);
      else if (!error && path && existing.optimized_path && existing.optimized_path !== path) {
        await removeResumeFiles([String(existing.optimized_path)]);
      }
    }
  } catch (e) {
    apiLogError(request, "resume_export.history_persist_failed", e);
  }
}

export const POST = withApiContract(POSTHandler);
