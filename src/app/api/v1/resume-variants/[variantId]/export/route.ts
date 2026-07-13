import { withApiContract } from "@/lib/api-contract";
import { recordApplicationResumeExport } from "@/lib/applications";
import { getResumeVariant, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { resumeDocumentToDocx } from "@/lib/resume-docx";
import { resumeDocumentToPdf } from "@/lib/resume-pdf";
import { isResumeUuid, resumeProblem } from "@/lib/resume-api";
import { isResumeVariantExportCertified, resumeVariantExportFilename, type ResumeVariantExportFormat } from "@/lib/resume-variants";
import { sha256Hex } from "@/lib/resume-hash";
import { enforceDailyLimit } from "@/lib/usage";
import { requireFeature } from "@/lib/users";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The certified Resume Variant export is temporarily unavailable.", true);
}

async function POSTHandler(request: Request, context: { params: Promise<{ variantId: string }> }) {
  const gate = await requireFeature("resume_export", request);
  if (gate.response) return gate.response;
  const { variantId } = await context.params;
  if (!isResumeUuid(variantId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
  const format = new URL(request.url).searchParams.get("format");
  if (format !== "pdf" && format !== "docx") return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Choose PDF or DOCX export.");
  try {
    const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "resume_export");
    if (limited) return limited;
    const variant = await getResumeVariant(gate.user.id, variantId);
    if (variant.freshness.status !== "current") {
      return resumeProblem(request, 409, "VARIANT_STALE", "The Base Resume or linked application changed. Review, rebase, and verify this Resume Variant before downloading it.");
    }
    if (variant.status !== "ready" || !isResumeVariantExportCertified(variant.tailoringReport)) {
      return resumeProblem(request, 409, "VARIANT_EXPORT_NOT_CERTIFIED", "Reopen and verify this Resume Variant before downloading it.");
    }
    const exportFormat = format as ResumeVariantExportFormat;
    const buffer = exportFormat === "pdf"
      ? await resumeDocumentToPdf(variant.document, variant.settings)
      : await resumeDocumentToDocx(variant.document, variant.settings);
    const filename = resumeVariantExportFilename(variant.name, exportFormat);
    const artifactHash = sha256Hex(new Uint8Array(buffer));
    let exportEventId: string | null = null;
    if (variant.applicationId) {
      const report = variant.tailoringReport && typeof variant.tailoringReport === "object" && !Array.isArray(variant.tailoringReport)
        ? variant.tailoringReport as Record<string, unknown>
        : null;
      const verification = report?.exportVerification && typeof report.exportVerification === "object" && !Array.isArray(report.exportVerification)
        ? report.exportVerification as Record<string, unknown>
        : null;
      const event = await recordApplicationResumeExport(gate.user.id, {
        schemaVersion: "1.0",
        applicationId: variant.applicationId,
        variantId: variant.id,
        baseVersionId: variant.baseVersionId,
        baseVersionNumber: variant.baseVersionNumber,
        variantUpdatedAt: variant.updatedAt,
        format: exportFormat,
        filename,
        sha256: artifactHash,
        byteSize: buffer.byteLength,
        templateId: variant.settings.templateId,
        resumeQualityScore: variant.resumeQualityScore,
        jobFitScore: variant.jobFitScore,
        verified90Plus: variant.verified90Plus,
        certifiedAt: typeof verification?.verifiedAt === "string" ? verification.verifiedAt : null,
        exportedAt: new Date().toISOString(),
      });
      if (!event) return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The Resume was generated, but its application export record could not be saved. Apply pending application migrations and retry.", true);
      exportEventId = event.id;
    }
    const headers = new Headers({
      "Content-Type": exportFormat === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-TalentLaunch-Artifact-SHA256": artifactHash,
    });
    if (exportEventId) headers.set("X-TalentLaunch-Export-Event-Id", exportEventId);
    return new Response(new Uint8Array(buffer), {
      headers,
    });
  } catch (error) {
    return failure(request, error);
  }
}

export const POST = withApiContract(POSTHandler);
